-- Make private messaging available to every eligible member.
-- Existing account restrictions, verification, blocks, and suspension checks
-- remain in force; recipient opt-out settings no longer block messaging.

update public.profiles
set allow_direct_messages = true;

update public.messaging_privacy_settings
set who_can_message = 'ALL_ELIGIBLE'
where who_can_message <> 'ALL_ELIGIBLE';

alter table public.profiles
  alter column allow_direct_messages set default true;

alter table public.messaging_privacy_settings
  alter column who_can_message set default 'ALL_ELIGIBLE';

create or replace function public.force_all_members_private_messages_profile()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.allow_direct_messages := true;
  return new;
end;
$$;

drop trigger if exists force_all_members_private_messages_profile on public.profiles;
create trigger force_all_members_private_messages_profile
before insert or update of allow_direct_messages on public.profiles
for each row execute function public.force_all_members_private_messages_profile();

create or replace function public.force_all_members_private_messages_setting()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.who_can_message := 'ALL_ELIGIBLE';
  return new;
end;
$$;

drop trigger if exists force_all_members_private_messages_setting on public.messaging_privacy_settings;
create trigger force_all_members_private_messages_setting
before insert or update of who_can_message on public.messaging_privacy_settings
for each row execute function public.force_all_members_private_messages_setting();

create or replace function public.conversation_can_send(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and p_user = auth.uid()
    and exists (
      select 1 from auth.users u
      where u.id = p_user and u.email_confirmed_at is not null
    )
    and not public.is_messaging_restricted(p_user)
    and exists (
      select 1
      from public.conversations c
      join public.conversation_members own_member
        on own_member.conversation_id = c.id
       and own_member.user_id = p_user
      join public.conversation_members peer
        on peer.conversation_id = c.id
       and peer.user_id <> p_user
      where c.id = p_conversation
        and c.status = 'ACTIVE'
        and not public.hidden_pair(p_user, peer.user_id)
        and not public.is_account_suspended(peer.user_id)
    );
$$;

create or replace function public.start_conversation(p_recipient uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_low uuid;
  v_high uuid;
  v_conversation public.conversations;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = 'P0001', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if p_recipient is null or p_recipient = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_MESSAGE_SELF';
  end if;
  if public.is_messaging_restricted(v_uid) then
    raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
  end if;
  if public.hidden_pair(v_uid, p_recipient) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;

  select * into v_target
  from public.profiles p
  where p.user_id = p_recipient;

  if not found then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  if public.is_account_suspended(p_recipient) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;

  v_low := least(v_uid, p_recipient);
  v_high := greatest(v_uid, p_recipient);

  select * into v_conversation
  from public.conversations c
  where c.pair_low = v_low and c.pair_high = v_high;

  if found then
    return v_conversation;
  end if;

  begin
    insert into public.conversations (pair_low, pair_high, created_by)
    values (v_low, v_high, v_uid)
    returning * into v_conversation;

    insert into public.conversation_members (conversation_id, user_id)
    values (v_conversation.id, v_low), (v_conversation.id, v_high);
  exception
    when unique_violation then
      select * into v_conversation
      from public.conversations c
      where c.pair_low = v_low and c.pair_high = v_high;
      if not found then
        raise;
      end if;
  end;

  return v_conversation;
end;
$$;

grant execute on function public.conversation_can_send(uuid, uuid) to authenticated;
grant execute on function public.start_conversation(uuid) to authenticated;

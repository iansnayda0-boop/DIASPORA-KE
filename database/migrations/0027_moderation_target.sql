-- 0027: Authorised target lookup for moderation (Phase 6, Stage 6.8).
--
-- A moderator may not be able to see a private event or a private community
-- through normal RLS. This security definer function returns the minimum detail
-- a moderator needs to judge a report, and only to a moderator.

create or replace function public.moderation_target(
  p_type public.report_target_type,
  p_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if not public.is_moderator(v_uid) then
    raise exception using errcode = '42501', message = 'MODERATOR_ONLY';
  end if;

  if p_type in ('USER', 'PROFILE') then
    select jsonb_build_object(
      'user_id', p.user_id,
      'full_name', p.full_name,
      'username', p.username,
      'avatar_path', p.avatar_path,
      'country', p.country_of_residence,
      'city', p.city_of_residence,
      'occupation', p.occupation,
      'bio', p.bio,
      'visibility', p.profile_visibility,
      'discoverable', p.discoverable
    )
    into v_result
    from public.profiles p
    where p.user_id = p_id;

  elsif p_type = 'MESSAGE' then
    select jsonb_build_object(
      'message_id', m.id,
      'conversation_id', m.conversation_id,
      'sender_id', m.sender_id,
      'created_at', m.created_at,
      'deleted_at', m.deleted_at
    )
    into v_result
    from public.messages m
    where m.id = p_id;

  elsif p_type = 'COMMUNITY' then
    select jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'slug', c.slug,
      'city', c.city,
      'country', c.country,
      'visibility', c.visibility,
      'member_count', c.member_count,
      'created_by', c.created_by
    )
    into v_result
    from public.communities c
    where c.id = p_id;

  elsif p_type = 'EVENT' then
    select jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'city', e.city,
      'country', e.country,
      'start_at', e.start_at,
      'status', e.status,
      'visibility', e.visibility,
      'organizer_id', e.organizer_id,
      'attendee_count', e.attendee_count
    )
    into v_result
    from public.events e
    where e.id = p_id;
  end if;

  return v_result;
end;
$$;

revoke all on function public.moderation_target(public.report_target_type, uuid) from public, anon;
grant execute on function public.moderation_target(public.report_target_type, uuid) to authenticated;

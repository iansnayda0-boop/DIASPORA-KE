-- 0040: Advanced community management and group messaging.
--
-- Additive migration. No existing data is reset. Community discussions,
-- announcements, polls, reactions and reports are new. Group conversations
-- extend the existing conversation and message tables.

begin;

do $$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='community_visibility' and e.enumlabel='HIDDEN') then
    alter type public.community_visibility add value 'HIDDEN';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='membership_status' and e.enumlabel='SUSPENDED') then
    alter type public.membership_status add value 'SUSPENDED';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='membership_role' and e.enumlabel='COMMUNITY_ADMIN') then
    alter type public.membership_role add value 'COMMUNITY_ADMIN';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='membership_role' and e.enumlabel='MODERATOR') then
    alter type public.membership_role add value 'MODERATOR';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='conversation_type' and e.enumlabel='GROUP') then
    alter type public.conversation_type add value 'GROUP';
  end if;
end
$$;

-- ---------------------------------------------------------------- community RLS

drop policy if exists "communities: read signed in" on public.communities;
create policy "communities: read signed in" on public.communities
  for select to authenticated
  using (
    visibility::text <> 'HIDDEN'
    or created_by = auth.uid()
    or public.is_community_member(id)
  );

-- Prevent direct joins to hidden communities. Invitations remain the path.
create or replace function public.join_community(p_community uuid)
returns public.community_memberships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_community public.communities;
  v_existing public.community_memberships;
  v_has_existing boolean := false;
  v_status public.membership_status;
  v_result public.community_memberships;
  v_invited boolean := false;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select * into v_community from public.communities c where c.id = p_community;
  if not found then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;
  if v_community.visibility::text = 'HIDDEN' then
    select exists (
      select 1 from public.community_invitations i
      where i.community_id = p_community and i.invited_user_id = v_uid and i.status = 'ACCEPTED'
    ) into v_invited;
    if not v_invited then
      raise exception using errcode = 'P0001', message = 'INVITE_ONLY';
    end if;
  end if;
  if v_community.join_policy = 'INVITE_ONLY' and v_community.visibility::text <> 'HIDDEN' then
    raise exception using errcode = 'P0001', message = 'INVITE_ONLY';
  end if;

  select * into v_existing
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;
  v_has_existing := found;
  if v_has_existing then
    if v_existing.status = 'APPROVED' then
      raise exception using errcode = 'P0001', message = 'ALREADY_MEMBER';
    end if;
    if v_existing.status = 'PENDING' then
      raise exception using errcode = 'P0001', message = 'ALREADY_REQUESTED';
    end if;
  end if;

  v_status := case
    when v_community.join_policy = 'OPEN' then 'APPROVED'::public.membership_status
    else 'PENDING'::public.membership_status
  end;

  if v_has_existing then
    update public.community_memberships m
       set role = 'MEMBER',
           status = v_status,
           requested_at = now(),
           approved_at = case when v_status = 'APPROVED' then now() end,
           approved_by = case when v_status = 'APPROVED' then v_uid end,
           joined_at = case when v_status = 'APPROVED' then now() end,
           updated_at = now()
     where m.id = v_existing.id
    returning * into v_result;
  else
    insert into public.community_memberships (
      community_id, user_id, role, status, approved_at, approved_by, joined_at
    ) values (
      p_community, v_uid, 'MEMBER', v_status,
      case when v_status = 'APPROVED' then now() end,
      case when v_status = 'APPROVED' then v_uid end,
      case when v_status = 'APPROVED' then now() end
    ) returning * into v_result;
  end if;
  return v_result;
end;
$$;

create or replace function public.can_moderate_community(p_community uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and coalesce(public.community_role(p_community)::text in ('OWNER', 'ORGANISER', 'COMMUNITY_ADMIN', 'MODERATOR'), false);
$$;

-- ---------------------------------------------------------------- community content

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  title text,
  body text not null,
  image_path text,
  is_pinned boolean not null default false,
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_reason text,
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint community_posts_title_length check (title is null or char_length(btrim(title)) between 3 and 120),
  constraint community_posts_body_length check (char_length(btrim(body)) between 1 and 8000),
  constraint community_posts_image_path_shape check (
    image_path is null or image_path ~ ('^' || community_id::text || '/[A-Za-z0-9._-]+$')
  ),
  constraint community_posts_hidden_shape check (
    (is_hidden = false and hidden_by is null) or (is_hidden = true and hidden_by is not null)
  )
);

create index if not exists community_posts_community_idx on public.community_posts (community_id, is_pinned desc, created_at desc);
create index if not exists community_posts_author_idx on public.community_posts (author_id, created_at desc);
create index if not exists community_posts_mentions_idx on public.community_posts using gin (mentions);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  parent_comment_id uuid references public.community_comments (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  mentions uuid[] not null default '{}',
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint community_comments_body_length check (char_length(btrim(body)) between 1 and 4000),
  constraint community_comments_hidden_shape check (
    (is_hidden = false and hidden_by is null) or (is_hidden = true and hidden_by is not null)
  )
);

create index if not exists community_comments_post_idx on public.community_comments (post_id, created_at);
create index if not exists community_comments_parent_idx on public.community_comments (parent_comment_id);

create table if not exists public.community_reactions (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  target_type text not null check (target_type in ('POST', 'COMMENT', 'ANNOUNCEMENT')),
  target_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null default 'LIKE' check (reaction in ('LIKE', 'HELPFUL', 'INSIGHTFUL', 'CELEBRATE')),
  created_at timestamptz not null default now(),
  unique (target_type, target_id, user_id, reaction)
);

create index if not exists community_reactions_target_idx on public.community_reactions (target_type, target_id);

create table if not exists public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  image_path text,
  priority text not null default 'NORMAL' check (priority in ('NORMAL', 'HIGH', 'URGENT')),
  is_pinned boolean not null default false,
  is_hidden boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint community_announcements_title_length check (char_length(btrim(title)) between 3 and 120),
  constraint community_announcements_body_length check (char_length(btrim(body)) between 5 and 4000),
  constraint community_announcements_image_shape check (
    image_path is null or image_path ~ ('^' || community_id::text || '/[A-Za-z0-9._-]+$')
  )
);

create index if not exists community_announcements_community_idx on public.community_announcements (community_id, is_pinned desc, created_at desc);

create table if not exists public.community_polls (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  question text not null,
  allow_multiple boolean not null default false,
  is_anonymous boolean not null default false,
  closes_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint community_polls_question_length check (char_length(btrim(question)) between 3 and 300)
);

create table if not exists public.community_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  label text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint community_poll_options_label_length check (char_length(btrim(label)) between 1 and 120)
);

create index if not exists community_poll_options_poll_idx on public.community_poll_options (poll_id, sort_order);

create table if not exists public.community_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  option_id uuid not null references public.community_poll_options (id) on delete cascade,
  voter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, voter_id, option_id)
);

create index if not exists community_poll_votes_poll_idx on public.community_poll_votes (poll_id);
create index if not exists community_poll_votes_voter_idx on public.community_poll_votes (voter_id);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  target_type text not null check (target_type in ('POST', 'COMMENT', 'MEMBER')),
  target_id uuid not null,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('SPAM', 'HARASSMENT', 'HATE_SPEECH', 'INAPPROPRIATE', 'FRAUD', 'OTHER')),
  details text not null default '',
  status text not null default 'PENDING' check (status in ('PENDING', 'REVIEWED', 'RESOLVED', 'DISMISSED')),
  resolution_note text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint community_reports_details_length check (char_length(details) <= 2000)
);

create unique index if not exists community_reports_one_pending
  on public.community_reports (community_id, target_type, target_id, reporter_id)
  where status = 'PENDING';
create index if not exists community_reports_status_idx on public.community_reports (status, created_at desc);

-- triggers
drop trigger if exists community_posts_touch_updated_at on public.community_posts;
create trigger community_posts_touch_updated_at before update on public.community_posts
  for each row execute function public.touch_updated_at();
drop trigger if exists community_comments_touch_updated_at on public.community_comments;
create trigger community_comments_touch_updated_at before update on public.community_comments
  for each row execute function public.touch_updated_at();
drop trigger if exists community_announcements_touch_updated_at on public.community_announcements;
create trigger community_announcements_touch_updated_at before update on public.community_announcements
  for each row execute function public.touch_updated_at();
drop trigger if exists community_polls_touch_updated_at on public.community_polls;
create trigger community_polls_touch_updated_at before update on public.community_polls
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- RLS

alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_announcements enable row level security;
alter table public.community_polls enable row level security;
alter table public.community_poll_options enable row level security;
alter table public.community_poll_votes enable row level security;
alter table public.community_reports enable row level security;

revoke all on public.community_posts from anon, authenticated;
revoke all on public.community_comments from anon, authenticated;
revoke all on public.community_reactions from anon, authenticated;
revoke all on public.community_announcements from anon, authenticated;
revoke all on public.community_polls from anon, authenticated;
revoke all on public.community_poll_options from anon, authenticated;
revoke all on public.community_poll_votes from anon, authenticated;
revoke all on public.community_reports from anon, authenticated;

grant select, insert, update, delete on public.community_posts to authenticated;
grant select, insert, update, delete on public.community_comments to authenticated;
grant select, insert, delete on public.community_reactions to authenticated;
grant select, insert, update, delete on public.community_announcements to authenticated;
grant select, insert on public.community_polls to authenticated;
grant select, insert on public.community_poll_options to authenticated;
grant select, insert, delete on public.community_poll_votes to authenticated;
grant select, insert on public.community_reports to authenticated;
grant update (status, resolution_note, reviewed_by, reviewed_at) on public.community_reports to authenticated;

drop policy if exists "community posts: members read" on public.community_posts;
create policy "community posts: members read" on public.community_posts
  for select to authenticated using (
    deleted_at is null and is_hidden = false and public.is_community_member(community_id)
  );
drop policy if exists "community posts: author insert" on public.community_posts;
create policy "community posts: author insert" on public.community_posts
  for insert to authenticated with check (
    author_id = auth.uid() and public.is_community_member(community_id)
  );
drop policy if exists "community posts: author or moderator update" on public.community_posts;
create policy "community posts: author or moderator update" on public.community_posts
  for update to authenticated
  using (author_id = auth.uid() or public.can_moderate_community(community_id))
  with check (author_id = auth.uid() or public.can_moderate_community(community_id));
drop policy if exists "community posts: author or moderator delete" on public.community_posts;
create policy "community posts: author or moderator delete" on public.community_posts
  for delete to authenticated
  using (author_id = auth.uid() or public.can_moderate_community(community_id));

drop policy if exists "community comments: members read" on public.community_comments;
create policy "community comments: members read" on public.community_comments
  for select to authenticated using (
    deleted_at is null and is_hidden = false and exists (
      select 1 from public.community_posts p
      where p.id = post_id and public.is_community_member(p.community_id)
    )
  );
drop policy if exists "community comments: author insert" on public.community_comments;
create policy "community comments: author insert" on public.community_comments
  for insert to authenticated with check (
    author_id = auth.uid() and exists (
      select 1 from public.community_posts p
      where p.id = post_id and public.is_community_member(p.community_id)
    )
  );
drop policy if exists "community comments: author or moderator update" on public.community_comments;
create policy "community comments: author or moderator update" on public.community_comments
  for update to authenticated
  using (
    author_id = auth.uid() or exists (
      select 1 from public.community_posts p
      where p.id = post_id and public.can_moderate_community(p.community_id)
    )
  )
  with check (
    author_id = auth.uid() or exists (
      select 1 from public.community_posts p
      where p.id = post_id and public.can_moderate_community(p.community_id)
    )
  );
drop policy if exists "community comments: author or moderator delete" on public.community_comments;
create policy "community comments: author or moderator delete" on public.community_comments
  for delete to authenticated
  using (
    author_id = auth.uid() or exists (
      select 1 from public.community_posts p
      where p.id = post_id and public.can_moderate_community(p.community_id)
    )
  );

drop policy if exists "community reactions: members read" on public.community_reactions;
create policy "community reactions: members read" on public.community_reactions
  for select to authenticated using (public.is_community_member(community_id));
drop policy if exists "community reactions: member insert" on public.community_reactions;
create policy "community reactions: member insert" on public.community_reactions
  for insert to authenticated with check (user_id = auth.uid() and public.is_community_member(community_id));
drop policy if exists "community reactions: own delete" on public.community_reactions;
create policy "community reactions: own delete" on public.community_reactions
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "community announcements: members read" on public.community_announcements;
create policy "community announcements: members read" on public.community_announcements
  for select to authenticated using (
    deleted_at is null and is_hidden = false and public.is_community_member(community_id)
  );
drop policy if exists "community announcements: manager insert" on public.community_announcements;
create policy "community announcements: manager insert" on public.community_announcements
  for insert to authenticated with check (
    author_id = auth.uid() and public.can_manage_community(community_id)
  );
drop policy if exists "community announcements: manager update" on public.community_announcements;
create policy "community announcements: manager update" on public.community_announcements
  for update to authenticated
  using (public.can_manage_community(community_id))
  with check (public.can_manage_community(community_id));
drop policy if exists "community announcements: manager delete" on public.community_announcements;
create policy "community announcements: manager delete" on public.community_announcements
  for delete to authenticated using (public.can_manage_community(community_id));

drop policy if exists "community polls: members read" on public.community_polls;
create policy "community polls: members read" on public.community_polls
  for select to authenticated using (deleted_at is null and public.is_community_member(community_id));
drop policy if exists "community polls: member insert" on public.community_polls;
create policy "community polls: member insert" on public.community_polls
  for insert to authenticated with check (author_id = auth.uid() and public.is_community_member(community_id));
drop policy if exists "community poll options: members read" on public.community_poll_options;
create policy "community poll options: members read" on public.community_poll_options
  for select to authenticated using (
    exists (select 1 from public.community_polls p where p.id = poll_id and public.is_community_member(p.community_id))
  );
drop policy if exists "community poll options: author insert" on public.community_poll_options;
create policy "community poll options: author insert" on public.community_poll_options
  for insert to authenticated with check (
    exists (select 1 from public.community_polls p where p.id = poll_id and p.author_id = auth.uid())
  );
drop policy if exists "community poll votes: own read" on public.community_poll_votes;
create policy "community poll votes: own read" on public.community_poll_votes
  for select to authenticated using (voter_id = auth.uid());
drop policy if exists "community poll votes: member insert" on public.community_poll_votes;
create policy "community poll votes: member insert" on public.community_poll_votes
  for insert to authenticated with check (
    voter_id = auth.uid() and exists (
      select 1 from public.community_polls p
      where p.id = poll_id and public.is_community_member(p.community_id)
    )
  );
drop policy if exists "community poll votes: own delete" on public.community_poll_votes;
create policy "community poll votes: own delete" on public.community_poll_votes
  for delete to authenticated using (voter_id = auth.uid());

drop policy if exists "community reports: reporter or manager" on public.community_reports;
create policy "community reports: reporter or manager" on public.community_reports
  for select to authenticated using (reporter_id = auth.uid() or public.can_moderate_community(community_id));
drop policy if exists "community reports: member insert" on public.community_reports;
create policy "community reports: member insert" on public.community_reports
  for insert to authenticated with check (
    reporter_id = auth.uid() and public.is_community_member(community_id)
  );
drop policy if exists "community reports: moderator update" on public.community_reports;
create policy "community reports: moderator update" on public.community_reports
  for update to authenticated
  using (public.can_moderate_community(community_id))
  with check (public.can_moderate_community(community_id));

-- ---------------------------------------------------------------- RPCs

create or replace function public.create_community_post(
  p_community uuid,
  p_title text,
  p_body text,
  p_image_path text default null,
  p_mentions uuid[] default '{}'
)
returns public.community_posts
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_posts;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.is_community_member(p_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 8000 then
    raise exception using errcode = '22023', message = 'INVALID_POST';
  end if;
  if p_title is not null and char_length(btrim(p_title)) not between 3 and 120 then
    raise exception using errcode = '22023', message = 'INVALID_POST';
  end if;
  if p_image_path is not null and p_image_path !~ ('^' || p_community::text || '/[A-Za-z0-9._-]+$') then
    raise exception using errcode = '22023', message = 'INVALID_IMAGE_PATH';
  end if;
  insert into public.community_posts (community_id, author_id, title, body, image_path, mentions)
  values (p_community, v_uid, nullif(btrim(p_title), ''), btrim(p_body), p_image_path, coalesce(p_mentions, '{}'))
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.create_community_comment(
  p_post uuid,
  p_body text,
  p_parent uuid default null,
  p_mentions uuid[] default '{}'
)
returns public.community_comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_community uuid;
  v_row public.community_comments;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select p.community_id into v_community from public.community_posts p where p.id = p_post and p.deleted_at is null;
  if v_community is null then
    raise exception using errcode = 'P0002', message = 'POST_NOT_FOUND';
  end if;
  if not public.is_community_member(v_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception using errcode = '22023', message = 'INVALID_COMMENT';
  end if;
  if p_parent is not null and not exists (
    select 1 from public.community_comments c where c.id = p_parent and c.post_id = p_post and c.deleted_at is null
  ) then
    raise exception using errcode = '22023', message = 'INVALID_PARENT';
  end if;
  insert into public.community_comments (post_id, parent_comment_id, author_id, body, mentions)
  values (p_post, p_parent, v_uid, btrim(p_body), coalesce(p_mentions, '{}'))
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.toggle_community_reaction(
  p_target_type text,
  p_target_id uuid,
  p_reaction text default 'LIKE'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_community uuid;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_target_type not in ('POST', 'COMMENT', 'ANNOUNCEMENT') then
    raise exception using errcode = '22023', message = 'INVALID_TARGET';
  end if;
  if p_reaction not in ('LIKE', 'HELPFUL', 'INSIGHTFUL', 'CELEBRATE') then
    raise exception using errcode = '22023', message = 'INVALID_REACTION';
  end if;
  if p_target_type = 'POST' then
    select p.community_id into v_community from public.community_posts p where p.id = p_target_id;
  elsif p_target_type = 'COMMENT' then
    select p.community_id into v_community from public.community_posts p join public.community_comments c on c.post_id = p.id where c.id = p_target_id;
  else
    select a.community_id into v_community from public.community_announcements a where a.id = p_target_id;
  end if;
  if v_community is null then
    raise exception using errcode = 'P0002', message = 'TARGET_NOT_FOUND';
  end if;
  if not public.is_community_member(v_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;

  select r.id into v_existing
  from public.community_reactions r
  where r.target_type = p_target_type and r.target_id = p_target_id and r.user_id = v_uid and r.reaction = p_reaction;
  if found then
    delete from public.community_reactions where id = v_existing;
    return jsonb_build_object('active', false, 'reaction', p_reaction);
  end if;
  insert into public.community_reactions (community_id, target_type, target_id, user_id, reaction)
  values (v_community, p_target_type, p_target_id, v_uid, p_reaction);
  return jsonb_build_object('active', true, 'reaction', p_reaction);
end;
$$;

create or replace function public.create_community_announcement(
  p_community uuid,
  p_title text,
  p_body text,
  p_priority text default 'NORMAL',
  p_expires_at timestamptz default null
)
returns public.community_announcements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_announcements;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 120 then
    raise exception using errcode = '22023', message = 'INVALID_ANNOUNCEMENT';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 5 and 4000 then
    raise exception using errcode = '22023', message = 'INVALID_ANNOUNCEMENT';
  end if;
  if p_priority not in ('NORMAL', 'HIGH', 'URGENT') then
    raise exception using errcode = '22023', message = 'INVALID_PRIORITY';
  end if;
  insert into public.community_announcements (community_id, author_id, title, body, priority, expires_at)
  values (p_community, v_uid, btrim(p_title), btrim(p_body), p_priority, p_expires_at)
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.create_community_poll(
  p_community uuid,
  p_question text,
  p_options text[],
  p_allow_multiple boolean default false,
  p_is_anonymous boolean default false,
  p_closes_at timestamptz default null
)
returns public.community_polls
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.community_polls;
  v_option text;
  v_order integer := 0;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.is_community_member(p_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 3 and 300 then
    raise exception using errcode = '22023', message = 'INVALID_POLL';
  end if;
  if p_options is null or cardinality(p_options) not between 2 and 10 then
    raise exception using errcode = '22023', message = 'INVALID_POLL';
  end if;
  insert into public.community_polls (community_id, author_id, question, allow_multiple, is_anonymous, closes_at)
  values (p_community, v_uid, btrim(p_question), p_allow_multiple, p_is_anonymous, p_closes_at)
  returning * into v_poll;
  foreach v_option in array p_options loop
    if char_length(btrim(v_option)) between 1 and 120 then
      v_order := v_order + 1;
      insert into public.community_poll_options (poll_id, label, sort_order)
      values (v_poll.id, btrim(v_option), v_order);
    end if;
  end loop;
  if (select count(*) from public.community_poll_options where poll_id = v_poll.id) < 2 then
    raise exception using errcode = '22023', message = 'INVALID_POLL';
  end if;
  return v_poll;
end;
$$;

create or replace function public.vote_community_poll(
  p_poll uuid,
  p_option_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.community_polls;
  v_community uuid;
  v_option_id uuid;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select * into v_poll from public.community_polls p where p.id = p_poll and p.deleted_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'POLL_NOT_FOUND';
  end if;
  v_community := v_poll.community_id;
  if not public.is_community_member(v_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;
  if v_poll.closes_at is not null and v_poll.closes_at <= now() then
    raise exception using errcode = 'P0001', message = 'POLL_CLOSED';
  end if;
  if p_option_ids is null or cardinality(p_option_ids) = 0 then
    raise exception using errcode = '22023', message = 'INVALID_VOTE';
  end if;
  if not v_poll.allow_multiple and cardinality(p_option_ids) > 1 then
    raise exception using errcode = '22023', message = 'INVALID_VOTE';
  end if;

  if not v_poll.allow_multiple then
    delete from public.community_poll_votes where poll_id = p_poll and voter_id = v_uid;
  end if;

  foreach v_option_id in array p_option_ids loop
    if exists (
      select 1 from public.community_poll_options o
      where o.id = v_option_id and o.poll_id = p_poll
    ) then
      insert into public.community_poll_votes (poll_id, option_id, voter_id)
      values (p_poll, v_option_id, v_uid)
      on conflict do nothing;
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count = 0 then
    raise exception using errcode = '22023', message = 'INVALID_VOTE';
  end if;
  return jsonb_build_object('pollId', p_poll, 'votes', v_count);
end;
$$;

create or replace function public.report_community_content(
  p_community uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_details text default ''
)
returns public.community_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_reports;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.is_community_member(p_community) then
    raise exception using errcode = '42501', message = 'NOT_A_MEMBER';
  end if;
  if p_target_type not in ('POST', 'COMMENT', 'MEMBER') then
    raise exception using errcode = '22023', message = 'INVALID_TARGET';
  end if;
  if p_reason not in ('SPAM', 'HARASSMENT', 'HATE_SPEECH', 'INAPPROPRIATE', 'FRAUD', 'OTHER') then
    raise exception using errcode = '22023', message = 'INVALID_REASON';
  end if;
  if char_length(btrim(coalesce(p_details, ''))) > 2000 then
    raise exception using errcode = '22023', message = 'INVALID_DETAILS';
  end if;
  insert into public.community_reports (community_id, target_type, target_id, reporter_id, reason, details)
  values (p_community, p_target_type, p_target_id, v_uid, p_reason, btrim(coalesce(p_details, '')))
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.moderate_community_content(
  p_community uuid,
  p_target_type text,
  p_target_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_uid is null or not public.can_moderate_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_action not in ('HIDE', 'RESTORE', 'PIN', 'UNPIN', 'SUSPEND_MEMBER', 'RESTORE_MEMBER') then
    raise exception using errcode = '22023', message = 'INVALID_ACTION';
  end if;
  if p_target_type = 'POST' then
    if p_action = 'HIDE' then
      if char_length(v_reason) not between 3 and 500 then raise exception using errcode='22023', message='REASON_REQUIRED'; end if;
      update public.community_posts set is_hidden = true, hidden_by = v_uid, hidden_reason = v_reason
      where id = p_target_id and community_id = p_community;
    elsif p_action = 'RESTORE' then
      update public.community_posts set is_hidden = false, hidden_by = null, hidden_reason = null
      where id = p_target_id and community_id = p_community;
    elsif p_action = 'PIN' then
      update public.community_posts set is_pinned = true where id = p_target_id and community_id = p_community;
    elsif p_action = 'UNPIN' then
      update public.community_posts set is_pinned = false where id = p_target_id and community_id = p_community;
    end if;
  elsif p_target_type = 'COMMENT' then
    if p_action = 'HIDE' then
      if char_length(v_reason) not between 3 and 500 then raise exception using errcode='22023', message='REASON_REQUIRED'; end if;
      update public.community_comments set is_hidden = true, hidden_by = v_uid, hidden_reason = v_reason
      where id = p_target_id and exists (select 1 from public.community_posts p where p.id = post_id and p.community_id = p_community);
    elsif p_action = 'RESTORE' then
      update public.community_comments set is_hidden = false, hidden_by = null, hidden_reason = null
      where id = p_target_id and exists (select 1 from public.community_posts p where p.id = post_id and p.community_id = p_community);
    end if;
  elsif p_target_type = 'MEMBER' then
    if p_action = 'SUSPEND_MEMBER' then
      if char_length(v_reason) not between 3 and 500 then raise exception using errcode='22023', message='REASON_REQUIRED'; end if;
      update public.community_memberships
         set status = 'SUSPENDED'::public.membership_status, updated_at = now()
       where id = p_target_id and community_id = p_community and role::text <> 'OWNER';
      insert into public.community_reports (community_id, target_type, target_id, reporter_id, reason, details, status, reviewed_by, reviewed_at)
      values (p_community, 'MEMBER', p_target_id, v_uid, 'OTHER', v_reason, 'RESOLVED', v_uid, now())
      on conflict do nothing;
    elsif p_action = 'RESTORE_MEMBER' then
      update public.community_memberships
         set status = 'APPROVED'::public.membership_status, updated_at = now()
       where id = p_target_id and community_id = p_community;
    end if;
  end if;

  perform public.write_audit_event(
    v_uid, 'COMMUNITY_CONTENT_' || p_action, 'COMMUNITY', p_community::text,
    jsonb_build_object('targetType', p_target_type, 'targetId', p_target_id, 'reason', nullif(v_reason, ''))
  );
  return jsonb_build_object('communityId', p_community, 'targetType', p_target_type, 'targetId', p_target_id, 'action', p_action);
end;
$$;

create or replace function public.community_dashboard(p_community uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_manager boolean := false;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  v_is_manager := public.can_moderate_community(p_community);
  select jsonb_build_object(
    'communityId', c.id,
    'name', c.name,
    'memberCount', c.member_count,
    'pendingRequests', (select count(*) from public.community_memberships m where m.community_id = c.id and m.status = 'PENDING'),
    'postCount', (select count(*) from public.community_posts p where p.community_id = c.id and p.deleted_at is null),
    'announcementCount', (select count(*) from public.community_announcements a where a.community_id = c.id and a.deleted_at is null and a.is_hidden = false),
    'openReports', (select count(*) from public.community_reports r where r.community_id = c.id and r.status = 'PENDING'),
    'upcomingEvents', (select count(*) from public.events e where e.community_id = c.id and e.status = 'PUBLISHED' and e.start_at >= now()),
    'isManager', v_is_manager
  )
  into v_result
  from public.communities c
  where c.id = p_community and (c.visibility::text <> 'HIDDEN' or public.is_community_member(c.id) or c.created_by = v_uid);
  if v_result is null then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------- group messaging schema

alter table public.conversations
  alter column pair_low drop not null,
  alter column pair_high drop not null;

alter table public.conversations
  drop constraint if exists conversations_pair_order,
  drop constraint if exists conversations_creator_is_member;

alter table public.conversations
  add column if not exists name text,
  add column if not exists description text,
  add column if not exists image_path text,
  add column if not exists group_owner_id uuid references auth.users (id) on delete set null;

alter table public.conversations
  add constraint conversations_group_shape check (
    conversation_type = 'DIRECT'
    or (pair_low is null and pair_high is null and name is not null and group_owner_id is not null)
  );

drop index if exists conversations_pair_key;
create unique index if not exists conversations_direct_pair_key
  on public.conversations (pair_low, pair_high)
  where conversation_type = 'DIRECT';

alter table public.conversation_members
  add column if not exists is_group_admin boolean not null default false,
  add column if not exists is_muted boolean not null default false,
  add column if not exists is_pinned boolean not null default false;

alter table public.message_attachments
  drop constraint if exists message_attachments_mime_check;
alter table public.message_attachments
  add constraint message_attachments_mime_check check (
    mime_type in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf', 'text/plain', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  );

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null default 'LIKE' check (reaction in ('LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY', 'THUMBS_UP')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, reaction)
);

create index if not exists message_reactions_message_idx on public.message_reactions (message_id);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);

alter table public.message_reactions enable row level security;

revoke all on public.message_reactions from anon, authenticated;
grant select, insert, delete on public.message_reactions to authenticated;

drop policy if exists "message reactions: participants read" on public.message_reactions;
create policy "message reactions: participants read" on public.message_reactions
  for select to authenticated using (
    exists (
      select 1 from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_id and cm.user_id = auth.uid()
    )
  );
drop policy if exists "message reactions: participant insert" on public.message_reactions;
create policy "message reactions: participant insert" on public.message_reactions
  for insert to authenticated with check (
    user_id = auth.uid() and exists (
      select 1 from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_id and cm.user_id = auth.uid()
    )
  );
drop policy if exists "message reactions: own delete" on public.message_reactions;
create policy "message reactions: own delete" on public.message_reactions
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- messaging RPCs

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
      select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null
    )
    and not public.is_messaging_restricted(p_user)
    and exists (
      select 1
      from public.conversations c
      join public.conversation_members own_member
        on own_member.conversation_id = c.id and own_member.user_id = p_user
      where c.id = p_conversation
        and c.status = 'ACTIVE'
        and (
          c.conversation_type = 'GROUP'
          or (
            not public.hidden_pair(
              p_user,
              (select case when c.pair_low = p_user then c.pair_high else c.pair_low end)
            )
            and not public.is_account_suspended(
              (select case when c.pair_low = p_user then c.pair_high else c.pair_low end)
            )
            and exists (
              select 1
              from public.conversation_members peer
              where peer.conversation_id = c.id and peer.user_id <> p_user
                and (
                  coalesce((select ps.who_can_message from public.messaging_privacy_settings ps where ps.user_id = peer.user_id), 'ALL_ELIGIBLE') = 'ALL_ELIGIBLE'
                  or (
                    coalesce((select ps.who_can_message from public.messaging_privacy_settings ps where ps.user_id = peer.user_id), 'ALL_ELIGIBLE') = 'VERIFIED_ONLY'
                    and public.is_verified_member(p_user)
                  )
                  or (
                    coalesce((select ps.who_can_message from public.messaging_privacy_settings ps where ps.user_id = peer.user_id), 'ALL_ELIGIBLE') = 'CONNECTIONS_ONLY'
                    and exists (
                      select 1 from public.connection_requests r
                      where r.status = 'ACCEPTED'
                        and r.pair_low = least(p_user, peer.user_id)
                        and r.pair_high = greatest(p_user, peer.user_id)
                    )
                  )
                )
            )
          )
        )
    );
$$;

create or replace function public.create_group_conversation(
  p_name text,
  p_participant_ids uuid[],
  p_description text default null,
  p_image_path text default null
)
returns public.conversations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_conversation public.conversations;
  v_participant uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if char_length(v_name) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'INVALID_GROUP_NAME';
  end if;
  if p_participant_ids is null or cardinality(p_participant_ids) < 1 or cardinality(p_participant_ids) > 50 then
    raise exception using errcode = '22023', message = 'INVALID_PARTICIPANTS';
  end if;
  if p_image_path is not null and p_image_path !~ ('^' || v_uid::text || '/[A-Za-z0-9._-]+$') then
    raise exception using errcode = '22023', message = 'INVALID_IMAGE_PATH';
  end if;

  insert into public.conversations (conversation_type, name, description, image_path, created_by, group_owner_id)
  values ('GROUP', v_name, nullif(btrim(coalesce(p_description, '')), ''), p_image_path, v_uid, v_uid)
  returning * into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, is_group_admin)
  values (v_conversation.id, v_uid, true);

  foreach v_participant in array p_participant_ids loop
    if v_participant <> v_uid
       and not public.hidden_pair(v_uid, v_participant)
       and not public.is_account_suspended(v_participant)
       and not public.is_messaging_restricted(v_participant) then
      insert into public.conversation_members (conversation_id, user_id)
      values (v_conversation.id, v_participant)
      on conflict do nothing;
    end if;
  end loop;

  if (select count(*) from public.conversation_members where conversation_id = v_conversation.id) < 2 then
    raise exception using errcode = '22023', message = 'INVALID_PARTICIPANTS';
  end if;
  return v_conversation;
end;
$$;

create or replace function public.update_group_conversation(
  p_conversation uuid,
  p_name text default null,
  p_description text default null,
  p_image_path text default null
)
returns public.conversations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.conversations;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.conversations c where c.id = p_conversation and c.conversation_type = 'GROUP';
  if not found then
    raise exception using errcode = 'P0002', message = 'CONVERSATION_NOT_FOUND';
  end if;
  if v_row.group_owner_id <> v_uid and not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_uid and cm.is_group_admin
  ) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  update public.conversations c
     set name = coalesce(nullif(btrim(p_name), ''), c.name),
         description = case when p_description is null then c.description else nullif(btrim(p_description), '') end,
         image_path = coalesce(p_image_path, c.image_path),
         updated_at = now()
   where c.id = p_conversation
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.add_group_participant(p_conversation uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.conversation_type = 'GROUP') then
    raise exception using errcode = 'P0002', message = 'CONVERSATION_NOT_FOUND';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_uid and cm.is_group_admin
  ) and not exists (
    select 1 from public.conversations c where c.id = p_conversation and c.group_owner_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user = v_uid or public.hidden_pair(v_uid, p_user) or public.is_account_suspended(p_user) or public.is_messaging_restricted(p_user) then
    raise exception using errcode = 'P0001', message = 'INVALID_PARTICIPANT';
  end if;
  insert into public.conversation_members (conversation_id, user_id)
  values (p_conversation, p_user)
  on conflict do nothing;
end;
$$;

create or replace function public.remove_group_participant(p_conversation uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select group_owner_id into v_owner from public.conversations c where c.id = p_conversation and c.conversation_type = 'GROUP';
  if v_owner is null then
    raise exception using errcode = 'P0002', message = 'CONVERSATION_NOT_FOUND';
  end if;
  if p_user = v_owner then
    raise exception using errcode = 'P0001', message = 'CANNOT_REMOVE_OWNER';
  end if;
  if v_uid <> p_user and v_uid <> v_owner and not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_uid and cm.is_group_admin
  ) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  delete from public.conversation_members
  where conversation_id = p_conversation and user_id = p_user and user_id <> v_owner;
end;
$$;

create or replace function public.leave_group_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select group_owner_id into v_owner from public.conversations c where c.id = p_conversation and c.conversation_type = 'GROUP';
  if v_owner is null then
    raise exception using errcode = 'P0002', message = 'CONVERSATION_NOT_FOUND';
  end if;
  if v_uid = v_owner then
    raise exception using errcode = 'P0001', message = 'OWNER_CANNOT_LEAVE';
  end if;
  delete from public.conversation_members
  where conversation_id = p_conversation and user_id = v_uid;
end;
$$;

create or replace function public.set_group_admin(p_conversation uuid, p_user uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select group_owner_id into v_owner from public.conversations c where c.id = p_conversation and c.conversation_type = 'GROUP';
  if v_owner is null or v_owner <> v_uid then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user = v_owner then
    raise exception using errcode = 'P0001', message = 'OWNER_IS_ADMIN';
  end if;
  update public.conversation_members
     set is_group_admin = p_admin
   where conversation_id = p_conversation and user_id = p_user;
end;
$$;

create or replace function public.set_conversation_preferences(
  p_conversation uuid,
  p_archived boolean default null,
  p_muted boolean default null,
  p_pinned boolean default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;
  update public.conversation_members cm
     set is_archived = coalesce(p_archived, cm.is_archived),
         is_muted = coalesce(p_muted, cm.is_muted),
         is_pinned = coalesce(p_pinned, cm.is_pinned)
   where cm.conversation_id = p_conversation and cm.user_id = v_uid;
end;
$$;

create or replace function public.react_to_message(p_message uuid, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_reaction not in ('LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY', 'THUMBS_UP') then
    raise exception using errcode = '22023', message = 'INVALID_REACTION';
  end if;
  select m.conversation_id into v_conversation from public.messages m where m.id = p_message;
  if v_conversation is null then
    raise exception using errcode = 'P0002', message = 'MESSAGE_NOT_FOUND';
  end if;
  if not exists (select 1 from public.conversation_members cm where cm.conversation_id = v_conversation and cm.user_id = v_uid) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;
  select r.id into v_existing
  from public.message_reactions r
  where r.message_id = p_message and r.user_id = v_uid and r.reaction = p_reaction;
  if found then
    delete from public.message_reactions where id = v_existing;
    return jsonb_build_object('active', false, 'reaction', p_reaction);
  end if;
  insert into public.message_reactions (message_id, user_id, reaction) values (p_message, v_uid, p_reaction);
  return jsonb_build_object('active', true, 'reaction', p_reaction);
end;
$$;

create or replace function public.list_conversation_participants(p_conversation uuid)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_path text,
  is_group_admin boolean,
  joined_at timestamptz,
  is_online boolean,
  last_seen_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.conversation_members cm where cm.conversation_id = p_conversation and cm.user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;
  return query
    select p.user_id, coalesce(p.full_name, p.username, 'Diaspora member')::text,
      p.username, p.avatar_path, cm.is_group_admin, cm.joined_at,
      coalesce(p.last_seen_at is not null and p.last_seen_at > now() - interval '5 minutes', false) as is_online,
      p.last_seen_at
    from public.conversation_members cm
    join public.profiles p on p.user_id = cm.user_id
    where cm.conversation_id = p_conversation
    order by cm.is_group_admin desc, p.full_name nulls last;
end;
$$;

create or replace function public.list_conversations_v2(
  p_limit integer default 30,
  p_offset integer default 0,
  p_filter text default 'ALL',
  p_search text default null
)
returns table (
  conversation_id uuid,
  conversation_type text,
  status text,
  group_name text,
  group_image_path text,
  group_owner_id uuid,
  other_user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count bigint,
  is_archived boolean,
  is_muted boolean,
  is_pinned boolean,
  can_send boolean,
  can_attach boolean,
  created_at timestamptz,
  other_is_verified boolean,
  is_online boolean,
  last_seen_at timestamptz,
  participant_count bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  return query
    with member_rows as (
      select c.id as conversation_id,
             c.conversation_type::text as conversation_type,
             c.status::text as status,
             c.name as group_name,
             c.image_path as group_image_path,
             c.group_owner_id,
             case when c.conversation_type = 'DIRECT'
               then case when c.pair_low = v_uid then c.pair_high else c.pair_low end
             end as other_user_id,
             c.last_message_at,
             (select m.content from public.messages m where m.conversation_id = c.id and m.deleted_at is null order by m.created_at desc, m.id desc limit 1) as last_message_preview,
             (select count(*) from public.messages m
               join public.conversation_members cm on cm.conversation_id = m.conversation_id
               where cm.user_id = v_uid and m.conversation_id = c.id and m.sender_id <> v_uid
                 and m.deleted_at is null and (cm.last_read_at is null or m.created_at > cm.last_read_at)
             )::bigint as unread_count,
             cm.is_archived,
             cm.is_muted,
             cm.is_pinned,
             public.conversation_can_send(c.id, v_uid) as can_send,
             public.messaging_attachments_enabled(c.id, case when c.conversation_type='DIRECT' then case when c.pair_low=v_uid then c.pair_high else c.pair_low end else null end) as can_attach,
             c.created_at,
             cm.joined_at,
             (select count(*) from public.conversation_members x where x.conversation_id = c.id)::bigint as participant_count
      from public.conversations c
      join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = v_uid
      where c.status = 'ACTIVE'
        and (
          p_filter = 'ALL'
          or (p_filter = 'UNREAD' and exists (
            select 1 from public.messages m
            join public.conversation_members cm2 on cm2.conversation_id = m.conversation_id
            where cm2.user_id = v_uid and m.conversation_id = c.id and m.sender_id <> v_uid
              and m.deleted_at is null and (cm2.last_read_at is null or m.created_at > cm2.last_read_at)
          ))
          or (p_filter = 'GROUPS' and c.conversation_type = 'GROUP')
          or (p_filter = 'ARCHIVED' and cm.is_archived)
        )
        and (cm.is_archived = (p_filter = 'ARCHIVED') or p_filter <> 'ARCHIVED')
        and (
          p_search is null
          or c.name ilike '%' || p_search || '%'
          or exists (
            select 1 from public.profiles p
            where p.user_id = case when c.conversation_type='DIRECT' then case when c.pair_low=v_uid then c.pair_high else c.pair_low end end
              and (p.full_name ilike '%' || p_search || '%' or p.username ilike '%' || p_search || '%')
          )
          or exists (select 1 from public.messages m where m.conversation_id=c.id and m.content ilike '%' || p_search || '%')
        )
    )
    select mr.conversation_id, mr.conversation_type, mr.status, mr.group_name, mr.group_image_path, mr.group_owner_id,
      mr.other_user_id,
      p.full_name, p.username, p.avatar_path, p.country_of_residence as country, p.city_of_residence as city, p.occupation,
      mr.last_message_at, mr.last_message_preview, mr.unread_count, mr.is_archived, mr.is_muted, mr.is_pinned, mr.can_send, mr.can_attach,
      mr.created_at,
      coalesce(ur.is_active and (ur.expires_at is null or ur.expires_at > now()), false) as other_is_verified,
      coalesce(p.last_seen_at is not null and p.last_seen_at > now() - interval '5 minutes', false) as is_online,
      p.last_seen_at, mr.participant_count
    from member_rows mr
    left join public.profiles p on p.user_id = mr.other_user_id
    left join public.user_roles ur on ur.user_id = mr.other_user_id and ur.is_active and ur.role_id in (select id from public.roles where slug='verified_member')
    order by mr.is_pinned desc, mr.last_message_at desc nulls last, mr.created_at desc
    limit greatest(1, least(coalesce(p_limit,30),100))
    offset greatest(0, coalesce(p_offset,0));
end;
$$;

create or replace function public.get_conversation_v2(p_conversation uuid)
returns table (
  conversation_id uuid,
  conversation_type text,
  status text,
  group_name text,
  group_image_path text,
  group_owner_id uuid,
  other_user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count bigint,
  is_archived boolean,
  is_muted boolean,
  is_pinned boolean,
  can_send boolean,
  can_attach boolean,
  created_at timestamptz,
  other_is_verified boolean,
  is_online boolean,
  last_seen_at timestamptz,
  participant_count bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select * from public.list_conversations_v2(1,0,'ALL',null)
  where conversation_id = p_conversation;
$$;

create or replace function public.search_messages(p_query text, p_conversation uuid default null, p_limit integer default 30)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  content text,
  created_at timestamptz,
  message_type text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_term text := btrim(coalesce(p_query, ''));
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if char_length(v_term) < 2 then
    return;
  end if;
  return query
    select m.id, m.conversation_id, m.sender_id, m.content, m.created_at, m.message_type::text
    from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = v_uid
    join public.conversations c on c.id = m.conversation_id
    where m.deleted_at is null
      and (p_conversation is null or m.conversation_id = p_conversation)
      and m.content ilike '%' || v_term || '%'
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit,30),1),50);
end;
$$;

-- Fix attachment RPC for groups and xlsx.
create or replace function public.send_message_attachment(
  p_conversation uuid,
  p_storage_path text,
  p_original_filename text,
  p_mime_type text,
  p_file_size bigint,
  p_caption text default null,
  p_reply_to uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
  v_message_type public.message_type;
  v_filename text := btrim(coalesce(p_original_filename, ''));
  v_is_group boolean;
  v_peer uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if not public.conversation_can_send(p_conversation, v_uid) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  select c.conversation_type = 'GROUP' into v_is_group from public.conversations c where c.id = p_conversation;
  if not v_is_group then
    select case when c.pair_low = v_uid then c.pair_high else c.pair_low end into v_peer
    from public.conversations c where c.id = p_conversation;
    if v_peer is null or not public.messaging_attachments_enabled(p_conversation, v_peer) then
      raise exception using errcode = 'P0001', message = 'ATTACHMENTS_NOT_ALLOWED';
    end if;
  end if;
  if p_storage_path is null
     or p_storage_path !~ ('^' || p_conversation::text || '/' || v_uid::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     or v_filename = ''
     or char_length(v_filename) > 255
     or p_file_size < 1
     or p_file_size > 10485760
     or p_mime_type not in (
       'image/jpeg', 'image/png', 'image/webp', 'image/gif',
       'application/pdf', 'text/plain', 'application/msword',
       'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
       'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
     ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;
  if p_caption is not null and char_length(btrim(p_caption)) > 500 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;
  if p_reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = p_reply_to and m.conversation_id = p_conversation
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_REPLY_TARGET';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'message-attachments'
      and o.name = p_storage_path
      and coalesce(o.owner::text, o.owner_id) = v_uid::text
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;

  v_message_type := case when p_mime_type like 'image/%' then 'IMAGE'::public.message_type else 'FILE'::public.message_type end;
  insert into public.messages (
    conversation_id, sender_id, content, message_type, reply_to_message_id
  ) values (
    p_conversation, v_uid, btrim(coalesce(p_caption, '')), v_message_type, p_reply_to
  ) returning * into v_message;

  insert into public.message_attachments (
    message_id, uploaded_by, storage_path, original_filename, mime_type, file_size
  ) values (
    v_message.id, v_uid, p_storage_path, v_filename, p_mime_type, p_file_size
  );

  update public.conversations c
  set last_message_at = v_message.created_at, updated_at = v_message.created_at
  where c.id = p_conversation;
  return v_message;
end;
$$;

-- ---------------------------------------------------------------- storage + realtime updates

-- Attachment upload policy: any conversation member may upload.
drop policy if exists "message attachments: members can upload" on storage.objects;
create policy "message attachments: members can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and storage.objects.name ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and split_part(storage.objects.name, '/', 2) = (select auth.uid())::text
    and exists (
      select 1
      from public.conversations c
      join public.conversation_members own_member
        on own_member.conversation_id = c.id
       and own_member.user_id = (select auth.uid())
      where c.id::text = split_part(storage.objects.name, '/', 1)
        and c.status = 'ACTIVE'
        and public.conversation_can_send(c.id, (select auth.uid()))
    )
  );

-- Realtime policies based on participation rather than direct pairs.
drop policy if exists "messaging realtime: members can receive" on realtime.messages;
drop policy if exists "messaging realtime: members can publish" on realtime.messages;

create policy "messaging realtime: members can receive"
  on realtime.messages for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = ('messaging-inbox:' || (select auth.uid())::text)
      or exists (
        select 1 from public.conversations c
        join public.conversation_members cm on cm.conversation_id = c.id
        where ('messaging:' || c.id::text) = (select realtime.topic())
          and c.status = 'ACTIVE'
          and cm.user_id = (select auth.uid())
      )
    )
  );

create policy "messaging realtime: members can publish"
  on realtime.messages for insert to authenticated
  with check (
    exists (
      select 1 from public.conversations c
      join public.conversation_members cm on cm.conversation_id = c.id
      where ('messaging:' || c.id::text) = (select realtime.topic())
        and c.status = 'ACTIVE'
        and cm.user_id = (select auth.uid())
        and (
          (
            extension = 'broadcast'
            and public.conversation_can_send(c.id, (select auth.uid()))
          )
          or (
            extension = 'presence'
            and exists (select 1 from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null)
            and coalesce((select ps.show_online_status from public.messaging_privacy_settings ps where ps.user_id = (select auth.uid())), true)
          )
        )
    )
  );

-- Community storage and images are handled by the existing community buckets.

-- Grants
revoke all on function public.create_community_post(uuid, text, text, text, uuid[]) from public, anon;
revoke all on function public.create_community_comment(uuid, text, uuid, uuid[]) from public, anon;
revoke all on function public.toggle_community_reaction(text, uuid, text) from public, anon;
revoke all on function public.create_community_announcement(uuid, text, text, text, timestamptz) from public, anon;
revoke all on function public.create_community_poll(uuid, text, text[], boolean, boolean, timestamptz) from public, anon;
revoke all on function public.vote_community_poll(uuid, uuid[]) from public, anon;
revoke all on function public.report_community_content(uuid, text, uuid, text, text) from public, anon;
revoke all on function public.moderate_community_content(uuid, text, uuid, text, text) from public, anon;
revoke all on function public.community_dashboard(uuid) from public, anon;
revoke all on function public.create_group_conversation(text, uuid[], text, text) from public, anon;
revoke all on function public.update_group_conversation(uuid, text, text, text) from public, anon;
revoke all on function public.add_group_participant(uuid, uuid) from public, anon;
revoke all on function public.remove_group_participant(uuid, uuid) from public, anon;
revoke all on function public.leave_group_conversation(uuid) from public, anon;
revoke all on function public.set_group_admin(uuid, uuid, boolean) from public, anon;
revoke all on function public.set_conversation_preferences(uuid, boolean, boolean, boolean) from public, anon;
revoke all on function public.react_to_message(uuid, text) from public, anon;
revoke all on function public.list_conversation_participants(uuid) from public, anon;
revoke all on function public.list_conversations_v2(integer, integer, text, text) from public, anon;
revoke all on function public.get_conversation_v2(uuid) from public, anon;
revoke all on function public.search_messages(text, uuid, integer) from public, anon;

grant execute on function public.create_community_post(uuid, text, text, text, uuid[]) to authenticated;
grant execute on function public.create_community_comment(uuid, text, uuid, uuid[]) to authenticated;
grant execute on function public.toggle_community_reaction(text, uuid, text) to authenticated;
grant execute on function public.create_community_announcement(uuid, text, text, text, timestamptz) to authenticated;
grant execute on function public.create_community_poll(uuid, text, text[], boolean, boolean, timestamptz) to authenticated;
grant execute on function public.vote_community_poll(uuid, uuid[]) to authenticated;
grant execute on function public.report_community_content(uuid, text, uuid, text, text) to authenticated;
grant execute on function public.moderate_community_content(uuid, text, uuid, text, text) to authenticated;
grant execute on function public.community_dashboard(uuid) to authenticated;
grant execute on function public.create_group_conversation(text, uuid[], text, text) to authenticated;
grant execute on function public.update_group_conversation(uuid, text, text, text) to authenticated;
grant execute on function public.add_group_participant(uuid, uuid) to authenticated;
grant execute on function public.remove_group_participant(uuid, uuid) to authenticated;
grant execute on function public.leave_group_conversation(uuid) to authenticated;
grant execute on function public.set_group_admin(uuid, uuid, boolean) to authenticated;
grant execute on function public.set_conversation_preferences(uuid, boolean, boolean, boolean) to authenticated;
grant execute on function public.react_to_message(uuid, text) to authenticated;
grant execute on function public.list_conversation_participants(uuid) to authenticated;
grant execute on function public.list_conversations_v2(integer, integer, text, text) to authenticated;
grant execute on function public.get_conversation_v2(uuid) to authenticated;
grant execute on function public.search_messages(text, uuid, integer) to authenticated;

commit;

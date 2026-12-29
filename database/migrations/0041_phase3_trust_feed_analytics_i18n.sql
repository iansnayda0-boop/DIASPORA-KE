-- 0041: Phase 3 trust centre, social feed, analytics support and i18n preferences.
-- Additive migration only. No existing data is reset.

begin;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'verification_type') then
    create type public.verification_type as enum ('EMAIL', 'PHONE', 'IDENTITY', 'BUSINESS');
  end if;
  if not exists (select 1 from pg_type where typname = 'verification_status') then
    create type public.verification_status as enum ('NOT_SUBMITTED', 'PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED');
  end if;
  if not exists (select 1 from pg_type where typname = 'post_visibility') then
    create type public.post_visibility as enum ('PUBLIC', 'MEMBERS', 'CONNECTIONS', 'COMMUNITY');
  end if;
end
$$;

create table if not exists public.user_privacy_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  profile_visibility text not null default 'PUBLIC' check (profile_visibility in ('PUBLIC', 'MEMBERS', 'PRIVATE')),
  discovery_visibility text not null default 'PUBLIC' check (discovery_visibility in ('PUBLIC', 'MEMBERS', 'PRIVATE')),
  location_visibility text not null default 'CITY' check (location_visibility in ('CITY', 'COUNTRY', 'HIDDEN')),
  messaging_permission text not null default 'CONNECTIONS' check (messaging_permission in ('ALL', 'VERIFIED', 'CONNECTIONS', 'NONE')),
  connection_permission text not null default 'ALL' check (connection_permission in ('ALL', 'VERIFIED', 'NONE')),
  show_online_status boolean not null default true,
  show_last_seen boolean not null default true,
  read_receipts boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_language_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language_code text not null default 'en' check (language_code in ('en', 'sw', 'fr', 'de', 'es')),
  updated_at timestamptz not null default now()
);

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  verification_type public.verification_type not null,
  status public.verification_status not null default 'PENDING',
  details text not null default '',
  document_path text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewer_id uuid references auth.users (id) on delete set null,
  rejection_reason text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint verification_requests_details_length check (char_length(details) <= 2000),
  constraint verification_requests_rejection_length check (rejection_reason is null or char_length(rejection_reason) <= 500)
);

create index if not exists verification_requests_user_idx on public.verification_requests (user_id, submitted_at desc);
create index if not exists verification_requests_status_idx on public.verification_requests (status, submitted_at desc);

create table if not exists public.verification_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.verification_requests (id) on delete cascade,
  storage_path text not null,
  document_type text not null check (document_type in ('PASSPORT', 'NATIONAL_ID', 'BUSINESS_CERTIFICATE', 'OTHER')),
  created_at timestamptz not null default now(),
  constraint verification_documents_path_shape check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(pdf|jpg|jpeg|png)$')
);

create index if not exists verification_documents_request_idx on public.verification_documents (request_id);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  community_id uuid references public.communities (id) on delete set null,
  content text not null,
  visibility public.post_visibility not null default 'PUBLIC',
  is_edited boolean not null default false,
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint posts_content_length check (char_length(btrim(content)) between 1 and 4000),
  constraint posts_hidden_shape check ((is_hidden = false and hidden_by is null) or (is_hidden = true and hidden_by is not null))
);

create index if not exists posts_author_idx on public.posts (author_id, created_at desc);
create index if not exists posts_community_idx on public.posts (community_id, created_at desc);
create index if not exists posts_visibility_idx on public.posts (visibility, created_at desc);

create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  storage_path text not null,
  media_type text not null check (media_type in ('IMAGE', 'VIDEO')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists post_media_post_idx on public.post_media (post_id, sort_order);

create table if not exists public.post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null default 'LIKE' check (reaction in ('LIKE', 'LOVE', 'CELEBRATE', 'INSIGHTFUL')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, reaction)
);

create index if not exists post_reactions_post_idx on public.post_reactions (post_id);
create index if not exists post_reactions_user_idx on public.post_reactions (user_id);

create table if not exists public.post_saves (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  parent_comment_id uuid references public.post_comments (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users (id) on delete set null,
  hidden_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint post_comments_content_length check (char_length(btrim(content)) between 1 and 2000),
  constraint post_comments_hidden_shape check ((is_hidden = false and hidden_by is null) or (is_hidden = true and hidden_by is not null))
);

create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at);
create index if not exists post_comments_parent_idx on public.post_comments (parent_comment_id);

create table if not exists public.post_comment_reactions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null default 'LIKE' check (reaction in ('LIKE', 'LOVE', 'CELEBRATE', 'INSIGHTFUL')),
  created_at timestamptz not null default now(),
  unique (comment_id, user_id, reaction)
);

create table if not exists public.hashtags (
  slug text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.post_hashtags (
  post_id uuid not null references public.posts (id) on delete cascade,
  hashtag_slug text not null references public.hashtags (slug) on delete cascade,
  primary key (post_id, hashtag_slug)
);

create table if not exists public.post_mentions (
  post_id uuid not null references public.posts (id) on delete cascade,
  mentioned_user_id uuid not null references auth.users (id) on delete cascade,
  primary key (post_id, mentioned_user_id)
);

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  question text not null,
  allow_multiple boolean not null default false,
  closes_at timestamptz,
  created_at timestamptz not null default now(),
  constraint polls_question_length check (char_length(btrim(question)) between 3 and 300)
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  label text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint poll_options_label_length check (char_length(btrim(label)) between 1 and 120)
);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  voter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, voter_id, option_id)
);

-- triggers
drop trigger if exists user_privacy_settings_touch_updated_at on public.user_privacy_settings;
create trigger user_privacy_settings_touch_updated_at before update on public.user_privacy_settings
  for each row execute function public.touch_updated_at();
drop trigger if exists verification_requests_touch_updated_at on public.verification_requests;
create trigger verification_requests_touch_updated_at before update on public.verification_requests
  for each row execute function public.touch_updated_at();
drop trigger if exists posts_touch_updated_at on public.posts;
create trigger posts_touch_updated_at before update on public.posts
  for each row execute function public.touch_updated_at();
drop trigger if exists post_comments_touch_updated_at on public.post_comments;
create trigger post_comments_touch_updated_at before update on public.post_comments
  for each row execute function public.touch_updated_at();

-- RLS
alter table public.user_privacy_settings enable row level security;
alter table public.user_language_preferences enable row level security;
alter table public.verification_requests enable row level security;
alter table public.verification_documents enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.post_reactions enable row level security;
alter table public.post_saves enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_comment_reactions enable row level security;
alter table public.hashtags enable row level security;
alter table public.post_hashtags enable row level security;
alter table public.post_mentions enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

revoke all on public.user_privacy_settings from anon, authenticated;
revoke all on public.user_language_preferences from anon, authenticated;
revoke all on public.verification_requests from anon, authenticated;
revoke all on public.verification_documents from anon, authenticated;
revoke all on public.posts from anon, authenticated;
revoke all on public.post_media from anon, authenticated;
revoke all on public.post_reactions from anon, authenticated;
revoke all on public.post_saves from anon, authenticated;
revoke all on public.post_comments from anon, authenticated;
revoke all on public.post_comment_reactions from anon, authenticated;
revoke all on public.hashtags from anon, authenticated;
revoke all on public.post_hashtags from anon, authenticated;
revoke all on public.post_mentions from anon, authenticated;
revoke all on public.polls from anon, authenticated;
revoke all on public.poll_options from anon, authenticated;
revoke all on public.poll_votes from anon, authenticated;

grant select, insert, update on public.user_privacy_settings to authenticated;
grant select, insert, update on public.user_language_preferences to authenticated;
grant select, insert on public.verification_requests to authenticated;
grant select, insert on public.verification_documents to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.post_media to authenticated;
grant select, insert, delete on public.post_reactions to authenticated;
grant select, insert, delete on public.post_saves to authenticated;
grant select, insert, update, delete on public.post_comments to authenticated;
grant select, insert, delete on public.post_comment_reactions to authenticated;
grant select on public.hashtags to authenticated;
grant select, insert on public.post_hashtags to authenticated;
grant select on public.post_mentions to authenticated;
grant select, insert on public.polls to authenticated;
grant select, insert on public.poll_options to authenticated;
grant select, insert, delete on public.poll_votes to authenticated;

-- privacy settings
drop policy if exists "privacy settings: own" on public.user_privacy_settings;
create policy "privacy settings: own" on public.user_privacy_settings
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- language preferences
drop policy if exists "language preferences: own" on public.user_language_preferences;
create policy "language preferences: own" on public.user_language_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- verification requests
drop policy if exists "verification requests: own or reviewer" on public.verification_requests;
create policy "verification requests: own or reviewer" on public.verification_requests
  for select to authenticated
  using (user_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'users.verify'));
drop policy if exists "verification requests: own insert" on public.verification_requests;
create policy "verification requests: own insert" on public.verification_requests
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "verification requests: reviewer update" on public.verification_requests;
create policy "verification requests: reviewer update" on public.verification_requests
  for update to authenticated
  using (public.rbac_has_permission(auth.uid(), 'users.verify'))
  with check (public.rbac_has_permission(auth.uid(), 'users.verify'));

drop policy if exists "verification documents: own or reviewer" on public.verification_documents;
create policy "verification documents: own or reviewer" on public.verification_documents
  for select to authenticated
  using (
    exists (
      select 1 from public.verification_requests r
      where r.id = request_id
        and (r.user_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'users.verify'))
    )
  );
drop policy if exists "verification documents: own insert" on public.verification_documents;
create policy "verification documents: own insert" on public.verification_documents
  for insert to authenticated
  with check (
    exists (select 1 from public.verification_requests r where r.id = request_id and r.user_id = auth.uid())
  );

-- posts
drop policy if exists "posts: visible" on public.posts;
create policy "posts: visible" on public.posts
  for select to authenticated
  using (
    deleted_at is null
    and is_hidden = false
    and (
      author_id = auth.uid()
      or visibility = 'PUBLIC'
      or (visibility = 'MEMBERS')
      or (visibility = 'CONNECTIONS' and exists (
        select 1 from public.connection_requests cr
        where cr.status = 'ACCEPTED'
          and cr.pair_low = least(auth.uid(), author_id)
          and cr.pair_high = greatest(auth.uid(), author_id)
      ))
      or (visibility = 'COMMUNITY' and community_id is not null and public.is_community_member(community_id))
    )
  );
drop policy if exists "posts: own insert" on public.posts;
create policy "posts: own insert" on public.posts
  for insert to authenticated with check (author_id = auth.uid());
drop policy if exists "posts: own or moderator update" on public.posts;
create policy "posts: own or moderator update" on public.posts
  for update to authenticated
  using (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'))
  with check (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'));
drop policy if exists "posts: own or moderator delete" on public.posts;
create policy "posts: own or moderator delete" on public.posts
  for delete to authenticated
  using (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'));

-- post media
drop policy if exists "post media: visible" on public.post_media;
create policy "post media: visible" on public.post_media
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_media.post_id
    )
  );
drop policy if exists "post media: owner insert" on public.post_media;
create policy "post media: owner insert" on public.post_media
  for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));
drop policy if exists "post media: owner delete" on public.post_media;
create policy "post media: owner delete" on public.post_media
  for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

-- reactions, saves, comments
drop policy if exists "post reactions: authenticated" on public.post_reactions;
create policy "post reactions: authenticated" on public.post_reactions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "post saves: own" on public.post_saves;
create policy "post saves: own" on public.post_saves
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "post comments: visible" on public.post_comments;
create policy "post comments: visible" on public.post_comments
  for select to authenticated
  using (
    deleted_at is null
    and is_hidden = false
    and exists (
      select 1 from public.posts p
      where p.id = post_comments.post_id
    )
  );
drop policy if exists "post comments: own insert" on public.post_comments;
create policy "post comments: own insert" on public.post_comments
  for insert to authenticated with check (author_id = auth.uid());
drop policy if exists "post comments: own or moderator update" on public.post_comments;
create policy "post comments: own or moderator update" on public.post_comments
  for update to authenticated
  using (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'))
  with check (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'));
drop policy if exists "post comments: own or moderator delete" on public.post_comments;
create policy "post comments: own or moderator delete" on public.post_comments
  for delete to authenticated
  using (author_id = auth.uid() or public.rbac_has_permission(auth.uid(), 'moderation.hide'));

drop policy if exists "post comment reactions: own" on public.post_comment_reactions;
create policy "post comment reactions: own" on public.post_comment_reactions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "hashtags: read" on public.hashtags;
create policy "hashtags: read" on public.hashtags
  for select to authenticated
  using (
    exists (
      select 1
      from public.post_hashtags ph
      where ph.hashtag_slug = hashtags.slug
    )
  );
drop policy if exists "post hashtags: read" on public.post_hashtags;
create policy "post hashtags: read" on public.post_hashtags
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_hashtags.post_id
    )
  );
drop policy if exists "post hashtags: author insert" on public.post_hashtags;
create policy "post hashtags: author insert" on public.post_hashtags
  for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));
drop policy if exists "post mentions: read" on public.post_mentions;
create policy "post mentions: read" on public.post_mentions
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_mentions.post_id
    )
  );
drop policy if exists "post mentions: author insert" on public.post_mentions;
create policy "post mentions: author insert" on public.post_mentions
  for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

drop policy if exists "polls: read" on public.polls;
create policy "polls: read" on public.polls
  for select to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = polls.post_id
    )
  );
drop policy if exists "polls: author insert" on public.polls;
create policy "polls: author insert" on public.polls
  for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));
drop policy if exists "poll options: read" on public.poll_options;
create policy "poll options: read" on public.poll_options
  for select to authenticated
  using (
    exists (
      select 1
      from public.polls pl
      join public.posts p on p.id = pl.post_id
      where pl.id = poll_options.poll_id
    )
  );
drop policy if exists "poll options: author insert" on public.poll_options;
create policy "poll options: author insert" on public.poll_options
  for insert to authenticated
  with check (exists (select 1 from public.polls pl join public.posts p on p.id = pl.post_id where pl.id = poll_id and p.author_id = auth.uid()));
drop policy if exists "poll votes: own" on public.poll_votes;
create policy "poll votes: own" on public.poll_votes
  for all to authenticated using (voter_id = auth.uid()) with check (voter_id = auth.uid());

-- storage bucket for post media
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 10485760, array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "post media: upload owner" on storage.objects;
create policy "post media: upload owner"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and split_part(name, '/', 1) = auth.uid()::text
  );
drop policy if exists "post media: read authenticated" on storage.objects;
create policy "post media: read authenticated"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'post-media'
    and exists (
      select 1
      from public.post_media pm
      where pm.storage_path = storage.objects.name
    )
  );
drop policy if exists "post media: delete owner" on storage.objects;
create policy "post media: delete owner"
  on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and split_part(name, '/', 1) = auth.uid()::text);

-- storage bucket for identity documents
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity-documents', 'identity-documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "identity documents: upload own" on storage.objects;
create policy "identity documents: upload own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'identity-documents'
    and split_part(name, '/', 1) = auth.uid()::text
  );
drop policy if exists "identity documents: read owner or reviewer" on storage.objects;
create policy "identity documents: read owner or reviewer"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'identity-documents'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or public.rbac_has_permission(auth.uid(), 'users.verify')
    )
  );
drop policy if exists "identity documents: delete own" on storage.objects;
create policy "identity documents: delete own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'identity-documents' and split_part(name, '/', 1) = auth.uid()::text);

commit;

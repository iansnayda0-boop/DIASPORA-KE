-- 0055: Status media reference and secure storage policy repair.
--
-- Corrective migration for 0050/0051. Run it after 0050 and 0051.
--
-- What it fixes:
--   * Adds an explicit permanent bucket reference to each status row. The
--     media_path column already stores the permanent object path; no signed
--     URL is ever stored in the database.
--   * Replaces the storage read policy with a SECURITY DEFINER helper so
--     creating signed URLs for authorized viewers does not depend on nested
--     RLS checks against public.statuses (which can fail or return no rows for
--     the storage API). Authorization still uses status_can_view().
--   * Re-asserts the private bucket settings, upload policy and orphan delete
--     policy from 0050 so a partially applied migration is repaired.
--   * Asks PostgREST to reload its schema cache after the change.
--
-- Security:
--   * The bucket stays private.
--   * A viewer can read an object only when a live, non-expired status row
--     points to that object and status_can_view(row) is true.
--   * An owner can read only objects under their own user id prefix.
--   * Only the owner can upload under their own prefix, and only when
--     can_publish_status() is true.
--   * Linked media cannot be overwritten or deleted directly by a client.
--     delete_own_status() and cleanup_expired_statuses() remove it.

-- ------------------------------------------- permanent media reference column
alter table public.statuses
  add column if not exists media_bucket text not null default 'diaspora-status-media';

update public.statuses
   set media_bucket = 'diaspora-status-media'
 where media_path is not null
   and media_bucket is distinct from 'diaspora-status-media';

-- --------------------------------------------------- storage visibility check
create or replace function public.status_media_can_read(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and p_name is not null
    and (
      -- Owners may read objects they uploaded under their own prefix, for
      -- example to verify an upload before the status row is published.
      split_part(p_name, '/', 1) = auth.uid()::text
      or exists (
        select 1
        from public.statuses s
        where s.media_path = p_name
          and s.media_bucket = 'diaspora-status-media'
          and public.status_can_view(s.id)
      )
    );
$$;

revoke all on function public.status_media_can_read(text) from public, anon;
grant execute on function public.status_media_can_read(text) to authenticated;

-- ----------------------------------------------------- private bucket config
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'diaspora-status-media',
  'diaspora-status-media',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- --------------------------------------------------------- storage policies
drop policy if exists "status media: authorized viewers can read" on storage.objects;
drop policy if exists "status media: owners can upload" on storage.objects;
drop policy if exists "status media: owners can delete orphans" on storage.objects;

create policy "status media: authorized viewers can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'diaspora-status-media'
    and public.status_media_can_read(storage.objects.name)
  );

create policy "status media: owners can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'diaspora-status-media'
    and storage.objects.name ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|jpeg|png|webp|mp4|webm|mov)$'
    and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
    and public.can_publish_status()
  );

-- No UPDATE policy: a pending or published media object cannot be replaced
-- from the client. Owners can delete only objects not yet linked to a status.
create policy "status media: owners can delete orphans"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'diaspora-status-media'
    and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
    and not exists (
      select 1 from public.statuses s where s.media_path = storage.objects.name
    )
  );

-- Function execution permissions for the status media endpoint.
revoke all on function public.status_can_view(uuid) from public, anon;
grant execute on function public.status_can_view(uuid) to authenticated;

-- Refresh the PostgREST schema cache after the status changes.
notify pgrst, 'reload schema';

-- Verification queries (run after applying):
--   select column_name, data_type, column_default
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'statuses'
--      and column_name in ('media_path', 'media_bucket', 'media_mime_type');
--   select id, public, file_size_limit, allowed_mime_types
--     from storage.buckets where id = 'diaspora-status-media';
--   select policyname, cmd
--     from pg_policies
--    where schemaname = 'storage' and tablename = 'objects'
--      and policyname like 'status media:%';
--   select public.status_media_can_read('00000000-0000-0000-0000-000000000000/x.jpg');

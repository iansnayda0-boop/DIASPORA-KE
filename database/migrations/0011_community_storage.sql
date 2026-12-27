-- 0011: Private storage buckets for community images.
--
-- Objects live under "<community-id>/<file>". The policies compare the first
-- folder with a community the caller may manage. The client cannot choose the
-- folder: the API stores the path and the database checks it.
--
-- Read access follows the community:
--   PUBLIC  -> any signed-in member may view the image.
--   PRIVATE -> members only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('community-avatars', 'community-avatars', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('community-covers', 'community-covers', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------ read

drop policy if exists "community images: read visible" on storage.objects;
create policy "community images: read visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('community-avatars', 'community-covers')
    and public.can_view_community_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- insert

drop policy if exists "community images: insert by managers" on storage.objects;
create policy "community images: insert by managers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('community-avatars', 'community-covers')
    and public.can_manage_community_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- update

drop policy if exists "community images: update by managers" on storage.objects;
create policy "community images: update by managers"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('community-avatars', 'community-covers')
    and public.can_manage_community_folder((storage.foldername(name))[1])
  )
  with check (
    bucket_id in ('community-avatars', 'community-covers')
    and public.can_manage_community_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- delete

drop policy if exists "community images: delete by managers" on storage.objects;
create policy "community images: delete by managers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('community-avatars', 'community-covers')
    and public.can_manage_community_folder((storage.foldername(name))[1])
  );

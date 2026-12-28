-- 0018: Private storage buckets for event images.
--
-- Objects live under "<event-id>/<file>". The first folder must be an event the
-- caller may manage for writes, and an event the caller may view for reads.
-- The API stores the path; the database checks the path shape on the row.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('event-posters', 'event-posters', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('event-covers', 'event-covers', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------ read

drop policy if exists "event images: read visible" on storage.objects;
create policy "event images: read visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_view_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- insert

drop policy if exists "event images: insert by managers" on storage.objects;
create policy "event images: insert by managers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- update

drop policy if exists "event images: update by managers" on storage.objects;
create policy "event images: update by managers"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  )
  with check (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- delete

drop policy if exists "event images: delete by managers" on storage.objects;
create policy "event images: delete by managers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );

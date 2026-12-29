-- 0043: Keep profile infrastructure available through PostgREST and ensure
-- the existing trigger/RLS/grants remain in a known usable state.

alter table public.profiles enable row level security;
alter table public.interests enable row level security;
alter table public.user_interests enable row level security;

grant select, insert, update on public.profiles to authenticated;
grant select on public.interests to anon, authenticated;
grant select, insert, delete on public.user_interests to authenticated;

notify pgrst, 'reload schema';

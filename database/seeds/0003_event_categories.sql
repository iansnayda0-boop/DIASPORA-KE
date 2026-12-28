-- 0003: Event category catalogue (Phase 5).
--
-- Ten approved categories. The events table references this list, so an
-- invented category is rejected by the database, not only by the API.
-- Safe to re-run.

insert into public.event_categories (slug, name, sort_order)
values
  ('networking', 'Networking', 1),
  ('cultural-celebrations', 'Cultural celebrations', 2),
  ('educational-workshops', 'Educational workshops', 3),
  ('business-entrepreneurship', 'Business and entrepreneurship', 4),
  ('technology', 'Technology', 5),
  ('sports-recreation', 'Sports and recreation', 6),
  ('social-gatherings', 'Social gatherings', 7),
  ('faith-fellowship', 'Faith and fellowship', 8),
  ('career-development', 'Career development', 9),
  ('other', 'Other', 10)
on conflict (slug) do update
  set name = excluded.name,
      sort_order = excluded.sort_order;

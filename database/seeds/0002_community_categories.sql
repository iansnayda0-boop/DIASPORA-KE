-- Phase 4 community categories. Safe to run more than once.
-- The slugs are referenced by communities.category, so they must stay stable.

insert into public.community_categories (slug, name, sort_order) values
  ('social-cultural',   'Social and Cultural',      10),
  ('professional',      'Professional Networking',  20),
  ('students',          'Students and Education',   30),
  ('business',          'Business and Entrepreneurship', 40),
  ('technology',        'Technology and Innovation', 50),
  ('faith',             'Faith and Fellowship',     60),
  ('sports',            'Sports and Recreation',    70),
  ('travel',            'Travel and Lifestyle',     80),
  ('regional',          'Regional Communities',     90),
  ('other',             'Other',                   100)
on conflict (slug) do update
  set name = excluded.name,
      sort_order = excluded.sort_order;

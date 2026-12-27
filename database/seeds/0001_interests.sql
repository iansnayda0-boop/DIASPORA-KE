-- Starter interest list for diaspora members.
-- Safe to run more than once.

insert into public.interests (slug, name) values
  ('community', 'Community and volunteering'),
  ('business', 'Business and entrepreneurship'),
  ('technology', 'Technology'),
  ('education', 'Education and study'),
  ('health', 'Health and wellbeing'),
  ('faith', 'Faith and prayer groups'),
  ('sports', 'Sports and fitness'),
  ('music', 'Music and dance'),
  ('food', 'Food and cooking'),
  ('culture', 'Kenyan culture'),
  ('family', 'Family and parenting'),
  ('career', 'Career and jobs'),
  ('finance', 'Finance and investment'),
  ('law', 'Immigration and legal support'),
  ('arts', 'Arts and film'),
  ('travel', 'Travel and road trips')
on conflict (slug) do update set name = excluded.name;

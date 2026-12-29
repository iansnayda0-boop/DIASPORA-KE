-- 0039: Diaspora Marketplace and Opportunities Hub.
--
-- Additive module. No existing table is replaced or reset. Listings,
-- applications, inquiries, saved items, business profiles and reports are new
-- marketplace tables. All sensitive writes are protected by RLS and by
-- security definer functions that read auth.uid() and RBAC permissions.

begin;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'marketplace_listing_type') then
    create type public.marketplace_listing_type as enum (
      'JOB', 'SERVICE', 'BUSINESS', 'PARTNERSHIP', 'PROPERTY', 'EDUCATION', 'COMMUNITY'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_listing_status') then
    create type public.marketplace_listing_status as enum (
      'DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'PAUSED', 'FILLED', 'CLOSED', 'REJECTED', 'EXPIRED'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_employment_type') then
    create type public.marketplace_employment_type as enum (
      'FULL_TIME', 'PART_TIME', 'REMOTE', 'FREELANCE', 'INTERNSHIP', 'GRADUATE', 'CONTRACT', 'MENTORSHIP'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_inquiry_status') then
    create type public.marketplace_inquiry_status as enum ('OPEN', 'RESPONDED', 'CLOSED');
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_application_status') then
    create type public.marketplace_application_status as enum (
      'SUBMITTED', 'REVIEWING', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_report_reason') then
    create type public.marketplace_report_reason as enum (
      'FRAUD', 'MISLEADING', 'SUSPICIOUS_ADVERTISER', 'INAPPROPRIATE', 'DUPLICATE', 'SCAM_IMPERSONATION'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'marketplace_report_status') then
    create type public.marketplace_report_status as enum ('PENDING', 'RESOLVED', 'DISMISSED');
  end if;
end
$$;

-- ------------------------------------------------------------------ categories

create table if not exists public.marketplace_categories (
  slug text primary key,
  name text not null,
  description text not null default '',
  icon text not null default 'briefcase',
  listing_type public.marketplace_listing_type,
  parent_slug text references public.marketplace_categories (slug) on delete restrict,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketplace_categories_slug_format check (slug ~ '^[a-z0-9-]{2,60}$'),
  constraint marketplace_categories_name_length check (char_length(btrim(name)) between 2 and 100),
  constraint marketplace_categories_description_length check (char_length(description) <= 500),
  constraint marketplace_categories_icon_length check (char_length(btrim(icon)) between 1 and 40)
);

create index if not exists marketplace_categories_parent_idx
  on public.marketplace_categories (parent_slug, sort_order);
create index if not exists marketplace_categories_active_idx
  on public.marketplace_categories (is_active, sort_order);

drop trigger if exists marketplace_categories_touch_updated_at on public.marketplace_categories;
create trigger marketplace_categories_touch_updated_at
  before update on public.marketplace_categories
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------- business profiles

create table if not exists public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  business_name text not null,
  description text not null,
  logo_path text,
  country text not null,
  city text not null,
  website text,
  public_email text,
  public_phone text,
  business_category text,
  category_slug text references public.marketplace_categories (slug) on delete restrict,
  is_verified boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint business_profiles_owner_unique unique (owner_id),
  constraint business_profiles_name_length check (char_length(btrim(business_name)) between 2 and 120),
  constraint business_profiles_description_length check (char_length(btrim(description)) between 10 and 2000),
  constraint business_profiles_country_length check (char_length(btrim(country)) between 2 and 60),
  constraint business_profiles_city_length check (char_length(btrim(city)) between 2 and 80),
  constraint business_profiles_website_safe check (
    website is null or (website ~ '^https?://[A-Za-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]*)?$' and char_length(website) <= 300)
  ),
  constraint business_profiles_email_format check (
    public_email is null or (public_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' and char_length(public_email) <= 254)
  ),
  constraint business_profiles_phone_length check (public_phone is null or char_length(btrim(public_phone)) between 5 and 40),
  constraint business_profiles_logo_path_shape check (
    logo_path is null or logo_path ~ ('^' || id::text || '/[A-Za-z0-9._-]+$')
  )
);

create index if not exists business_profiles_owner_idx on public.business_profiles (owner_id);
create index if not exists business_profiles_country_idx on public.business_profiles (country, city);
create index if not exists business_profiles_verified_idx on public.business_profiles (is_verified);
create index if not exists business_profiles_category_idx on public.business_profiles (category_slug);

drop trigger if exists business_profiles_touch_updated_at on public.business_profiles;
create trigger business_profiles_touch_updated_at
  before update on public.business_profiles
  for each row execute function public.touch_updated_at();

-- -------------------------------------------------------------------- listings

create table if not exists public.marketplace_listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  business_profile_id uuid references public.business_profiles (id) on delete set null,
  title text not null,
  description text not null,
  category_slug text not null references public.marketplace_categories (slug) on delete restrict,
  subcategory_slug text references public.marketplace_categories (slug) on delete restrict,
  listing_type public.marketplace_listing_type not null,
  employment_type public.marketplace_employment_type,
  country text not null,
  city text not null,
  business_name text,
  contact_method text not null default 'IN_APP',
  skills text[] not null default '{}',
  price_min numeric(14, 2),
  price_max numeric(14, 2),
  currency text not null default 'USD',
  compensation text,
  availability text,
  expires_at timestamptz,
  status public.marketplace_listing_status not null default 'DRAFT',
  is_featured boolean not null default false,
  moderation_hidden boolean not null default false,
  moderation_reason text,
  rejection_reason text,
  published_at timestamptz,
  view_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint marketplace_listings_title_length check (char_length(btrim(title)) between 5 and 140),
  constraint marketplace_listings_description_length check (char_length(btrim(description)) between 20 and 8000),
  constraint marketplace_listings_country_length check (char_length(btrim(country)) between 2 and 60),
  constraint marketplace_listings_city_length check (char_length(btrim(city)) between 2 and 80),
  constraint marketplace_listings_business_name_length check (business_name is null or char_length(btrim(business_name)) between 2 and 120),
  constraint marketplace_listings_contact_check check (contact_method in ('IN_APP', 'EMAIL', 'PHONE')),
  constraint marketplace_listings_skills_limit check (cardinality(skills) <= 20),
  constraint marketplace_listings_price_order check (
    (price_min is null and price_max is null) or (price_min is not null and price_max is not null and price_min >= 0 and price_max >= price_min)
  ),
  constraint marketplace_listings_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint marketplace_listings_expiry_order check (expires_at is null or expires_at > created_at),
  constraint marketplace_listings_moderation_reason_length check (moderation_reason is null or char_length(moderation_reason) <= 500),
  constraint marketplace_listings_rejection_reason_length check (rejection_reason is null or char_length(rejection_reason) <= 500)
);

create index if not exists marketplace_listings_owner_idx on public.marketplace_listings (owner_id, created_at desc);
create index if not exists marketplace_listings_status_idx on public.marketplace_listings (status, created_at desc);
create index if not exists marketplace_listings_category_idx on public.marketplace_listings (category_slug, subcategory_slug);
create index if not exists marketplace_listings_location_idx on public.marketplace_listings (country, city);
create index if not exists marketplace_listings_type_idx on public.marketplace_listings (listing_type, employment_type);
create index if not exists marketplace_listings_expiry_idx on public.marketplace_listings (expires_at) where expires_at is not null;
create index if not exists marketplace_listings_featured_idx on public.marketplace_listings (is_featured, created_at desc);
create index if not exists marketplace_listings_search_idx on public.marketplace_listings
  using gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(business_name, '')));

drop trigger if exists marketplace_listings_touch_updated_at on public.marketplace_listings;
create trigger marketplace_listings_touch_updated_at
  before update on public.marketplace_listings
  for each row execute function public.touch_updated_at();

create table if not exists public.marketplace_listing_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings (id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint marketplace_listing_images_path_unique unique (storage_path),
  constraint marketplace_listing_images_path_shape check (
    storage_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
  )
);

create index if not exists marketplace_listing_images_listing_idx
  on public.marketplace_listing_images (listing_id, sort_order);

create table if not exists public.marketplace_saved_listings (
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.marketplace_listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create index if not exists marketplace_saved_listings_listing_idx
  on public.marketplace_saved_listings (listing_id);

create table if not exists public.marketplace_inquiries (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  message text not null,
  contact_detail text,
  status public.marketplace_inquiry_status not null default 'OPEN',
  owner_response text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketplace_inquiries_not_self check (sender_id <> owner_id),
  constraint marketplace_inquiries_message_length check (char_length(btrim(message)) between 5 and 2000),
  constraint marketplace_inquiries_response_length check (owner_response is null or char_length(btrim(owner_response)) between 1 and 2000),
  constraint marketplace_inquiries_contact_length check (contact_detail is null or char_length(btrim(contact_detail)) <= 200)
);

create index if not exists marketplace_inquiries_listing_idx on public.marketplace_inquiries (listing_id, created_at desc);
create index if not exists marketplace_inquiries_sender_idx on public.marketplace_inquiries (sender_id, created_at desc);
create index if not exists marketplace_inquiries_owner_idx on public.marketplace_inquiries (owner_id, status, created_at desc);

create table if not exists public.marketplace_applications (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings (id) on delete cascade,
  applicant_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  cover_letter text not null,
  resume_path text,
  status public.marketplace_application_status not null default 'SUBMITTED',
  owner_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketplace_applications_unique unique (listing_id, applicant_id),
  constraint marketplace_applications_not_self check (applicant_id <> owner_id),
  constraint marketplace_applications_letter_length check (char_length(btrim(cover_letter)) between 20 and 4000),
  constraint marketplace_applications_resume_shape check (
    resume_path is null or resume_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|doc|docx)$'
  ),
  constraint marketplace_applications_note_length check (owner_note is null or char_length(owner_note) <= 2000)
);

create index if not exists marketplace_applications_listing_idx on public.marketplace_applications (listing_id, status, created_at desc);
create index if not exists marketplace_applications_applicant_idx on public.marketplace_applications (applicant_id, created_at desc);
create index if not exists marketplace_applications_owner_idx on public.marketplace_applications (owner_id, status);

create table if not exists public.marketplace_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason public.marketplace_report_reason not null,
  details text not null default '',
  status public.marketplace_report_status not null default 'PENDING',
  resolution_note text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint marketplace_reports_details_length check (char_length(details) <= 2000)
);

create unique index if not exists marketplace_reports_one_per_user
  on public.marketplace_reports (listing_id, reporter_id)
  where status = 'PENDING';
create index if not exists marketplace_reports_status_idx on public.marketplace_reports (status, created_at desc);

-- ----------------------------------------------------------------- RBAC + helpers

insert into public.permissions (slug, display_name, description, module)
values (
  'marketplace.manage',
  'Manage marketplace',
  'Manage marketplace categories, listings, business verification and reports.',
  'marketplace'
)
on conflict (slug) do update
set display_name = excluded.display_name,
    description = excluded.description,
    module = excluded.module;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.slug = 'marketplace.manage'
where r.slug in ('admin')
on conflict do nothing;

create or replace function public.marketplace_is_manager()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and public.rbac_has_permission(auth.uid(), 'marketplace.manage');
$$;

create or replace function public.marketplace_can_view_listing(p_listing uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.marketplace_listings l
    where l.id = p_listing
      and l.deleted_at is null
      and (
        public.marketplace_is_manager()
        or l.owner_id = auth.uid()
        or (
          l.moderation_hidden = false
          and l.status in ('ACTIVE', 'FILLED', 'PAUSED', 'EXPIRED')
          and (l.expires_at is null or l.expires_at > now() or l.status <> 'ACTIVE')
        )
      )
  );
$$;

create or replace function public.marketplace_can_manage_listing(p_listing uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.marketplace_listings l
    where l.id = p_listing
      and l.deleted_at is null
      and (l.owner_id = auth.uid() or public.marketplace_is_manager())
  );
$$;

revoke all on function public.marketplace_is_manager() from public, anon;
revoke all on function public.marketplace_can_view_listing(uuid) from public, anon;
revoke all on function public.marketplace_can_manage_listing(uuid) from public, anon;
grant execute on function public.marketplace_is_manager() to authenticated;
grant execute on function public.marketplace_can_view_listing(uuid) to authenticated;
grant execute on function public.marketplace_can_manage_listing(uuid) to authenticated;

-- Protect ownership and moderation fields from direct client updates.
create or replace function public.marketplace_guard_listing_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or public.marketplace_is_manager() then
    return new;
  end if;
  if old.owner_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.view_count := old.view_count;
  new.is_featured := old.is_featured;
  new.moderation_hidden := old.moderation_hidden;
  new.moderation_reason := old.moderation_reason;
  new.rejection_reason := old.rejection_reason;
  if new.status::text in ('REJECTED', 'EXPIRED') and old.status <> new.status then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if new.status = 'ACTIVE' and old.status = 'DRAFT' then
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists marketplace_listings_guard_update on public.marketplace_listings;
create trigger marketplace_listings_guard_update
  before update on public.marketplace_listings
  for each row execute function public.marketplace_guard_listing_update();

-- ------------------------------------------------------------ seed categories

insert into public.marketplace_categories (slug, name, description, icon, listing_type, parent_slug, sort_order)
values
  ('employment-careers', 'Employment and Careers', 'Jobs, freelance work, internships and career mentorship.', 'briefcase', 'JOB', null, 1),
  ('business-entrepreneurship', 'Business and Entrepreneurship', 'Partnerships, startups, investment and business services.', 'building', 'BUSINESS', null, 2),
  ('professional-services', 'Professional Services', 'Service providers across IT, design, legal, finance and more.', 'users', 'SERVICE', null, 3),
  ('housing-accommodation', 'Housing and Accommodation', 'Rentals, room sharing, property sales and temporary stays.', 'home', 'PROPERTY', null, 4),
  ('education-development', 'Education and Development', 'Scholarships, courses, certifications and mentoring.', 'graduation', 'EDUCATION', null, 5),
  ('community-opportunities', 'Community Opportunities', 'Volunteering, cultural activities, projects and fundraising.', 'heart', 'COMMUNITY', null, 6)
on conflict (slug) do nothing;

insert into public.marketplace_categories (slug, name, description, icon, listing_type, parent_slug, sort_order)
values
  ('full-time-employment', 'Full-time employment', '', 'briefcase', 'JOB', 'employment-careers', 11),
  ('part-time-employment', 'Part-time employment', '', 'briefcase', 'JOB', 'employment-careers', 12),
  ('remote-jobs', 'Remote jobs', '', 'laptop', 'JOB', 'employment-careers', 13),
  ('freelance-work', 'Freelance work', '', 'pen', 'JOB', 'employment-careers', 14),
  ('internships', 'Internships', '', 'graduation', 'JOB', 'employment-careers', 15),
  ('graduate-opportunities', 'Graduate opportunities', '', 'graduation', 'JOB', 'employment-careers', 16),
  ('professional-contracts', 'Professional contracts', '', 'file', 'JOB', 'employment-careers', 17),
  ('career-mentorship', 'Career mentorship', '', 'users', 'JOB', 'employment-careers', 18),
  ('business-partnerships', 'Business partnerships', '', 'handshake', 'PARTNERSHIP', 'business-entrepreneurship', 21),
  ('startup-opportunities', 'Startup opportunities', '', 'rocket', 'BUSINESS', 'business-entrepreneurship', 22),
  ('investment-opportunities', 'Investment opportunities', '', 'trending', 'BUSINESS', 'business-entrepreneurship', 23),
  ('business-networking', 'Business networking', '', 'users', 'BUSINESS', 'business-entrepreneurship', 24),
  ('business-services', 'Business services', '', 'briefcase', 'SERVICE', 'business-entrepreneurship', 25),
  ('kenyan-owned-businesses', 'Kenyan-owned businesses', '', 'store', 'BUSINESS', 'business-entrepreneurship', 26),
  ('business-collaborations', 'Business collaborations', '', 'handshake', 'PARTNERSHIP', 'business-entrepreneurship', 27),
  ('franchise-opportunities', 'Franchise opportunities', '', 'store', 'BUSINESS', 'business-entrepreneurship', 28),
  ('it-services', 'IT services', '', 'laptop', 'SERVICE', 'professional-services', 31),
  ('software-development', 'Software development', '', 'code', 'SERVICE', 'professional-services', 32),
  ('graphic-design', 'Graphic design', '', 'pen', 'SERVICE', 'professional-services', 33),
  ('photography', 'Photography', '', 'camera', 'SERVICE', 'professional-services', 34),
  ('accounting', 'Accounting', '', 'calculator', 'SERVICE', 'professional-services', 35),
  ('legal-services', 'Legal services', '', 'scale', 'SERVICE', 'professional-services', 36),
  ('consulting', 'Consulting', '', 'briefcase', 'SERVICE', 'professional-services', 37),
  ('digital-marketing', 'Digital marketing', '', 'megaphone', 'SERVICE', 'professional-services', 38),
  ('education-training', 'Education and training', '', 'graduation', 'SERVICE', 'professional-services', 39),
  ('translation-services', 'Translation services', '', 'languages', 'SERVICE', 'professional-services', 40),
  ('accommodation-listings', 'Accommodation listings', '', 'home', 'PROPERTY', 'housing-accommodation', 41),
  ('room-sharing', 'Room sharing', '', 'home', 'PROPERTY', 'housing-accommodation', 42),
  ('property-rental', 'Property rental', '', 'key', 'PROPERTY', 'housing-accommodation', 43),
  ('property-sales', 'Property sales', '', 'home', 'PROPERTY', 'housing-accommodation', 44),
  ('temporary-accommodation', 'Temporary accommodation', '', 'calendar', 'PROPERTY', 'housing-accommodation', 45),
  ('scholarships', 'Scholarships', '', 'graduation', 'EDUCATION', 'education-development', 51),
  ('training-programmes', 'Training programmes', '', 'book', 'EDUCATION', 'education-development', 52),
  ('professional-certifications', 'Professional certifications', '', 'award', 'EDUCATION', 'education-development', 53),
  ('online-courses', 'Online courses', '', 'laptop', 'EDUCATION', 'education-development', 54),
  ('mentorship-programmes', 'Mentorship programmes', '', 'users', 'EDUCATION', 'education-development', 55),
  ('educational-opportunities', 'Educational opportunities', '', 'book', 'EDUCATION', 'education-development', 56),
  ('volunteering', 'Volunteering', '', 'heart', 'COMMUNITY', 'community-opportunities', 61),
  ('cultural-activities', 'Cultural activities', '', 'music', 'COMMUNITY', 'community-opportunities', 62),
  ('community-projects', 'Community projects', '', 'users', 'COMMUNITY', 'community-opportunities', 63),
  ('social-initiatives', 'Social initiatives', '', 'heart', 'COMMUNITY', 'community-opportunities', 64),
  ('fundraising-opportunities', 'Fundraising opportunities', '', 'handshake', 'COMMUNITY', 'community-opportunities', 65)
on conflict (slug) do nothing;

-- --------------------------------------------------------------- admin RPCs

create or replace function public.admin_marketplace_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'marketplace.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', c.slug, 'name', c.name, 'description', c.description,
      'icon', c.icon, 'listingType', c.listing_type,
      'parentSlug', c.parent_slug, 'sortOrder', c.sort_order,
      'isActive', c.is_active
    ) order by c.sort_order, c.name)
    from public.marketplace_categories c
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_marketplace_category(
  p_slug text,
  p_name text,
  p_description text,
  p_icon text,
  p_listing_type public.marketplace_listing_type,
  p_parent_slug text,
  p_sort_order integer,
  p_is_active boolean,
  p_create boolean default false
)
returns public.marketplace_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_slug text := btrim(coalesce(p_slug, ''));
  v_parent text := nullif(btrim(coalesce(p_parent_slug, '')), '');
  v_row public.marketplace_categories;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'marketplace.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_slug !~ '^[a-z0-9-]{2,60}$' or p_name is null or char_length(btrim(p_name)) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;
  if v_parent is not null and v_parent = v_slug then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;
  if v_parent is not null and not exists (select 1 from public.marketplace_categories where slug = v_parent) then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  if p_create then
    insert into public.marketplace_categories (
      slug, name, description, icon, listing_type, parent_slug, sort_order, is_active
    ) values (
      v_slug, btrim(p_name), coalesce(btrim(p_description), ''), coalesce(nullif(btrim(p_icon), ''), 'briefcase'),
      p_listing_type, v_parent, coalesce(p_sort_order, 0), coalesce(p_is_active, true)
    )
    returning * into v_row;
  else
    update public.marketplace_categories c
       set name = coalesce(nullif(btrim(p_name), ''), c.name),
           description = coalesce(p_description, c.description),
           icon = coalesce(nullif(btrim(p_icon), ''), c.icon),
           listing_type = coalesce(p_listing_type, c.listing_type),
           parent_slug = case when p_parent_slug is null then c.parent_slug else v_parent end,
           sort_order = coalesce(p_sort_order, c.sort_order),
           is_active = coalesce(p_is_active, c.is_active)
     where c.slug = v_slug
    returning * into v_row;
    if not found then
      raise exception using errcode = 'P0002', message = 'CATEGORY_NOT_FOUND';
    end if;
  end if;

  perform public.write_audit_event(
    v_actor, case when p_create then 'MARKETPLACE_CATEGORY_CREATED' else 'MARKETPLACE_CATEGORY_UPDATED' end,
    'MARKETPLACE_CATEGORY', v_slug, '{}'::jsonb
  );
  return v_row;
end;
$$;

create or replace function public.admin_moderate_marketplace_listing(
  p_listing uuid,
  p_action text,
  p_reason text default null
)
returns public.marketplace_listings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.marketplace_listings;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'marketplace.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_action not in ('APPROVE', 'REJECT', 'HIDE', 'RESTORE', 'FEATURE', 'UNFEATURE') then
    raise exception using errcode = '22023', message = 'INVALID_ACTION';
  end if;
  select * into v_row from public.marketplace_listings l where l.id = p_listing for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LISTING_NOT_FOUND';
  end if;

  if p_action = 'APPROVE' then
    update public.marketplace_listings set status = 'ACTIVE', moderation_hidden = false,
      moderation_reason = null, rejection_reason = null, published_at = coalesce(published_at, now())
    where id = p_listing returning * into v_row;
  elsif p_action = 'REJECT' then
    if char_length(v_reason) not between 3 and 500 then
      raise exception using errcode = '22023', message = 'REASON_REQUIRED';
    end if;
    update public.marketplace_listings set status = 'REJECTED', rejection_reason = v_reason
    where id = p_listing returning * into v_row;
  elsif p_action = 'HIDE' then
    if char_length(v_reason) not between 3 and 500 then
      raise exception using errcode = '22023', message = 'REASON_REQUIRED';
    end if;
    update public.marketplace_listings set moderation_hidden = true, moderation_reason = v_reason
    where id = p_listing returning * into v_row;
  elsif p_action = 'RESTORE' then
    update public.marketplace_listings set moderation_hidden = false, moderation_reason = null
    where id = p_listing returning * into v_row;
  elsif p_action = 'FEATURE' then
    update public.marketplace_listings set is_featured = true where id = p_listing returning * into v_row;
  else
    update public.marketplace_listings set is_featured = false where id = p_listing returning * into v_row;
  end if;

  perform public.write_audit_event(
    v_actor, 'MARKETPLACE_LISTING_' || p_action, 'MARKETPLACE_LISTING', p_listing::text,
    jsonb_build_object('reason', nullif(v_reason, ''))
  );
  return v_row;
end;
$$;

create or replace function public.admin_set_business_verified(
  p_business uuid,
  p_verified boolean
)
returns public.business_profiles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.business_profiles;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'marketplace.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  update public.business_profiles
     set is_verified = p_verified,
         verified_at = case when p_verified then now() else null end,
         verified_by = case when p_verified then v_actor else null end
   where id = p_business and deleted_at is null
  returning * into v_row;
  if not found then
    raise exception using errcode = 'P0002', message = 'BUSINESS_NOT_FOUND';
  end if;
  perform public.write_audit_event(
    v_actor, case when p_verified then 'BUSINESS_VERIFIED' else 'BUSINESS_UNVERIFIED' end,
    'BUSINESS_PROFILE', p_business::text, '{}'::jsonb
  );
  return v_row;
end;
$$;

create or replace function public.admin_review_marketplace_report(
  p_report uuid,
  p_decision text,
  p_note text default null
)
returns public.marketplace_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.marketplace_reports;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'marketplace.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_decision not in ('RESOLVED', 'DISMISSED') then
    raise exception using errcode = '22023', message = 'INVALID_DECISION';
  end if;
  if char_length(v_note) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_NOTE';
  end if;
  update public.marketplace_reports
     set status = p_decision, resolution_note = nullif(v_note, ''),
         reviewed_by = v_actor, reviewed_at = now()
   where id = p_report
  returning * into v_row;
  if not found then
    raise exception using errcode = 'P0002', message = 'REPORT_NOT_FOUND';
  end if;
  perform public.write_audit_event(
    v_actor, 'MARKETPLACE_REPORT_' || p_decision, 'MARKETPLACE_REPORT', p_report::text,
    jsonb_build_object('note', nullif(v_note, ''))
  );
  return v_row;
end;
$$;

-- -------------------------------------------------------------- RLS policies

alter table public.marketplace_categories enable row level security;
alter table public.business_profiles enable row level security;
alter table public.marketplace_listings enable row level security;
alter table public.marketplace_listing_images enable row level security;
alter table public.marketplace_saved_listings enable row level security;
alter table public.marketplace_inquiries enable row level security;
alter table public.marketplace_applications enable row level security;
alter table public.marketplace_reports enable row level security;

revoke all on public.marketplace_categories from anon, authenticated;
revoke all on public.business_profiles from anon, authenticated;
revoke all on public.marketplace_listings from anon, authenticated;
revoke all on public.marketplace_listing_images from anon, authenticated;
revoke all on public.marketplace_saved_listings from anon, authenticated;
revoke all on public.marketplace_inquiries from anon, authenticated;
revoke all on public.marketplace_applications from anon, authenticated;
revoke all on public.marketplace_reports from anon, authenticated;

grant select on public.marketplace_categories to authenticated;
grant select, insert on public.business_profiles to authenticated;
grant update (business_name, description, logo_path, country, city, website, public_email,
  public_phone, business_category, category_slug, deleted_at) on public.business_profiles to authenticated;
grant select, insert on public.marketplace_listings to authenticated;
grant update (title, description, category_slug, subcategory_slug, listing_type,
  employment_type, country, city, business_name, contact_method, skills, price_min,
  price_max, currency, compensation, availability, expires_at, status, deleted_at,
  published_at) on public.marketplace_listings to authenticated;
grant select, insert, delete on public.marketplace_listing_images to authenticated;
grant select, insert, delete on public.marketplace_saved_listings to authenticated;
grant select, insert on public.marketplace_inquiries to authenticated;
grant update (status, owner_response, responded_at, contact_detail) on public.marketplace_inquiries to authenticated;
grant select, insert on public.marketplace_applications to authenticated;
grant update (status, owner_note, cover_letter, resume_path) on public.marketplace_applications to authenticated;
grant select, insert on public.marketplace_reports to authenticated;

-- Clients cannot alter verification flags directly; RPCs do that.
create or replace function public.business_profiles_guard_update()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.marketplace_is_manager() then
    new.owner_id := old.owner_id;
    new.is_verified := old.is_verified;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
drop trigger if exists business_profiles_guard_update on public.business_profiles;
create trigger business_profiles_guard_update
  before update on public.business_profiles
  for each row execute function public.business_profiles_guard_update();

drop policy if exists "marketplace categories: readable" on public.marketplace_categories;
create policy "marketplace categories: readable" on public.marketplace_categories
  for select to authenticated using (true);

drop policy if exists "business profiles: readable" on public.business_profiles;
create policy "business profiles: readable" on public.business_profiles
  for select to authenticated using (deleted_at is null or owner_id = auth.uid() or public.marketplace_is_manager());

drop policy if exists "business profiles: own insert" on public.business_profiles;
create policy "business profiles: own insert" on public.business_profiles
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "business profiles: own update" on public.business_profiles;
create policy "business profiles: own update" on public.business_profiles
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "marketplace listings: visible" on public.marketplace_listings;
create policy "marketplace listings: visible" on public.marketplace_listings
  for select to authenticated
  using (
    public.marketplace_is_manager()
    or (deleted_at is null and owner_id = auth.uid())
    or (
      deleted_at is null
      and moderation_hidden = false
      and status in ('ACTIVE', 'FILLED', 'PAUSED')
      and (expires_at is null or expires_at > now() or status = 'PAUSED' or status = 'FILLED')
    )
  );

drop policy if exists "marketplace listings: own insert" on public.marketplace_listings;
create policy "marketplace listings: own insert" on public.marketplace_listings
  for insert to authenticated with check (owner_id = auth.uid() and is_featured = false and moderation_hidden = false);

drop policy if exists "marketplace listings: own update" on public.marketplace_listings;
create policy "marketplace listings: own update" on public.marketplace_listings
  for update to authenticated
  using (owner_id = auth.uid() or public.marketplace_is_manager())
  with check (owner_id = auth.uid() or public.marketplace_is_manager());

drop policy if exists "marketplace listing images: visible" on public.marketplace_listing_images;
create policy "marketplace listing images: visible" on public.marketplace_listing_images
  for select to authenticated using (public.marketplace_can_view_listing(listing_id));

drop policy if exists "marketplace listing images: owner insert" on public.marketplace_listing_images;
create policy "marketplace listing images: owner insert" on public.marketplace_listing_images
  for insert to authenticated with check (public.marketplace_can_manage_listing(listing_id));

drop policy if exists "marketplace listing images: owner delete" on public.marketplace_listing_images;
create policy "marketplace listing images: owner delete" on public.marketplace_listing_images
  for delete to authenticated using (public.marketplace_can_manage_listing(listing_id));

drop policy if exists "marketplace saved listings: own" on public.marketplace_saved_listings;
create policy "marketplace saved listings: own" on public.marketplace_saved_listings
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "marketplace saved listings: own insert" on public.marketplace_saved_listings;
create policy "marketplace saved listings: own insert" on public.marketplace_saved_listings
  for insert to authenticated with check (user_id = auth.uid() and public.marketplace_can_view_listing(listing_id));
drop policy if exists "marketplace saved listings: own delete" on public.marketplace_saved_listings;
create policy "marketplace saved listings: own delete" on public.marketplace_saved_listings
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "marketplace inquiries: participants" on public.marketplace_inquiries;
create policy "marketplace inquiries: participants" on public.marketplace_inquiries
  for select to authenticated using (sender_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager());
drop policy if exists "marketplace inquiries: sender insert" on public.marketplace_inquiries;
create policy "marketplace inquiries: sender insert" on public.marketplace_inquiries
  for insert to authenticated with check (
    sender_id = auth.uid()
    and public.marketplace_can_view_listing(listing_id)
    and exists (select 1 from public.marketplace_listings l where l.id = listing_id and l.owner_id = owner_id and l.owner_id <> sender_id)
  );
drop policy if exists "marketplace inquiries: participants update" on public.marketplace_inquiries;
create policy "marketplace inquiries: participants update" on public.marketplace_inquiries
  for update to authenticated
  using (sender_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager())
  with check (sender_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager());

drop policy if exists "marketplace applications: participants" on public.marketplace_applications;
create policy "marketplace applications: participants" on public.marketplace_applications
  for select to authenticated using (applicant_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager());
drop policy if exists "marketplace applications: applicant insert" on public.marketplace_applications;
create policy "marketplace applications: applicant insert" on public.marketplace_applications
  for insert to authenticated with check (
    applicant_id = auth.uid()
    and public.marketplace_can_view_listing(listing_id)
    and exists (select 1 from public.marketplace_listings l where l.id = listing_id and l.owner_id = owner_id and l.owner_id <> applicant_id)
  );
drop policy if exists "marketplace applications: participants update" on public.marketplace_applications;
create policy "marketplace applications: participants update" on public.marketplace_applications
  for update to authenticated
  using (applicant_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager())
  with check (applicant_id = auth.uid() or owner_id = auth.uid() or public.marketplace_is_manager());

drop policy if exists "marketplace reports: reporter and manager" on public.marketplace_reports;
create policy "marketplace reports: reporter and manager" on public.marketplace_reports
  for select to authenticated using (reporter_id = auth.uid() or public.marketplace_is_manager());
drop policy if exists "marketplace reports: reporter insert" on public.marketplace_reports;
create policy "marketplace reports: reporter insert" on public.marketplace_reports
  for insert to authenticated with check (
    reporter_id = auth.uid()
    and public.marketplace_can_view_listing(listing_id)
    and (select owner_id from public.marketplace_listings l where l.id = listing_id) <> reporter_id
  );

-- ------------------------------------------------------- private image storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'marketplace-images', 'marketplace-images', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'marketplace-resumes', 'marketplace-resumes', false, 10485760,
  array['application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.marketplace_can_upload_listing_folder(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.marketplace_can_manage_listing(p_folder::uuid);
$$;
revoke all on function public.marketplace_can_upload_listing_folder(text) from public, anon;
grant execute on function public.marketplace_can_upload_listing_folder(text) to authenticated;

drop policy if exists "marketplace images: upload owner" on storage.objects;
drop policy if exists "marketplace images: read owner" on storage.objects;
drop policy if exists "marketplace images: delete owner" on storage.objects;
create policy "marketplace images: upload owner"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'marketplace-images'
    and public.marketplace_can_upload_listing_folder(split_part(name, '/', 1))
    and split_part(name, '/', 2) ~ '^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'
  );
create policy "marketplace images: read owner"
  on storage.objects for select to authenticated
  using (bucket_id = 'marketplace-images' and public.marketplace_can_upload_listing_folder(split_part(name, '/', 1)));
create policy "marketplace images: delete owner"
  on storage.objects for delete to authenticated
  using (bucket_id = 'marketplace-images' and public.marketplace_can_upload_listing_folder(split_part(name, '/', 1)));

drop policy if exists "marketplace resumes: read participant" on storage.objects;
drop policy if exists "marketplace resumes: upload applicant" on storage.objects;
create policy "marketplace resumes: upload applicant"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'marketplace-resumes'
    and public.marketplace_can_view_listing(split_part(name, '/', 1)::uuid)
    and split_part(name, '/', 2) = auth.uid()::text
    and split_part(name, '/', 3) ~ '^[0-9a-f-]{36}\.(pdf|doc|docx)$'
  );
create policy "marketplace resumes: read participant"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'marketplace-resumes'
    and exists (
      select 1 from public.marketplace_applications a
      where a.resume_path = name
        and (a.applicant_id = auth.uid() or a.owner_id = auth.uid() or public.marketplace_is_manager())
    )
  );

-- --------------------------------------------------------------- function grants

revoke all on function public.admin_marketplace_categories() from public, anon;
revoke all on function public.admin_save_marketplace_category(text, text, text, text, public.marketplace_listing_type, text, integer, boolean, boolean) from public, anon;
revoke all on function public.admin_moderate_marketplace_listing(uuid, text, text) from public, anon;
revoke all on function public.admin_set_business_verified(uuid, boolean) from public, anon;
revoke all on function public.admin_review_marketplace_report(uuid, text, text) from public, anon;
grant execute on function public.admin_marketplace_categories() to authenticated;
grant execute on function public.admin_save_marketplace_category(text, text, text, text, public.marketplace_listing_type, text, integer, boolean, boolean) to authenticated;
grant execute on function public.admin_moderate_marketplace_listing(uuid, text, text) to authenticated;
grant execute on function public.admin_set_business_verified(uuid, boolean) to authenticated;
grant execute on function public.admin_review_marketplace_report(uuid, text, text) to authenticated;

commit;

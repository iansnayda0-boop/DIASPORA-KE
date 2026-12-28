-- 0019: Private messaging schema (Phase 6, Stage 6.2).
--
-- One-to-one conversations only. A conversation is a canonical pair of users
-- (pair_low < pair_high) plus two membership rows. The unique index on the
-- pair makes duplicate conversations impossible, even under concurrency.
--
-- Messages carry a composite foreign key to conversation_members, so the
-- database itself rejects a message whose sender is not a member.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'conversation_type') then
    create type public.conversation_type as enum ('DIRECT');
  end if;
  if not exists (select 1 from pg_type where typname = 'conversation_status') then
    create type public.conversation_status as enum ('ACTIVE', 'ARCHIVED');
  end if;
  if not exists (select 1 from pg_type where typname = 'message_type') then
    create type public.message_type as enum ('TEXT');
  end if;
end
$$;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  conversation_type public.conversation_type not null default 'DIRECT',
  status public.conversation_status not null default 'ACTIVE',
  -- The two participants, always stored low then high.
  pair_low uuid not null references auth.users (id) on delete cascade,
  pair_high uuid not null references auth.users (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz,

  constraint conversations_pair_order check (pair_low < pair_high),
  constraint conversations_creator_is_member
    check (created_by = pair_low or created_by = pair_high)
);

-- One direct conversation per pair. The function below also checks first, but
-- this index is the hard guarantee against two simultaneous creates.
create unique index if not exists conversations_pair_key
  on public.conversations (pair_low, pair_high);

create index if not exists conversations_last_message_idx
  on public.conversations (last_message_at desc nulls last);

create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),

  constraint conversation_members_unique unique (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id, conversation_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  message_type public.message_type not null default 'TEXT',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),

  constraint messages_content_length
    check (char_length(content) between 1 and 4000),
  constraint messages_content_not_blank
    check (char_length(btrim(content)) > 0)
);

-- The sender must be a member of the conversation. This is a database-level
-- guarantee, not only a function check.
alter table public.messages
  drop constraint if exists messages_sender_is_member;
alter table public.messages
  add constraint messages_sender_is_member
  foreign key (conversation_id, sender_id)
  references public.conversation_members (conversation_id, user_id)
  on delete cascade;

-- Keyset pagination reads (conversation, created_at desc, id desc).
create index if not exists messages_conversation_time_idx
  on public.messages (conversation_id, created_at desc, id desc);

create index if not exists messages_sender_idx
  on public.messages (sender_id, created_at desc);

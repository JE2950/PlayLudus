-- Ludus: classes and their review schedule.
-- Run once in the Supabase SQL editor, after setup.sql and assignments.sql.
--
-- A class belongs to one teacher. Pupils have no accounts and nothing here names a pupil:
-- for each question a class has met, Ludus keeps only class totals (how many answers, how many
-- right, how often each wrong option was picked) and where the question sits in the review
-- schedule (box 1 to 5 and the day it is next due).

create table if not exists public.classes (
  id             uuid primary key default gen_random_uuid(),
  owner          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 60),
  archived       boolean not null default false,
  review_set_id  uuid references public.sets (id) on delete set null,
  synced_at      timestamptz not null default now(),   -- homework plays up to here are already counted
  created_at     timestamptz not null default now()
);
create index if not exists classes_owner_idx on public.classes (owner);

create table if not exists public.class_items (
  class_id   uuid not null references public.classes (id) on delete cascade,
  set_id     uuid not null references public.sets (id) on delete cascade,
  qid        text not null,
  box        smallint not null default 1 check (box between 1 and 5),
  due_on     date not null default current_date,
  seen       int not null default 0,
  right_n    int not null default 0,
  wrong      jsonb not null default '{}'::jsonb,       -- wrong answer text -> times picked
  last_seen  timestamptz not null default now(),
  primary key (class_id, set_id, qid)
);
create index if not exists class_items_due_idx on public.class_items (class_id, due_on);

-- Homework codes can belong to a class, so their plays count towards its schedule
alter table public.assignments add column if not exists class_id uuid references public.classes (id) on delete set null;

alter table public.classes     enable row level security;
alter table public.class_items enable row level security;

drop policy if exists "own classes" on public.classes;
create policy "own classes" on public.classes for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists "own class items" on public.class_items;
create policy "own class items" on public.class_items for all to authenticated
  using (exists (select 1 from public.classes c where c.id = class_id and c.owner = auth.uid()))
  with check (exists (select 1 from public.classes c where c.id = class_id and c.owner = auth.uid()));

revoke all on public.classes, public.class_items from anon;
grant select, insert, update, delete on public.classes, public.class_items to authenticated;

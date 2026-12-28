-- Ludus: starred sets, so each teacher's Favourites follow them to any computer.
-- Run once in the Supabase SQL editor. Until then, favourites are kept in each browser.

create table if not exists public.favourites (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  set_id     uuid not null references public.sets (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, set_id)
);

alter table public.favourites enable row level security;
drop policy if exists "own favourites" on public.favourites;
create policy "own favourites" on public.favourites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.favourites from anon;
grant select, insert, delete on public.favourites to authenticated;

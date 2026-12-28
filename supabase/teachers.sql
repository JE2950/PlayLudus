-- Ludus: teachers can create their own accounts; an admin approves them.
-- Run once in the Supabase SQL editor, after setup.sql. Then, in Supabase, turn on
-- Authentication > Sign In / Providers > "Allow new users to sign up".
--
-- Accounts from an approved email domain (school.example below) are approved automatically.
-- Everyone else waits on the Teachers page until an admin approves them.
-- Every teacher who already has an account is approved now.

create table if not exists public.allowed_domains (
  domain text primary key
);
insert into public.allowed_domains (domain) values ('ludgrove.com') on conflict do nothing;   -- <<< your school's email domain

create table if not exists public.teachers (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  approved   boolean not null default false,
  agreed_at  timestamptz,                 -- when they agreed to the privacy rules
  created_at timestamptz not null default now()
);

-- Everyone already here is approved, and has seen the rules once they next sign in
insert into public.teachers (user_id, email, approved, created_at)
select id, coalesce(email, ''), true, created_at from auth.users
on conflict (user_id) do update set approved = true;

-- Each new account gets a row: approved straight away for an allowed domain, otherwise waiting
create or replace function public.new_teacher() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.teachers (user_id, email, approved)
  values (new.id, coalesce(new.email, ''),
          exists (select 1 from public.allowed_domains d where lower(split_part(coalesce(new.email, ''), '@', 2)) = d.domain))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_new_teacher on auth.users;
create trigger on_new_teacher after insert on auth.users for each row execute function public.new_teacher();

-- Is the signed-in user an approved teacher? Used by the data policies below.
create or replace function public.is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.teachers where user_id = auth.uid() and approved);
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Agreeing to the privacy rules: the only change a teacher can make to their own row
create or replace function public.agree_terms() returns void
language sql security definer set search_path = public as $$
  update public.teachers set agreed_at = now() where user_id = auth.uid();
$$;

alter table public.teachers enable row level security;
alter table public.allowed_domains enable row level security;
drop policy if exists "see own teacher row" on public.teachers;
create policy "see own teacher row" on public.teachers for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admins approve teachers" on public.teachers;
create policy "admins approve teachers" on public.teachers for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "read allowed domains" on public.allowed_domains;
create policy "read allowed domains" on public.allowed_domains for select to authenticated using (true);
drop policy if exists "admins manage domains" on public.allowed_domains;
create policy "admins manage domains" on public.allowed_domains for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.teachers, public.allowed_domains from anon;
grant select, update on public.teachers to authenticated;
grant select, insert, delete on public.allowed_domains to authenticated;
grant execute on function public.agree_terms() to authenticated;

-- Only approved teachers can see or change sets and folders
drop policy if exists "teachers read all sets" on public.sets;
create policy "teachers read all sets" on public.sets for select to authenticated using (public.is_teacher());
drop policy if exists "teachers add own sets" on public.sets;
create policy "teachers add own sets" on public.sets for insert to authenticated with check (owner = auth.uid() and public.is_teacher());
drop policy if exists "teachers change own sets" on public.sets;
create policy "teachers change own sets" on public.sets for update to authenticated using (owner = auth.uid() and public.is_teacher()) with check (owner = auth.uid());
drop policy if exists "own folders" on public.folders;
create policy "own folders" on public.folders for all to authenticated using (owner = auth.uid() and public.is_teacher()) with check (owner = auth.uid() and public.is_teacher());

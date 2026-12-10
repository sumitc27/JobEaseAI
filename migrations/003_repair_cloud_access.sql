-- Run in the Supabase SQL editor for the project used by SUPABASE_URL.
-- Clerk's native Supabase integration must supply role=authenticated.
begin;

do $$
declare
  target_table text;
begin
  foreach target_table in array array['resumes', 'user_profiles']
  loop
    if not exists (
      select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = target_table
        and c.column_name = 'user_id' and c.data_type = 'text'
    ) then
      raise exception 'public.% needs the Clerk schema from migration 001_clerk_sync.sql before this repair can run.', target_table;
    end if;
  end loop;
end $$;

grant usage on schema public to authenticated;

alter table public.resumes enable row level security;
alter table public.user_profiles enable row level security;

-- The restrictive policies also enforce ownership alongside legacy policies.
drop policy if exists "JobEaseAI Clerk ownership" on public.resumes;
create policy "JobEaseAI Clerk ownership" on public.resumes
as restrictive for all to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

drop policy if exists "JobEaseAI Clerk access" on public.resumes;
create policy "JobEaseAI Clerk access" on public.resumes
for all to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

drop policy if exists "JobEaseAI Clerk ownership" on public.user_profiles;
create policy "JobEaseAI Clerk ownership" on public.user_profiles
as restrictive for all to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

drop policy if exists "JobEaseAI Clerk access" on public.user_profiles;
create policy "JobEaseAI Clerk access" on public.user_profiles
for all to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

revoke all on public.resumes, public.user_profiles from PUBLIC, anon;
grant select, insert, update, delete
on public.resumes, public.user_profiles to authenticated;

notify pgrst, 'reload schema';
commit;

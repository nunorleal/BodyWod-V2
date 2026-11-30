-- Execute once in the SQL Editor of the existing Rotas NL project.
-- Only BodyWOD objects are created or updated by this script.
begin;

create table if not exists public.bodywod_sync (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check (revision > 0),
 data jsonb not null check (jsonb_typeof(data) = 'object'),
 updated_at timestamptz not null default now()
);
alter table public.bodywod_sync enable row level security;
revoke all on public.bodywod_sync from anon, authenticated;
grant select, insert, update on public.bodywod_sync to authenticated;

drop policy if exists bodywod_select on public.bodywod_sync;
create policy bodywod_select on public.bodywod_sync for select to authenticated
 using ((select auth.uid()) = user_id);
drop policy if exists bodywod_insert on public.bodywod_sync;
create policy bodywod_insert on public.bodywod_sync for insert to authenticated
 with check ((select auth.uid()) = user_id);
drop policy if exists bodywod_update on public.bodywod_sync;
create policy bodywod_update on public.bodywod_sync for update to authenticated
 using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.bodywod_sync_write(expected_revision bigint, next_data jsonb)
 returns table(revision bigint)
 language plpgsql security invoker set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if expected_revision is null or expected_revision < 0 or
    jsonb_typeof(next_data) is distinct from 'object' or
    (next_data->>'version') is distinct from '1' then
  raise exception 'invalid BodyWOD data';
 end if;
 if expected_revision = 0 then
  return query insert into public.bodywod_sync as target(user_id,revision,data)
   values(auth.uid(),1,next_data) on conflict(user_id) do nothing returning target.revision;
 else
  return query update public.bodywod_sync as target
   set data=next_data,revision=target.revision+1,updated_at=now()
   where target.user_id=auth.uid() and target.revision=expected_revision
   returning target.revision;
 end if;
end;
$$;
revoke all on function public.bodywod_sync_write(bigint,jsonb) from public, anon;
grant execute on function public.bodywod_sync_write(bigint,jsonb) to authenticated;

commit;

-- Apply after security.sql. Folder ownership and parentage are immutable.
create table public.note_folders(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 100),
 parent_id uuid, shared boolean not null default false,
 unique(id,user_id),
 foreign key(parent_id,user_id) references public.note_folders(id,user_id),
 check(parent_id is distinct from id)
);
create unique index folder_siblings on public.note_folders(user_id,parent_id,lower(btrim(name))) nulls not distinct;
alter table public.note_folders enable row level security;
revoke all on public.note_folders from anon,authenticated;
grant select,delete,insert(name,parent_id,shared),update(name,shared) on public.note_folders to authenticated;
create function hearth_private.shared_folders() returns setof uuid language sql stable security definer set search_path='' as $$
 with recursive visible(id) as (
 select id from public.note_folders where shared and (select hearth_private.active_member())
 union select f.id from public.note_folders f join visible v on f.parent_id=v.id)
 select id from visible
$$;
revoke all on function hearth_private.shared_folders() from public,anon;
grant execute on function hearth_private.shared_folders() to authenticated;
create policy member on public.note_folders as restrictive for all to authenticated using ((select hearth_private.active_member()));
create policy manage on public.note_folders for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy view_shared on public.note_folders for select to authenticated using(id in(select hearth_private.shared_folders()));
alter table public.notes add column pinned boolean not null default false,
 add column deleted_at timestamptz,
 add column folder_id uuid,
 add foreign key(folder_id,user_id) references public.note_folders(id,user_id) on delete set null (folder_id);
insert into public.note_folders(user_id,name)
 select user_id,min(btrim(folder)) from public.notes where btrim(folder)<>'' group by user_id,lower(btrim(folder));
update public.notes n set folder_id=f.id,folder='' from public.note_folders f where f.user_id=n.user_id and lower(btrim(n.folder))=lower(f.name);
grant update(pinned,deleted_at,folder_id) on public.notes to authenticated;
revoke delete on public.notes from authenticated;
create function hearth_private.note_changes() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
 if old.user_id is distinct from auth.uid() and (new.folder_id is distinct from old.folder_id or new.deleted_at is distinct from old.deleted_at or new.pinned is distinct from old.pinned) then raise exception 'Only the owner can organize notes'; end if;
 if old.deleted_at is not null and old.deleted_at<=now()-interval '30 days' then raise exception 'Recovery period expired'; end if;
 if new.deleted_at is distinct from old.deleted_at and new.deleted_at is not null then new.deleted_at=now(); end if;
 else new.deleted_at=null; end if;
 new.updated_at=clock_timestamp();
 return new;
end $$;
create trigger note_changes before insert or update on public.notes for each row execute function hearth_private.note_changes();
alter policy "Users can view own or shared notes" on public.notes using (
 (user_id=auth.uid() and (deleted_at is null or deleted_at>now()-interval '30 days'))
 or (deleted_at is null and (is_shared or shared_email=lower(auth.jwt()->>'email') or folder_id in(select hearth_private.shared_folders()))));
alter policy "Users can update own or shared notes" on public.notes using (
 user_id=auth.uid() or (deleted_at is null and (is_shared or shared_email=lower(auth.jwt()->>'email') or folder_id in(select hearth_private.shared_folders()))))
 with check(user_id=auth.uid() or (deleted_at is null and (is_shared or shared_email=lower(auth.jwt()->>'email') or folder_id in(select hearth_private.shared_folders()))));
create extension if not exists pg_cron;
select cron.schedule('expire_household_notes','17 * * * *',$job$delete from public.notes where deleted_at<=now()-interval '30 days'$job$);

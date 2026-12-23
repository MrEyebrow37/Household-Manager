-- This installation serves one household. Seed from its sole existing notes
-- owner, verified by the operator before migration. Fail closed if ambiguous.
create table hearth_private.members (
 user_id uuid primary key references auth.users(id) on delete restrict,
 is_owner boolean not null default false
);
create unique index one_household_owner on hearth_private.members(is_owner) where is_owner;
revoke all on hearth_private.members from public,anon,authenticated;
alter table hearth_private.members enable row level security;
do $$
declare account uuid;
begin
 select distinct user_id into strict account from public.notes;
 insert into hearth_private.members values(account,true);
 update public.recipes set created_by=account where created_by is null;
end $$;
alter table public.recipes alter column created_by set default auth.uid();
create or replace function hearth_private.active_member() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
   select from auth.users u
   join auth.sessions s on s.user_id=u.id
   join hearth_private.members m on m.user_id=u.id
   join public.allowed_emails a on lower(a.email)=lower(u.email)
   where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
   and lower(u.email)=lower(auth.jwt()->>'email')
   and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<now())
   and (s.not_after is null or s.not_after>now())
   and ( (auth.jwt()->>'aal'='aal2' and s.aal::text='aal2')
     or not exists(select from auth.mfa_factors f where f.user_id=u.id and f.status='verified'))
 )
$$;
create or replace function hearth_private.note_recipients() returns setof text
language sql stable security definer set search_path='' as $$
 select lower(u.email) from hearth_private.members m join auth.users u on u.id=m.user_id
 join public.allowed_emails a on lower(a.email)=lower(u.email)
 where u.id<>auth.uid() and (select hearth_private.active_member()) order by 1
$$;

create function hearth_private.manage_members(target text, add_access boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare person uuid;
begin
 if not hearth_private.active_member() then return null; end if;
 if not exists(select from hearth_private.members where user_id=auth.uid() and is_owner) then
   if target is not null then raise exception 'Owner only'; end if;
   return jsonb_build_object('owner',false);
 end if;
 if target is not null then
   select u.id into strict person from auth.users u join public.allowed_emails a on lower(a.email)=lower(u.email)
    where lower(u.email)=lower(trim(target)) and u.email_confirmed_at is not null
    and u.deleted_at is null and u.id<>auth.uid();
   if add_access is true then
     insert into hearth_private.members(user_id) values(person) on conflict do nothing;
   elsif add_access is false then
     delete from hearth_private.members where user_id=person and not is_owner;
   end if;
 end if;
 return jsonb_build_object('owner',true,'members',array(
   select u.email from hearth_private.members m join auth.users u on u.id=m.user_id where not m.is_owner));
end $$;
create function public.household_access(target text default null, add_access boolean default null)
returns jsonb language sql security invoker set search_path='' as $$
 select hearth_private.manage_members(target,add_access)
$$;
revoke all on function public.household_access(text,boolean), hearth_private.manage_members(text,boolean) from public,anon;
grant execute on function public.household_access(text,boolean), hearth_private.manage_members(text,boolean) to authenticated;

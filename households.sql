-- After membership.sql. Run as one transaction.
create table hearth_private.households(
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 60),
 original boolean not null default false
);
alter table hearth_private.households enable row level security;
revoke all on hearth_private.households from public,anon,authenticated;
insert into hearth_private.households(name,original) values('Mulberry',true);
drop index hearth_private.one_household_owner;
alter table hearth_private.members drop constraint members_pkey,
 add column household_id uuid references hearth_private.households;
update hearth_private.members set household_id=(select id from hearth_private.households);
alter table hearth_private.members add primary key(user_id,household_id);
create unique index one_household_owner on hearth_private.members(household_id) where is_owner;
create index household_people on hearth_private.members(household_id);
create or replace function hearth_private.verified_account() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
   select from auth.users u
   join auth.sessions s on s.user_id=u.id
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
revoke all on function hearth_private.verified_account() from public,anon,authenticated;
-- The tab sends its selection in the CORS-safe Supabase client metadata.
-- Never trust that selection without a membership check. Old clients can
-- only use the original home, even if they join another one later.
create function hearth_private.current_home() returns uuid language sql stable security definer set search_path='' as $$
 with request as (select coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','') info)
 select h.id from hearth_private.households h join hearth_private.members m on m.household_id=h.id cross join request
 where m.user_id=auth.uid() and (select hearth_private.verified_account())
 and case when info like 'hearth/%' then info='hearth/'||h.id::text else h.original end
$$;
create or replace function hearth_private.active_member() returns boolean language sql stable security definer set search_path='' as $$
 select hearth_private.verified_account() and exists(select from hearth_private.members where user_id=auth.uid())
$$;
-- Realtime authorizes WAL records without a PostgREST HTTP request.
create function hearth_private.shopping_visible(h uuid) returns boolean language sql stable security definer set search_path='' as $$
 select nullif(current_setting('request.method',true),'') is null
 and exists(select from hearth_private.members where user_id=auth.uid() and household_id=h)
$$;
revoke all on function hearth_private.current_home(),hearth_private.shopping_visible(uuid) from public,anon;
grant execute on function hearth_private.current_home(),hearth_private.shopping_visible(uuid) to authenticated;
do $$
declare t text; initial uuid:=(select id from hearth_private.households);
begin
 foreach t in array array['notes','note_folders','pantry_items','recipes','recipe_ingredients','meal_plans','grocery_items','cooking_history'] loop
   execute format('alter table public.%I add column household_id uuid not null default %L references hearth_private.households(id)',t,initial);
   execute format('alter table public.%I alter column household_id set default hearth_private.current_home()',t);
   execute format('create unique index on public.%I(household_id,id)',t);
   execute format('create policy home_scope on public.%I as restrictive for all to authenticated using (household_id=(select hearth_private.current_home()) %s) with check(household_id=(select hearth_private.current_home()))',t,
    case when t='grocery_items' then 'or hearth_private.shopping_visible(household_id)' else '' end);
 end loop;
end $$;
drop index public.folder_siblings;
create unique index folder_siblings on public.note_folders(household_id,user_id,parent_id,lower(btrim(name))) nulls not distinct;
alter table public.note_folders add unique(household_id,id,user_id),
 drop constraint note_folders_parent_id_user_id_fkey,
 add foreign key(household_id,parent_id,user_id) references public.note_folders(household_id,id,user_id);
alter table public.notes drop constraint notes_folder_id_user_id_fkey,
 add foreign key(household_id,folder_id,user_id) references public.note_folders(household_id,id,user_id) on delete set null(folder_id);
alter table public.recipe_ingredients drop constraint recipe_ingredients_recipe_id_fkey, add constraint recipe_ingredients_recipe_id_fkey foreign key(household_id,recipe_id) references public.recipes(household_id,id) on delete cascade;
alter table public.recipe_ingredients drop constraint recipe_ingredients_pantry_id_fkey, add constraint recipe_ingredients_pantry_id_fkey foreign key(household_id,pantry_id) references public.pantry_items(household_id,id) on delete set null(pantry_id);
alter table public.meal_plans drop constraint meal_plans_recipe_id_fkey, add constraint meal_plans_recipe_id_fkey foreign key(household_id,recipe_id) references public.recipes(household_id,id) on delete set null(recipe_id);
alter table public.grocery_items drop constraint grocery_items_added_from_recipe_fkey, add constraint grocery_items_added_from_recipe_fkey foreign key(household_id,added_from_recipe) references public.recipes(household_id,id) on delete set null(added_from_recipe);
alter table public.grocery_items drop constraint grocery_items_pantry_id_fkey, add constraint grocery_items_pantry_id_fkey foreign key(household_id,pantry_id) references public.pantry_items(household_id,id) on delete set null(pantry_id);
alter table public.cooking_history drop constraint cooking_history_meal_id_fkey, add constraint cooking_history_meal_id_fkey foreign key(household_id,meal_id) references public.meal_plans(household_id,id) on delete set null(meal_id);
create or replace function hearth_private.shared_folders() returns setof uuid language sql stable security definer set search_path='' as $$
 with recursive visible(id) as (
 select id from public.note_folders where shared and household_id=(select hearth_private.current_home())
 union select f.id from public.note_folders f join visible v on f.parent_id=v.id)
 select id from visible
$$;
create or replace function hearth_private.note_recipients() returns setof text language sql stable security definer set search_path='' as $$
 select lower(u.email) from hearth_private.members m join auth.users u on u.id=m.user_id
 join public.allowed_emails a on lower(a.email)=lower(u.email)
 where m.household_id=(select hearth_private.current_home()) and u.id<>auth.uid() order by 1
$$;
create or replace function hearth_private.manage_members(target text,add_access boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare person uuid; home uuid:=hearth_private.current_home(); owns boolean;
begin
 if not hearth_private.verified_account() then return null; end if;
 select is_owner into owns from hearth_private.members where user_id=auth.uid() and household_id=home;
 if target is not null then
   if owns is not true then raise exception 'Owner only'; end if;
   select u.id into strict person from auth.users u join public.allowed_emails a on lower(a.email)=lower(u.email)
   where lower(u.email)=lower(trim(target)) and u.email_confirmed_at is not null and u.deleted_at is null and u.id<>auth.uid();
   if add_access is true then
    insert into hearth_private.members(user_id,household_id) values(person,home) on conflict do nothing;
   elsif add_access is false then
    delete from hearth_private.members where user_id=person and household_id=home and not is_owner;
   end if;
 end if;
 return jsonb_build_object('id',home,'owner',coalesce(owns,false),
 'homes',array(select jsonb_build_object('id',h.id,'name',h.name,'owner',m.is_owner)
 from hearth_private.members m join hearth_private.households h on h.id=m.household_id where m.user_id=auth.uid() order by h.name,h.id),
 'members',array(select u.email from hearth_private.members m join auth.users u on u.id=m.user_id where owns and m.household_id=home and not m.is_owner));
end $$;
create function hearth_private.new_home(title text) returns uuid language plpgsql security definer set search_path='' as $$
declare home uuid;
begin
 if not hearth_private.verified_account() then raise exception 'Verified account required'; end if;
 insert into hearth_private.households(name) values(trim(title)) returning id into home;
 insert into hearth_private.members(user_id,household_id,is_owner) values(auth.uid(),home,true);
 return home;
end $$;
create function public.create_household(title text) returns uuid language sql security invoker set search_path='' as $$
 select hearth_private.new_home(title)
$$;
revoke all on function hearth_private.new_home(text),public.create_household(text) from public,anon;
grant execute on function hearth_private.new_home(text),public.create_household(text) to authenticated;
notify pgrst,'reload schema';

-- Run after household.sql and notes.sql. Keep this schema outside the Data API.
create schema if not exists hearth_private;
revoke all on schema hearth_private from public,anon;
grant usage on schema hearth_private to authenticated;
revoke all on public.allowed_emails from anon,authenticated;
revoke execute on function public.check_allowed_email() from public,anon,authenticated;
alter function public.check_allowed_email() set search_path='';
create function hearth_private.active_member() returns boolean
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
revoke all on function hearth_private.active_member() from public,anon;
grant execute on function hearth_private.active_member() to authenticated;
do $$
declare t text;
begin
 foreach t in array array['notes','grocery_items','recipes','recipe_ingredients','pantry_items'] loop
 execute format('revoke all on public.%I from anon',t);
 execute format('create policy active_household on public.%I as restrictive for all to authenticated using ((select hearth_private.active_member())) with check ((select hearth_private.active_member()))',t);
 end loop;
end $$;
alter function public.note_recipients() set schema hearth_private;
create or replace function hearth_private.note_recipients() returns setof text
language sql stable security definer set search_path='' as $$
 select lower(email) from public.allowed_emails
 where lower(email)<>lower(auth.jwt()->>'email') and (select hearth_private.active_member())
 order by 1
$$;
create function public.note_recipients() returns setof text
language sql stable security invoker set search_path='' as $$
 select hearth_private.note_recipients()
$$;
revoke execute on function public.note_recipients() from public,anon;
grant execute on function public.note_recipients() to authenticated;

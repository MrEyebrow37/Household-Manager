alter table public.notes
 add column folder text not null default '',
 add column checklist jsonb not null default '[]' check (jsonb_typeof(checklist)='array'),
 add column shared_email text,
 add constraint single_audience check (not is_shared or shared_email is null),
 alter column is_shared set default false;
grant update(folder,checklist,shared_email) on public.notes to authenticated;

create function public.note_recipients() returns setof text
language sql stable security definer set search_path='' as $$
 select lower(email) from public.allowed_emails
 where lower(email) <> lower(auth.jwt()->>'email')
 and exists(select from public.allowed_emails where lower(email)=lower(auth.jwt()->>'email'))
 order by 1
$$;
revoke all on function public.note_recipients() from public,anon;
grant execute on function public.note_recipients() to authenticated;

create function public.guard_note_access() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.user_id is distinct from new.user_id or
 (old.user_id is distinct from auth.uid() and
 (old.is_shared is distinct from new.is_shared or old.shared_email is distinct from new.shared_email)))
 then raise exception 'Only the owner can change sharing'; end if;
 if new.shared_email is not null and (tg_op='INSERT' or new.shared_email is distinct from old.shared_email)
 and new.shared_email not in (select public.note_recipients())
 then raise exception 'Choose a household member'; end if;
 return new;
end $$;
create trigger guard_note_access before insert or update on public.notes
 for each row execute function public.guard_note_access();
alter policy "Users can view own or shared notes" on public.notes to authenticated
 using (user_id=auth.uid() or is_shared or shared_email=lower(auth.jwt()->>'email'));
alter policy "Users can update own or shared notes" on public.notes to authenticated
 using (user_id=auth.uid() or is_shared or shared_email=lower(auth.jwt()->>'email'))
 with check (user_id=auth.uid() or is_shared or shared_email=lower(auth.jwt()->>'email'));

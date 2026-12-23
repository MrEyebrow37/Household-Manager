-- After households.sql. Only authenticated ciphertext is persisted.
create table hearth_private.calendar_links(
 household_id uuid primary key references hearth_private.households(id) on delete cascade,
 sealed text not null check(length(sealed) between 30 and 8192)
);
alter table hearth_private.calendar_links enable row level security;
revoke all on hearth_private.calendar_links from public,anon,authenticated;
create function hearth_private.calendar_link(replacement text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare home uuid:=hearth_private.current_home(); owns boolean;
begin
 if home is null then raise exception 'Select a household'; end if;
 select is_owner into strict owns from hearth_private.members where household_id=home and user_id=auth.uid();
 if replacement is not null then
  if not owns then raise exception 'Owner only'; end if;
  if replacement='' then delete from hearth_private.calendar_links where household_id=home;
  else insert into hearth_private.calendar_links values(home,replacement)
    on conflict(household_id) do update set sealed=excluded.sealed;
  end if;
 end if;
 return jsonb_build_object('home',home,'owner',owns,'account',auth.uid(),
 'sealed',(select sealed from hearth_private.calendar_links where household_id=home));
end $$;
create function public.calendar_link(replacement text default null) returns jsonb
language sql security invoker set search_path='' as $$ select hearth_private.calendar_link(replacement) $$;
revoke all on function public.calendar_link(text),hearth_private.calendar_link(text) from public,anon;
grant execute on function public.calendar_link(text),hearth_private.calendar_link(text) to authenticated;
notify pgrst,'reload schema';

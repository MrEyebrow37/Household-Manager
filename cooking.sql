create table public.cooking_history(
 id uuid primary key default gen_random_uuid(),
 meal_id uuid references public.meal_plans(id) on delete set null,
 title text not null, planned_date date not null, slot text not null,
 batches numeric not null check(batches>0 and batches<=100),
 deductions jsonb not null,
 cooked_at timestamptz not null default now(),
 undone_at timestamptz
);
create unique index one_cooking_per_meal on public.cooking_history(meal_id) where undone_at is null;
create index history_by_time on public.cooking_history(cooked_at desc);
alter table public.cooking_history enable row level security;
revoke all on public.cooking_history from public,anon,authenticated;
grant select, insert(meal_id,batches,deductions), update(undone_at) on public.cooking_history to authenticated;
create policy household_history on public.cooking_history for all to authenticated
using ((select hearth_private.active_member())) with check ((select hearth_private.active_member()));

create function hearth_private.record_cooking() returns trigger language plpgsql security invoker set search_path='' as $$
declare m public.meal_plans; p public.pantry_items; r record; saved jsonb:='[]'::jsonb; undo boolean:=tg_op='UPDATE';
begin
 if undo then
  if old.undone_at is not null or new.undone_at is null then raise exception 'Cooking already undone.'; end if;
  new.undone_at:=clock_timestamp();
 else
  select * into strict m from public.meal_plans where id=new.meal_id for update;
  if exists(select from public.cooking_history where meal_id=m.id and undone_at is null) then raise exception 'Already cooked. Refresh the planner.'; end if;
  new.planned_date:=m.meal_date;new.slot:=m.slot;
  new.title:=coalesce((select title from public.recipes where id=m.recipe_id),m.title);
 end if;
 if jsonb_typeof(new.deductions) is distinct from 'array' then raise exception 'Invalid ingredients';end if;
 for r in select * from jsonb_to_recordset(new.deductions) as d(id uuid,amount numeric,unit text,expected numeric) order by id loop
  if r.amount is null or r.amount<=0 or r.amount::text in ('NaN','Infinity') then raise exception 'Check amounts';end if;
  select * into p from public.pantry_items where id=r.id for update;
  if not found or coalesce(p.unit,'')<>coalesce(r.unit,'') or p.tracking_mode<>'quantity' then raise exception 'An item was removed or changed units or tracking mode. Check the pantry before retrying.';end if;
  if not undo and (p.quantity is distinct from r.expected or p.quantity<r.amount) then raise exception 'Check the latest stock for % and reopen the meal.',p.name;end if;
  update public.pantry_items set quantity=quantity+(case when undo then r.amount else -r.amount end),updated_at=clock_timestamp() where id=p.id;
  if not found then raise exception 'Cannot update pantry.';end if;
  saved:=saved||jsonb_build_array(jsonb_build_object('id',p.id,'name',p.name,'unit',p.unit,'amount',r.amount,'expected',p.quantity));
 end loop;
 if not undo then new.deductions:=saved;end if;
 return new;
end $$;
create trigger cooking_apply before insert or update of undone_at on public.cooking_history for each row execute function hearth_private.record_cooking();
create function hearth_private.protect_cooked_meal() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select from public.cooking_history where meal_id=old.id and undone_at is null) then raise exception 'Undo cooking before editing or removing this meal.';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger protect_cooked before update or delete on public.meal_plans for each row execute function hearth_private.protect_cooked_meal();
revoke all on function hearth_private.record_cooking(),hearth_private.protect_cooked_meal() from public,anon,authenticated;

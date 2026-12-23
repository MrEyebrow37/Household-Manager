create table public.meal_plans (
 id uuid primary key default gen_random_uuid(),
 meal_date date not null,
 slot text not null default 'Dinner' check(slot in ('Breakfast','Lunch','Dinner','Snack')),
 recipe_id uuid references public.recipes(id) on delete set null,
 title text not null check(length(trim(title)) between 1 and 200),
 batches numeric not null default 1 check (batches>0 and batches<=100),
 created_at timestamptz not null default now()
);
create index meal_week on public.meal_plans(meal_date);
create index meal_recipe on public.meal_plans(recipe_id);
alter table public.meal_plans enable row level security;
revoke all on public.meal_plans from public,anon,authenticated;
grant select,insert,update,delete on public.meal_plans to authenticated;
create policy household_plans on public.meal_plans for all to authenticated
 using ((select hearth_private.active_member())) with check ((select hearth_private.active_member()));

-- Recheck totals under a lock so repeat submissions only fill the remaining gap.
create function public.fill_weekly_groceries(lines jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare line record; target_id uuid; already numeric; changed int:=0;
begin
 perform pg_advisory_xact_lock(51841970);
 for line in select * from jsonb_to_recordset(lines) as t(pantry_id uuid,item_name text,unit text,category text,goal numeric)
 loop
  if line.goal is null or line.goal<=0 or coalesce(trim(line.item_name),'')='' then raise exception 'Check grocery quantities and names'; end if;
  select coalesce(sum(quantity),0),(array_agg(id order by created_at,id) filter(where not is_checked))[1] into already,target_id
  from public.grocery_items g where
    (g.pantry_id=line.pantry_id or (g.pantry_id is null and lower(trim(g.item_name))=lower(trim(line.item_name))))
    and lower(trim(coalesce(g.unit,'')))=lower(trim(coalesce(line.unit,'')));
  if already>=line.goal then continue;end if;
  if target_id is null then
   insert into public.grocery_items(pantry_id,item_name,unit,category,quantity) values(line.pantry_id,line.item_name,line.unit,coalesce(line.category,'Other'),line.goal-already);
  else
   update public.grocery_items set quantity=quantity+line.goal-already,pantry_id=line.pantry_id where id=target_id and not is_checked;
   if not found then raise exception 'Shopping list changed. Reopen the review.';end if;
  end if;
  changed:=changed+1;
 end loop;
 return changed;
end $$;
revoke all on function public.fill_weekly_groceries(jsonb) from public,anon;
grant execute on function public.fill_weekly_groceries(jsonb) to authenticated;

alter table public.pantry_items add column category text not null default 'Other';
create index pantry_match_idx on public.pantry_items(lower(btrim(name)),lower(btrim(coalesce(unit,''))));

create function public.adjust_stock(target uuid, delta integer) returns public.pantry_items
language plpgsql security invoker set search_path='' as $$
declare result public.pantry_items;
begin
 if delta is null or delta not in (-1,1) then raise exception 'Choose plus or minus one'; end if;
 update public.pantry_items set quantity=greatest(0,coalesce(quantity,0)+delta),
 in_stock=coalesce(quantity,0)+delta>0, updated_at=clock_timestamp()
 where id=target returning * into strict result;
 return result;
end $$;

create function public.stock_checked(ids uuid[]) returns integer
language plpgsql security invoker set search_path='' as $$
declare g record; dest uuid; moved int:=0;
begin
 perform pg_advisory_xact_lock(51841970);
 for g in select * from public.grocery_items where is_checked and id=any(ids) order by id for update loop
  if g.quantity is null or g.quantity<=0 or btrim(g.item_name)='' then raise exception 'Check grocery names and quantities before moving'; end if;
  select id into dest from public.pantry_items
    where lower(btrim(name))=lower(btrim(g.item_name))
    and lower(btrim(coalesce(unit,'')))=lower(btrim(coalesce(g.unit,'')))
    order by in_stock desc,updated_at desc,id limit 1 for update;
  if found then
    update public.pantry_items set quantity=coalesce(quantity,0)+g.quantity,in_stock=true,updated_at=clock_timestamp()
    where id=dest;
  else
    insert into public.pantry_items(name,quantity,unit,category,location,in_stock)
    values(btrim(g.item_name),g.quantity,btrim(coalesce(g.unit,'')),coalesce(g.category,'Other'),
      case when g.category='Frozen' then 'freezer'
      when g.category in ('Dairy & eggs','Meat & seafood') then 'fridge'
      when g.category in ('Paper, plastic & household','Cleaning & laundry','Medicine & supplements','Hygiene') then 'other'
      else 'pantry' end,true);
  end if;
  if not found then raise exception 'Could not stock item'; end if;
  delete from public.grocery_items where id=g.id and is_checked;
  if not found then raise exception 'Could not remove item'; end if;
  moved:=moved+1;
 end loop;
 return moved;
end $$;
revoke all on function public.stock_checked(uuid[]),public.adjust_stock(uuid,integer) from public,anon;
grant execute on function public.stock_checked(uuid[]),public.adjust_stock(uuid,integer) to authenticated;

alter table public.recipe_ingredients add column pantry_id uuid references public.pantry_items(id) on delete set null;
alter table public.grocery_items add column pantry_id uuid references public.pantry_items(id) on delete set null;
create index recipe_pantry_idx on public.recipe_ingredients(pantry_id);
create index grocery_pantry_idx on public.grocery_items(pantry_id);

with names as (
 select distinct p.id,lower(trim(n)) as key from public.pantry_items p
 cross join lateral unnest(array[p.name]||p.ingredient_aliases) n where trim(n)<>''
), unique_names as (select key,(array_agg(id))[1] as id from names group by key having count(*)=1)
update public.recipe_ingredients r set pantry_id=u.id from unique_names u where lower(trim(r.item_name))=u.key;
with matches as (select g.id,(array_agg(p.id))[1] as pid from public.grocery_items g join public.pantry_items p
 on lower(trim(g.item_name))=lower(trim(p.name)) and coalesce(g.unit,'')=coalesce(p.unit,'')
 group by g.id having count(*)=1)
update public.grocery_items g set pantry_id=m.pid from matches m where g.id=m.id;

create function public.grocery_link_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare p public.pantry_items;
begin
 if new.pantry_id is not null then
 select * into strict p from public.pantry_items where id=new.pantry_id for share;
 if coalesce(new.unit,'')<>coalesce(p.unit,'') then raise exception 'Stock unit changed. Refresh and check the amount.'; end if;
 new.item_name:=p.name;
 new.category:=p.category;
 end if;
 return new;
end $$;
create trigger validate_grocery_link before insert or update of pantry_id,item_name,unit on public.grocery_items for each row execute function public.grocery_link_guard();

create function public.refresh_grocery_links() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(old.unit,'')<>coalesce(new.unit,'') and exists(select from public.grocery_items where pantry_id=new.id) then
 raise exception 'Finish or remove linked groceries before changing this stock unit.';
 end if;
 if (new.name,new.category) is distinct from (old.name,old.category) then
 update public.grocery_items set item_name=new.name,category=new.category where pantry_id=new.id;
 end if;
 return new;
end $$;
create trigger update_grocery_links after update of name,category,unit on public.pantry_items for each row execute function public.refresh_grocery_links();
revoke all on function public.grocery_link_guard(),public.refresh_grocery_links() from public,anon,authenticated;
create or replace function public.save_categorized_recipe(rid uuid, name text, steps text, minutes integer, ingredients jsonb, folder text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if rid is null then
  insert into public.recipes(title,instructions,prep_minutes,created_by,category)
  values(name,steps,minutes,auth.uid(),folder) returning id into rid;
 else
  update public.recipes set title=name,instructions=steps,prep_minutes=minutes,category=folder where id=rid;
  if not found then raise exception 'Recipe no longer available'; end if;
  delete from public.recipe_ingredients where recipe_id=rid;
 end if;
 insert into public.recipe_ingredients(recipe_id,item_name,quantity,unit,position,pantry_id)
 select rid,v->>'item_name',(v->>'quantity')::numeric,v->>'unit',idx,(v->>'pantry_id')::uuid
 from jsonb_array_elements(ingredients) with ordinality as i(v,idx);
end $$;
revoke all on function public.save_categorized_recipe(uuid,text,text,integer,jsonb,text) from public,anon;
grant execute on function public.save_categorized_recipe(uuid,text,text,integer,jsonb,text) to authenticated;
create or replace function public.adjust_to_buy(target uuid, delta integer) returns numeric
language plpgsql security invoker set search_path='' as $$
declare
 p public.pantry_items;
 g record;
 remaining numeric:=1;
 total numeric;
begin
 if delta is null or delta not in (-1,1) then raise exception 'Use +1 or -1'; end if;
 perform pg_advisory_xact_lock(51841970);
 select * into strict p from public.pantry_items where id=target;
 for g in select id,quantity from public.grocery_items
   where not is_checked and (pantry_id is null or pantry_id=p.id) and lower(trim(item_name))=lower(trim(p.name))
   and lower(trim(coalesce(unit,'')))=lower(trim(coalesce(p.unit,'')))
   order by added_from_recipe nulls first,created_at desc,id for update
 loop
   if delta=1 then
     update public.grocery_items set quantity=quantity+1 where id=g.id;
     remaining:=0;
   elsif g.quantity<=remaining then
     delete from public.grocery_items where id=g.id;
     remaining:=remaining-g.quantity;
   else
     update public.grocery_items set quantity=quantity-remaining where id=g.id;
     remaining:=0;
   end if;
   exit when remaining=0;
 end loop;
 if delta=1 and remaining=1 then
   insert into public.grocery_items(item_name,quantity,unit,category,is_checked,pantry_id) values(p.name,1,p.unit,p.category,false,p.id);
 end if;
 select coalesce(sum(quantity),0) into total from public.grocery_items
   where not is_checked and (pantry_id is null or pantry_id=p.id) and lower(trim(item_name))=lower(trim(p.name))
   and lower(trim(coalesce(unit,'')))=lower(trim(coalesce(p.unit,'')));
 return total;
end $$;
revoke all on function public.adjust_to_buy(uuid,integer) from public,anon;
grant execute on function public.adjust_to_buy(uuid,integer) to authenticated;
create or replace function public.stock_checked(ids uuid[]) returns integer
language plpgsql security invoker set search_path='' as $$
declare g record; dest uuid; moved int:=0;
begin
 perform pg_advisory_xact_lock(51841970);
 for g in select * from public.grocery_items where is_checked and id=any(ids) order by id for update loop
  if g.quantity is null or g.quantity<=0 or btrim(g.item_name)='' then raise exception 'Check grocery names and quantities before moving'; end if;
  select id into dest from public.pantry_items
    where (g.pantry_id is null or id=g.pantry_id) and lower(btrim(name))=lower(btrim(g.item_name))
    and lower(btrim(coalesce(unit,'')))=lower(btrim(coalesce(g.unit,'')))
    order by in_stock desc,updated_at desc,id limit 1 for update;
  if found then
    update public.pantry_items set quantity=coalesce(quantity,0)+g.quantity,in_stock=true,updated_at=clock_timestamp()
    where id=dest;
  else
    if g.pantry_id is not null then raise exception 'Linked supply changed. Refresh and retry.'; end if;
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


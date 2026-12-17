create function public.adjust_to_buy(target uuid, delta integer) returns numeric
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
   where not is_checked and lower(trim(item_name))=lower(trim(p.name))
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
   insert into public.grocery_items(item_name,quantity,unit,category,is_checked) values(p.name,1,p.unit,p.category,false);
 end if;
 select coalesce(sum(quantity),0) into total from public.grocery_items
   where not is_checked and lower(trim(item_name))=lower(trim(p.name))
   and lower(trim(coalesce(unit,'')))=lower(trim(coalesce(p.unit,'')));
 return total;
end $$;
revoke all on function public.adjust_to_buy(uuid,integer) from public,anon;
grant execute on function public.adjust_to_buy(uuid,integer) to authenticated;

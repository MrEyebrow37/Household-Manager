alter table public.recipes add column category text not null default 'Meals' check (category in ('Meals','Sides','Desserts'));
alter table public.recipe_ingredients add column position integer not null default 0;
create index recipe_ingredients_order_idx on public.recipe_ingredients(recipe_id,position);
create function public.save_categorized_recipe(rid uuid, name text, steps text, minutes integer, ingredients jsonb, folder text)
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
 insert into public.recipe_ingredients(recipe_id,item_name,quantity,unit,position)
 select rid,v->>'item_name',(v->>'quantity')::numeric,v->>'unit',idx
 from jsonb_array_elements(ingredients) with ordinality as i(v,idx);
end $$;
revoke all on function public.save_categorized_recipe(uuid,text,text,integer,jsonb,text) from public,anon;
grant execute on function public.save_categorized_recipe(uuid,text,text,integer,jsonb,text) to authenticated;

-- Apply once after the original schema.
begin;
grant select,insert,update,delete on public.grocery_items,public.pantry_items,public.recipes,public.recipe_ingredients,public.notes to authenticated;
alter policy "Users can view own or shared notes" on public.notes to authenticated;
alter policy "Users can update own or shared notes" on public.notes to authenticated;
revoke all on public.notes from anon;
revoke update on public.notes from authenticated;
grant update(title,content,is_shared,tags,updated_at) on public.notes to authenticated;
create or replace function public.save_recipe(rid uuid, name text, steps text, minutes int, ingredients jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if rid is null then
 insert into public.recipes(title,instructions,prep_minutes,created_by) values(name,steps,minutes,auth.uid()) returning id into rid;
 else
 update public.recipes set title=name,instructions=steps,prep_minutes=minutes where id=rid;
 if not found then raise exception 'Recipe no longer available'; end if;
 delete from public.recipe_ingredients where recipe_id=rid;
 end if;
 insert into public.recipe_ingredients(recipe_id,item_name,quantity,unit)
 select rid,item_name,quantity,unit from jsonb_to_recordset(ingredients) as i(item_name text,quantity numeric,unit text);
end $$;
revoke execute on function public.save_recipe from public,anon;
grant execute on function public.save_recipe to authenticated;
commit;

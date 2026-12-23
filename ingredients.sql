-- Use each existing pantry UUID as the master ingredient identifier.
alter table public.pantry_items
 add column tracking_mode text not null default 'quantity' check(tracking_mode in ('quantity','status','manual')),
 add column stock_level text not null default 'out' check(stock_level in ('good','low','out')),
 add column package_size numeric not null default 1 check(package_size>0),
 add column minimum_stock numeric not null default 0 check(minimum_stock>=0),
 add column grams_per_cup numeric check(grams_per_cup>0),
 add column ingredient_aliases text[] not null default '{}';

update public.pantry_items set
 tracking_mode=case
 when category in ('Paper, plastic & household','Cleaning & laundry','Medicine & supplements','Hygiene') then 'manual'
 when category='Spices, condiments & sauces' or lower(name) in ('baking soda','honey','peanut butter') then 'status'
 else 'quantity' end,
 stock_level=case when quantity>0 then 'good' else 'out' end,
 unit=case
 when lower(name)='milk' then 'gal'
 when lower(name)='butter' then 'stick'
 when lower(name) in ('heavy cream','half and half','chicken broth','goat kefir','coconut milk') then 'fl oz'
 when category='Meat & seafood' or lower(name) in ('flour','rice','sugar') then 'lb'
 when lower(name) in ('shredded cheese','grated parmesan cheese','sour cream','pasta','spinach','tortellini','block cheese','chocolate chips') then 'oz'
 else '' end,
 package_size=case lower(name) when 'eggs' then 12 when 'butter' then 4 when 'rice' then 5 when 'flour' then 5 when 'sugar' then 4 when 'heavy cream' then 16 when 'half and half' then 32 when 'chicken broth' then 32 when 'shredded cheese' then 8 when 'sour cream' then 16 when 'pasta' then 16 when 'tortellini' then 19 when 'bananas' then 6 else 1 end,
 grams_per_cup=case lower(name) when 'flour' then 120 when 'sugar' then 200 when 'butter' then 226.796185 end,
 ingredient_aliases=case lower(name)
 when 'eggs' then array['egg']
 when 'ground beef' then array['80/20 ground beef','ground beef (93/7)']
 when 'cream cheese' then array['cream cheese, cubed','cream cheese, softened','cream cheese (cut into cubes)']
 when 'bananas' then array['ripe bananas']
 when 'onions' then array['small onion','onion (chopped)','medium yellow onions, halved']
 when 'cilantro' then array['chopped cilantro','small bunch cilantro']
 when 'green onions' then array['sliced green onions','thinly sliced scallions (50 g)']
 when 'shrimp' then array['large shrimp, peeled and deveined']
 when 'tortellini' then array['bag of tortellini']
 when 'grated parmesan cheese' then array['Parmesan']
 when 'garlic' then array['garlic, minced','cloves garlic, minced']
 when 'worcestershire sauce' then array['Worcestershire']
 else '{}'::text[] end
where quantity=0 and coalesce(unit,'')='';

create function public.sync_pantry_level() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.tracking_mode='status' then
   if tg_op='UPDATE' and new.quantity>old.quantity and new.stock_level=old.stock_level then new.stock_level:='good'; end if;
   new.in_stock:=new.stock_level<>'out';
 else
   new.in_stock:=coalesce(new.quantity,0)>0;
   new.stock_level:=case when not new.in_stock then 'out' when new.quantity<=new.minimum_stock then 'low' else 'good' end;
 end if;
 return new;
end $$;
revoke all on function public.sync_pantry_level() from public,anon,authenticated;
create trigger pantry_level before insert or update of quantity,tracking_mode,stock_level,minimum_stock on public.pantry_items for each row execute function public.sync_pantry_level();

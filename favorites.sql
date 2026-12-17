alter table public.pantry_items add column favorite boolean not null default false;
update public.pantry_items set favorite=true where lower(name) in ('milk','eggs','bread','bananas','apples','butter','rice','coffee');

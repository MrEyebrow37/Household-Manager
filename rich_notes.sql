-- Legacy clients still see searchable text and task rows.
alter table public.notes add column rich_body jsonb
 check (rich_body is null or (rich_body->>'type'='doc' and jsonb_typeof(rich_body->'content')='array'));
grant insert(rich_body),update(rich_body) on public.notes to authenticated;
create function hearth_private.note_legacy_edit() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.rich_body is not distinct from old.rich_body and
 (new.content is distinct from old.content or new.checklist is distinct from old.checklist)
 then raise exception 'Refresh Mulberry before editing this formatted note.'; end if;
 return new;
end $$;
create trigger protect_formatted_notes before update of content,checklist on public.notes
 for each row when (old.rich_body is not null) execute function hearth_private.note_legacy_edit();
notify pgrst,'reload schema';

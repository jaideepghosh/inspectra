alter table inspections
  add column if not exists is_draft boolean;

update inspections
set is_draft = true
where is_draft is null;

alter table inspections
  alter column is_draft set default true,
  alter column is_draft set not null;

create index if not exists inspections_user_drafts_idx
  on inspections (user_id, updated_at desc)
  where is_draft = true;

alter table inspections
  add column if not exists revision bigint not null default 0;

create table if not exists inspection_members (
  inspection_id text not null,
  user_id text not null,
  joined_at timestamptz not null default now(),
  primary key (inspection_id, user_id)
);

create index if not exists inspection_members_user_idx
  on inspection_members (user_id, inspection_id);

create table if not exists inspection_changes (
  inspection_id text not null,
  revision bigint not null,
  mutation_id text not null,
  user_id text not null,
  field_path text not null,
  value jsonb not null,
  changed_at timestamptz not null default now(),
  primary key (inspection_id, revision),
  unique (inspection_id, mutation_id)
);

create index if not exists inspection_changes_poll_idx
  on inspection_changes (inspection_id, revision);

insert into inspection_members (inspection_id, user_id)
select id, user_id
from inspections
on conflict (inspection_id, user_id) do nothing;

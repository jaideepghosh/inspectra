create table if not exists inspections (
  user_id text not null,
  id text not null,
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  vehicle jsonb not null,
  checklist jsonb not null,
  mandatory_photos jsonb not null,
  current_step integer not null default 0,
  current_section integer not null default 0,
  is_active boolean not null default true,
  started_at timestamptz not null,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create unique index if not exists inspections_one_active_per_user
  on inspections (user_id) where is_active = true;

create table if not exists saved_reports (
  user_id text not null,
  id text not null,
  inspection_id text not null,
  saved_at timestamptz not null,
  inspection jsonb not null,
  primary key (user_id, id),
  unique (user_id, inspection_id)
);

create table if not exists vehicle_defaults (
  user_id text not null,
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  details jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, vehicle_type)
);

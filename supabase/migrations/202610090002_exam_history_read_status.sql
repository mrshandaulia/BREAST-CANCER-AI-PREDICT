alter table public.exam_records
  add column if not exists is_read boolean not null default true;

alter table public.exam_records
  alter column is_read set default false;

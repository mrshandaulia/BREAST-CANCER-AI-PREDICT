create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null default '',
  role text not null default 'doctor' check (role in ('doctor', 'admin')),
  status text not null default 'Aktif' check (status in ('Aktif', 'Nonaktif')),
  title text not null default 'Sp.PA',
  sip text not null default '',
  str text not null default '',
  contact_email text not null default '',
  institution text not null default '',
  specialty text not null default 'Patologi Anatomi',
  profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles
    where id = auth.uid() and role = 'admin' and status = 'Aktif'
  );
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_profiles
    where id = auth.uid() and status = 'Aktif'
  );
$$;

create or replace function public.create_user_profile()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.user_profiles (id, username, full_name, title, sip, contact_email, institution, specialty, profile)
  values (
    new.id,
    coalesce(metadata->>'username', split_part(new.email, '@', 1)),
    coalesce(metadata->>'full_name', ''),
    coalesce(metadata->>'title', 'Sp.PA'),
    coalesce(metadata->>'sip', ''),
    coalesce(metadata->>'contact_email', ''),
    coalesce(metadata->>'institution', ''),
    coalesce(metadata->>'specialty', 'Patologi Anatomi'),
    coalesce(metadata->'profile', '{}'::jsonb)
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_user_profile();

insert into public.user_profiles (id, username, full_name)
select id, coalesce(raw_user_meta_data->>'username', split_part(email, '@', 1)), coalesce(raw_user_meta_data->>'full_name', '')
from auth.users
on conflict (id) do nothing;

create table if not exists public.exam_records (
  id uuid primary key default gen_random_uuid(),
  scan_id text not null unique,
  user_id uuid not null,
  patient_name text not null,
  medical_record_no text not null,
  sample_name text not null,
  image_path text not null,
  predicted_subtype text not null,
  predicted_category text not null,
  confidence numeric not null,
  magnification text not null,
  model_used text not null,
  gemini_explanation text not null default '',
  doctor_notes text not null default '',
  status text not null default 'Terverifikasi',
  prediction_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  context_id text,
  sender text not null check (sender in ('user', 'gemini', 'system')),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists exam_records_user_created_idx on public.exam_records (user_id, created_at desc);
create index if not exists chat_messages_user_context_created_idx on public.chat_messages (user_id, context_id, created_at);

alter table public.user_profiles enable row level security;
alter table public.exam_records enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "Profiles visible to owner and admins" on public.user_profiles;
create policy "Profiles visible to owner and admins" on public.user_profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists "Users update own profile data" on public.user_profiles;
create policy "Users update own profile data" on public.user_profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and role = 'doctor');

drop policy if exists "Users read own exams and admins read all" on public.exam_records;
create policy "Users read own exams and admins read all" on public.exam_records
  for select to authenticated using ((user_id = auth.uid() and public.is_active_user()) or public.is_admin());
drop policy if exists "Users create own exams" on public.exam_records;
create policy "Users create own exams" on public.exam_records
  for insert to authenticated with check (user_id = auth.uid() and public.is_active_user());
drop policy if exists "Users update own exams" on public.exam_records;
create policy "Users update own exams" on public.exam_records
  for update to authenticated using (user_id = auth.uid() and public.is_active_user()) with check (user_id = auth.uid() and public.is_active_user());
drop policy if exists "Users delete own exams" on public.exam_records;
create policy "Users delete own exams" on public.exam_records
  for delete to authenticated using (user_id = auth.uid() and public.is_active_user());

drop policy if exists "Users manage own chat history" on public.chat_messages;
create policy "Users manage own chat history" on public.chat_messages
  for all to authenticated using (user_id = auth.uid() and public.is_active_user()) with check (user_id = auth.uid() and public.is_active_user());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinical-images', 'clinical-images', false, 10485760, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Users read own clinical images" on storage.objects;
create policy "Users read own clinical images" on storage.objects
  for select to authenticated using (
    bucket_id = 'clinical-images' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user()
  );
drop policy if exists "Users upload own clinical images" on storage.objects;
create policy "Users upload own clinical images" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'clinical-images' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user()
  );
drop policy if exists "Users delete own clinical images" on storage.objects;
create policy "Users delete own clinical images" on storage.objects
  for delete to authenticated using (
    bucket_id = 'clinical-images' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user()
  );

grant select, insert, update, delete on public.exam_records to authenticated;
grant select, insert, update, delete on public.chat_messages to authenticated;
grant select, update on public.user_profiles to authenticated;

-- Jalankan setelah membuat user admin pertama melalui Supabase Auth:
-- update public.user_profiles set role = 'admin' where username = 'monica';
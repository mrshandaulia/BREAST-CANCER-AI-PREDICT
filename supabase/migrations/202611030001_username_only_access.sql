-- Login hanya dengan nama pengguna: aplikasi tidak lagi memakai Supabase Auth,
-- sehingga profil tidak terikat ke auth.users dan kebijakan RLS tidak memakai auth.uid().

alter table public.user_profiles
  drop constraint if exists user_profiles_id_fkey;

alter table public.user_profiles
  alter column id set default gen_random_uuid();

update public.user_profiles
set username = lower(trim(username));

-- user_profiles
drop policy if exists "Users read own profile" on public.user_profiles;
drop policy if exists "Users update own profile data" on public.user_profiles;
drop policy if exists "Username access read profiles" on public.user_profiles;
drop policy if exists "Username access create profiles" on public.user_profiles;
drop policy if exists "Username access update profiles" on public.user_profiles;
create policy "Username access read profiles" on public.user_profiles
  for select to anon, authenticated using (true);
create policy "Username access create profiles" on public.user_profiles
  for insert to anon, authenticated with check (role = 'doctor' and status = 'Aktif');
create policy "Username access update profiles" on public.user_profiles
  for update to anon, authenticated using (true) with check (role = 'doctor');

-- exam_records
drop policy if exists "Users read own exams" on public.exam_records;
drop policy if exists "Users create own exams" on public.exam_records;
drop policy if exists "Users update own exams" on public.exam_records;
drop policy if exists "Users delete own exams" on public.exam_records;
drop policy if exists "Username access manage exams" on public.exam_records;
create policy "Username access manage exams" on public.exam_records
  for all to anon, authenticated using (true) with check (true);

-- chat_messages
drop policy if exists "Users manage own chat history" on public.chat_messages;
drop policy if exists "Username access manage chat history" on public.chat_messages;
create policy "Username access manage chat history" on public.chat_messages
  for all to anon, authenticated using (true) with check (true);

-- storage: bucket clinical-images
drop policy if exists "Users read own clinical images" on storage.objects;
drop policy if exists "Users upload own clinical images" on storage.objects;
drop policy if exists "Users delete own clinical images" on storage.objects;
drop policy if exists "Username access read clinical images" on storage.objects;
drop policy if exists "Username access upload clinical images" on storage.objects;
drop policy if exists "Username access delete clinical images" on storage.objects;
create policy "Username access read clinical images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'clinical-images');
create policy "Username access upload clinical images" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'clinical-images');
create policy "Username access delete clinical images" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'clinical-images');

grant select, insert, update on public.user_profiles to anon, authenticated;
grant select, insert, update, delete on public.exam_records to anon, authenticated;
grant select, insert, update, delete on public.chat_messages to anon, authenticated;

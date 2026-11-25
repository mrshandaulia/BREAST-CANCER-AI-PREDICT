update public.user_profiles
set role = 'doctor',
    status = 'Nonaktif'
where role = 'admin';

alter table public.user_profiles
  drop constraint if exists user_profiles_role_check;

alter table public.user_profiles
  add constraint user_profiles_role_check check (role = 'doctor');

drop policy if exists "Profiles visible to owner and admins" on public.user_profiles;
drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile" on public.user_profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "Users read own exams and admins read all" on public.exam_records;
drop policy if exists "Users read own exams" on public.exam_records;
create policy "Users read own exams" on public.exam_records
  for select to authenticated using (user_id = auth.uid() and public.is_active_user());

drop function if exists public.is_admin();

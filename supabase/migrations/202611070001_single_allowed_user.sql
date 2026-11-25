-- Hanya marshanda@dokter.id yang boleh masuk. Semua pengguna lama beserta
-- data pemeriksaan dan riwayat chat mereka dihapus.

-- Profil tidak lagi terikat ke auth.users (sama seperti username_only_access).
alter table public.user_profiles
  drop constraint if exists user_profiles_id_fkey;
alter table public.user_profiles
  alter column id set default gen_random_uuid();

insert into public.user_profiles (id, username, role, status)
values (gen_random_uuid(), 'marshanda@dokter.id', 'doctor', 'Aktif')
on conflict (username) do update set role = 'doctor', status = 'Aktif';

-- exam_records tidak memiliki foreign key ke user_profiles, jadi dihapus manual.
delete from public.exam_records
where user_id not in (
  select id from public.user_profiles where username = 'marshanda@dokter.id'
);

-- chat_messages ikut terhapus lewat on delete cascade.
delete from public.user_profiles
where username <> 'marshanda@dokter.id';

-- Akun Supabase Auth lama tidak lagi dipakai aplikasi.
delete from auth.users;

-- Pengguna baru tidak bisa lagi dibuat dari aplikasi.
drop policy if exists "Username access create profiles" on public.user_profiles;
revoke insert on public.user_profiles from anon, authenticated;

-- Mencegah profil diganti nama menjadi pengguna lain.
alter table public.user_profiles
  drop constraint if exists user_profiles_allowed_username;
alter table public.user_profiles
  add constraint user_profiles_allowed_username check (username = 'marshanda@dokter.id');

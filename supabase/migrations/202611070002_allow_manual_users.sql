-- Pengguna boleh ditambahkan manual lewat Dashboard/SQL Editor.
-- Aplikasi tetap tidak bisa membuat profil sendiri (insert dari anon sudah dicabut).
alter table public.user_profiles
  drop constraint if exists user_profiles_allowed_username;

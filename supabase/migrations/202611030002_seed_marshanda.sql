insert into public.user_profiles (username)
values ('marshanda@dokter.id')
on conflict (username) do update set status = 'Aktif';

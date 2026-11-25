# Supabase setup

1. The app accepts `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (already used by this workspace), or their `VITE_` equivalents. Never put the service-role key in a browser-exposed variable or browser code.
2. Apply the migrations in order, including `migrations/202610090001_persistent_clinical_data.sql`, `migrations/202610090002_exam_history_read_status.sql`, `migrations/202610290001_doctor_only_access.sql`, `migrations/202611030001_username_only_access.sql`, `migrations/202611030002_seed_marshanda.sql`, `migrations/202611070001_single_allowed_user.sql`, and `migrations/202611070002_allow_manual_users.sql`, in the Supabase SQL Editor (or run `supabase db push` after linking the project).
3. If the `admin-doctors` Edge Function was previously deployed, remove it with `supabase functions delete admin-doctors`. It is no longer used; do not configure or expose a service-role key in the frontend.
4. Doctor profiles, images, predictions, notes, and chat messages are stored in the tables/bucket created by the migrations.

## Username-only login

The app has no password authentication. A user signs in with a username only; it identifies who is using the app. Only usernames that already exist in `user_profiles` can sign in; the app cannot create profiles itself. The `single_allowed_user` migration removed all old users except `marshanda@dokter.id`. Add new users from the Supabase Dashboard (Table Editor or SQL Editor) with a lowercase `username`, `role = 'doctor'` and `status = 'Aktif'`. Unknown usernames and profiles with status `Nonaktif` are refused.

Because there is no authentication, the `username_only_access` migration opens the tables and the `clinical-images` bucket to the publishable (anon) key. Anyone with the app URL can read or change all stored data, so do not store real patient data in this mode.
-- Paket 9 · Kinerja pemuatan absensi & setoran (Buku Absensi lambat 10–15 detik, sesekali statement timeout).
--
-- Penyebab:
--   1. Policy SELECT memanggil is_admin_of_org(organization_id) untuk SETIAP baris. Fungsi itu SECURITY DEFINER
--      (tidak di-inline) dan menjalankan beberapa query access_grants, jadi semester berisi puluhan ribu baris
--      berarti puluhan ribu panggilan.
--   2. Aplikasi membaca per 1.000 baris dengan urutan (attendance_date, id); belum ada indeks yang cocok
--      untuk musammi_attendance_records maupun urutan dengan id.
--
-- Perbaikan:
--   1. Setiap policy SELECT diberi cabang cepat di depan: bila baris milik lembaga aktif pengguna dan pengguna
--      admin (atau superadmin dengan sesi bantuan) di lembaga itu. Semua pemanggilan di cabang ini tidak memakai
--      kolom baris dan dibungkus (select …), sehingga dihitung SEKALI per query (initplan), bukan per baris.
--      Cabang lama tetap ada di belakangnya, jadi hak akses TIDAK bertambah: cabang cepat hanya bagian dari
--      is_admin_of_org(organization_id) / has_active_support_session(organization_id, false).
--   2. Indeks (organization_id, tanggal, id) untuk pembacaan bertahap.
--
-- Rollback: jalankan ulang definisi policy lama (supabase_saas_v2_migration.sql bagian policy V2 dan
-- 2026_11_27_05_f2_tabel_v2_pendukung.sql) lalu drop index idx_*_org_tanggal_id di bawah.

begin;

-- Cabang cepat: dihitung sekali per query.
create or replace function public.boleh_baca_lembaga_aktif()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select o.org
  from (select public.get_my_org_id() as org) o
  where o.org is not null
    and (public.is_admin_of_org(o.org) or public.has_active_support_session(o.org, false));
$$;
revoke all on function public.boleh_baca_lembaga_aktif() from anon, public;
grant execute on function public.boleh_baca_lembaga_aktif() to authenticated, service_role;

-- attendance_records
drop policy if exists attendance_records_role_select on public.attendance_records;
create policy attendance_records_role_select on public.attendance_records
  for select to authenticated
  using (
    organization_id = (select public.boleh_baca_lembaga_aktif())
    or public.is_admin_of_org(organization_id)
    or public.has_active_support_session(organization_id, false)
    or public.is_musammi_assigned_to_halaqah(organization_id, halaqah_id)
  );

-- musammi_attendance_records
drop policy if exists musammi_attendance_select on public.musammi_attendance_records;
create policy musammi_attendance_select on public.musammi_attendance_records
  for select to authenticated
  using (
    organization_id = (select public.boleh_baca_lembaga_aktif())
    or public.is_admin_of_org(organization_id)
    or public.has_active_support_session(organization_id, false)
    or public.is_musammi_assigned_to_halaqah(organization_id, halaqah_id)
  );
-- Policy tulis "for all" juga ikut dievaluasi saat SELECT; pisahkan agar SELECT tidak menghitung ulang per baris.
drop policy if exists musammi_attendance_write on public.musammi_attendance_records;
drop policy if exists musammi_attendance_insert on public.musammi_attendance_records;
drop policy if exists musammi_attendance_update on public.musammi_attendance_records;
drop policy if exists musammi_attendance_delete on public.musammi_attendance_records;
create policy musammi_attendance_insert on public.musammi_attendance_records for insert to authenticated
  with check (public.is_admin_of_org(organization_id));
create policy musammi_attendance_update on public.musammi_attendance_records for update to authenticated
  using (public.is_admin_of_org(organization_id))
  with check (public.is_admin_of_org(organization_id));
create policy musammi_attendance_delete on public.musammi_attendance_records for delete to authenticated
  using (public.is_admin_of_org(organization_id));

-- recitation_entries
drop policy if exists recitation_entries_role_select on public.recitation_entries;
create policy recitation_entries_role_select on public.recitation_entries
  for select to authenticated
  using (
    organization_id = (select public.boleh_baca_lembaga_aktif())
    or public.is_admin_of_org(organization_id)
    or public.has_active_support_session(organization_id, false)
    or public.is_musammi_assigned_to_halaqah(organization_id, halaqah_id)
  );

-- Indeks untuk pembacaan bertahap (urut tanggal lalu id).
create index if not exists idx_attendance_records_org_tanggal_id
  on public.attendance_records (organization_id, attendance_date, id);
create index if not exists idx_musammi_attendance_org_tanggal_id
  on public.musammi_attendance_records (organization_id, attendance_date, id);
create index if not exists idx_recitation_entries_org_tanggal_id
  on public.recitation_entries (organization_id, recitation_date, id);

commit;

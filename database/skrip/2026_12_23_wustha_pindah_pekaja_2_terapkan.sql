-- =====================================================================
-- Paket 20a · Santri Wustha PP Kalibagor yang sudah pindah ke PP Pekaja
-- LANGKAH 2 dari 2: TERAPKAN. Jalankan setelah memeriksa LANGKAH 1.
-- Aman diulang (santri yang sudah non-aktif tidak tersentuh lagi).
--
-- Yang diubah, hanya untuk santri sasaran (kriteria sama dengan LANGKAH 1):
--   - santri.status = 'inactive'
--   - kelas tahun ajaran aktif (student_enrollments): status 'transferred', ditutup, catatan "Pindah ke PP Pekaja"
--   - keanggotaan halaqah yang masih terbuka: ditutup per tanggal absensi terakhir santri (status 'removed')
-- Absensi, nilai, dan rekap lama TIDAK diubah.
--
-- Cadangan sebelum diubah: public.cadangan_wustha_pindah_20261223_santri / _kelas / _halaqah.
-- MEMBATALKAN:
--   update public.halaqah_student_memberships m set valid_to = c.valid_to, status = c.status
--     from public.cadangan_wustha_pindah_20261223_halaqah c where c.id = m.id;
--   update public.student_enrollments e set status = c.status, enrollment_status = c.enrollment_status,
--          effective_to = c.effective_to, left_at = c.left_at, notes = c.notes
--     from public.cadangan_wustha_pindah_20261223_kelas c where c.id = e.id;
--   update public.santri s set status = c.status from public.cadangan_wustha_pindah_20261223_santri c where c.id = s.id;
--   (jalankan update santri TERAKHIR; keanggotaan yang dibuka lagi tidak ditutup ulang oleh trigger)
-- =====================================================================

begin;

create temp table sasaran on commit drop as
with p as (select '6691f836-c394-4356-88c7-66d97deaeab7'::uuid as org),
th as (select y.id from public.academic_years y, p where y.organization_id = p.org and y.is_active)
select s.id as santri_id, e.id as enrollment_id,
       (select max(a.attendance_date) from public.attendance_records a where a.santri_id = s.id) as absen_terakhir
  from public.santri s, p
  join public.student_enrollments e on e.organization_id = p.org
 where s.organization_id = p.org and e.student_id = s.id and e.academic_year_id in (select id from th)
   and e.effective_to is null and lower(coalesce(e.marhalah_name, e.marhalah)) in ('wustha', 'wustho')
   and public.fn_status_santri_aktif(s.status)
   and not exists (select 1 from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
                    where m.student_id = s.id and m.status = 'active' and m.valid_to is null
                      and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
                      and h.academic_year_id in (select id from th))
   and not exists (select 1 from public.attendance_records a where a.santri_id = s.id and a.attendance_date >= '2026-07-01');

-- Cadangan
create table if not exists public.cadangan_wustha_pindah_20261223_santri as select s.* from public.santri s where false;
create table if not exists public.cadangan_wustha_pindah_20261223_kelas as select e.* from public.student_enrollments e where false;
create table if not exists public.cadangan_wustha_pindah_20261223_halaqah as select m.* from public.halaqah_student_memberships m where false;
alter table public.cadangan_wustha_pindah_20261223_santri enable row level security;
alter table public.cadangan_wustha_pindah_20261223_kelas enable row level security;
alter table public.cadangan_wustha_pindah_20261223_halaqah enable row level security;

insert into public.cadangan_wustha_pindah_20261223_santri
select s.* from public.santri s join sasaran t on t.santri_id = s.id
 where not exists (select 1 from public.cadangan_wustha_pindah_20261223_santri c where c.id = s.id);
insert into public.cadangan_wustha_pindah_20261223_kelas
select e.* from public.student_enrollments e join sasaran t on t.enrollment_id = e.id
 where not exists (select 1 from public.cadangan_wustha_pindah_20261223_kelas c where c.id = e.id);
insert into public.cadangan_wustha_pindah_20261223_halaqah
select m.* from public.halaqah_student_memberships m join sasaran t on t.santri_id = m.student_id
 where m.status = 'active' and m.valid_to is null
   and not exists (select 1 from public.cadangan_wustha_pindah_20261223_halaqah c where c.id = m.id);

-- 1. Tutup keanggotaan halaqah lama per absensi terakhir (sebelum status diubah, agar trigger tidak memakai tanggal hari ini)
update public.halaqah_student_memberships m
   set status = 'removed', valid_to = greatest(m.valid_from, coalesce(t.absen_terakhir, m.valid_from))
  from sasaran t
 where m.student_id = t.santri_id and m.status = 'active' and m.valid_to is null;

-- 2. Tutup kelas tahun ajaran aktif
update public.student_enrollments e
   set status = 'transferred', enrollment_status = 'transferred',
       effective_to = greatest(e.effective_from, coalesce(t.absen_terakhir, e.effective_from)),
       left_at = greatest(coalesce(e.enrolled_at, e.effective_from), coalesce(t.absen_terakhir, e.effective_from)),
       notes = btrim(coalesce(e.notes, '') || ' Pindah ke PP Pekaja (absen terakhir ' || coalesce(t.absen_terakhir::text, '-') || ').')
  from sasaran t
 where e.id = t.enrollment_id;

-- 3. Nonaktifkan santri
update public.santri s set status = 'inactive' from sasaran t where s.id = t.santri_id;

select count(*) as santri_dinonaktifkan,
       (select count(*) from public.cadangan_wustha_pindah_20261223_halaqah c join sasaran t on t.santri_id = c.student_id) as keanggotaan_ditutup
  from sasaran;

commit;

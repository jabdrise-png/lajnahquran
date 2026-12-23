-- =====================================================================
-- Paket 20a · Santri Wustha PP Kalibagor yang sudah pindah ke PP Pekaja
-- LANGKAH 1 dari 2: PRATINJAU (hanya membaca, tidak mengubah apa pun)
--
-- Sasaran: santri PP Al Faruq As Salafy Kalibagor yang
--   - berstatus aktif,
--   - tercatat di marhalah Wustha pada tahun ajaran aktif,
--   - TIDAK punya keanggotaan berjalan di halaqah aktif tahun ajaran aktif, dan
--   - TIDAK diabsen sejak 1 Juli 2026.
-- Mereka akan dinonaktifkan dengan keterangan "Pindah ke PP Pekaja". Keanggotaan halaqah lama
-- ditutup per tanggal absensi terakhir santri itu. Data santri di PP Pekaja tidak tersentuh.
-- Santri Wustha yang masih punya halaqah tahun ini / masih diabsen TIDAK diubah (lihat bagian 3).
-- Jalankan sesudah migrasi final. Lalu jalankan LANGKAH 2 (…_2_terapkan.sql).
-- =====================================================================

-- 1. Ringkasan per kelas
with p as (select '6691f836-c394-4356-88c7-66d97deaeab7'::uuid as org),
th as (select y.id from public.academic_years y, p where y.organization_id = p.org and y.is_active),
wustha as (
  select s.id, s.nama, coalesce(e.class_name, e.kelas) as kelas,
         (select max(a.attendance_date) from public.attendance_records a where a.santri_id = s.id) as absen_terakhir,
         exists (select 1 from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
                  where m.student_id = s.id and m.status = 'active' and m.valid_to is null
                    and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
                    and h.academic_year_id in (select id from th)) as punya_halaqah_th_ini
    from public.santri s, p
    join public.student_enrollments e on e.organization_id = p.org
   where s.organization_id = p.org and e.student_id = s.id and e.academic_year_id in (select id from th)
     and e.effective_to is null and lower(coalesce(e.marhalah_name, e.marhalah)) in ('wustha', 'wustho')
     and public.fn_status_santri_aktif(s.status)
)
select kelas,
       count(*) filter (where not punya_halaqah_th_ini and (absen_terakhir is null or absen_terakhir < '2026-07-01')) as akan_dinonaktifkan,
       count(*) filter (where punya_halaqah_th_ini or absen_terakhir >= '2026-07-01') as dibiarkan,
       max(absen_terakhir) as absen_terakhir_terbaru
  from wustha group by kelas order by kelas;

-- 2. Daftar santri yang akan dinonaktifkan
with p as (select '6691f836-c394-4356-88c7-66d97deaeab7'::uuid as org),
th as (select y.id from public.academic_years y, p where y.organization_id = p.org and y.is_active)
select s.id, s.nama, coalesce(e.class_name, e.kelas) as kelas,
       (select max(a.attendance_date) from public.attendance_records a where a.santri_id = s.id) as absen_terakhir,
       (select count(*) from public.halaqah_student_memberships m where m.student_id = s.id and m.status = 'active' and m.valid_to is null) as keanggotaan_lama_ditutup
  from public.santri s, p
  join public.student_enrollments e on e.organization_id = p.org
 where s.organization_id = p.org and e.student_id = s.id and e.academic_year_id in (select id from th)
   and e.effective_to is null and lower(coalesce(e.marhalah_name, e.marhalah)) in ('wustha', 'wustho')
   and public.fn_status_santri_aktif(s.status)
   and not exists (select 1 from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
                    where m.student_id = s.id and m.status = 'active' and m.valid_to is null
                      and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
                      and h.academic_year_id in (select id from th))
   and not exists (select 1 from public.attendance_records a where a.santri_id = s.id and a.attendance_date >= '2026-07-01')
 order by 3, 2;

-- 3. Santri Wustha yang DIBIARKAN (masih punya halaqah tahun ini atau masih diabsen) — putuskan manual
with p as (select '6691f836-c394-4356-88c7-66d97deaeab7'::uuid as org),
th as (select y.id from public.academic_years y, p where y.organization_id = p.org and y.is_active)
select s.id, s.nama, coalesce(e.class_name, e.kelas) as kelas,
       (select max(a.attendance_date) from public.attendance_records a where a.santri_id = s.id) as absen_terakhir,
       (select string_agg(h.nama, ', ') from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
         where m.student_id = s.id and m.status = 'active' and m.valid_to is null
           and coalesce(h.is_active, true) and not coalesce(h.is_archived, false) and h.academic_year_id in (select id from th)) as halaqah_tahun_ini
  from public.santri s, p
  join public.student_enrollments e on e.organization_id = p.org
 where s.organization_id = p.org and e.student_id = s.id and e.academic_year_id in (select id from th)
   and e.effective_to is null and lower(coalesce(e.marhalah_name, e.marhalah)) in ('wustha', 'wustho')
   and public.fn_status_santri_aktif(s.status)
   and (exists (select 1 from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
                 where m.student_id = s.id and m.status = 'active' and m.valid_to is null
                   and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
                   and h.academic_year_id in (select id from th))
        or exists (select 1 from public.attendance_records a where a.santri_id = s.id and a.attendance_date >= '2026-07-01'))
 order by 3, 2;

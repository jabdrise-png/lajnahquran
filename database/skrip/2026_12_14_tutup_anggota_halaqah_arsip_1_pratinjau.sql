-- =====================================================================
-- Paket 20 · Rapikan data lama, LANGKAH 1 dari 2: PRATINJAU (hanya membaca, tidak mengubah apa pun)
--
-- Santri yang masih tercatat aktif di halaqah yang sudah diarsipkan akan dikeluarkan per
-- TANGGAL ABSENSI TERAKHIR halaqah itu (cadangan: akhir periode rekap terakhir, lalu tanggal
-- halaqah terakhir diubah). Tanggal keluar tidak pernah sebelum tanggal masuk santri.
-- Jalankan file ini dulu, periksa hasilnya, baru jalankan LANGKAH 2 (…_2_terapkan.sql).
-- =====================================================================

with arsip as (
  select h.id, h.organization_id, h.nama, h.jenis, h.updated_at::date as diubah
    from public.halaqah h
   where not coalesce(h.is_active, true) or coalesce(h.is_archived, false)
), akhir as (
  select a.*,
         (select max(r.attendance_date) from public.attendance_records r where r.halaqah_id = a.id) as absensi_terakhir,
         (select max(p.end_date) from public.period_recaps pr join public.evaluation_periods p on p.id = pr.period_id where pr.halaqah_id = a.id) as rekap_terakhir
    from arsip a
), rencana as (
  select k.*, coalesce(k.absensi_terakhir, k.rekap_terakhir, k.diubah) as tanggal_keluar,
         case when k.absensi_terakhir is not null then 'absensi terakhir'
              when k.rekap_terakhir is not null then 'rekap terakhir'
              else 'tanggal diarsipkan' end as dasar
    from akhir k
)
select r.nama as halaqah, r.jenis, r.tanggal_keluar, r.dasar,
       count(m.id) as santri_akan_dikeluarkan
  from rencana r
  join public.halaqah_student_memberships m
    on m.halaqah_id = r.id and m.valid_to is null and m.status = 'active'
 group by r.nama, r.jenis, r.tanggal_keluar, r.dasar
 order by r.nama;

-- Ringkasan total
select count(*) as keanggotaan_akan_ditutup, count(distinct m.student_id) as santri, count(distinct m.halaqah_id) as halaqah
  from public.halaqah_student_memberships m
  join public.halaqah h on h.id = m.halaqah_id
 where m.valid_to is null and m.status = 'active'
   and (not coalesce(h.is_active, true) or coalesce(h.is_archived, false));

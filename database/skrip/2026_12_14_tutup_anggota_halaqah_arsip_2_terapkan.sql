-- =====================================================================
-- Paket 20 · Rapikan data lama, LANGKAH 2 dari 2: TERAPKAN
-- Jalankan setelah memeriksa LANGKAH 1. Aman diulang (baris yang sudah ditutup tidak tersentuh lagi).
--
-- Sebelum mengubah, semua baris yang akan diubah disalin ke tabel cadangan
-- public.cadangan_anggota_halaqah_arsip_20261214. Untuk MEMBATALKAN:
--   update public.halaqah_student_memberships m set valid_to = c.valid_to, status = c.status
--     from public.cadangan_anggota_halaqah_arsip_20261214 c where c.id = m.id;
--   delete from public.halaqah_arsip_anggota where sumber = 'rapikan_data_lama';
-- Prasyarat: migrasi 2026_12_14_01_halaqah_arsip_anggota.sql sudah dijalankan.
-- =====================================================================

begin;

create table if not exists public.cadangan_anggota_halaqah_arsip_20261214 as
  select m.* from public.halaqah_student_memberships m where false;
alter table public.cadangan_anggota_halaqah_arsip_20261214 enable row level security;  -- tidak terbaca dari aplikasi

create temp table rencana_tutup on commit drop as
with arsip as (
  select h.id, h.organization_id, h.updated_at::date as diubah
    from public.halaqah h
   where not coalesce(h.is_active, true) or coalesce(h.is_archived, false)
), akhir as (
  select a.id, a.organization_id,
         coalesce((select max(r.attendance_date) from public.attendance_records r where r.halaqah_id = a.id),
                  (select max(p.end_date) from public.period_recaps pr join public.evaluation_periods p on p.id = pr.period_id where pr.halaqah_id = a.id),
                  a.diubah) as tanggal_keluar
    from arsip a
)
select m.id as membership_id, m.organization_id, m.halaqah_id, m.student_id,
       greatest(m.valid_from, k.tanggal_keluar) as ditutup
  from akhir k
  join public.halaqah_student_memberships m on m.halaqah_id = k.id and m.valid_to is null and m.status = 'active';

insert into public.cadangan_anggota_halaqah_arsip_20261214
select m.* from public.halaqah_student_memberships m join rencana_tutup r on r.membership_id = m.id
 where not exists (select 1 from public.cadangan_anggota_halaqah_arsip_20261214 c where c.id = m.id);

update public.halaqah_student_memberships m
   set valid_to = r.ditutup, status = 'ended'
  from rencana_tutup r
 where r.membership_id = m.id;

insert into public.halaqah_arsip_anggota(organization_id, halaqah_id, membership_id, student_id, ditutup, sumber)
select r.organization_id, r.halaqah_id, r.membership_id, r.student_id, r.ditutup, 'rapikan_data_lama' from rencana_tutup r;

select count(*) as keanggotaan_ditutup, count(distinct student_id) as santri, count(distinct halaqah_id) as halaqah from rencana_tutup;

commit;

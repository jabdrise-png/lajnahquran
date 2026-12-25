-- =====================================================================
-- 2026_12_24_04_paket29_kelas_analitik_predikat.sql  (Paket 29)
--
--  A. Kelas santri selaras dengan tahun ajaran aktif
--     santri.marhalah/kelas/marhalah_id/kelas_id/wali_kelas_nama/musyrif_nama sempat tertinggal dari
--     student_enrollments tahun aktif (PP Kalibagor: 77 santri, mis. 1A -> 2A). 24 fungsi (analitik,
--     dashboard, wali kelas, Telegram, raport) membaca kolom santri itu. Perbaikan:
--       1. cadangkan nilai lama ke cadangan_kelas_santri_20261224, lalu selaraskan;
--       2. trigger: setiap enrollment aktif tahun aktif berubah (kenaikan, pindah kelas, impor) dan
--          setiap tahun ajaran diaktifkan -> kolom santri ikut diperbarui.
--  B. Analitik absensi
--     1. fn_absensi_basis: satu santri dihitung sekali per tanggal × waktu (mis. tercatat di Halaqah
--        Utama dan Halaqah Ujian pada Isya yang sama); dipakai catatan terbaru.
--     2. Kelengkapan "halaqah tercatat" per sesi: hanya jenis halaqah yang benar-benar dipakai pada sesi
--        itu (hari ujian tidak lagi tampil "0/21 belum lengkap").
--  C. Predikat setoran manual
--     rpc_submit_recitation_entry(+ p_predikat_manual): predikat pilihan musammi'/admin dari Tabel
--     Kelancaran; predikat hitungan sistem tetap disimpan (predikat_sistem, predikat_manual).
--  D. Sabqi & Manzil bisa dihapus (bukan bawaan terkunci lagi).
--
-- Rollback A: update santri s set marhalah=c.marhalah, kelas=c.kelas, marhalah_id=c.marhalah_id,
--   kelas_id=c.kelas_id, wali_kelas_nama=c.wali_kelas_nama, musyrif_nama=c.musyrif_nama
--   from cadangan_kelas_santri_20261224 c where c.santri_id=s.id; drop trigger trg_selaras_kelas_santri
--   on student_enrollments; drop trigger trg_selaras_kelas_tahun on academic_years.
-- Rollback B/C: jalankan ulang definisi dari 2026_12_07_02, 2026_12_23_02 dan 2026_12_06_01.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- A. Kelas santri ikut tahun ajaran aktif
-- ---------------------------------------------------------------------
create table if not exists public.cadangan_kelas_santri_20261224 (
  santri_id bigint primary key,
  organization_id uuid,
  marhalah text, kelas text, marhalah_id uuid, kelas_id uuid, wali_kelas_nama text, musyrif_nama text,
  dicadangkan_at timestamptz not null default now()
);
alter table public.cadangan_kelas_santri_20261224 enable row level security;
revoke all on public.cadangan_kelas_santri_20261224 from anon, authenticated;

-- Enrollment aktif tahun ajaran aktif per santri (satu baris; yang terbaru bila ganda)
create or replace function public.fn_enrollment_aktif_santri(p_org uuid default null, p_santri bigint default null)
returns table (santri_id bigint, marhalah text, kelas text, marhalah_id uuid, kelas_id uuid, wali text, musyrif text)
language sql stable security definer set search_path = public as $$
  select distinct on (e.student_id) e.student_id,
         nullif(btrim(coalesce(e.marhalah_name, e.marhalah)), ''), nullif(btrim(coalesce(e.class_name, e.kelas)), ''),
         coalesce(e.master_marhalah_id, e.marhalah_id), coalesce(e.master_kelas_id, e.kelas_id),
         nullif(btrim(e.wali_kelas_name), ''), nullif(btrim(e.musyrif_name), '')
  from public.student_enrollments e
  join public.academic_years y on y.id = e.academic_year_id and coalesce(y.is_active, false)
  where e.status = 'active'
    and (p_org is null or e.organization_id = p_org)
    and (p_santri is null or e.student_id = p_santri)
  order by e.student_id, e.updated_at desc nulls last, e.created_at desc nulls last;
$$;
revoke all on function public.fn_enrollment_aktif_santri(uuid, bigint) from public, anon, authenticated;

-- Target per santri: hanya santri yang NAMA marhalah/kelas (atau wali/musyrif) berbeda dari enrollment
-- aktif. ID kelas/marhalah diambil dari enrollment; bila enrollment tanpa ID, dicari dari master menurut nama.
create or replace function public.fn_target_kelas_santri(p_org uuid default null, p_santri bigint default null)
returns table (santri_id bigint, marhalah text, kelas text, marhalah_id uuid, kelas_id uuid, wali text, musyrif text)
language sql stable security definer set search_path = public as $$
  with t as (
    select s.id, s.organization_id, s.marhalah as s_m, s.kelas as s_k, s.marhalah_id as s_mid, s.kelas_id as s_kid,
           s.wali_kelas_nama as s_w, s.musyrif_nama as s_mu,
           coalesce(e.marhalah, s.marhalah) as nm, coalesce(e.kelas, s.kelas) as nk,
           e.marhalah_id as e_mid, e.kelas_id as e_kid,
           coalesce(e.wali, s.wali_kelas_nama) as nw, coalesce(e.musyrif, s.musyrif_nama) as nmu
    from public.santri s
    join public.fn_enrollment_aktif_santri(p_org, p_santri) e on e.santri_id = s.id
  ), m as (
    select t.*,
      coalesce(t.e_mid, case when t.nm is not distinct from t.s_m then t.s_mid else
        (select mm.id from public.master_marhalah mm where mm.organization_id = t.organization_id
           and lower(btrim(mm.nama)) = lower(btrim(t.nm)) limit 1) end) as mid
    from t
    where t.nm is distinct from t.s_m or t.nk is distinct from t.s_k or t.nw is distinct from t.s_w or t.nmu is distinct from t.s_mu
  )
  select m.id, m.nm, m.nk, m.mid,
    coalesce(m.e_kid, case when m.nk is not distinct from m.s_k and m.nm is not distinct from m.s_m then m.s_kid else
      (select k.id from public.master_kelas_relasi k where k.organization_id = m.organization_id
         and lower(btrim(k.nama_kelas)) = lower(btrim(m.nk))
       order by (k.marhalah_id is not distinct from m.mid) desc, (k.status = 'active') desc limit 1) end),
    m.nw, m.nmu
  from m;
$$;
revoke all on function public.fn_target_kelas_santri(uuid, bigint) from public, anon, authenticated;

create or replace function public.fn_selaraskan_kelas_santri(p_org uuid default null, p_santri bigint default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  update public.santri s
     set marhalah = t.marhalah, kelas = t.kelas, marhalah_id = t.marhalah_id, kelas_id = t.kelas_id,
         wali_kelas_nama = t.wali, musyrif_nama = t.musyrif
    from public.fn_target_kelas_santri(p_org, p_santri) t
   where s.id = t.santri_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.fn_selaraskan_kelas_santri(uuid, bigint) from public, anon, authenticated;

-- 1. cadangan + penyelarasan sekali jalan (hanya baris yang berbeda yang dicadangkan)
insert into public.cadangan_kelas_santri_20261224 (santri_id, organization_id, marhalah, kelas, marhalah_id, kelas_id, wali_kelas_nama, musyrif_nama)
select s.id, s.organization_id, s.marhalah, s.kelas, s.marhalah_id, s.kelas_id, s.wali_kelas_nama, s.musyrif_nama
from public.santri s
join public.fn_target_kelas_santri(null, null) t on t.santri_id = s.id
on conflict (santri_id) do nothing;

do $$
declare v_n int;
begin
  v_n := public.fn_selaraskan_kelas_santri(null, null);
  raise notice 'Paket 29: % santri diselaraskan dengan kelas tahun ajaran aktif.', v_n;
end $$;

-- 2. trigger penjaga
create or replace function public.fn_trg_selaras_kelas_santri()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' then
    perform public.fn_selaraskan_kelas_santri(new.organization_id, new.student_id);
  end if;
  return null;
end;
$$;
drop trigger if exists trg_selaras_kelas_santri on public.student_enrollments;
create trigger trg_selaras_kelas_santri
  after insert or update on public.student_enrollments
  for each row execute function public.fn_trg_selaras_kelas_santri();

create or replace function public.fn_trg_selaras_kelas_tahun()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.is_active, false) and not coalesce(old.is_active, false) then
    perform public.fn_selaraskan_kelas_santri(new.organization_id, null);
  end if;
  return null;
end;
$$;
drop trigger if exists trg_selaras_kelas_tahun on public.academic_years;
create trigger trg_selaras_kelas_tahun
  after update of is_active on public.academic_years
  for each row execute function public.fn_trg_selaras_kelas_tahun();

-- ---------------------------------------------------------------------
-- B1. Basis analitik: satu santri sekali per tanggal × waktu
-- ---------------------------------------------------------------------
create or replace function public.fn_absensi_basis(p_org uuid, p_mulai date, p_selesai date, p_marhalah text, p_kelas text,
  p_slot text, p_halaqah bigint[])
returns table (santri_id bigint, nama text, marhalah text, kelas text, halaqah_id bigint, tgl date, slot text,
  kode text, hadir boolean)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (a.santri_id, a.attendance_date, a.session_slot)
         a.santri_id, s.nama, s.marhalah, s.kelas, a.halaqah_id, a.attendance_date, a.session_slot,
         lower(a.status), coalesce(st.counts_as_present, false)
  from public.attendance_records a
  join public.santri s on s.id = a.santri_id
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = p_org and a.attendance_date between p_mulai and p_selesai
    and (p_halaqah is null or a.halaqah_id = any (p_halaqah))
    and (p_marhalah is null or s.marhalah = p_marhalah)
    and (p_kelas is null or s.kelas = p_kelas)
    and (p_slot is null or a.session_slot = p_slot)
  order by a.santri_id, a.attendance_date, a.session_slot, a.updated_at desc nulls last, a.id;
$$;
revoke all on function public.fn_absensi_basis(uuid, date, date, text, text, text, bigint[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- B2. Kelengkapan per sesi: jenis halaqah yang dipakai pada sesi itu
--     Diharapkan = halaqah berjenis sama dengan halaqah yang mencatat sesi itu, dijadwalkan pada waktu
--     itu, dan (aktif di tahun aktif ATAU memang mencatat sesi itu).
-- ---------------------------------------------------------------------
create or replace function public.fn_kelengkapan_sesi(p_org uuid, p_tgl date, p_slot text, p_marhalah text, p_h bigint[])
returns table (halaqah_id bigint, nama text, ada boolean)
language sql stable security definer set search_path = public as $$
  with catat as (
    select distinct a.halaqah_id from public.attendance_records a
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot
  ), jenis as (
    select distinct public.fn_kunci_jenis(h.jenis) as j from public.halaqah h join catat c on c.halaqah_id = h.id
  )
  select h.id, h.nama, (c.halaqah_id is not null)
  from public.halaqah h
  left join catat c on c.halaqah_id = h.id
  where h.organization_id = p_org
    and exists (select 1 from jenis where jenis.j is not distinct from public.fn_kunci_jenis(h.jenis))
    and (c.halaqah_id is not null or (
          coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
          and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
          and (h.waktu is null or cardinality(h.waktu) = 0 or p_slot = any (h.waktu))))
    and (p_h is null or h.id = any (p_h))
    and (p_marhalah is null or h.marhalah = p_marhalah);
$$;
revoke all on function public.fn_kelengkapan_sesi(uuid, date, text, text, bigint[]) from public, anon, authenticated;

-- rpc_analitik_sesi_daftar & rpc_analitik_sesi_kelas: kelengkapan lewat fn_kelengkapan_sesi
create or replace function public.rpc_analitik_sesi_daftar(p_mulai date, p_selesai date, p_marhalah text default null,
  p_kelas text default null, p_slot text default null, p_jenis text default null, p_batas int default 20, p_lewati int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v_total int;
  v_baris jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_selesai < p_mulai or p_selesai - p_mulai > 800 then raise exception 'Rentang tanggal tidak valid.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);

  with basis as (
    select * from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h)
  ), sesi as (
    select b.tgl, b.slot, coalesce(ss.sort_order, 100) as urut, coalesce(ss.name, b.slot) as nama,
           count(*)::int as total, count(*) filter (where b.hadir)::int as hadir
    from basis b
    left join public.session_slots ss on ss.organization_id = v_org and ss.code = b.slot
    group by b.tgl, b.slot, ss.sort_order, ss.name
  ), halaman as (
    select *, count(*) over () as semua from sesi
    order by tgl desc, urut, slot
    limit greatest(1, least(coalesce(p_batas, 20), 100)) offset greatest(0, coalesce(p_lewati, 0))
  )
  select max(semua)::int,
         jsonb_agg(jsonb_build_object(
           'tgl', hp.tgl, 'slot', hp.slot, 'nama', hp.nama, 'total', hp.total, 'hadir', hp.hadir,
           'status', (select jsonb_object_agg(kode, n) from (select b.kode, count(*)::int as n from basis b
                       where b.tgl = hp.tgl and b.slot = hp.slot group by b.kode) s),
           'halaqah', (
             select case when count(*) = 0 then null
                    else jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where k.ada)) end
             from public.fn_kelengkapan_sesi(v_org, hp.tgl, hp.slot, p_marhalah, v_h) k),
           'musammi', (
             select jsonb_build_object('status', coalesce(jsonb_object_agg(kode, n), '{}'::jsonb), 'badal', coalesce(sum(badal), 0))
             from (
               select lower(m.status) as kode, count(*)::int as n, count(*) filter (where m.is_badal)::int as badal
               from public.musammi_attendance_records m
               join public.halaqah h on h.id = m.halaqah_id
               where m.organization_id = v_org and m.attendance_date = hp.tgl and m.session_slot = hp.slot
                 and (v_h is null or m.halaqah_id = any (v_h)) and (p_marhalah is null or h.marhalah = p_marhalah)
               group by lower(m.status)
             ) ms)
         ) order by hp.tgl desc, hp.urut, hp.slot)
    into v_total, v_baris
  from halaman hp;

  return jsonb_build_object('total', coalesce(v_total, 0), 'baris', coalesce(v_baris, '[]'::jsonb));
end;
$$;
revoke all on function public.rpc_analitik_sesi_daftar(date, date, text, text, text, text, int, int) from public, anon;
grant execute on function public.rpc_analitik_sesi_daftar(date, date, text, text, text, text, int, int) to authenticated;

create or replace function public.rpc_analitik_sesi_kelas(p_tgl date, p_slot text, p_marhalah text default null,
  p_kelas text default null, p_jenis text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_tgl is null or p_slot is null then raise exception 'Sesi belum dipilih.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);

  select jsonb_build_object(
    'kelas', coalesce((
      select jsonb_agg(jsonb_build_object('marhalah', marhalah, 'kelas', kelas, 'total', total, 'hadir', hadir, 'status', status)
                       order by marhalah, kelas)
      from (
        select b.marhalah, b.kelas, count(*)::int as total, count(*) filter (where b.hadir)::int as hadir,
               (select jsonb_object_agg(kode, n) from (select b2.kode, count(*)::int as n
                  from public.fn_absensi_basis(v_org, p_tgl, p_tgl, p_marhalah, p_kelas, p_slot, v_h) b2
                  where b2.marhalah is not distinct from b.marhalah and b2.kelas is not distinct from b.kelas group by b2.kode) s) as status
        from public.fn_absensi_basis(v_org, p_tgl, p_tgl, p_marhalah, p_kelas, p_slot, v_h) b
        group by b.marhalah, b.kelas
      ) k), '[]'::jsonb),
    'musammi', (
      select jsonb_build_object('status', coalesce(jsonb_object_agg(kode, n), '{}'::jsonb), 'badal', coalesce(sum(badal), 0))
      from (
        select lower(m.status) as kode, count(*)::int as n, count(*) filter (where m.is_badal)::int as badal
        from public.musammi_attendance_records m
        join public.halaqah h on h.id = m.halaqah_id
        where m.organization_id = v_org and m.attendance_date = p_tgl and m.session_slot = p_slot
          and (v_h is null or m.halaqah_id = any (v_h)) and (p_marhalah is null or h.marhalah = p_marhalah)
        group by lower(m.status)
      ) ms),
    'halaqah', (
      select jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where z.ada),
        'belum', coalesce(jsonb_agg(z.nama order by z.nama) filter (where not z.ada), '[]'::jsonb))
      from public.fn_kelengkapan_sesi(v_org, p_tgl, p_slot, p_marhalah, v_h) z)
  ) into v;
  return v;
end;
$$;
revoke all on function public.rpc_analitik_sesi_kelas(date, text, text, text, text) from public, anon;
grant execute on function public.rpc_analitik_sesi_kelas(date, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- C. Predikat setoran manual
-- ---------------------------------------------------------------------
alter table public.recitation_entries add column if not exists predikat_sistem text;
alter table public.recitation_entries add column if not exists predikat_manual boolean not null default false;
comment on column public.recitation_entries.predikat_sistem is 'Paket 29: predikat hasil hitungan Tabel Kelancaran saat disimpan.';
comment on column public.recitation_entries.predikat_manual is 'Paket 29: true bila predikat dipilih manual oleh musammi''/admin.';

drop function if exists public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text);
create or replace function public.rpc_submit_recitation_entry(p_santri_id bigint, p_halaqah_id bigint, p_recitation_date date, p_session_slot text, p_kind text, p_surah_start_no integer, p_ayah_start integer, p_surah_end_no integer, p_ayah_end integer, p_calculated_pages numeric DEFAULT NULL::numeric, p_minor_mistakes integer DEFAULT 0, p_major_mistakes integer DEFAULT 0, p_predicate text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text, p_existing_entry_id uuid DEFAULT NULL::uuid, p_session_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_predikat_manual text DEFAULT NULL::text)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
 AS $function$
 declare
   v_caller uuid := auth.uid();
   v_org uuid;
   v_is_admin boolean;
   v_kind text;
   v_year bigint;
   v_existing public.recitation_entries%rowtype;
   v_id uuid;
   v_rev int;
   v_session uuid;
   v_pages numeric;
   v_pred record;
   v_pp text;
   v_pr boolean;
   v_sistem text;
   v_manual boolean := false;
   v_att_status text;
   v_att_name text;
   v_max_a1 int;
   v_max_a2 int;
   v_s1 int; v_a1 int; v_s2 int; v_a2 int;
 begin
   if v_caller is null then
     raise exception 'Akses ditolak: Autentikasi diperlukan.';
   end if;

   select organization_id into v_org from public.santri where id = p_santri_id;
   if v_org is null then
     raise exception 'Santri dengan ID % tidak ditemukan.', p_santri_id;
   end if;
   if p_halaqah_id is not null and not exists (
     select 1 from public.halaqah h where h.id = p_halaqah_id and h.organization_id = v_org
   ) then
     raise exception 'Halaqah % tidak ditemukan di lembaga santri ini.', p_halaqah_id;
   end if;

   v_is_admin := coalesce(public.is_admin_of_org(v_org), false);
   if not v_is_admin then
     if not public.fn_bisa_mencatat(v_org, p_halaqah_id, p_recitation_date) then
       raise exception 'Akses ditolak: Anda tidak memiliki penugasan musammi aktif untuk halaqah ini pada tanggal %.', p_recitation_date;
     end if;
   end if;

   v_kind := public.fn_recitation_kind_code(v_org, coalesce(nullif(btrim(p_kind), ''), 'ziyadah'));
   if v_kind is null then
     raise exception 'Jenis setoran "%" tidak dikenal. Tambahkan dulu di Pengaturan > Referensi Data Dasar.', p_kind using errcode = '22023';
   end if;

   -- Rentang ayat (disimpan naik; arah mundur dibalik)
   if p_surah_start_no is null or p_surah_end_no is null
      or p_surah_start_no not between 1 and 114 or p_surah_end_no not between 1 and 114 then
     raise exception 'Nomor surat harus antara 1 dan 114.';
   end if;
   if coalesce(p_ayah_start, 0) < 1 or coalesce(p_ayah_end, 0) < 1 then
     raise exception 'Nomor ayat harus lebih besar dari 0.';
   end if;
   -- Satu surat: ayat dibalik bila terbalik. Lintas surat turun (s2 < s1) disimpan apa adanya:
   -- urutan baca hafalan belakang (s1 dari ayat a1 sampai habis, surat-surat sebelumnya, s2 ayat 1..a2).
   if p_surah_end_no = p_surah_start_no and p_ayah_end < p_ayah_start then
     v_s1 := p_surah_end_no; v_a1 := p_ayah_end; v_s2 := p_surah_start_no; v_a2 := p_ayah_start;
   else
     v_s1 := p_surah_start_no; v_a1 := p_ayah_start; v_s2 := p_surah_end_no; v_a2 := p_ayah_end;
   end if;
   select ayah_count into v_max_a1 from public.quran_surahs where no = v_s1;
   select ayah_count into v_max_a2 from public.quran_surahs where no = v_s2;
   if v_a1 > v_max_a1 then
     raise exception 'Ayat % melebihi jumlah ayat surat % (% ayat).', v_a1, v_s1, v_max_a1;
   end if;
   if v_a2 > v_max_a2 then
     raise exception 'Ayat % melebihi jumlah ayat surat % (% ayat).', v_a2, v_s2, v_max_a2;
   end if;
   if coalesce(p_minor_mistakes, 0) < 0 or coalesce(p_major_mistakes, 0) < 0 then
     raise exception 'Jumlah kesalahan tidak boleh negatif.';
   end if;

   -- Halaman & predikat dihitung server
   v_pages := public.fn_halaman_setoran(v_s1, v_a1, v_s2, v_a2);
   select * into v_pred from public.fn_predikat_kelancaran(v_org, coalesce(p_major_mistakes, 0), coalesce(p_minor_mistakes, 0), v_pages);
   -- Paket 29: predikat boleh dipilih manual oleh musammi'/admin (harus dari Tabel Kelancaran lembaga)
   v_pp := v_pred.predicate; v_pr := v_pred.is_repeat; v_sistem := v_pred.predicate;
   if nullif(btrim(coalesce(p_predikat_manual, '')), '') is not null then
     select f.predicate, coalesce(f.is_repeat, false) into v_pp, v_pr
     from public.fluency_rules f
     where f.organization_id = v_org and coalesce(f.is_active, true) and lower(btrim(f.predicate)) = lower(btrim(p_predikat_manual))
     order by f.sort_order limit 1;
     if v_pp is null then
       raise exception 'Predikat "%" tidak terdaftar di Tabel Kelancaran lembaga.', p_predikat_manual using errcode = '22023';
     end if;
     v_manual := true;
   end if;

   -- BUG-12: hanya santri dengan status "boleh setor" bila sudah diabsen di waktu itu
   select r.status, coalesce(st.name, r.status) into v_att_status, v_att_name
   from public.attendance_records r
   left join public.attendance_statuses st on st.organization_id = r.organization_id and st.code = r.status
   where r.organization_id = v_org and r.santri_id = p_santri_id
     and r.attendance_date = p_recitation_date and r.session_slot = p_session_slot
     and coalesce(st.allows_recitation, r.status in ('hadir', 'terlambat')) = false
   limit 1;
   if v_att_status is not null and p_existing_entry_id is null then
     raise exception 'Santri tercatat "%" pada % %, sehingga tidak bisa setor. Ubah absensinya dulu bila keliru.',
       v_att_name, p_recitation_date, p_session_slot using errcode = '22023';
   end if;

   select id into v_year from public.academic_years where organization_id = v_org and is_active = true limit 1;

   v_session := p_session_id;
   if v_session is null and p_halaqah_id is not null then
     select id into v_session from public.halaqah_sessions
     where organization_id = v_org and halaqah_id = p_halaqah_id
       and session_date = p_recitation_date and session_slot = p_session_slot;
   end if;

   if p_idempotency_key is not null and p_existing_entry_id is null then
     select * into v_existing from public.recitation_entries
     where organization_id = v_org and idempotency_key = p_idempotency_key limit 1;
     if v_existing.id is not null then
       return jsonb_build_object('success', true, 'id', v_existing.id, 'status', v_existing.status,
         'predicate', v_existing.predicate, 'is_repeat', v_existing.is_repeat,
         'calculated_pages', v_existing.calculated_pages, 'is_duplicate_prevented', true);
     end if;
   end if;

   if p_existing_entry_id is not null then
     -- Koreksi (keputusan 26-11-2026): Admin atau musammi' yang boleh mencatat halaqah setoran itu
     -- pada tanggalnya; alasan opsional. Tetap tercatat di riwayat revisi & log audit.
     select * into v_existing from public.recitation_entries where id = p_existing_entry_id and organization_id = v_org;
     if v_existing.id is null then
       raise exception 'Catatan setoran dengan ID % tidak ditemukan.', p_existing_entry_id;
     end if;
     if not v_is_admin and not public.fn_bisa_mencatat(v_org, v_existing.halaqah_id, v_existing.recitation_date) then
       raise exception 'Akses ditolak: setoran ini bukan dari halaqah yang Anda pegang pada tanggal tersebut.' using errcode = '42501';
     end if;
     if v_existing.status = 'voided' then
       raise exception 'Setoran yang telah dibatalkan tidak dapat diubah.';
     end if;
     v_rev := coalesce(v_existing.revision_no, 1) + 1;

     update public.recitation_entries
     set session_id = coalesce(v_session, v_existing.session_id),
         halaqah_id = p_halaqah_id,
         santri_id = p_santri_id,
         recitation_date = p_recitation_date,
         session_slot = p_session_slot,
         kind = v_kind,
         surah_start_no = v_s1, ayah_start = v_a1, surah_end_no = v_s2, ayah_end = v_a2,
         calculated_pages = v_pages,
         minor_mistakes = coalesce(p_minor_mistakes, 0),
         major_mistakes = coalesce(p_major_mistakes, 0),
         predicate = v_pp,
         is_repeat = v_pr,
         predikat_sistem = v_sistem,
         predikat_manual = v_manual,
         notes = p_notes,
         review_reason = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Koreksi setoran'),
         reviewed_by = v_caller,
         reviewed_at = now(),
         revision_no = v_rev
     where id = v_existing.id;

     insert into public.recitation_revisions (
       organization_id, entry_id, recitation_entry_id, revision_no, action,
       previous_status, new_status, reason, before_snapshot, after_snapshot, actor_id, changed_by
     ) values (
       v_org, v_existing.id, v_existing.id, v_rev, 'correct', v_existing.status, v_existing.status, coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Koreksi setoran'),
       to_jsonb(v_existing),
       jsonb_build_object('kind', v_kind, 'surah_start_no', v_s1, 'ayah_start', v_a1, 'surah_end_no', v_s2, 'ayah_end', v_a2,
         'calculated_pages', v_pages, 'major_mistakes', p_major_mistakes, 'minor_mistakes', p_minor_mistakes,
         'predicate', v_pp, 'is_repeat', v_pr),
       v_caller, v_caller
     );
     v_id := v_existing.id;
   else
     insert into public.recitation_entries (
       organization_id, academic_year_id, session_id, halaqah_id, santri_id,
       recitation_date, session_slot, kind,
       surah_start_no, ayah_start, surah_end_no, ayah_end,
       calculated_pages, minor_mistakes, major_mistakes, predicate, is_repeat, predikat_sistem, predikat_manual, notes,
       status, revision_no, idempotency_key, created_by
     ) values (
       v_org, v_year, v_session, p_halaqah_id, p_santri_id,
       p_recitation_date, p_session_slot, v_kind,
       v_s1, v_a1, v_s2, v_a2,
       v_pages, coalesce(p_minor_mistakes, 0), coalesce(p_major_mistakes, 0), v_pp, v_pr, v_sistem, v_manual, p_notes,
       'accepted', 1, p_idempotency_key, v_caller
     ) returning id into v_id;
     v_rev := 1;

     insert into public.recitation_revisions (
       organization_id, entry_id, recitation_entry_id, revision_no, action,
       previous_status, new_status, reason, before_snapshot, after_snapshot, actor_id, changed_by
     ) values (
       v_org, v_id, v_id, 1, 'create', null, 'accepted', 'Setoran dicatat', '{}'::jsonb,
       jsonb_build_object('kind', v_kind, 'surah_start_no', v_s1, 'ayah_start', v_a1, 'surah_end_no', v_s2, 'ayah_end', v_a2,
         'calculated_pages', v_pages, 'predicate', v_pp, 'is_repeat', v_pr),
       v_caller, v_caller
     );
   end if;

   insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
   values (
     v_org, v_caller, case when v_is_admin then 'admin' else 'musammi' end,
     case when v_existing.id is not null then 'correct_recitation' else 'create_recitation' end,
     'recitation_entries', v_id::text, nullif(btrim(coalesce(p_reason, '')), ''),
     case when v_existing.id is not null then jsonb_build_object('predicate', v_existing.predicate, 'pages', v_existing.calculated_pages) else '{}'::jsonb end,
     jsonb_build_object('kind', v_kind, 'predicate', v_pp, 'is_repeat', v_pr, 'pages', v_pages)
   );

   return jsonb_build_object(
     'success', true, 'id', v_id, 'status', 'accepted', 'kind', v_kind, 'revision_no', v_rev,
     'calculated_pages', v_pages, 'predicate', v_pp, 'is_repeat', v_pr,
     'predikat_sistem', v_sistem, 'predikat_manual', v_manual
   );
 end;
 $function$;
revoke all on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- D. Sabqi & Manzil bukan lagi bawaan terkunci (tidak dipakai fitur mana pun)
--    Bisa dihapus selama belum dipakai setoran (trg_protect_used_kind) dan bukan jenis bawaan
--    suatu waktu halaqah (FK session_slots_default_kind_fkey). Ziyadah & Murojaah tetap terkunci.
-- ---------------------------------------------------------------------
update public.recitation_kinds set is_system = false where code in ('sabqi', 'manzil') and is_system;

create or replace function public.fn_seed_reference_data(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_i int := 0;
  v_map jsonb;
  v_slot record;
  v_kind text;
begin
  if p_org is null then
    return;
  end if;

  -- Jenis setoran bawaan (spesifikasi bagian 5)
  insert into public.recitation_kinds (organization_id, code, name, adds_memorization, counts_as_murojaah, sort_order, is_system)
  values
    (p_org, 'ziyadah',  'Ziyadah',  true,  false, 1, true),
    (p_org, 'talqin',   'Talqin',   false, false, 2, false),
    (p_org, 'murojaah', 'Murojaah', false, true,  3, true),
    (p_org, 'tamkin',   'Tamkin',   false, true,  4, false),
    (p_org, 'sabqi',    'Sabqi',    false, true,  5, false),
    (p_org, 'manzil',   'Manzil',   false, true,  6, false)
  on conflict (organization_id, code) do nothing;

  v_i := 10;
  foreach v_name in array public.fn_setting_list(p_org, 'SETORAN_SKEMA_OPTIONS') loop
    v_i := v_i + 1;
    insert into public.recitation_kinds (organization_id, code, name, adds_memorization, counts_as_murojaah, sort_order)
    values (p_org, public.fn_slug(v_name), v_name, false, true, v_i)
    on conflict (organization_id, code) do nothing;
  end loop;

  -- Status kehadiran bawaan
  insert into public.attendance_statuses (organization_id, code, name, counts_as_present, allows_recitation, sort_order, is_system)
  values
    (p_org, 'hadir',     'Hadir',     true,  true,  1, true),
    (p_org, 'terlambat', 'Terlambat', true,  true,  2, true),
    (p_org, 'izin',      'Izin',      false, false, 3, true),
    (p_org, 'sakit',     'Sakit',     false, false, 4, true),
    (p_org, 'alpa',      'Alpa',      false, false, 5, true)
  on conflict (organization_id, code) do nothing;

  v_i := 10;
  foreach v_name in array public.fn_setting_list(p_org, 'GLOBAL_ATTENDANCE_STATUS') loop
    v_i := v_i + 1;
    insert into public.attendance_statuses (organization_id, code, name, counts_as_present, allows_recitation, sort_order)
    values (p_org, public.fn_slug(v_name), v_name, false, false, v_i)
    on conflict (organization_id, code) do nothing;
  end loop;

  -- Waktu halaqah: dari pengaturan, dari halaqah & data yang sudah ada, lalu bawaan
  begin
    select value::jsonb into v_map from public.app_settings
    where organization_id = p_org and key = 'SETORAN_WAKTU_SKEMA_MAP' order by id desc limit 1;
  exception when others then
    v_map := null;
  end;

  v_i := 0;
  for v_slot in
    select name, min(ord) as ord from (
      select x as name, 10 + o as ord from unnest(public.fn_setting_list(p_org, 'GLOBAL_WAKTU_HALAQAH')) with ordinality t(x, o)
      union all select unnest(h.waktu), 50 from public.halaqah h where h.organization_id = p_org
      union all select distinct s.session_slot, 60 from public.halaqah_sessions s where s.organization_id = p_org
      union all select distinct e.session_slot, 70 from public.recitation_entries e where e.organization_id = p_org
      union all select v, o from (values ('Shubuh', 1), ('Ashar', 3), ('Isya', 5)) d(v, o)
    ) src
    where name is not null and btrim(name) <> ''
    group by name
    order by min(ord), name
  loop
    v_i := v_i + 1;
    v_kind := public.fn_slug(coalesce(v_map ->> v_slot.name, ''));
    if v_kind is null or not exists (select 1 from public.recitation_kinds k where k.organization_id = p_org and k.code = v_kind) then
      v_kind := case when lower(v_slot.name) like 'sh%' or lower(v_slot.name) like 'sub%' then 'ziyadah' else 'murojaah' end;
    end if;
    insert into public.session_slots (organization_id, code, name, default_kind_code, sort_order)
    values (p_org, v_slot.name, v_slot.name, v_kind, v_i)
    on conflict (organization_id, code) do nothing;
  end loop;

  -- Jenis halaqah (Tahap 1): per tahun ajaran, hanya dari halaqah yang sudah ada
  perform public.fn_jenis_halaqah_id(h.organization_id, h.academic_year_id, h.jenis)
  from public.halaqah h where h.organization_id = p_org and public.fn_rapikan_nama(h.jenis) is not null;

  -- Fase 3: Tabel Kelancaran bawaan (spesifikasi bagian 5; bisa diubah Admin)
  insert into public.fluency_rules (organization_id, predicate, sort_order, max_major, max_minor, is_repeat)
  values
    (p_org, 'Mumtaz',        1, 0,    1,    false),
    (p_org, 'Jayyid Jiddan', 2, 1,    3,    false),
    (p_org, 'Jayyid',        3, 1,    4,    false),
    (p_org, 'Maqbul',        4, 2,    5,    false),
    (p_org, 'Rasib',         5, null, null, true)
  on conflict (organization_id, predicate) do nothing;
end;
$$;

select public.catat_migrasi('2026_12_24_04_paket29_kelas_analitik_predikat.sql');

notify pgrst, 'reload schema';
commit;

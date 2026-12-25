-- =====================================================================
-- 2026_12_25_01_paket30_audit_lanjutan.sql  (Paket 30 · perbaikan hasil audit lengkap)
--
--  A. period_recaps.hari_halaqah: jumlah HARI (bukan sesi) santri tercatat absensi dalam periode.
--     Dipakai "bulan setara" = hari ÷ 26 untuk laju murojaah/ziyadah per bulan. Sebelumnya memakai
--     jumlah sesi, sehingga lembaga dengan 2–3 waktu halaqah sehari tercatat 2–3× lebih lambat.
--     Diisi otomatis oleh trigger setiap rekap dihitung, ditambah pengisian sekali untuk rekap lama.
--     rpc_kelas_saya ikut mengirim hari_halaqah.
--  B. rpc_dashboard_kpi + 'santri_di_halaqah' (kartu Beranda "306 santri aktif · 193 di 21 halaqah").
--
-- Aman dijalankan ulang. Rollback A: drop trigger trg_rekap_hari_halaqah on period_recaps;
--   alter table period_recaps drop column hari_halaqah. Rollback B: jalankan ulang 2026_12_05_01.
-- =====================================================================
begin;

-- A ---------------------------------------------------------------------
alter table public.period_recaps add column if not exists hari_halaqah int;
comment on column public.period_recaps.hari_halaqah is 'Paket 30: jumlah hari santri tercatat absensi dalam periode (dasar "bulan setara" = hari ÷ 26).';

create or replace function public.fn_hari_halaqah_santri(p_org uuid, p_santri bigint, p_mulai date, p_selesai date)
returns int language sql stable security definer set search_path = public as $$
  select count(distinct a.attendance_date)::int
  from public.attendance_records a
  where a.organization_id = p_org and a.santri_id = p_santri and a.attendance_date between p_mulai and p_selesai;
$$;
revoke all on function public.fn_hari_halaqah_santri(uuid, bigint, date, date) from public, anon, authenticated;

create or replace function public.fn_trg_rekap_hari_halaqah()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_mulai date; v_selesai date;
begin
  select p.start_date, p.end_date into v_mulai, v_selesai from public.evaluation_periods p where p.id = new.period_id;
  if v_mulai is not null then
    new.hari_halaqah := public.fn_hari_halaqah_santri(new.organization_id, new.santri_id, v_mulai, v_selesai);
  end if;
  return new;
end;
$$;
drop trigger if exists trg_rekap_hari_halaqah on public.period_recaps;
create trigger trg_rekap_hari_halaqah
  before insert or update of kehadiran_total, hadir_count, period_id, santri_id on public.period_recaps
  for each row execute function public.fn_trg_rekap_hari_halaqah();

-- isi sekali untuk rekap yang sudah ada (tanpa memicu trigger lain selain penghitung ini)
update public.period_recaps r
   set hari_halaqah = public.fn_hari_halaqah_santri(r.organization_id, r.santri_id, p.start_date, p.end_date)
  from public.evaluation_periods p
 where p.id = r.period_id and r.hari_halaqah is distinct from public.fn_hari_halaqah_santri(r.organization_id, r.santri_id, p.start_date, p.end_date);

-- B ---------------------------------------------------------------------
create or replace function public.rpc_dashboard_kpi(p_academic_year_id bigint, p_days integer DEFAULT 30, p_today date DEFAULT NULL::date)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE SECURITY DEFINER
  SET search_path TO 'public'
 AS $function$
 declare
   v_org uuid;
   v_today date;
   v_days int := greatest(1, coalesce(p_days, 30));
   v_cur_start date;
   v_prev_start date;
   v_prev_end date;
   v_total_santri int := 0;
   v_total_musammi int := 0;
   v_total_halaqah int := 0;
   v_di_halaqah int := 0;
   v_cur_total int := 0;
   v_cur_hadir int := 0;
   v_prev_total int := 0;
   v_prev_hadir int := 0;
   v_cur_pct int := 0;
   v_prev_pct int := 0;
   v_diff int := 0;
   v_sesi_selesai int := 0;
   v_sesi_belum int := 0;
   v_catatan_sesi text;
   v_unrecorded_halaqah jsonb := null;
   v_alpa_summary jsonb := null;
   v_pending_forms jsonb := null;
   v_repeat_count int := 0;
   v_default_slot text := '';
 begin
   if auth.uid() is null then
     raise exception 'Unauthorized';
   end if;

   select y.organization_id into v_org
   from public.academic_years y
   where y.id = p_academic_year_id;

   if v_org is null or (
     public.get_role_for_org(v_org) is null
     and not coalesce(public.has_active_support_session(v_org, false), false)
     and not coalesce(public.is_super_admin(), false)
   ) then
     raise exception 'Akses ditolak.' using errcode = '42501';
   end if;

   v_today := coalesce(p_today, public.fn_hari_ini_lembaga(v_org), current_date);
   v_cur_start := v_today - (v_days - 1);
   v_prev_start := v_today - (v_days * 2 - 1);
   v_prev_end := v_today - v_days;

   -- 1. Total Santri Aktif terdaftar pada tahun ajaran terpilih
   select count(distinct s.id) into v_total_santri
   from public.santri s
   left join public.student_enrollments se
     on se.organization_id = s.organization_id
    and se.academic_year_id = p_academic_year_id
    and coalesce(se.student_id, se.santri_id) = s.id
   where s.organization_id = v_org
     and public.fn_status_santri_aktif(s.status)
     and (
       (se.id is not null and coalesce(se.status, 'active') = 'active')
       or not exists (
         select 1
         from public.student_enrollments se2
         where se2.organization_id = v_org
           and se2.academic_year_id = p_academic_year_id
       )
     );

   -- 2. Total Musammi' pada tahun ajaran terpilih
   select count(*) into v_total_musammi
   from public.musammi m
   where m.organization_id = v_org
     and m.academic_year_id = p_academic_year_id;

   -- 3. Total Halaqah Aktif (tidak nonaktif dan tidak diarsipkan)
   select count(*) into v_total_halaqah
   from public.halaqah h
   where h.organization_id = v_org
     and h.academic_year_id = p_academic_year_id
     and coalesce(h.is_active, true)
     and not coalesce(h.is_archived, false);

   -- Paket 30: santri aktif yang benar-benar tercatat di halaqah aktif (kartu Beranda)
   select count(distinct m.student_id) into v_di_halaqah
   from public.halaqah_student_memberships m
   join public.halaqah h on h.id = m.halaqah_id
   join public.santri s on s.id = m.student_id
   where h.organization_id = v_org
     and h.academic_year_id = p_academic_year_id
     and coalesce(h.is_active, true)
     and not coalesce(h.is_archived, false)
     and m.status = 'active' and m.valid_to is null
     and public.fn_status_santri_aktif(s.status);

   -- 4. Kehadiran Santri N Hari vs N Hari Sebelumnya
   with status_hadir as (
     select lower(code) as kode, lower(name) as nama
     from public.attendance_statuses
     where organization_id = v_org and counts_as_present
   ),
   absensi_santri as (
     select
       r.attendance_date,
       lower(r.status) as st,
       (
         exists (select 1 from status_hadir sh where sh.kode = lower(r.status) or sh.nama = lower(r.status))
         or (not exists (select 1 from status_hadir) and lower(r.status) in ('hadir', 'terlambat'))
       ) as is_present
     from public.attendance_records r
     join public.santri s
       on s.id = r.santri_id
      and s.organization_id = r.organization_id
      and public.fn_status_santri_aktif(s.status)
     where r.organization_id = v_org
       and r.attendance_date between v_prev_start and v_today
   )
   select
     count(*) filter (where attendance_date between v_cur_start and v_today),
     count(*) filter (where attendance_date between v_cur_start and v_today and is_present),
     count(*) filter (where attendance_date between v_prev_start and v_prev_end),
     count(*) filter (where attendance_date between v_prev_start and v_prev_end and is_present)
   into v_cur_total, v_cur_hadir, v_prev_total, v_prev_hadir
   from absensi_santri;

   v_cur_pct := case when v_cur_total > 0 then round(100.0 * v_cur_hadir / v_cur_total)::int else 0 end;
   v_prev_pct := case when v_prev_total > 0 then round(100.0 * v_prev_hadir / v_prev_total)::int else 0 end;
   v_diff := case when v_prev_total > 0 then v_cur_pct - v_prev_pct else 0 end;

   -- 5. Sesi Hari Ini & Halaqah Pertama yang Belum Absen
   select coalesce(ss.name, '') into v_default_slot
   from public.session_slots ss
   where ss.organization_id = v_org and ss.is_active
   order by ss.sort_order asc nulls last, ss.name asc
   limit 1;

   with halaqah_aktif as (
     select
       h.id,
       h.nama,
       h.waktu,
       coalesce(
         (
           select ms.nama
           from public.halaqah_musammi_assignments a
           join public.musammi ms on ms.id = a.musammi_id and ms.organization_id = a.organization_id
           where a.organization_id = v_org
             and a.halaqah_id = h.id
             and a.is_active
             and a.status = 'active'
             and a.assignment_type = 'primary'
             and (a.valid_to is null or a.valid_to >= v_today)
           order by a.valid_from desc nulls last, a.created_at desc nulls last
           limit 1
         ),
         (select ms2.nama from public.musammi ms2 where ms2.id = h.musammi_id and ms2.organization_id = v_org limit 1),
         'Musammi'
       ) as musammi_nama,
       (
         exists (
           select 1
           from public.attendance_records ar
           join public.santri sx on sx.id = ar.santri_id and sx.organization_id = ar.organization_id and public.fn_status_santri_aktif(sx.status)
           where ar.organization_id = v_org and ar.halaqah_id = h.id and ar.attendance_date = v_today
         )
         or exists (
           select 1
           from public.musammi_attendance_records mar
           where mar.organization_id = v_org and mar.halaqah_id = h.id and mar.attendance_date = v_today
         )
       ) as sudah_absen
     from public.halaqah h
     where h.organization_id = v_org
       and h.academic_year_id = p_academic_year_id
       and coalesce(h.is_active, true)
       and not coalesce(h.is_archived, false)
   )
   select
     count(*) filter (where sudah_absen),
     (
       select jsonb_build_object(
         'halaqah_id', ha.id,
         'halaqah_nama', ha.nama,
         'musammi_nama', ha.musammi_nama,
         'slot', coalesce(ha.waktu[1], v_default_slot, '')
       )
       from halaqah_aktif ha
       where not ha.sudah_absen
       order by ha.id asc
       limit 1
     )
   into v_sesi_selesai, v_unrecorded_halaqah
   from halaqah_aktif;

   v_sesi_belum := greatest(0, v_total_halaqah - v_sesi_selesai);
   v_catatan_sesi := case
     when v_total_halaqah = 0 then 'belum ada halaqah aktif'
     when v_sesi_belum > 0 then v_sesi_belum || ' halaqah belum absen'
     else 'semua halaqah sudah absen'
   end;

   -- 6A. Tindakan 1: Ringkasan santri sering alpa pada rentang terpilih (atau keseluruhan bila rentang kosong)
   with santri_tahun as (
     select distinct s.id, s.nama
     from public.santri s
     left join public.student_enrollments se
       on se.organization_id = s.organization_id
      and se.academic_year_id = p_academic_year_id
      and coalesce(se.student_id, se.santri_id) = s.id
     where s.organization_id = v_org
       and public.fn_status_santri_aktif(s.status)
       and (
         (se.id is not null and coalesce(se.status, 'active') = 'active')
         or not exists (
           select 1
           from public.student_enrollments se2
           where se2.organization_id = v_org
             and se2.academic_year_id = p_academic_year_id
         )
       )
   ),
   ada_dalam_rentang as (
     select exists (
       select 1
       from public.attendance_records r
       join public.santri s on s.id = r.santri_id and s.organization_id = r.organization_id and public.fn_status_santri_aktif(s.status)
       where r.organization_id = v_org and r.attendance_date between v_cur_start and v_today
     ) as ada
   ),
   rekap_alpa as (
     select
       st.id,
       st.nama,
       count(*) filter (where lower(r.status) in ('alpa', 'alpha')) as jml_alpa,
       count(*) filter (where lower(r.status) = 'terlambat') as jml_terlambat
     from santri_tahun st
     join public.attendance_records r
       on r.organization_id = v_org
      and r.santri_id = st.id
     cross join ada_dalam_rentang adr
     where (not adr.ada or r.attendance_date between v_cur_start and v_today)
     group by st.id, st.nama
     having count(*) filter (where lower(r.status) in ('alpa', 'alpha')) >= 1
   )
   select
     case when count(*) > 0 then
       jsonb_build_object(
         'student_count', count(*),
         'top_nama', (select ra.nama from rekap_alpa ra order by ra.jml_alpa desc, ra.jml_terlambat desc, ra.nama asc limit 1),
         'top_alpa', (select ra.jml_alpa from rekap_alpa ra order by ra.jml_alpa desc, ra.jml_terlambat desc, ra.nama asc limit 1)
       )
     else null end
   into v_alpa_summary
   from rekap_alpa;

   -- 6B. Tindakan 3: Form evaluasi periode terakhir yang sudah selesai tetapi belum terkirim
   with periode_terakhir as (
     select ep.id, ep.name
     from public.evaluation_periods ep
     where ep.organization_id = v_org
       and (ep.academic_year_id = p_academic_year_id or ep.academic_year_id is null)
       and not coalesce(ep.needs_review, false)
       and ep.end_date < v_today
     order by ep.start_date desc, ep.end_date desc
     limit 1
   ),
   halaqah_beranggota as (
     select h.id
     from public.halaqah h
     where h.organization_id = v_org
       and h.academic_year_id = p_academic_year_id
       and coalesce(h.is_active, true)
       and not coalesce(h.is_archived, false)
       and exists (
         select 1
         from public.halaqah_student_memberships m
         join public.santri sx on sx.id = m.student_id and sx.organization_id = m.organization_id and public.fn_status_santri_aktif(sx.status)
         where m.organization_id = v_org
           and m.halaqah_id = h.id
           and m.status = 'active'
           and (m.valid_to is null or m.valid_to >= v_today)
       )
   )
   select
     case
       when pt.id is not null and (
         select count(*)
         from halaqah_beranggota hb
         where not exists (
           select 1
           from public.period_forms pf
           where pf.organization_id = v_org
             and pf.period_id = pt.id
             and pf.halaqah_id = hb.id
             and pf.status = 'submitted'
         )
       ) > 0 then
         jsonb_build_object(
           'pending_count', (
             select count(*)
             from halaqah_beranggota hb
             where not exists (
               select 1
               from public.period_forms pf
               where pf.organization_id = v_org
                 and pf.period_id = pt.id
                 and pf.halaqah_id = hb.id
                 and pf.status = 'submitted'
             )
           ),
           'period_id', pt.id,
           'period_name', pt.name
         )
       else null
     end
   into v_pending_forms
   from periode_terakhir pt;

   -- 6C. Tindakan 4: Setoran Rasib (is_repeat = true) dalam 7 hari terakhir (milik santri & halaqah aktif)
   select count(*) into v_repeat_count
   from public.recitation_entries re
   join public.santri s
     on s.id = re.santri_id
    and s.organization_id = re.organization_id
    and public.fn_status_santri_aktif(s.status)
   left join public.halaqah h
     on h.id = re.halaqah_id
    and h.organization_id = re.organization_id
   where re.organization_id = v_org
     and re.is_repeat = true
     and re.recitation_date between (v_today - 6) and v_today
     and (re.halaqah_id is null or (coalesce(h.is_active, true) and not coalesce(h.is_archived, false)));

   return jsonb_build_object(
     'total_santri_aktif', v_total_santri,
     'total_musammi', v_total_musammi,
     'total_halaqah_aktif', v_total_halaqah,
     'santri_di_halaqah', v_di_halaqah,
     'attendance_kpi', jsonb_build_object(
       'current_pct', v_cur_pct,
       'prev_pct', v_prev_pct,
       'diff', v_diff,
       'has_data', v_cur_total > 0,
       'has_prev_data', v_prev_total > 0,
       'cur_total', v_cur_total,
       'cur_hadir', v_cur_hadir
     ),
     'session_kpi', jsonb_build_object(
       'completed', v_sesi_selesai,
       'total', v_total_halaqah,
       'unrecorded_count', v_sesi_belum,
       'note', v_catatan_sesi,
       'first_unrecorded', v_unrecorded_halaqah
     ),
     'actions', jsonb_build_object(
       'alpa_summary', v_alpa_summary,
       'unrecorded_session', case when v_sesi_belum > 0 then v_unrecorded_halaqah else null end,
       'pending_period_forms', v_pending_forms,
       'repeat_recitations_count', v_repeat_count
     )
   );
 end;
 $function$;

-- A (lanjutan): rpc_kelas_saya ikut mengirim hari_halaqah untuk laju murojaah per bulan di Kelas Saya
create or replace function public.rpc_kelas_saya(p_academic_year_id bigint DEFAULT NULL::bigint)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE SECURITY DEFINER
  SET search_path TO 'public'
 AS $function$
 declare
   v_uid uuid := auth.uid();
   v_wali record;
   v_tahun bigint;
   v_santri jsonb;
   v_ids bigint[];
   v_awal date;
   v_akhir date;
   v_periode_tanpa_tahun uuid[];
 begin
   if v_uid is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;

   select w.* into v_wali from public.wali_kelas w
    where w.user_id = v_uid
      and (p_academic_year_id is null or w.academic_year_id = p_academic_year_id)
      and exists (select 1 from public.access_grants ag where ag.user_id = v_uid and ag.organization_id = w.organization_id
                    and ag.role = 'wali_kelas' and ag.status = 'active' and (ag.expires_at is null or ag.expires_at > now()))
    order by w.academic_year_id desc
    limit 1;
   if v_wali.id is null then
     return jsonb_build_object('wali', null);
   end if;
   v_tahun := v_wali.academic_year_id;
   -- periode data lama tanpa tahun ajaran ikut bila tanggalnya di dalam tahun ajaran ini (sama dengan Laporan Lembaga)
   v_awal := public.awal_tahun_ajaran(v_wali.organization_id, v_tahun);
   v_akhir := coalesce((select selesai from public.tanggal_semester(v_wali.organization_id, v_tahun, 'Genap')),
                       (select selesai from public.tanggal_semester(v_wali.organization_id, v_tahun, 'Ganjil')));
   select coalesce(array_agg(p.id), '{}') into v_periode_tanpa_tahun
     from public.evaluation_periods p
    where p.organization_id = v_wali.organization_id and p.academic_year_id is null
      and v_awal is not null and v_akhir is not null and p.end_date >= v_awal and p.start_date <= v_akhir;

   -- santri kelas ini: kelas sekarang ATAU pernah di kelas ini tahun ini (riwayat bertanggal) + jendela tanggalnya
   with jendela as (
     select r.student_id, min(r.berlaku_mulai) as mulai,
            case when bool_or(r.berlaku_sampai is null) then null else max(r.berlaku_sampai) end as sampai
       from public.riwayat_kelas_santri r
      where r.organization_id = v_wali.organization_id and r.academic_year_id = v_tahun and r.kelas_id = v_wali.kelas_id
      group by r.student_id
     union
     select e.student_id, null::date, null::date
       from public.student_enrollments e
      where e.organization_id = v_wali.organization_id and e.academic_year_id = v_tahun and e.kelas_id = v_wali.kelas_id
        and not exists (select 1 from public.riwayat_kelas_santri r where r.organization_id = e.organization_id and r.student_id = e.student_id and r.academic_year_id = v_tahun)
   ), j as (
     select student_id, min(mulai) mulai, case when bool_or(sampai is null) then null else max(sampai) end sampai from jendela group by student_id
   )
   select coalesce(jsonb_agg(jsonb_build_object(
            'id', s.id, 'nama', s.nama, 'kode', s.kode, 'marhalah', s.marhalah, 'kelas', s.kelas,
            'marhalah_id', s.marhalah_id, 'kelas_id', s.kelas_id, 'status', s.status, 'mulai', j.mulai, 'sampai', j.sampai) order by s.nama), '[]'::jsonb),
          coalesce(array_agg(s.id), '{}')
     into v_santri, v_ids
     from j join public.santri s on s.id = j.student_id and s.organization_id = v_wali.organization_id
    -- Paket 20: santri non-aktif/diarsipkan tidak tampil (sama dengan halaman lain)
    where public.fn_status_santri_aktif(s.status);

   return jsonb_build_object(
     'wali', jsonb_build_object('id', v_wali.id, 'nama', v_wali.nama, 'kelas', v_wali.kelas, 'marhalah', v_wali.marhalah, 'kelas_id', v_wali.kelas_id),
     'tahun', (select jsonb_build_object('id', y.id, 'name', y.name) from public.academic_years y where y.id = v_tahun),
     -- Paket 19: tanggal semester dari tabel semesters → pengaturan SEMESTER_DATES_<id> → kolom tahun ajaran
     'semesters', (select jsonb_agg(jsonb_build_object('academic_year_id', v_tahun, 'name', n.nama, 'start_date', t.mulai, 'end_date', t.selesai) order by n.urut)
                     from (values ('Ganjil', 1), ('Genap', 2)) n(nama, urut)
                     cross join lateral public.tanggal_semester(v_wali.organization_id, v_tahun, n.nama) t),
     'santri', v_santri,
     'periode', coalesce((select jsonb_agg(to_jsonb(p) order by p.start_date)
                    from (select id, academic_year_id, name, start_date, end_date, needs_review from public.evaluation_periods
                           where organization_id = v_wali.organization_id
                             and (academic_year_id = v_tahun or id = any(v_periode_tanpa_tahun))) p), '[]'::jsonb),
     -- rekap hanya periode yang beririsan dengan masa santri di kelas ini
     'recaps', coalesce((select jsonb_agg(jsonb_build_object(
                      'id', r.id, 'period_id', r.period_id, 'santri_id', r.santri_id, 'halaqah_id', r.halaqah_id,
                      'ziyadah_pages', r.ziyadah_pages, 'murojaah_pages', r.murojaah_pages, 'total_juz', r.total_juz,
                      'kelancaran', r.kelancaran, 'hadir_count', r.hadir_count, 'kehadiran_total', r.kehadiran_total, 'hari_halaqah', r.hari_halaqah,
                      'kehadiran_persen', r.kehadiran_persen, 'notes', r.notes))
                    from public.period_recaps r
                    join public.evaluation_periods p on p.id = r.period_id
                    join (select (e->>'id')::bigint sid, nullif(e->>'mulai','')::date mulai, nullif(e->>'sampai','')::date sampai from jsonb_array_elements(v_santri) e) w on w.sid = r.santri_id
                   where r.organization_id = v_wali.organization_id and (p.academic_year_id = v_tahun or p.id = any(v_periode_tanpa_tahun))
                     and (w.sampai is null or p.start_date <= w.sampai)), '[]'::jsonb),
     'halaqah', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'nama', h.nama, 'is_active', h.is_active))
                    from public.halaqah h
                   where h.organization_id = v_wali.organization_id
                     and h.id in (select r.halaqah_id from public.period_recaps r where r.santri_id = any(v_ids) and r.organization_id = v_wali.organization_id
                                  union select m.halaqah_id from public.halaqah_student_memberships m where m.student_id = any(v_ids) and m.organization_id = v_wali.organization_id)), '[]'::jsonb),
     'anggota', coalesce((select jsonb_agg(jsonb_build_object('halaqah_id', m.halaqah_id, 'student_id', m.student_id, 'status', m.status, 'valid_from', m.valid_from, 'valid_to', m.valid_to))
                    from public.halaqah_student_memberships m where m.organization_id = v_wali.organization_id and m.student_id = any(v_ids)), '[]'::jsonb),
     'target', coalesce((select jsonb_agg(jsonb_build_object('semester', t.semester, 'marhalah', t.marhalah, 'kelas', t.kelas, 'marhalah_id', t.marhalah_id, 'kelas_id', t.kelas_id, 'target_hafalan', t.target_hafalan))
                    from public.class_targets t where t.organization_id = v_wali.organization_id and t.academic_year_id = v_tahun), '[]'::jsonb),
     'ujian', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'santri_id', u.santri_id, 'exam_type', u.exam_type, 'academic_year_id', u.academic_year_id,
                      'semester_name', u.semester_name, 'attempt_no', u.attempt_no, 'is_remedial', u.is_remedial, 'final_score', u.final_score,
                      'predikat', u.predikat, 'passed', u.passed, 'status', u.status))
                    from public.exam_attempts u where u.organization_id = v_wali.organization_id and u.academic_year_id = v_tahun and u.santri_id = any(v_ids) and u.status = 'valid'), '[]'::jsonb),
     'riwayat_kelas', coalesce((select jsonb_agg(jsonb_build_object('student_id', r.student_id, 'class_name', r.class_name, 'marhalah_name', r.marhalah_name,
                      'berlaku_mulai', r.berlaku_mulai, 'berlaku_sampai', r.berlaku_sampai))
                    from public.riwayat_kelas_santri r where r.organization_id = v_wali.organization_id and r.academic_year_id = v_tahun and r.student_id = any(v_ids)), '[]'::jsonb),
     'aturan_murojaah', (select value from public.app_settings where organization_id = v_wali.organization_id and key = 'TARGET_MUROJAAH_GLOBAL' limit 1)
   );
 end;
 $function$;

select public.catat_migrasi('2026_12_25_01_paket30_audit_lanjutan.sql');

notify pgrst, 'reload schema';
commit;

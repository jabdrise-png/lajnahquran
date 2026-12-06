-- =====================================================================
-- 2026_12_05_01_rpc_dashboard_modular.sql
-- Arsitektur Dashboard Berbasis RPC Modular Murni
--
-- Tujuan:
--   Memindahkan seluruh komputasi agregasi Dashboard Admin ke server PostgreSQL
--   melalui 3 fungsi RPC modular terpisah sehingga browser tidak perlu mengunduh
--   puluhan ribu baris attendance_records / recitation_entries:
--     1. public.rpc_dashboard_kpi(p_academic_year_id, p_days, p_today)
--     2. public.rpc_dashboard_kehadiran(p_academic_year_id, p_days, p_today)
--     3. public.rpc_dashboard_akademik(p_academic_year_id, p_progress_scheme, p_today)
--
-- Prasyarat: 2026_12_04_04
-- Rollback:
--   drop function if exists public.rpc_dashboard_kpi(bigint, int, date);
--   drop function if exists public.rpc_dashboard_kehadiran(bigint, int, date);
--   drop function if exists public.rpc_dashboard_akademik(bigint, text, date);
-- =====================================================================

begin;

create index if not exists idx_dashboard_att_org_date_santri
  on public.attendance_records (organization_id, attendance_date desc, santri_id);

create index if not exists idx_dashboard_enrollments_org_year_status
  on public.student_enrollments (organization_id, academic_year_id, status);

create index if not exists idx_dashboard_recitations_org_repeat_date
  on public.recitation_entries (organization_id, recitation_date desc)
  where is_repeat = true;

-- ---------------------------------------------------------------------
-- 1. RPC 1: Kartu KPI Utama & Daftar Perlu Tindakan
-- ---------------------------------------------------------------------
create or replace function public.rpc_dashboard_kpi(
  p_academic_year_id bigint,
  p_days int default 30,
  p_today date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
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
$$;

revoke all on function public.rpc_dashboard_kpi(bigint, int, date) from public, anon;
grant execute on function public.rpc_dashboard_kpi(bigint, int, date) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. RPC 2: Tren Kehadiran Harian, Grafik 7 Hari, & Santri Perlu Perhatian
-- ---------------------------------------------------------------------
create or replace function public.rpc_dashboard_kehadiran(
  p_academic_year_id bigint,
  p_days int default 30,
  p_today date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_today date;
  v_days int := greatest(1, coalesce(p_days, 30));
  v_cur_start date;
  v_line_trend jsonb := '[]'::jsonb;
  v_weekly_bar jsonb := '[]'::jsonb;
  v_attention jsonb := '{}'::jsonb;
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

  -- 1. Kurva Tren Garis N Hari (hanya hari yang memiliki catatan absensi > 0)
  with status_hadir as (
    select lower(code) as kode, lower(name) as nama
    from public.attendance_statuses
    where organization_id = v_org and counts_as_present
  ),
  harian as (
    select
      r.attendance_date as tgl,
      count(*) as total,
      count(*) filter (
        where exists (select 1 from status_hadir sh where sh.kode = lower(r.status) or sh.nama = lower(r.status))
           or (not exists (select 1 from status_hadir) and lower(r.status) in ('hadir', 'terlambat'))
      ) as hadir
    from public.attendance_records r
    join public.santri s
      on s.id = r.santri_id
     and s.organization_id = r.organization_id
     and public.fn_status_santri_aktif(s.status)
    where r.organization_id = v_org
      and r.attendance_date between v_cur_start and v_today
    group by r.attendance_date
    having count(*) > 0
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(h.tgl, 'YYYY-MM-DD'),
        'percentage', round(100.0 * h.hadir / h.total)::int,
        'total', h.total,
        'hadir', h.hadir
      )
      order by h.tgl asc
    ),
    '[]'::jsonb
  )
  into v_line_trend
  from harian h;

  -- 2. Grafik Batang 7 Hari Kalender Terakhir (termasuk hari tanpa data has_data = false)
  with status_hadir as (
    select lower(code) as kode, lower(name) as nama
    from public.attendance_statuses
    where organization_id = v_org and counts_as_present
  ),
  kalender as (
    select gs::date as tgl
    from generate_series(v_today - 6, v_today, interval '1 day') gs
  ),
  harian_7 as (
    select
      r.attendance_date as tgl,
      count(*) as total,
      count(*) filter (
        where exists (select 1 from status_hadir sh where sh.kode = lower(r.status) or sh.nama = lower(r.status))
           or (not exists (select 1 from status_hadir) and lower(r.status) in ('hadir', 'terlambat'))
      ) as hadir
    from public.attendance_records r
    join public.santri s
      on s.id = r.santri_id
     and s.organization_id = r.organization_id
     and public.fn_status_santri_aktif(s.status)
    where r.organization_id = v_org
      and r.attendance_date between (v_today - 6) and v_today
    group by r.attendance_date
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(k.tgl, 'YYYY-MM-DD'),
        'percentage', case when coalesce(h.total, 0) > 0 then round(100.0 * h.hadir / h.total)::int else 0 end,
        'has_data', coalesce(h.total, 0) > 0,
        'hadir', coalesce(h.hadir, 0),
        'total', coalesce(h.total, 0)
      )
      order by k.tgl asc
    ),
    '[]'::jsonb
  )
  into v_weekly_bar
  from kalender k
  left join harian_7 h on h.tgl = k.tgl;

  -- 3. Daftar Santri Perlu Perhatian
  with status_hadir as (
    select lower(code) as kode, lower(name) as nama
    from public.attendance_statuses
    where organization_id = v_org and counts_as_present
  ),
  santri_aktif as (
    select distinct on (s.id)
      s.id,
      s.nama,
      coalesce(s.kode, '-') as nis,
      coalesce(mm.nama, se.marhalah, se.marhalah_name, s.marhalah, '-') as marhalah,
      coalesce(mk.nama_kelas, se.kelas, se.class_name, s.kelas, '-') as kelas
    from public.santri s
    left join public.student_enrollments se
      on se.organization_id = s.organization_id
     and se.academic_year_id = p_academic_year_id
     and coalesce(se.student_id, se.santri_id) = s.id
    left join public.master_marhalah mm
      on mm.id = coalesce(se.master_marhalah_id, se.marhalah_id, s.marhalah_id)
    left join public.master_kelas_relasi mk
      on mk.id = coalesce(se.master_kelas_id, se.kelas_id, s.kelas_id)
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
    order by s.id, (coalesce(se.status, 'active') = 'active') desc, se.updated_at desc nulls last
  ),
  halaqah_santri_aktif as (
    select distinct on (m.student_id)
      m.student_id,
      h.id as halaqah_id,
      h.nama as halaqah_nama,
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
      ) as musammi_nama
    from public.halaqah_student_memberships m
    join public.halaqah h
      on h.id = m.halaqah_id
     and h.organization_id = m.organization_id
     and h.academic_year_id = p_academic_year_id
     and coalesce(h.is_active, true)
     and not coalesce(h.is_archived, false)
    where m.organization_id = v_org
      and m.status = 'active'
      and (m.valid_to is null or m.valid_to >= v_today)
    order by m.student_id, h.id asc
  ),
  ada_dalam_rentang as (
    select exists (
      select 1
      from public.attendance_records r
      join public.santri s on s.id = r.santri_id and s.organization_id = r.organization_id and public.fn_status_santri_aktif(s.status)
      where r.organization_id = v_org and r.attendance_date between v_cur_start and v_today
    ) as ada
  ),
  stat_santri as (
    select
      r.santri_id,
      count(*) filter (
        where lower(r.status) = 'hadir'
           or (
             lower(r.status) not in ('terlambat', 'izin', 'sakit', 'alpa', 'alpha')
             and (
               exists (select 1 from status_hadir sh where sh.kode = lower(r.status) or sh.nama = lower(r.status))
               or not exists (select 1 from status_hadir)
             )
           )
      ) as hadir,
      count(*) filter (where lower(r.status) = 'terlambat') as terlambat,
      count(*) filter (where lower(r.status) = 'izin') as izin,
      count(*) filter (where lower(r.status) = 'sakit') as sakit,
      count(*) filter (where lower(r.status) in ('alpa', 'alpha')) as alpa,
      count(*) as total,
      max(to_char(r.attendance_date, 'YYYY-MM-DD')) filter (where lower(r.status) in ('alpa', 'alpha')) as last_alpa_date
    from public.attendance_records r
    join public.santri s
      on s.id = r.santri_id
     and s.organization_id = r.organization_id
     and public.fn_status_santri_aktif(s.status)
    cross join ada_dalam_rentang adr
    where r.organization_id = v_org
      and (not adr.ada or r.attendance_date between v_cur_start and v_today)
    group by r.santri_id
  ),
  kandidat as (
    select
      sa.id,
      sa.nama,
      sa.nis,
      sa.kelas,
      sa.marhalah,
      coalesce(hsa.halaqah_nama, 'Tanpa halaqah') as halaqah_nama,
      coalesce(hsa.musammi_nama, '-') as musammi_nama,
      coalesce(st.alpa, 0)::int as alpa,
      coalesce(st.sakit, 0)::int as sakit,
      coalesce(st.izin, 0)::int as izin,
      coalesce(st.terlambat, 0)::int as terlambat,
      coalesce(st.hadir, 0)::int as hadir,
      coalesce(st.total, 0)::int as total,
      case
        when coalesce(st.total, 0) > 0 then round(100.0 * (coalesce(st.hadir, 0) + coalesce(st.terlambat, 0)) / st.total)::int
        else 100
      end as att_rate,
      st.last_alpa_date
    from santri_aktif sa
    left join halaqah_santri_aktif hsa on hsa.student_id = sa.id
    left join stat_santri st on st.santri_id = sa.id
  ),
  perlu_perhatian as (
    select *
    from kandidat k
    where k.alpa > 0
       or k.terlambat > 0
       or (k.sakit + k.izin) >= 2
       or (k.total > 0 and k.att_rate < 80)
  )
  select jsonb_build_object(
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'nama', p.nama,
            'nis', p.nis,
            'kelas', p.kelas,
            'marhalah', p.marhalah,
            'halaqahNama', p.halaqah_nama,
            'musammiNama', p.musammi_nama,
            'alpa', p.alpa,
            'sakit', p.sakit,
            'izin', p.izin,
            'terlambat', p.terlambat,
            'hadir', p.hadir,
            'total', p.total,
            'attRate', p.att_rate,
            'lastAlpaDate', p.last_alpa_date
          )
          order by p.alpa desc, p.terlambat desc, (p.sakit + p.izin) desc, p.att_rate asc, p.nama asc
        )
        from perlu_perhatian p
      ),
      '[]'::jsonb
    ),
    'total_needing_attention', (select count(*)::int from perlu_perhatian),
    'total_alpa_count', coalesce((select sum(p.alpa)::int from perlu_perhatian p), 0),
    'total_terlambat_count', coalesce((select sum(p.terlambat)::int from perlu_perhatian p), 0)
  )
  into v_attention;

  return jsonb_build_object(
    'line_trend', v_line_trend,
    'weekly_bar', v_weekly_bar,
    'santri_perlu_perhatian', v_attention
  );
end;
$$;

revoke all on function public.rpc_dashboard_kehadiran(bigint, int, date) from public, anon;
grant execute on function public.rpc_dashboard_kehadiran(bigint, int, date) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. RPC 3: Kehadiran Hari Ini per Marhalah & Tren Rata-rata Hafalan
-- ---------------------------------------------------------------------
create or replace function public.rpc_dashboard_akademik(
  p_academic_year_id bigint,
  p_progress_scheme text default 'Total Hafalan',
  p_today date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_today date;
  v_date_used date;
  v_scheme text := lower(btrim(coalesce(p_progress_scheme, 'Total Hafalan')));
  v_marhalah_stats jsonb := '[]'::jsonb;
  v_today_summary jsonb := '{}'::jsonb;
  v_hafalan_trend jsonb := '[]'::jsonb;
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

  -- Tentukan tanggal absensi yang dipakai: hari ini bila sudah ada catatan, selain itu tanggal absensi terakhir
  select
    case
      when exists (
        select 1
        from public.attendance_records r
        join public.santri s on s.id = r.santri_id and s.organization_id = r.organization_id and public.fn_status_santri_aktif(s.status)
        where r.organization_id = v_org and r.attendance_date = v_today
      ) then v_today
      else coalesce(
        (
          select max(r.attendance_date)
          from public.attendance_records r
          join public.santri s on s.id = r.santri_id and s.organization_id = r.organization_id and public.fn_status_santri_aktif(s.status)
          where r.organization_id = v_org
        ),
        v_today
      )
    end
  into v_date_used;

  -- 1. Statistik per Marhalah pada v_date_used
  with status_hadir as (
    select lower(code) as kode, lower(name) as nama
    from public.attendance_statuses
    where organization_id = v_org and counts_as_present
  ),
  daftar_marhalah as (
    select m.nama, row_number() over (order by m.created_at asc, m.nama asc) as urutan
    from public.master_marhalah m
    where m.organization_id = v_org
    union all
    select d.nama, d.urutan
    from (values ('Marhalah Ula', 1), ('Marhalah Wustha', 2), ('Marhalah Ulya', 3)) as d(nama, urutan)
    where not exists (select 1 from public.master_marhalah m2 where m2.organization_id = v_org)
  ),
  marhalah_santri as (
    select
      s.id as santri_id,
      coalesce(
        (
          select coalesce(mm.nama, se.marhalah, se.marhalah_name)
          from public.student_enrollments se
          left join public.master_marhalah mm on mm.id = coalesce(se.master_marhalah_id, se.marhalah_id)
          where se.organization_id = v_org
            and se.academic_year_id = p_academic_year_id
            and coalesce(se.student_id, se.santri_id) = s.id
          order by (coalesce(se.status, 'active') = 'active') desc, se.updated_at desc nulls last
          limit 1
        ),
        (select mm2.nama from public.master_marhalah mm2 where mm2.id = s.marhalah_id),
        s.marhalah,
        ''
      ) as marhalah_nama
    from public.santri s
    where s.organization_id = v_org
      and public.fn_status_santri_aktif(s.status)
  ),
  absensi_hari as (
    select
      ms.marhalah_nama,
      lower(r.status) as st,
      (
        exists (select 1 from status_hadir sh where sh.kode = lower(r.status) or sh.nama = lower(r.status))
        or (not exists (select 1 from status_hadir) and lower(r.status) in ('hadir', 'terlambat'))
      ) as is_present
    from public.attendance_records r
    join marhalah_santri ms on ms.santri_id = r.santri_id
    where r.organization_id = v_org
      and r.attendance_date = v_date_used
  ),
  rekap_marhalah as (
    select
      dm.urutan,
      dm.nama as marhalah,
      regexp_replace(dm.nama, '^Marhalah\s+', '', 'i') as short_name,
      count(ah.st) filter (where ah.is_present)::int as hadir,
      count(ah.st) filter (where not ah.is_present and ah.st = 'izin')::int as izin,
      count(ah.st) filter (where not ah.is_present and ah.st = 'sakit')::int as sakit,
      count(ah.st) filter (where not ah.is_present and ah.st in ('alpa', 'alpha'))::int as alpa
    from daftar_marhalah dm
    left join absensi_hari ah
      on lower(ah.marhalah_nama) = lower(dm.nama)
      or lower(ah.marhalah_nama) = lower(regexp_replace(dm.nama, '^Marhalah\s+', '', 'i'))
    group by dm.urutan, dm.nama
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'marhalah', rm.marhalah,
        'shortName', rm.short_name,
        'percentage', case when (rm.hadir + rm.izin + rm.sakit + rm.alpa) > 0
          then round(100.0 * rm.hadir / (rm.hadir + rm.izin + rm.sakit + rm.alpa))::int
          else 0 end,
        'hadir', rm.hadir,
        'izin', rm.izin,
        'sakit', rm.sakit,
        'alpa', rm.alpa,
        'total', (rm.hadir + rm.izin + rm.sakit + rm.alpa),
        'dateUsed', to_char(v_date_used, 'YYYY-MM-DD')
      )
      order by rm.urutan asc
    ),
    '[]'::jsonb
  )
  into v_marhalah_stats
  from rekap_marhalah rm;

  -- 2. Ringkasan Kehadiran Total pada v_date_used
  with status_hadir as (
    select lower(code) as kode, lower(name) as nama
    from public.attendance_statuses
    where organization_id = v_org and counts_as_present
  ),
  absensi_total as (
    select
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
      and r.attendance_date = v_date_used
  ),
  hitung as (
    select
      count(*) filter (where is_present)::int as hadir,
      count(*) filter (where not is_present and st = 'izin')::int as izin,
      count(*) filter (where not is_present and st = 'sakit')::int as sakit,
      count(*) filter (where not is_present and st in ('alpa', 'alpha'))::int as alpa
    from absensi_total
  )
  select jsonb_build_object(
    'hadir', h.hadir,
    'izin', h.izin,
    'sakit', h.sakit,
    'alpa', h.alpa,
    'total', (h.hadir + h.izin + h.sakit + h.alpa),
    'percentage', case when (h.hadir + h.izin + h.sakit + h.alpa) > 0
      then round(100.0 * h.hadir / (h.hadir + h.izin + h.sakit + h.alpa))::int
      else 0 end,
    'dateUsed', to_char(v_date_used, 'YYYY-MM-DD')
  )
  into v_today_summary
  from hitung h;

  -- 3. Tren Rata-rata Hafalan 6 Periode Evaluasi Terakhir
  with periode_6 as (
    select *
    from (
      select ep.id, ep.name, ep.start_date
      from public.evaluation_periods ep
      where ep.organization_id = v_org
        and (ep.academic_year_id = p_academic_year_id or ep.academic_year_id is null)
        and not coalesce(ep.needs_review, false)
        and ep.start_date <= v_today
      order by ep.start_date desc, ep.end_date desc
      limit 6
    ) sub
    order by sub.start_date asc
  ),
  rata_periode as (
    select
      p.id,
      p.name as full_name,
      case when char_length(p.name) > 8 then left(p.name, 3) else p.name end as short_name,
      p.start_date,
      coalesce(
        round(
          avg(
            case
              when v_scheme = 'ziyadah' then pr.ziyadah_pages
              when v_scheme = 'murojaah' then pr.murojaah_pages
              else pr.total_juz
            end
          ),
          1
        ),
        0
      )::float as avg_val
    from periode_6 p
    left join public.period_recaps pr
      on pr.organization_id = v_org
     and pr.period_id = p.id
     and exists (
       select 1
       from public.santri sx
       where sx.id = pr.santri_id
         and sx.organization_id = v_org
         and public.fn_status_santri_aktif(sx.status)
     )
    group by p.id, p.name, p.start_date
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', rp.short_name,
        'fullName', rp.full_name,
        'value', rp.avg_val
      )
      order by rp.start_date asc
    ),
    '[]'::jsonb
  )
  into v_hafalan_trend
  from rata_periode rp;

  return jsonb_build_object(
    'marhalah_stats', v_marhalah_stats,
    'today_summary', v_today_summary,
    'hafalan_trend', v_hafalan_trend
  );
end;
$$;

revoke all on function public.rpc_dashboard_akademik(bigint, text, date) from public, anon;
grant execute on function public.rpc_dashboard_akademik(bigint, text, date) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;

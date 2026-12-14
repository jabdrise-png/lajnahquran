-- =====================================================================
-- 2026_12_13_03_kelas_saya_tanggal_semester.sql
--
-- Tujuan (Paket 19):
--   Kelas Saya (wali kelas) kosong "Belum ada rekap" di lembaga yang datanya dipindah dari v1:
--   tanggal semester di sana hanya tersimpan di pengaturan SEMESTER_DATES_<id>, tabel `semesters`
--   tanpa tanggal. rpc_kelas_saya hanya membaca tabel `semesters` → semester tak bertanggal → tak
--   ada periode → kosong. Laporan Lembaga sudah membaca pengaturan itu sebagai cadangan.
--   1. tanggal_semester(org, tahun, 'Ganjil'|'Genap'): satu sumber kebenaran tanggal semester
--      (semesters → app_settings SEMESTER_DATES_<id> → kolom academic_years).
--      awal_tahun_ajaran(org, tahun): awal Ganjil (cadangan: awal Genap, start_date tahun ajaran).
--   2. rpc_kelas_saya: semester memakai tanggal di atas; periode data lama tanpa tahun ajaran ikut
--      bila tanggalnya di dalam tahun ajaran (sama dengan Laporan Lembaga), rekapnya juga.
--   3. rpc_pindah_kelas: awal riwayat kelas pertama memakai awal tahun ajaran yang sama.
--      Riwayat yang terlanjur dibuat dengan awal terlalu pendek (H-1) diperbaiki.
--
-- Prasyarat: 2026_12_13_02_undangan_pgcrypto
-- Rollback: jalankan ulang rpc_kelas_saya & rpc_pindah_kelas dari 2026_12_13_01_pindah_kelas_wali_kelas.sql;
--   drop function public.awal_tahun_ajaran(uuid, bigint); drop function public.tanggal_semester(uuid, bigint, text);
-- =====================================================================

begin;

create or replace function public.tanggal_semester(p_org uuid, p_tahun bigint, p_nama text)
returns table (mulai date, selesai date)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_s record;
  v_cfg jsonb;
  v_y record;
  v_m date; v_e date;
begin
  select s.start_date, s.end_date into v_s from public.semesters s
   where s.academic_year_id = p_tahun and s.name = p_nama and (s.organization_id = p_org or s.organization_id is null)
   order by (s.start_date is not null and s.end_date is not null) desc limit 1;
  if v_s.start_date is not null and v_s.end_date is not null then
    mulai := v_s.start_date; selesai := v_s.end_date; return next; return;
  end if;
  begin
    select a.value::jsonb into v_cfg from public.app_settings a
     where a.organization_id = p_org and a.key = 'SEMESTER_DATES_' || p_tahun limit 1;
    v_m := nullif(v_cfg -> p_nama ->> 'startDate', '')::date;
    v_e := nullif(v_cfg -> p_nama ->> 'endDate', '')::date;
  exception when others then v_m := null; v_e := null;
  end;
  if v_m is not null and v_e is not null then
    mulai := v_m; selesai := v_e; return next; return;
  end if;
  select y.ganjil_start_date, y.ganjil_end_date, y.genap_start_date, y.genap_end_date into v_y
    from public.academic_years y where y.id = p_tahun and y.organization_id = p_org;
  if p_nama = 'Ganjil' then mulai := v_y.ganjil_start_date; selesai := v_y.ganjil_end_date;
  else mulai := v_y.genap_start_date; selesai := v_y.genap_end_date; end if;
  if mulai is null or selesai is null then mulai := null; selesai := null; end if;
  return next;
end;
$$;
revoke all on function public.tanggal_semester(uuid, bigint, text) from public, anon;
grant execute on function public.tanggal_semester(uuid, bigint, text) to authenticated, service_role;

create or replace function public.awal_tahun_ajaran(p_org uuid, p_tahun bigint)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select mulai from public.tanggal_semester(p_org, p_tahun, 'Ganjil')),
                  (select mulai from public.tanggal_semester(p_org, p_tahun, 'Genap')),
                  (select y.start_date from public.academic_years y where y.id = p_tahun and y.organization_id = p_org));
$$;
revoke all on function public.awal_tahun_ajaran(uuid, bigint) from public, anon;
grant execute on function public.awal_tahun_ajaran(uuid, bigint) to authenticated, service_role;

create or replace function public.rpc_pindah_kelas(
  p_student_id bigint, p_kelas_id uuid, p_berlaku date, p_catatan text default null, p_academic_year_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_tahun bigint;
  v_tahun_aktif boolean;
  v_enr public.student_enrollments%rowtype;
  v_kelas record;
  v_marhalah_nama text;
  v_buka public.riwayat_kelas_santri%rowtype;
  v_mulai_awal date;
begin
  if auth.uid() is null or v_org is null or not coalesce(public.is_admin_of_org(v_org), false) then
    raise exception 'Hanya admin lembaga yang dapat memindahkan kelas santri.' using errcode = '42501';
  end if;
  if p_berlaku is null then raise exception 'Tanggal berlaku wajib diisi.' using errcode = '22023'; end if;
  if p_berlaku > current_date then raise exception 'Tanggal berlaku tidak boleh di masa depan.' using errcode = '22023'; end if;

  v_tahun := coalesce(p_academic_year_id, (
    select id from public.academic_years where organization_id = v_org and is_active order by id desc limit 1));
  if v_tahun is null or not exists (select 1 from public.academic_years where id = v_tahun and organization_id = v_org) then
    raise exception 'Tahun ajaran tidak ditemukan.' using errcode = '22023';
  end if;
  select coalesce(is_active, false) into v_tahun_aktif from public.academic_years where id = v_tahun;

  select * into v_enr from public.student_enrollments
   where organization_id = v_org and student_id = p_student_id and academic_year_id = v_tahun
   order by updated_at desc limit 1;
  if v_enr.id is null then raise exception 'Santri belum terdaftar di kelas mana pun pada tahun ajaran ini.' using errcode = '22023'; end if;

  select k.id, k.nama_kelas, k.marhalah_id into v_kelas from public.master_kelas_relasi k
   where k.id = p_kelas_id and (k.organization_id = v_org or k.organization_id is null);
  if v_kelas.id is null then raise exception 'Kelas tujuan tidak ditemukan.' using errcode = '22023'; end if;
  select nama into v_marhalah_nama from public.master_marhalah where id = v_kelas.marhalah_id;

  -- riwayat awal dari pendaftaran (sekali, bila belum ada)
  if not exists (select 1 from public.riwayat_kelas_santri where organization_id = v_org and student_id = p_student_id and academic_year_id = v_tahun) then
    -- awal kelas = awal tahun ajaran (tanggal pendaftaran di data lama sering = tanggal pemindahan data, bukan awal kelas)
    v_mulai_awal := coalesce(public.awal_tahun_ajaran(v_org, v_tahun),
                             least(v_enr.enrolled_at, v_enr.effective_from), p_berlaku);
    if v_mulai_awal >= p_berlaku then v_mulai_awal := p_berlaku - 1; end if;
    insert into public.riwayat_kelas_santri (organization_id, student_id, academic_year_id, kelas_id, marhalah_id, class_name, marhalah_name, berlaku_mulai, catatan)
    values (v_org, p_student_id, v_tahun, v_enr.kelas_id, coalesce(v_enr.marhalah_id, v_enr.master_marhalah_id), v_enr.class_name, v_enr.marhalah_name, v_mulai_awal, 'dari data pendaftaran');
  end if;

  select * into v_buka from public.riwayat_kelas_santri
   where organization_id = v_org and student_id = p_student_id and academic_year_id = v_tahun and berlaku_sampai is null
   for update;
  if v_buka.id is not null then
    if v_buka.kelas_id is not distinct from p_kelas_id then raise exception 'Santri sudah berada di kelas ini.' using errcode = '22023'; end if;
    if p_berlaku <= v_buka.berlaku_mulai then
      raise exception 'Tanggal berlaku harus setelah % (awal kelas sekarang).', to_char(v_buka.berlaku_mulai, 'DD-MM-YYYY') using errcode = '22023';
    end if;
    update public.riwayat_kelas_santri set berlaku_sampai = p_berlaku - 1 where id = v_buka.id;
  end if;

  insert into public.riwayat_kelas_santri (organization_id, student_id, academic_year_id, kelas_id, marhalah_id, class_name, marhalah_name, berlaku_mulai, catatan)
  values (v_org, p_student_id, v_tahun, p_kelas_id, v_kelas.marhalah_id, v_kelas.nama_kelas, v_marhalah_nama, p_berlaku, nullif(trim(coalesce(p_catatan, '')), ''));

  update public.student_enrollments
     set kelas_id = p_kelas_id, marhalah_id = v_kelas.marhalah_id, class_name = v_kelas.nama_kelas,
         marhalah_name = coalesce(v_marhalah_nama, marhalah_name), updated_at = now()
   where id = v_enr.id;

  if v_tahun_aktif then
    update public.santri
       set kelas_id = p_kelas_id, kelas = v_kelas.nama_kelas,
           marhalah_id = coalesce(v_kelas.marhalah_id, marhalah_id), marhalah = coalesce(v_marhalah_nama, marhalah)
     where id = p_student_id and organization_id = v_org;
  end if;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
  values (v_org, auth.uid(), 'admin', 'santri.pindah_kelas', 'santri', p_student_id::text, nullif(trim(coalesce(p_catatan, '')), ''),
          jsonb_build_object('kelas_id', v_enr.kelas_id, 'kelas', v_enr.class_name),
          jsonb_build_object('kelas_id', p_kelas_id, 'kelas', v_kelas.nama_kelas, 'berlaku', p_berlaku, 'academic_year_id', v_tahun));

  return jsonb_build_object('ok', true, 'kelas', v_kelas.nama_kelas, 'berlaku', p_berlaku);
end;
$$;
revoke all on function public.rpc_pindah_kelas(bigint, uuid, date, text, bigint) from public, anon;
grant execute on function public.rpc_pindah_kelas(bigint, uuid, date, text, bigint) to authenticated;

create or replace function public.rpc_kelas_saya(p_academic_year_id bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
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
           'marhalah_id', s.marhalah_id, 'kelas_id', s.kelas_id, 'mulai', j.mulai, 'sampai', j.sampai) order by s.nama), '[]'::jsonb),
         coalesce(array_agg(s.id), '{}')
    into v_santri, v_ids
    from j join public.santri s on s.id = j.student_id and s.organization_id = v_wali.organization_id;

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
                     'kelancaran', r.kelancaran, 'hadir_count', r.hadir_count, 'kehadiran_total', r.kehadiran_total,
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
$$;
revoke all on function public.rpc_kelas_saya(bigint) from public, anon;
grant execute on function public.rpc_kelas_saya(bigint) to authenticated;

-- Riwayat kelas pertama yang terlanjur dimulai H-1 (tanggal tahun ajaran tadinya tak terbaca) → awal tahun ajaran
update public.riwayat_kelas_santri r
   set berlaku_mulai = public.awal_tahun_ajaran(r.organization_id, r.academic_year_id)
 where r.catatan = 'dari data pendaftaran'
   and public.awal_tahun_ajaran(r.organization_id, r.academic_year_id) is not null
   and public.awal_tahun_ajaran(r.organization_id, r.academic_year_id) < r.berlaku_mulai
   and (r.berlaku_sampai is null or public.awal_tahun_ajaran(r.organization_id, r.academic_year_id) <= r.berlaku_sampai)
   and not exists (select 1 from public.riwayat_kelas_santri x
                    where x.organization_id = r.organization_id and x.student_id = r.student_id
                      and x.academic_year_id = r.academic_year_id and x.berlaku_mulai < r.berlaku_mulai);

select public.catat_migrasi('2026_12_13_03_kelas_saya_tanggal_semester.sql');

notify pgrst, 'reload schema';

commit;

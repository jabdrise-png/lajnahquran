-- =============================================================================
-- Paket 16 · Pindah kelas bertanggal + peran Wali Kelas (hanya lihat)
--
--   1. riwayat_kelas_santri: potongan riwayat kelas bertanggal per tahun ajaran
--      (student_enrollments tetap = kelas SEKARANG, satu baris per tahun ajaran; tidak diubah strukturnya).
--   2. rpc_pindah_kelas(...)      → admin: tutup kelas lama (H-1), buka kelas baru mulai tanggal berlaku,
--                                   perbarui student_enrollments & santri (bila tahun ajaran berjalan), catat audit.
--   3. rpc_riwayat_kelas_santri() → riwayat kelas satu santri (admin & anggota lembaga).
--   4. Peran wali_kelas diaktifkan (admin boleh mengundang & mengelola akunnya); rpc_kelas_saya(tahun) → data hanya-lihat untuk santri kelas wali kelas
--      yang login (santri yang pindah keluar tetap terlihat sampai tanggal pindah).
--
-- Rollback:
--   drop function if exists public.rpc_kelas_saya(bigint);
--   drop function if exists public.rpc_riwayat_kelas_santri(bigint);
--   drop function if exists public.rpc_pindah_kelas(bigint, uuid, date, text, bigint);
--   drop table if exists public.riwayat_kelas_santri;
--   update public.roles set is_active = false where code = 'wali_kelas';
-- =============================================================================
begin;

-- 1. Riwayat kelas bertanggal --------------------------------------------------
create table if not exists public.riwayat_kelas_santri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id bigint not null,
  academic_year_id bigint not null,
  kelas_id uuid,
  marhalah_id uuid,
  class_name text,
  marhalah_name text,
  berlaku_mulai date not null,
  berlaku_sampai date,
  catatan text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint riwayat_kelas_tanggal_sah check (berlaku_sampai is null or berlaku_sampai >= berlaku_mulai)
);
create index if not exists idx_riwayat_kelas_org_siswa on public.riwayat_kelas_santri (organization_id, student_id, academic_year_id, berlaku_mulai);
create index if not exists idx_riwayat_kelas_org_kelas on public.riwayat_kelas_santri (organization_id, kelas_id, academic_year_id);
-- satu kelas terbuka (tanpa tanggal selesai) per santri per tahun ajaran
create unique index if not exists uq_riwayat_kelas_terbuka on public.riwayat_kelas_santri (organization_id, student_id, academic_year_id) where berlaku_sampai is null;

alter table public.riwayat_kelas_santri enable row level security;
drop policy if exists riwayat_kelas_select on public.riwayat_kelas_santri;
create policy riwayat_kelas_select on public.riwayat_kelas_santri for select to authenticated
  using (organization_id = public.get_my_org_id() or public.has_active_support_session(organization_id, false));
-- tulis hanya lewat rpc_pindah_kelas
revoke insert, update, delete on public.riwayat_kelas_santri from public, anon, authenticated;
grant select on public.riwayat_kelas_santri to authenticated;

-- 2. Pindah kelas -------------------------------------------------------------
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
    v_mulai_awal := coalesce((select min(start_date) from public.semesters where academic_year_id = v_tahun),
                             (select coalesce(start_date, ganjil_start_date) from public.academic_years where id = v_tahun),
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

-- 3. Riwayat kelas satu santri ------------------------------------------------
create or replace function public.rpc_riwayat_kelas_santri(p_student_id bigint)
returns table (academic_year_id bigint, class_name text, marhalah_name text, berlaku_mulai date, berlaku_sampai date, catatan text)
language sql
stable
security definer
set search_path = public
as $$
  with org as (select public.get_my_org_id() as id)
  select r.academic_year_id, r.class_name, r.marhalah_name, r.berlaku_mulai, r.berlaku_sampai, r.catatan
    from public.riwayat_kelas_santri r, org
   where r.organization_id = org.id and r.student_id = p_student_id
  union all
  -- tahun ajaran tanpa riwayat bertanggal: pakai pendaftaran (satu kelas setahun)
  select e.academic_year_id, e.class_name, e.marhalah_name, coalesce(e.effective_from, e.enrolled_at), e.effective_to, null
    from public.student_enrollments e, org
   where e.organization_id = org.id and e.student_id = p_student_id
     and not exists (select 1 from public.riwayat_kelas_santri r where r.organization_id = e.organization_id and r.student_id = e.student_id and r.academic_year_id = e.academic_year_id)
  order by 4 desc;
$$;
revoke all on function public.rpc_riwayat_kelas_santri(bigint) from public, anon;
grant execute on function public.rpc_riwayat_kelas_santri(bigint) to authenticated;

-- 4. Peran wali kelas ---------------------------------------------------------
update public.roles
   set is_active = true, label = 'Wali Kelas', sort_order = 4,
       description = 'Melihat capaian santri kelasnya (hanya lihat)'
 where code = 'wali_kelas';

-- Data "Kelas Saya": hanya untuk akun yang tertaut ke baris wali_kelas & punya peran wali_kelas aktif.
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
    'semesters', coalesce((select jsonb_agg(jsonb_build_object('academic_year_id', x.academic_year_id, 'name', x.name, 'start_date', x.start_date, 'end_date', x.end_date))
                     from public.semesters x where x.academic_year_id = v_tahun), '[]'::jsonb),
    'santri', v_santri,
    'periode', coalesce((select jsonb_agg(to_jsonb(p) order by p.start_date)
                   from (select id, academic_year_id, name, start_date, end_date, needs_review from public.evaluation_periods
                          where organization_id = v_wali.organization_id and academic_year_id = v_tahun) p), '[]'::jsonb),
    -- rekap hanya periode yang beririsan dengan masa santri di kelas ini
    'recaps', coalesce((select jsonb_agg(jsonb_build_object(
                     'id', r.id, 'period_id', r.period_id, 'santri_id', r.santri_id, 'halaqah_id', r.halaqah_id,
                     'ziyadah_pages', r.ziyadah_pages, 'murojaah_pages', r.murojaah_pages, 'total_juz', r.total_juz,
                     'kelancaran', r.kelancaran, 'hadir_count', r.hadir_count, 'kehadiran_total', r.kehadiran_total,
                     'kehadiran_persen', r.kehadiran_persen, 'notes', r.notes))
                   from public.period_recaps r
                   join public.evaluation_periods p on p.id = r.period_id
                   join (select (e->>'id')::bigint sid, nullif(e->>'mulai','')::date mulai, nullif(e->>'sampai','')::date sampai from jsonb_array_elements(v_santri) e) w on w.sid = r.santri_id
                  where r.organization_id = v_wali.organization_id and p.academic_year_id = v_tahun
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

-- Admin lembaga boleh mengelola (menangguhkan/mencabut) akun Wali Kelas seperti akun Musammi'
CREATE OR REPLACE FUNCTION public.rpc_manage_access_grant(p_grant_id uuid DEFAULT NULL::uuid, p_target_user_id uuid DEFAULT NULL::uuid, p_organization_id uuid DEFAULT NULL::uuid, p_role text DEFAULT 'musammi'::text, p_status text DEFAULT 'active'::text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_id uuid;
  v_is_super boolean;
  v_clean_role text;
  v_clean_status text;
  v_target_user uuid;
  v_target_org uuid;
  v_existing public.access_grants%ROWTYPE;
  v_result public.access_grants%ROWTYPE;
  v_actor_role text;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Sesi autentikasi diperlukan.';
  END IF;

  v_is_super := public.is_super_admin();
  v_clean_role := CASE
    WHEN LOWER(TRIM(COALESCE(p_role, ''))) IN ('superadmin', 'super_admin') THEN 'superadmin'
    WHEN LOWER(TRIM(COALESCE(p_role, ''))) IN ('admin', 'admin_mahad') THEN 'admin'
    WHEN LOWER(TRIM(COALESCE(p_role, ''))) IN ('musammi', 'pengajar') THEN 'musammi'
    ELSE LOWER(TRIM(COALESCE(p_role, '')))
  END;

  -- Fase 2: daftar peran dari tabel roles (bukan CHECK)
  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.code = v_clean_role AND r.is_active) THEN
    RAISE EXCEPTION 'Peran tidak valid atau belum aktif: %', v_clean_role;
  END IF;

  v_clean_status := LOWER(TRIM(COALESCE(p_status, 'active')));
  IF v_clean_status NOT IN ('invited', 'active', 'suspended', 'revoked') THEN
    RAISE EXCEPTION 'Status grant tidak valid: %', v_clean_status;
  END IF;

  -- Jika p_grant_id diberikan, muat grant eksisting
  IF p_grant_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.access_grants WHERE id = p_grant_id FOR UPDATE;
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION 'Grant tidak ditemukan.';
    END IF;
    v_target_user := COALESCE(p_target_user_id, v_existing.user_id);
    v_target_org := COALESCE(p_organization_id, v_existing.organization_id);
  ELSE
    v_target_user := p_target_user_id;
    v_target_org := CASE WHEN v_clean_role = 'superadmin' THEN NULL ELSE p_organization_id END;
    IF v_target_user IS NULL THEN
      RAISE EXCEPTION 'Target user_id wajib diisi.';
    END IF;

    IF v_clean_role = 'superadmin' THEN
      SELECT * INTO v_existing
      FROM public.access_grants
      WHERE user_id = v_target_user AND role = 'superadmin'
      LIMIT 1
      FOR UPDATE;
    ELSE
      -- Fase 2: satu pengguna boleh punya beberapa peran di lembaga yang sama.
      -- Tanpa p_grant_id, grant dicari per (pengguna, lembaga, PERAN): peran lain tidak tertimpa.
      SELECT * INTO v_existing
      FROM public.access_grants
      WHERE user_id = v_target_user AND organization_id = v_target_org AND role = v_clean_role
      LIMIT 1
      FOR UPDATE;
    END IF;
  END IF;

  -- Tegakkan Hierarki Role Ketat:
  -- 1. Superadmin: boleh mengelola grant platform & tenant.
  -- 2. Admin: HANYA boleh mengelola role 'musammi' / 'wali_kelas' (Paket 16) di tenant sendiri; tidak boleh membuat/mengubah Admin atau Superadmin; tidak boleh mengubah grant milik diri sendiri.
  -- 3. Musammi: tidak boleh mengelola akun atau grant.
  IF v_is_super THEN
    v_actor_role := 'superadmin';
  ELSE
    IF v_target_org IS NULL OR NOT public.is_admin_of_org(v_target_org) THEN
      RAISE EXCEPTION 'Forbidden: Anda tidak memiliki otorisasi Admin pada organisasi target.';
    END IF;
    -- Pengecualian Fase 2: Admin boleh MENAMBAH peran Musammi' untuk dirinya sendiri
    -- (Admin yang juga mengajar). Mengubah/menangguhkan grant sendiri tetap dilarang.
    IF v_target_user = v_caller_id
       AND NOT (v_clean_role = 'musammi' AND v_clean_status = 'active' AND v_existing.id IS NULL AND p_grant_id IS NULL) THEN
      RAISE EXCEPTION 'Forbidden: Admin tidak diperbolehkan memodifikasi grant miliknya sendiri.';
    END IF;
    IF v_clean_role NOT IN ('musammi', 'wali_kelas') THEN
      RAISE EXCEPTION 'Forbidden: Admin Lembaga hanya dapat menetapkan atau mengelola peran Musammi atau Wali Kelas.';
    END IF;
    IF v_existing.id IS NOT NULL AND v_existing.role NOT IN ('musammi', 'wali_kelas') THEN
      RAISE EXCEPTION 'Forbidden: Admin Lembaga tidak dapat mengubah atau menangguhkan akun Admin/Superadmin.';
    END IF;
    v_actor_role := 'admin';
  END IF;

  IF v_clean_role <> 'superadmin' AND v_target_org IS NULL THEN
    RAISE EXCEPTION 'Organization ID wajib diisi untuk role %.', v_clean_role;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.access_grants
    SET role = v_clean_role,
        status = v_clean_status,
        expires_at = CASE
          WHEN v_clean_status = 'active' AND (expires_at IS NOT NULL AND expires_at <= now()) THEN NULL
          ELSE expires_at
        END,
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_result;
  ELSE
    INSERT INTO public.access_grants (
      user_id, organization_id, role, status, invited_by, updated_at
    )
    VALUES (
      v_target_user,
      CASE WHEN v_clean_role = 'superadmin' THEN NULL ELSE v_target_org END,
      v_clean_role,
      v_clean_status,
      v_caller_id,
      now()
    )
    RETURNING * INTO v_result;
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state
  )
  VALUES (
    v_result.organization_id,
    v_caller_id,
    v_actor_role,
    'access_grant.' || v_clean_status,
    'access_grants',
    v_result.id::text,
    COALESCE(NULLIF(TRIM(p_reason), ''), 'Perubahan hak akses melalui rpc_manage_access_grant'),
    CASE WHEN v_existing.id IS NOT NULL THEN jsonb_build_object('role', v_existing.role, 'status', v_existing.status) ELSE NULL END,
    jsonb_build_object('role', v_result.role, 'status', v_result.status, 'user_id', v_result.user_id, 'organization_id', v_result.organization_id)
  );

  RETURN jsonb_build_object(
    'id', v_result.id,
    'user_id', v_result.user_id,
    'organization_id', v_result.organization_id,
    'role', v_result.role,
    'status', v_result.status
  );
END;
$function$;

revoke all on function public.rpc_manage_access_grant(uuid, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.rpc_manage_access_grant(uuid, uuid, uuid, text, text, text) to authenticated, service_role;

select public.catat_migrasi('2026_12_13_01_pindah_kelas_wali_kelas.sql');

notify pgrst, 'reload schema';

commit;

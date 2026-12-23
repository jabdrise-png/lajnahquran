-- =====================================================================
-- 2026_12_14_01_halaqah_arsip_anggota.sql  (Paket 20)
--
-- 1. rpc_kelas_saya: santri non-aktif/diarsipkan tidak lagi tampil di halaman wali kelas.
-- 2. Arsip halaqah = keluarkan santrinya juga (rpc_arsip_halaqah), dicatat di halaqah_arsip_anggota
--    agar bisa dikembalikan saat halaqah dipulihkan (rpc_pulihkan_halaqah).
-- 3. rpc_atur_anggota_halaqah: tambah/keluarkan anggota sekaligus, atomik. Santri yang sudah di halaqah
--    lain berjenis SAMA dipindahkan (keanggotaan lama ditutup H-1); jenis berbeda dibiarkan
--    (satu santri boleh di beberapa halaqah asal jenisnya berbeda). Tanggal tidak boleh di masa depan.
--    Dipakai halaman Halaqah (buat, ubah anggota) dan impor halaqah.
-- Data lama (anggota halaqah arsip yang masih terbuka) dirapikan dengan skrip terpisah:
--    database/skrip/2026_12_14_tutup_anggota_halaqah_arsip.sql (pratinjau → terapkan, ada cadangan).
--
-- Prasyarat: 2026_12_13_03_kelas_saya_tanggal_semester
-- Rollback: drop function public.rpc_atur_anggota_halaqah(bigint, bigint[], bigint[], date);
--   drop function public.rpc_arsip_halaqah(bigint[], date); drop function public.rpc_pulihkan_halaqah(bigint, boolean, date);
--   drop table public.halaqah_arsip_anggota; jalankan ulang rpc_kelas_saya dari 2026_12_13_03.
-- =====================================================================

begin;

-- ---------------------------------------------------------------- jenis halaqah sama?
create or replace function public.fn_kunci_jenis_halaqah(p_jenis text)
returns text language sql immutable set search_path = public
as $$ select nullif(lower(regexp_replace(btrim(coalesce(p_jenis, '')), '\s+', ' ', 'g')), '') $$;

-- ---------------------------------------------------------------- catatan anggota yang dikeluarkan saat arsip
create table if not exists public.halaqah_arsip_anggota (
  id bigserial primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  halaqah_id bigint not null references public.halaqah(id) on delete cascade,
  membership_id uuid not null references public.halaqah_student_memberships(id) on delete cascade,
  student_id bigint not null,
  ditutup date not null,
  sumber text not null default 'arsip' check (sumber in ('arsip', 'rapikan_data_lama')),
  dipulihkan_pada timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_halaqah_arsip_anggota_h on public.halaqah_arsip_anggota(halaqah_id) where dipulihkan_pada is null;
alter table public.halaqah_arsip_anggota enable row level security;
drop policy if exists halaqah_arsip_anggota_admin_baca on public.halaqah_arsip_anggota;
create policy halaqah_arsip_anggota_admin_baca on public.halaqah_arsip_anggota for select to authenticated
  using (public.is_admin_of_org(organization_id));
revoke insert, update, delete on public.halaqah_arsip_anggota from anon, authenticated;

-- ---------------------------------------------------------------- tambah / pindah / keluarkan anggota
create or replace function public.rpc_atur_anggota_halaqah(p_halaqah_id bigint, p_tambah bigint[], p_keluar bigint[], p_tanggal date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.halaqah%rowtype;
  v_hari date;
  v_jenis text;
  v_s bigint;
  v_lama record;
  v_ditambah int := 0; v_dipindah int := 0; v_dikeluarkan int := 0;
  v_pindah jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Unauthorized' using errcode = '42501'; end if;
  select * into v_h from public.halaqah where id = p_halaqah_id;
  if v_h.id is null then raise exception 'Halaqah tidak ditemukan' using errcode = 'P0002'; end if;
  if not public.is_admin_of_org(v_h.organization_id) then
    raise exception 'Hanya Admin Lembaga yang dapat mengatur anggota halaqah' using errcode = '42501';
  end if;
  if not coalesce(v_h.is_active, true) or coalesce(v_h.is_archived, false) then
    raise exception 'Halaqah "%" sudah diarsipkan. Pulihkan dulu sebelum mengubah anggotanya.', v_h.nama using errcode = '22023';
  end if;
  v_hari := public.fn_hari_ini_lembaga(v_h.organization_id);
  if p_tanggal is null then raise exception 'Tanggal berlaku wajib diisi' using errcode = '22023'; end if;
  if p_tanggal > v_hari then raise exception 'Tanggal berlaku tidak boleh setelah hari ini (%)', v_hari using errcode = '22023'; end if;
  v_jenis := public.fn_kunci_jenis_halaqah(v_h.jenis);

  -- keluarkan
  foreach v_s in array coalesce(p_keluar, '{}') loop
    update public.halaqah_student_memberships
       set valid_to = greatest(valid_from, p_tanggal - 1), status = 'removed'
     where organization_id = v_h.organization_id and halaqah_id = v_h.id and student_id = v_s
       and valid_to is null and status = 'active';
    if found then v_dikeluarkan := v_dikeluarkan + 1; end if;
  end loop;

  -- tambah (pindahkan bila sudah di halaqah lain berjenis sama)
  foreach v_s in array coalesce(p_tambah, '{}') loop
    if not exists (select 1 from public.santri s where s.id = v_s and s.organization_id = v_h.organization_id and public.fn_status_santri_aktif(s.status)) then
      raise exception 'Santri #% tidak ditemukan atau tidak aktif', v_s using errcode = '22023';
    end if;
    if exists (select 1 from public.halaqah_student_memberships m where m.organization_id = v_h.organization_id
               and m.halaqah_id = v_h.id and m.student_id = v_s and m.valid_to is null and m.status = 'active') then
      continue;
    end if;
    if v_jenis is not null then
      for v_lama in
        select m.id, h.nama from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
         where m.organization_id = v_h.organization_id and m.student_id = v_s and m.valid_to is null and m.status = 'active'
           and m.halaqah_id <> v_h.id and public.fn_kunci_jenis_halaqah(h.jenis) = v_jenis
      loop
        update public.halaqah_student_memberships set valid_to = greatest(valid_from, p_tanggal - 1), status = 'transferred' where id = v_lama.id;
        v_dipindah := v_dipindah + 1;
        v_pindah := v_pindah || jsonb_build_object('student_id', v_s, 'dari', v_lama.nama);
      end loop;
    end if;
    insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from, valid_to, status)
    values (v_h.organization_id, v_h.academic_year_id, v_h.id, v_s, p_tanggal, null, 'active');
    v_ditambah := v_ditambah + 1;
  end loop;

  insert into public.audit_logs (organization_id, actor_user_id, actor_id, actor_role, action, entity_type, resource_type, entity_id, resource_id, after_state)
  values (v_h.organization_id, auth.uid(), auth.uid(), coalesce(public.get_role_for_org(v_h.organization_id), 'admin'),
          'atur_anggota_halaqah', 'halaqah', 'halaqah', v_h.id::text, v_h.id::text,
          jsonb_build_object('tanggal', p_tanggal, 'ditambah', v_ditambah, 'dipindah', v_pindah, 'dikeluarkan', v_dikeluarkan));
  return jsonb_build_object('ditambah', v_ditambah, 'dipindah', v_dipindah, 'dikeluarkan', v_dikeluarkan);
end;
$$;
revoke all on function public.rpc_atur_anggota_halaqah(bigint, bigint[], bigint[], date) from public, anon;
grant execute on function public.rpc_atur_anggota_halaqah(bigint, bigint[], bigint[], date) to authenticated;

-- ---------------------------------------------------------------- arsipkan (dan keluarkan santrinya)
create or replace function public.rpc_arsip_halaqah(p_ids bigint[], p_tanggal date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h record;
  v_org uuid;
  v_hari date;
  v_n int := 0; v_santri int := 0; v_k int;
begin
  if auth.uid() is null then raise exception 'Unauthorized' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('halaqah', 0, 'santri', 0); end if;
  select organization_id into v_org from public.halaqah where id = p_ids[1];
  if v_org is null then raise exception 'Halaqah tidak ditemukan' using errcode = 'P0002'; end if;
  if not public.is_admin_of_org(v_org) then raise exception 'Hanya Admin Lembaga yang dapat mengarsipkan halaqah' using errcode = '42501'; end if;
  if exists (select 1 from public.halaqah where id = any(p_ids) and organization_id <> v_org) then
    raise exception 'Halaqah berasal dari lembaga berbeda' using errcode = '42501';
  end if;
  v_hari := public.fn_hari_ini_lembaga(v_org);
  if p_tanggal is null or p_tanggal > v_hari then raise exception 'Tanggal keluar tidak boleh kosong atau setelah hari ini (%)', v_hari using errcode = '22023'; end if;

  for v_h in select id, nama from public.halaqah where id = any(p_ids) and organization_id = v_org loop
    with tutup as (
      update public.halaqah_student_memberships m
         set valid_to = greatest(m.valid_from, p_tanggal), status = 'ended'
       where m.organization_id = v_org and m.halaqah_id = v_h.id and m.valid_to is null and m.status = 'active'
      returning m.id, m.student_id, m.valid_to
    )
    insert into public.halaqah_arsip_anggota(organization_id, halaqah_id, membership_id, student_id, ditutup, sumber)
    select v_org, v_h.id, t.id, t.student_id, t.valid_to, 'arsip' from tutup t;
    get diagnostics v_k = row_count;
    v_santri := v_santri + v_k;
    update public.halaqah set is_active = false, updated_at = now() where id = v_h.id;
    v_n := v_n + 1;
  end loop;

  insert into public.audit_logs (organization_id, actor_user_id, actor_id, actor_role, action, entity_type, resource_type, entity_id, resource_id, after_state)
  values (v_org, auth.uid(), auth.uid(), coalesce(public.get_role_for_org(v_org), 'admin'),
          'arsip_halaqah', 'halaqah', 'halaqah', array_to_string(p_ids, ','), array_to_string(p_ids, ','),
          jsonb_build_object('tanggal_keluar', p_tanggal, 'halaqah', v_n, 'santri_dikeluarkan', v_santri));
  return jsonb_build_object('halaqah', v_n, 'santri', v_santri);
end;
$$;
revoke all on function public.rpc_arsip_halaqah(bigint[], date) from public, anon;
grant execute on function public.rpc_arsip_halaqah(bigint[], date) to authenticated;

-- ---------------------------------------------------------------- pulihkan (boleh sekalian mengembalikan santrinya)
create or replace function public.rpc_pulihkan_halaqah(p_id bigint, p_kembalikan_santri boolean, p_tanggal date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.halaqah%rowtype;
  v_jenis text;
  v_r record;
  v_kembali int := 0;
  v_lewat jsonb := '[]'::jsonb;
  v_lain text;
begin
  if auth.uid() is null then raise exception 'Unauthorized' using errcode = '42501'; end if;
  select * into v_h from public.halaqah where id = p_id;
  if v_h.id is null then raise exception 'Halaqah tidak ditemukan' using errcode = 'P0002'; end if;
  if not public.is_admin_of_org(v_h.organization_id) then raise exception 'Hanya Admin Lembaga yang dapat memulihkan halaqah' using errcode = '42501'; end if;
  if p_kembalikan_santri and (p_tanggal is null or p_tanggal > public.fn_hari_ini_lembaga(v_h.organization_id)) then
    raise exception 'Tanggal kembali tidak boleh kosong atau setelah hari ini' using errcode = '22023';
  end if;
  update public.halaqah set is_active = true, is_archived = false, updated_at = now() where id = p_id;
  v_jenis := public.fn_kunci_jenis_halaqah(v_h.jenis);

  if p_kembalikan_santri then
    for v_r in
      select distinct on (a.student_id) a.id, a.student_id, s.nama, a.ditutup
        from public.halaqah_arsip_anggota a join public.santri s on s.id = a.student_id
       where a.halaqah_id = p_id and a.dipulihkan_pada is null
       order by a.student_id, a.created_at desc
    loop
      if not public.fn_status_santri_aktif((select status from public.santri where id = v_r.student_id)) then
        v_lewat := v_lewat || jsonb_build_object('nama', v_r.nama, 'alasan', 'santri tidak aktif');
        continue;
      end if;
      select h.nama into v_lain from public.halaqah_student_memberships m join public.halaqah h on h.id = m.halaqah_id
       where m.organization_id = v_h.organization_id and m.student_id = v_r.student_id and m.valid_to is null and m.status = 'active'
         and m.halaqah_id <> p_id and v_jenis is not null and public.fn_kunci_jenis_halaqah(h.jenis) = v_jenis
       limit 1;
      if v_lain is not null then
        v_lewat := v_lewat || jsonb_build_object('nama', v_r.nama, 'alasan', format('sudah di %s', v_lain));
        v_lain := null;
        continue;
      end if;
      if not exists (select 1 from public.halaqah_student_memberships m where m.halaqah_id = p_id and m.student_id = v_r.student_id and m.valid_to is null and m.status = 'active') then
        insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
        values (v_h.organization_id, v_h.academic_year_id, p_id, v_r.student_id, greatest(p_tanggal, v_r.ditutup + 1), 'active');
        v_kembali := v_kembali + 1;
      end if;
    end loop;
    update public.halaqah_arsip_anggota set dipulihkan_pada = now() where halaqah_id = p_id and dipulihkan_pada is null;
  end if;

  insert into public.audit_logs (organization_id, actor_user_id, actor_id, actor_role, action, entity_type, resource_type, entity_id, resource_id, after_state)
  values (v_h.organization_id, auth.uid(), auth.uid(), coalesce(public.get_role_for_org(v_h.organization_id), 'admin'),
          'pulihkan_halaqah', 'halaqah', 'halaqah', p_id::text, p_id::text,
          jsonb_build_object('kembalikan_santri', p_kembalikan_santri, 'dikembalikan', v_kembali, 'dilewati', v_lewat));
  return jsonb_build_object('dikembalikan', v_kembali, 'dilewati', v_lewat);
end;
$$;
revoke all on function public.rpc_pulihkan_halaqah(bigint, boolean, date) from public, anon;
grant execute on function public.rpc_pulihkan_halaqah(bigint, boolean, date) to authenticated;

-- ---------------------------------------------------------------- Kelas Saya: hanya santri aktif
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

select public.catat_migrasi('2026_12_14_01_halaqah_arsip_anggota.sql');

notify pgrst, 'reload schema';

commit;

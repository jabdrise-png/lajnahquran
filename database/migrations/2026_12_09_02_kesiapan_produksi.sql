-- Paket 11 · kesiapan produksi.
--
--  1. quran_juz dikunci: tabel ini dulu tanpa RLS sehingga kunci publik (anon) bisa mengubah batas halaman juz.
--  2. riwayat_migrasi: setiap migrasi mulai sekarang mencatat dirinya (select public.catat_migrasi('<nama file>')).
--     Migrasi lama dideteksi dari objek khas yang dibuatnya (penanda_migrasi). Konsol Superadmin menampilkan statusnya.
--  3. client_errors: galat aplikasi dari peramban (dibatasi per pengguna; otomatis dibersihkan > 30 hari, tanpa cron).
--  4. ai_usage + platform_konfigurasi: catatan pemakaian Asisten AI, kuota harian, dan panduan AI yang bisa diedit Superadmin.
--  5. profiles.sapaan & profiles.no_hp + rpc_profil_saya / rpc_ubah_profil_saya untuk halaman Profil.
--
-- Rollback: drop table public.client_errors, public.ai_usage, public.platform_konfigurasi, public.riwayat_migrasi,
--   public.penanda_migrasi; drop function catat_migrasi, rpc_status_migrasi, rpc_tandai_migrasi, rpc_catat_galat,
--   rpc_ringkasan_galat, rpc_ringkasan_ai, rpc_profil_saya, rpc_ubah_profil_saya;
--   alter table public.profiles drop column sapaan, drop column no_hp; alter table public.quran_juz disable row level security.

begin;

-- ------------------------------------------------------------------ 1. quran_juz
alter table public.quran_juz enable row level security;
drop policy if exists quran_juz_baca on public.quran_juz;
create policy quran_juz_baca on public.quran_juz for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.quran_juz from anon, authenticated;
grant select on public.quran_juz to anon, authenticated;

-- ------------------------------------------------------------------ 2. riwayat migrasi
create table if not exists public.riwayat_migrasi (
  nama text primary key,
  dijalankan_pada timestamptz not null default now(),
  cara text not null default 'skrip' check (cara in ('skrip', 'manual'))
);
alter table public.riwayat_migrasi enable row level security;
drop policy if exists riwayat_migrasi_baca on public.riwayat_migrasi;
create policy riwayat_migrasi_baca on public.riwayat_migrasi for select to authenticated using (public.is_super_admin());
revoke all on public.riwayat_migrasi from anon, authenticated;
grant select on public.riwayat_migrasi to authenticated;

create table if not exists public.penanda_migrasi (
  nama text primary key,
  cek text not null
);
alter table public.penanda_migrasi enable row level security;
revoke all on public.penanda_migrasi from anon, authenticated;

create or replace function public.catat_migrasi(p_nama text)
returns void language sql security definer set search_path = public as $$
  insert into public.riwayat_migrasi (nama, cara) values (p_nama, 'skrip')
  on conflict (nama) do update set dijalankan_pada = excluded.dijalankan_pada, cara = 'skrip';
$$;
revoke all on function public.catat_migrasi(text) from public, anon, authenticated;

insert into public.penanda_migrasi (nama, cek) values
    ('2026_11_26_01_fix_recitation_revisions_action_check.sql', $c$exists (select 1 from pg_constraint where conname = 'recitation_revisions_action_check' and pg_get_constraintdef(oid) like '%create_draft%')$c$),
    ('2026_11_26_02_platform_tenant_stats_rpc.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_platform_tenant_stats' and position($s$(array_agg(a.id order by a.created_at desc) filter (where a.is_active))[1] as active_id,$s$ in p.prosrc) > 0)$c$),
    ('2026_11_26_03_guard_access_grants.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_guard_access_grants' and position($s$if new.role is distinct from old.role then$s$ in p.prosrc) > 0)$c$),
    ('2026_11_26_04_reason_validation.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_alasan_valid' and position($s$coalesce(length(btrim(p_text)), 0) >= p_min$s$ in p.prosrc) > 0)$c$),
    ('2026_11_27_01_fix_publish_report_card_version.sql', $c$to_regprocedure('public.rpc_publish_report_card(uuid,bigint,text,bigint,numeric,text,jsonb,text)') is not null or to_regclass('public.raport_settings') is not null$c$),
    ('2026_11_27_02_f2_tabel_referensi.sql', $c$to_regclass('public.quran_surahs') is not null$c$),
    ('2026_11_27_03_f2_multi_peran.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_manage_access_grant' and position($s$v_existing public.access_grants%ROWTYPE;$s$ in p.prosrc) > 0)$c$),
    ('2026_11_27_04_f2_santri_dan_nama_marhalah.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_fill_master_names' and position($s$v_marhalah_id := coalesce(new.master_marhalah_id, new.marhalah_id);$s$ in p.prosrc) > 0)$c$),
    ('2026_11_27_05_f2_tabel_v2_pendukung.sql', $c$to_regclass('public.musammi_attendance_records') is not null$c$),
    ('2026_11_27_06_f2_migrasi_data_lama.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_int_part' and position($s$offset greatest(p_index, 1) - 1 limit 1;$s$ in p.prosrc) > 0)$c$),
    ('2026_11_27_07_f2_rpc_hanya_v2.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_check_academic_year_closing_readiness' and position($s$v_year public.academic_years%ROWTYPE;$s$ in p.prosrc) > 0)$c$),
    ('2026_11_27_08_f2_hapus_kolom_kembar.sql', $c$to_regclass('public.recitation_entries') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'recitation_entries' and column_name = 'student_id')$c$),
    ('2026_11_27_09_f2_cabut_akses_tabel_lama.sql', $c$to_regclass('public.ujian_bulanan') is null or not has_table_privilege('anon', 'public.ujian_bulanan', 'select')$c$),
    ('2026_11_28_01_f3_mushaf_kelancaran_arah.sql', $c$to_regclass('public.quran_ayahs') is not null$c$),
    ('2026_11_28_02_f3_setoran_langsung_sah.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_bisa_mencatat' and position($s$or (p_halaqah_id is not null and ($s$ in p.prosrc) > 0)$c$),
    ('2026_11_28_03_f3_absensi_tanpa_kunci.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_validate_attendance_record' and position($s$and not exists (select 1 from public.attendance_statuses s$s$ in p.prosrc) > 0)$c$),
    ('2026_11_29_01_f4_periode_dan_rekap.sql', $c$to_regclass('public.quran_juz') is not null$c$),
    ('2026_11_29_02_f4_hitung_rekap.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_siapkan_form' and position($s$v_rec public.period_recaps%rowtype;$s$ in p.prosrc) > 0)$c$),
    ('2026_11_29_03_f4_migrasi_evaluasi_lama.sql', $c$to_regclass('public.silabus_scores') is not null$c$),
    ('2026_11_30_01_f5_ujian_struktur.sql', $c$to_regclass('public.raport_settings') is not null$c$),
    ('2026_11_30_02_f5_rpc_ujian_raport.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_nilai_juz' and position($s$select round(greatest(coalesce(p_rubric.min_score, 50),$s$ in p.prosrc) > 0)$c$),
    ('2026_11_30_03_f5_migrasi_ujian_lama.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'f5_migrate_legacy_exams' and position($s$select us.*, public.f5_semester(us.semester) as sem$s$ in p.prosrc) > 0)$c$),
    ('2026_11_30_04_keputusan_f3_f4.sql', $c$exists (select 1 from pg_constraint where conname = 'santri_arah_hafalan_check' and pg_get_constraintdef(oid) like '%dua_arah%')$c$),
    ('2026_12_01_01_f6_telegram_struktur.sql', $c$to_regclass('public.telegram_settings') is not null$c$),
    ('2026_12_01_02_f6_telegram_fungsi.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_teks_surat' and position($s$when p_s1 = coalesce(p_s2, p_s1) then$s$ in p.prosrc) > 0)$c$),
    ('2026_12_02_01_f7_kinerja.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_setoran_terakhir' and position($s$select distinct on (r.santri_id, r.kind) r.*$s$ in p.prosrc) > 0)$c$),
    ('2026_12_02_02_f7_login_google.sql', $c$exists (select 1 from pg_proc where proname = 'handle_new_user' and position('v_provider' in prosrc) > 0)$c$),
    ('2026_12_03_01_f8_bisnis.sql', $c$to_regclass('public.platform_plans') is not null$c$),
    ('2026_12_03_02_f8_tahun_ditutup.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_kunci_tahun_ditutup' and position($s$v_baris jsonb := to_jsonb(coalesce(new, old));$s$ in p.prosrc) > 0)$c$),
    ('2026_12_04_01_t1_jenis_waktu_referensi.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_jenis_halaqah_id' and position($s$v_nama text := public.fn_rapikan_nama(p_nama);$s$ in p.prosrc) > 0)$c$),
    ('2026_12_04_02_t2_nonaktif_tersembunyi.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_santri_nonaktif_tutup_keanggotaan' and position($s$if public.fn_status_santri_aktif(old.status) and not public.fn_status_santri_aktif(new.status) then$s$ in p.prosrc) > 0)$c$),
    ('2026_12_04_03_t5_predikat_per_halaman.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_predikat_kelancaran' and position($s$and coalesce(p_major, 0) <= floor(r.max_major * greatest(1, coalesce(p_pages, 1)) + 1e-9)$s$ in p.prosrc) > 0)$c$),
    ('2026_12_04_04_cek_ulang_mutasi_kenaikan.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_promote_or_graduate_students' and position($s$v_src_ay public.academic_years%ROWTYPE;$s$ in p.prosrc) > 0)$c$),
    ('2026_12_05_01_rpc_dashboard_modular.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_dashboard_kpi' and position($s$v_days int := greatest(1, coalesce(p_days, 30));$s$ in p.prosrc) > 0)$c$),
    ('2026_12_06_01_sisi_hafalan.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_halaman_setoran' and position($s$c1 int; c2 int; v numeric := 0;$s$ in p.prosrc) > 0)$c$),
    ('2026_12_06_02_bentrok_jenis_dan_raport.sql', $c$exists (select 1 from pg_proc where proname = 'rpc_publish_report_card' and array_to_string(proconfig, ',') like '%extensions%')$c$),
    ('2026_12_06_03_telegram_tab.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_antrian_progres_periode' and position($s$where t.organization_id = new.organization_id and t.periode_aktif and t.periode_otomatis) then$s$ in p.prosrc) > 0)$c$),
    ('2026_12_07_01_halaqah_utama.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_halaqah_utama' and position($s$select case when coalesce((select t.is_utama from public.halaqah h join public.halaqah_types t on t.id = h.halaqah_type_id$s$ in p.prosrc) > 0)$c$),
    ('2026_12_07_02_wali_kelas_telegram.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_kode_wali_kelas_baru' and position($s$exit when not exists (select 1 from public.wali_kelas w where w.kode_telegram = v)$s$ in p.prosrc) > 0)$c$),
    ('2026_12_07_03_cms_riwayat.sql', $c$to_regclass('public.cms_landing_revisions') is not null$c$),
    ('2026_12_08_01_hapus_lembaga_kosong.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rpc_hapus_lembaga_kosong' and position($s$select name into v_nama from public.organizations where id = p_org for update;$s$ in p.prosrc) > 0)$c$),
    ('2026_12_09_01_kinerja_absensi.sql', $c$exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'boleh_baca_lembaga_aktif' and position($s$from (select public.get_my_org_id() as org) o$s$ in p.prosrc) > 0)$c$)
on conflict (nama) do update set cek = excluded.cek;

-- Status semua migrasi yang dikenal database: tercatat / terdeteksi dari penanda / tidak terdeteksi.
create or replace function public.rpc_status_migrasi()
returns table (nama text, status text, dijalankan_pada timestamptz, cara text)
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_ada boolean;
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin.' using errcode = '42501';
  end if;
  for r in
    select coalesce(p.nama, m.nama) as nama, p.cek, m.dijalankan_pada, m.cara
    from public.penanda_migrasi p full join public.riwayat_migrasi m on m.nama = p.nama
    order by 1
  loop
    nama := r.nama; dijalankan_pada := r.dijalankan_pada; cara := r.cara;
    if r.dijalankan_pada is not null then
      status := 'tercatat';
    else
      begin
        execute 'select (' || r.cek || ')' into v_ada;
      exception when others then
        v_ada := false;
      end;
      status := case when v_ada then 'terdeteksi' else 'tidak_terdeteksi' end;
    end if;
    return next;
  end loop;
end;
$$;
revoke all on function public.rpc_status_migrasi() from public, anon;
grant execute on function public.rpc_status_migrasi() to authenticated;

create or replace function public.rpc_tandai_migrasi(p_nama text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_nama), '') !~ '^\d{4}_\d{2}_\d{2}_\d{2}_[a-z0-9_]+\.sql$' then
    raise exception 'Nama file migrasi tidak valid.';
  end if;
  insert into public.riwayat_migrasi (nama, cara) values (btrim(p_nama), 'manual')
  on conflict (nama) do nothing;
end;
$$;
revoke all on function public.rpc_tandai_migrasi(text) from public, anon;
grant execute on function public.rpc_tandai_migrasi(text) to authenticated;

-- ------------------------------------------------------------------ 3. galat aplikasi
create table if not exists public.client_errors (
  id bigint generated by default as identity primary key,
  dibuat_pada timestamptz not null default now(),
  terakhir_pada timestamptz not null default now(),
  jumlah int not null default 1,
  user_id uuid,
  organization_id uuid,
  peran text,
  pesan text not null,
  stack text,
  halaman text,
  perangkat text,
  versi text
);
create index if not exists idx_client_errors_waktu on public.client_errors (terakhir_pada desc);
create index if not exists idx_client_errors_user on public.client_errors (user_id, terakhir_pada desc);
alter table public.client_errors enable row level security;
drop policy if exists client_errors_baca on public.client_errors;
create policy client_errors_baca on public.client_errors for select to authenticated using (public.is_super_admin());
revoke all on public.client_errors from anon, authenticated;
grant select on public.client_errors to authenticated;

create or replace function public.rpc_catat_galat(p_pesan text, p_stack text default null, p_halaman text default null,
  p_perangkat text default null, p_versi text default null, p_peran text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_pesan text := left(coalesce(btrim(p_pesan), ''), 500);
  v_id bigint;
begin
  if v_uid is null or v_pesan = '' then return; end if;
  -- Batas: 30 catatan baru per pengguna per jam.
  if (select count(*) from public.client_errors where user_id = v_uid and dibuat_pada > now() - interval '1 hour') >= 30 then
    return;
  end if;
  -- Galat yang sama dari pengguna yang sama dalam 1 jam cukup dijumlahkan.
  select id into v_id from public.client_errors
   where user_id = v_uid and pesan = v_pesan and coalesce(halaman, '') = coalesce(left(p_halaman, 200), '')
     and terakhir_pada > now() - interval '1 hour'
   order by terakhir_pada desc limit 1;
  if v_id is not null then
    update public.client_errors set jumlah = jumlah + 1, terakhir_pada = now() where id = v_id;
  else
    insert into public.client_errors (user_id, organization_id, peran, pesan, stack, halaman, perangkat, versi)
    values (v_uid, public.get_my_org_id(), left(p_peran, 30), v_pesan, left(p_stack, 4000), left(p_halaman, 200), left(p_perangkat, 300), left(p_versi, 40));
  end if;
  -- Pembersihan berkala tanpa cron: sesekali hapus catatan > 30 hari.
  if random() < 0.05 then
    delete from public.client_errors where terakhir_pada < now() - interval '30 days';
  end if;
end;
$$;
revoke all on function public.rpc_catat_galat(text, text, text, text, text, text) from public, anon;
grant execute on function public.rpc_catat_galat(text, text, text, text, text, text) to authenticated;

-- ------------------------------------------------------------------ 4. Asisten AI
create table if not exists public.ai_usage (
  id bigint generated by default as identity primary key,
  dibuat_pada timestamptz not null default now(),
  user_id uuid not null,
  organization_id uuid,
  peran text,
  halaman text,
  model text,
  token_masuk int not null default 0,
  token_keluar int not null default 0,
  durasi_ms int,
  status text not null default 'ok' check (status in ('ok', 'galat', 'ditolak_kuota'))
);
create index if not exists idx_ai_usage_user_waktu on public.ai_usage (user_id, dibuat_pada desc);
create index if not exists idx_ai_usage_org_waktu on public.ai_usage (organization_id, dibuat_pada desc);
create index if not exists idx_ai_usage_waktu on public.ai_usage (dibuat_pada desc);
alter table public.ai_usage enable row level security;
drop policy if exists ai_usage_baca on public.ai_usage;
create policy ai_usage_baca on public.ai_usage for select to authenticated using (public.is_super_admin());
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

create table if not exists public.platform_konfigurasi (
  kunci text primary key,
  nilai jsonb not null,
  diubah_pada timestamptz not null default now(),
  diubah_oleh uuid
);
alter table public.platform_konfigurasi enable row level security;
drop policy if exists platform_konfigurasi_superadmin on public.platform_konfigurasi;
create policy platform_konfigurasi_superadmin on public.platform_konfigurasi for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
revoke all on public.platform_konfigurasi from anon, authenticated;
grant select, insert, update on public.platform_konfigurasi to authenticated;

-- Ringkasan pemakaian AI untuk Konsol (Superadmin).
create or replace function public.rpc_ringkasan_ai(p_hari int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_mulai timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_hari, 30), 365)));
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total', (select jsonb_build_object('permintaan', count(*), 'token_masuk', coalesce(sum(token_masuk), 0),
        'token_keluar', coalesce(sum(token_keluar), 0), 'galat', count(*) filter (where status = 'galat'),
        'ditolak', count(*) filter (where status = 'ditolak_kuota'), 'pengguna', count(distinct user_id))
      from public.ai_usage where dibuat_pada >= v_mulai),
    'harian', coalesce((select jsonb_agg(x order by x->>'tanggal') from (
        select jsonb_build_object('tanggal', to_char(dibuat_pada at time zone 'Asia/Jakarta', 'YYYY-MM-DD'),
          'permintaan', count(*), 'token', coalesce(sum(token_masuk + token_keluar), 0), 'galat', count(*) filter (where status <> 'ok')) x
        from public.ai_usage where dibuat_pada >= v_mulai
        group by to_char(dibuat_pada at time zone 'Asia/Jakarta', 'YYYY-MM-DD')) t), '[]'::jsonb),
    'lembaga', coalesce((select jsonb_agg(x order by (x->>'permintaan')::int desc) from (
        select jsonb_build_object('nama', coalesce(o.name, 'Tingkat platform'), 'permintaan', count(*),
          'token', coalesce(sum(u.token_masuk + u.token_keluar), 0), 'pengguna', count(distinct u.user_id)) x
        from public.ai_usage u left join public.organizations o on o.id = u.organization_id
        where u.dibuat_pada >= v_mulai group by o.name limit 50) t), '[]'::jsonb),
    'pengguna', coalesce((select jsonb_agg(x order by (x->>'permintaan')::int desc) from (
        select jsonb_build_object('nama', coalesce(p.full_name, p.email, 'Akun'), 'lembaga', coalesce(o.name, '-'),
          'peran', max(u.peran), 'permintaan', count(*), 'token', coalesce(sum(u.token_masuk + u.token_keluar), 0),
          'terakhir', max(u.dibuat_pada)) x
        from public.ai_usage u left join public.profiles p on p.id = u.user_id
        left join public.organizations o on o.id = u.organization_id
        where u.dibuat_pada >= v_mulai group by p.full_name, p.email, o.name order by count(*) desc limit 50) t), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.rpc_ringkasan_ai(int) from public, anon;
grant execute on function public.rpc_ringkasan_ai(int) to authenticated;

-- Ringkasan galat aplikasi untuk Konsol (Superadmin).
create or replace function public.rpc_ringkasan_galat(p_hari int default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_mulai timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_hari, 7), 30)));
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x order by (x->>'terakhir') desc) from (
    select jsonb_build_object('pesan', e.pesan, 'halaman', e.halaman, 'jumlah', sum(e.jumlah),
      'pengguna', count(distinct e.user_id), 'lembaga', string_agg(distinct coalesce(o.name, '-'), ', '),
      'terakhir', max(e.terakhir_pada), 'stack', max(e.stack), 'perangkat', max(e.perangkat), 'versi', max(e.versi)) x
    from public.client_errors e left join public.organizations o on o.id = e.organization_id
    where e.terakhir_pada >= v_mulai
    group by e.pesan, e.halaman order by max(e.terakhir_pada) desc limit 200) t), '[]'::jsonb);
end;
$$;
revoke all on function public.rpc_ringkasan_galat(int) from public, anon;
grant execute on function public.rpc_ringkasan_galat(int) to authenticated;

-- ------------------------------------------------------------------ 5. profil
alter table public.profiles add column if not exists sapaan text; -- 'Ustadz' | 'Ustadzah' | '-' (tanpa sapaan) | null (belum memilih)
alter table public.profiles add column if not exists no_hp text;

create or replace function public.rpc_profil_saya()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'nama', p.full_name, 'sapaan', p.sapaan, 'no_hp', p.no_hp,
    'email', coalesce(p.email, (select u.email from auth.users u where u.id = p.id)),
    'peran', coalesce((select jsonb_agg(jsonb_build_object('peran', g.role, 'lembaga', o.name) order by g.role)
       from public.access_grants g left join public.organizations o on o.id = g.organization_id
       where g.user_id = p.id and g.status = 'active' and (g.expires_at is null or g.expires_at > now())), '[]'::jsonb))
  from public.profiles p where p.id = auth.uid();
$$;
revoke all on function public.rpc_profil_saya() from public, anon;
grant execute on function public.rpc_profil_saya() to authenticated;

create or replace function public.rpc_ubah_profil_saya(p_nama text, p_sapaan text, p_no_hp text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_nama text := btrim(coalesce(p_nama, ''));
  v_hp text := nullif(btrim(coalesce(p_no_hp, '')), '');
begin
  if auth.uid() is null then raise exception 'Silakan masuk terlebih dahulu.'; end if;
  if length(v_nama) < 2 or length(v_nama) > 120 then raise exception 'Nama harus 2–120 karakter.'; end if;
  if coalesce(p_sapaan, '') not in ('', 'Ustadz', 'Ustadzah') then raise exception 'Sapaan tidak dikenal.'; end if;
  if v_hp is not null and (v_hp !~ '^[+0-9][0-9 .-]*$' or length(regexp_replace(v_hp, '\D', '', 'g')) not between 8 and 16) then
    raise exception 'Nomor HP tidak valid.';
  end if;
  update public.profiles
     set full_name = v_nama, sapaan = case when coalesce(p_sapaan, '') = '' then '-' else p_sapaan end, no_hp = v_hp
   where id = auth.uid();
end;
$$;
revoke all on function public.rpc_ubah_profil_saya(text, text, text) from public, anon;
grant execute on function public.rpc_ubah_profil_saya(text, text, text) to authenticated;

select public.catat_migrasi('2026_12_09_02_kesiapan_produksi.sql');

commit;

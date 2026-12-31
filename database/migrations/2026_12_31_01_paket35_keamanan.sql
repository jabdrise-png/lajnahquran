-- =====================================================================
-- 2026_12_31_01_paket35_keamanan.sql  (Paket 35 · keamanan & sistem)
--
-- 1. Hak akses (access_grants)
--    - Peran sebuah grant tidak pernah berubah karena tangguhkan/pulihkan/cabut (Wali Kelas tetap Wali Kelas).
--    - Saat menjadi aktif: batas waktu undangan & tanggal dicabut dikosongkan, accepted_at diisi
--      (dulu akses aktif ikut mati saat batas waktu undangan lewat).
--    - Undangan yang belum pernah diterima tidak bisa "dipulihkan" menjadi aktif; harus dikirim ulang.
--    - Perbaikan data: akses aktif yang masih membawa batas waktu/tanggal dicabut dibersihkan.
-- 2. Lembaga ditangguhkan/diarsipkan benar-benar tidak bisa diakses (kecuali Superadmin lewat sesi bantuan).
--    Status & paket lembaga diubah lewat rpc_ubah_status_lembaga / rpc_ubah_paket_lembaga (tercatat di audit).
-- 3. rpc_revoke_invitation: Admin lembaga boleh membatalkan undangan Wali Kelas; akses aktif tidak bisa
--    "dibatalkan sebagai undangan".
-- 4. rpc_hapus_lembaga_kosong: menolak lembaga yang punya akun apa pun, pembayaran, nilai, raport, dsb.;
--    profil akun dilepas (tidak ikut terhapus).
-- 5. Sesi bantuan hanya lewat fungsi resmi; Superadmin bisa mengakhiri sesi Superadmin lain.
-- 6. Log audit dari aplikasi: pelaku & peran diisi server; jenis catatan sistem tidak bisa dipalsukan.
-- 7. Pengaturan platform disimpan di platform_konfigurasi (rpc_simpan_pengaturan_platform).
-- 8. Tabel chat hanya untuk akun dengan akses aktif; profil hanya boleh dihapus Superadmin;
--    email profil tidak bisa diubah sendiri; batas unggah gambar Halaman Depan.
-- 9. Pendukung undangan: fn_cari_user_email (khusus server) & kolom tenant_invitations.akun_baru.
-- 10. Sesi bantuan "Hanya lihat": Superadmin bisa membaca semua laporan lembaga (analitik absensi,
--     kehadiran, progres evaluasi, raport, posisi hafalan, form periode) lewat fn_baca_semua_lembaga.
--     Hak mengubah data tetap hanya Admin atau sesi bantuan "Bisa mengubah data".
-- 11. Paket & langganan: kuota santri aktif ditegakkan (tambah, impor, aktifkan kembali; termasuk Superadmin);
--     turun paket / menurunkan batas paket ditolak bila santri aktif melebihi batas; membuat lembaga memakai
--     daftar paket aktif; mencatat pembayaran tidak mengubah paket & menolak pembayaran ganda; rekening &
--     kontak pembayaran (bisa lebih dari satu rekening); info masa berlaku untuk Admin (Musammi' tidak).
--
-- Aman dijalankan ulang.
-- Rollback (urutan terbalik; perbaikan data tidak dikembalikan):
--   drop trigger if exists trg_zz_rapikan_grant on public.access_grants; drop function if exists public.fn_rapikan_grant();
--   drop trigger if exists trg_zz_jaga_audit_klien on public.audit_logs; drop function if exists public.fn_jaga_audit_klien();
--   drop trigger if exists trg_kunci_email_profil on public.profiles; drop trigger if exists trg_kunci_email_profil on public.user_profiles;
--   drop function if exists public.fn_kunci_email_profil();
--   Bagian 10: ganti public.fn_baca_semua_lembaga(...) kembali menjadi public.is_admin_of_org(...) pada fungsi
--   fn_analitik_halaqah, rpc_kehadiran_bulanan, rpc_kehadiran_musammi, rpc_status_periode, rpc_komponen_raport,
--   rpc_posisi_hafalan, rpc_check_academic_year_closing_readiness, rpc_buka_form_periode & kebijakan
--   period_forms_select, period_recaps_select, halaqah_arsip_anggota_admin_baca, notification_queue_admin_select;
--   lalu drop function if exists public.fn_baca_semua_lembaga(uuid).
--   Bagian 11: drop trigger if exists trg_jaga_kuota_santri on public.santri; drop function if exists
--   public.fn_jaga_kuota_santri(), public.fn_hitung_santri_aktif(uuid, bigint); jalankan ulang definisi
--   rpc_ubah_paket_lembaga & rpc_simpan_pengaturan_platform dari bagian 2 & 7 di atas, rpc_simpan_paket /
--   rpc_catat_pembayaran / rpc_langganan_saya dari 2026_12_03_01_f8_bisnis.sql, rpc_create_tenant_with_admin dari
--   supabase_v2_1_production_hardening.sql; kebijakan platform_plans_tulis dari 2026_12_03_01_f8_bisnis.sql.
--   drop function if exists public.rpc_ubah_status_lembaga(uuid, text, text), public.rpc_ubah_paket_lembaga(uuid, text, text),
--     public.rpc_simpan_pengaturan_platform(jsonb), public.fn_cari_user_email(text);
--   Fungsi penentu peran, rpc_revoke_invitation, rpc_hapus_lembaga_kosong, rpc_end_support_session & kebijakan
--   chat/profil/sesi bantuan: jalankan ulang definisi dari migrasi sebelumnya (2026_12_08_01, 2026_12_13_02) dan
--   supabase_v2_1_production_hardening.sql. fn_lembaga_beroperasi boleh dibiarkan.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Hak akses
-- ---------------------------------------------------------------------
create or replace function public.fn_rapikan_grant()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    -- Peran sebuah grant tetap; peran lain dibuat sebagai grant baru.
    if new.role is distinct from old.role then
      new.role := old.role;
    end if;
    if new.status = 'active' and old.status is distinct from 'active' then
      if old.status in ('revoked', 'suspended') and old.accepted_at is null and old.invited_email is not null then
        raise exception 'UNDANGAN_BELUM_DITERIMA: Undangan ini belum pernah diterima. Kirim ulang undangan agar penerima mengaktifkan akunnya sendiri.'
          using errcode = '42501';
      end if;
      new.expires_at := null;
      new.revoked_at := null;
      new.accepted_at := coalesce(new.accepted_at, now());
    elsif new.status = 'revoked' and old.status is distinct from 'revoked' then
      new.revoked_at := coalesce(new.revoked_at, now());
    end if;
  elsif new.status = 'active' then
    new.expires_at := null;
    new.accepted_at := coalesce(new.accepted_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_a_rapikan_grant on public.access_grants;
drop trigger if exists trg_zz_rapikan_grant on public.access_grants;
create trigger trg_zz_rapikan_grant
before insert or update on public.access_grants
for each row execute function public.fn_rapikan_grant();

-- Perbaikan data (trigger di atas tidak terpicu karena status tetap 'active')
update public.access_grants
set accepted_at = coalesce(accepted_at, updated_at, created_at, now())
where status = 'active' and accepted_at is null and invited_email is not null;

update public.access_grants
set expires_at = null, revoked_at = null, updated_at = now()
where status = 'active' and (expires_at is not null or revoked_at is not null);

-- ---------------------------------------------------------------------
-- 2. Lembaga ditangguhkan / diarsipkan
-- ---------------------------------------------------------------------
create or replace function public.fn_lembaga_beroperasi(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_org is null
      or coalesce((select o.status not in ('suspended', 'archived') from public.organizations o where o.id = p_org), true);
$$;
revoke all on function public.fn_lembaga_beroperasi(uuid) from public, anon;
grant execute on function public.fn_lembaga_beroperasi(uuid) to authenticated, service_role;

-- Fungsi penentu peran: grant lembaga yang ditangguhkan/diarsipkan tidak dihitung.
do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('get_canonical_role', 'get_my_org_id', 'get_role_for_org', 'rpc_kelas_saya', 'rpc_profil_saya', 'rpc_my_roles')
  loop
    v_def := pg_get_functiondef(f.oid);
    if position('fn_lembaga_beroperasi' in v_def) = 0 and v_def ~* 'ag\.status\s*=\s*''active''' then
      execute regexp_replace(v_def, 'ag\.status\s*=\s*''active''',
        'ag.status = ''active'' AND public.fn_lembaga_beroperasi(ag.organization_id)', 'gi');
    end if;
  end loop;
end $$;

create or replace function public.rpc_ubah_status_lembaga(p_org uuid, p_status text, p_alasan text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama text;
  v_baru text := lower(trim(coalesce(p_status, '')));
  v_nama text;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if v_baru not in ('trial', 'active', 'suspended', 'archived') then
    raise exception 'Status lembaga tidak valid: %', p_status using errcode = '22023';
  end if;
  select status, name into v_lama, v_nama from public.organizations where id = p_org for update;
  if v_nama is null then
    raise exception 'Lembaga tidak ditemukan.';
  end if;
  v_lama := coalesce(v_lama, 'active');
  if v_lama = v_baru then
    raise exception 'Lembaga "%" sudah berstatus %.', v_nama, v_baru;
  end if;
  if v_baru in ('suspended', 'archived') and length(trim(coalesce(p_alasan, ''))) < 5 then
    raise exception 'Alasan wajib diisi minimal 5 karakter.' using errcode = '22023';
  end if;
  if v_baru in ('trial', 'active') and v_lama in ('provisioning', 'provisioning_failed')
     and not exists (select 1 from public.access_grants g where g.organization_id = p_org and g.role = 'admin' and g.status = 'active') then
    raise exception 'Lembaga "%" belum punya Admin aktif. Kirim undangan Admin dan tunggu sampai diterima.', v_nama;
  end if;

  update public.organizations set status = v_baru, updated_at = now() where id = p_org;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
  values (p_org, auth.uid(), 'superadmin', 'tenant.status_changed.' || v_baru, 'organizations', p_org::text,
          nullif(trim(coalesce(p_alasan, '')), ''), jsonb_build_object('status', v_lama), jsonb_build_object('status', v_baru));

  return jsonb_build_object('id', p_org, 'status', v_baru);
end;
$$;
revoke all on function public.rpc_ubah_status_lembaga(uuid, text, text) from public, anon;
grant execute on function public.rpc_ubah_status_lembaga(uuid, text, text) to authenticated;

create or replace function public.rpc_ubah_paket_lembaga(p_org uuid, p_plan text, p_alasan text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama text;
  v_nama text;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_alasan, ''))) < 5 then
    raise exception 'Alasan perubahan paket wajib diisi minimal 5 karakter.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.platform_plans where id = p_plan and aktif) then
    raise exception 'Paket % tidak ditemukan atau nonaktif.', p_plan;
  end if;
  select plan_id, name into v_lama, v_nama from public.organizations where id = p_org for update;
  if v_nama is null then
    raise exception 'Lembaga tidak ditemukan.';
  end if;
  if v_lama is not distinct from p_plan then
    raise exception 'Pilih paket yang berbeda dari paket saat ini.';
  end if;

  update public.organizations set plan_id = p_plan, updated_at = now() where id = p_org;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
  values (p_org, auth.uid(), 'superadmin', 'tenant.plan_changed.' || p_plan, 'organizations', p_org::text,
          trim(p_alasan), jsonb_build_object('plan_id', v_lama), jsonb_build_object('plan_id', p_plan));

  return jsonb_build_object('id', p_org, 'plan_id', p_plan);
end;
$$;
revoke all on function public.rpc_ubah_paket_lembaga(uuid, text, text) from public, anon;
grant execute on function public.rpc_ubah_paket_lembaga(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Pembatalan undangan
-- ---------------------------------------------------------------------
create or replace function public.rpc_revoke_invitation(
  p_invitation_id uuid default null,
  p_grant_id uuid default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_is_super boolean;
  v_inv public.tenant_invitations%rowtype;
  v_grant public.access_grants%rowtype;
  v_org_id uuid;
  v_target_role text;
begin
  if v_caller_id is null then
    raise exception 'Unauthorized: Sesi autentikasi diperlukan.';
  end if;
  v_is_super := public.is_super_admin();

  if p_invitation_id is not null then
    select * into v_inv from public.tenant_invitations where id = p_invitation_id for update;
  end if;
  if p_grant_id is not null then
    select * into v_grant from public.access_grants where id = p_grant_id for update;
  elsif v_inv.access_grant_id is not null then
    select * into v_grant from public.access_grants where id = v_inv.access_grant_id for update;
  end if;
  if v_inv.id is null and v_grant.id is not null then
    select * into v_inv from public.tenant_invitations
    where access_grant_id = v_grant.id and status = 'pending'
    order by created_at desc limit 1 for update;
  end if;
  if v_inv.id is null and v_grant.id is null then
    raise exception 'Data undangan atau grant tidak ditemukan.';
  end if;

  v_org_id := coalesce(v_inv.organization_id, v_grant.organization_id);
  v_target_role := coalesce(v_grant.role, v_inv.role);

  if not v_is_super then
    if v_org_id is null or not public.is_admin_of_org(v_org_id) then
      raise exception 'Forbidden: Anda tidak memiliki otorisasi Admin pada lembaga ini.';
    end if;
    if v_target_role not in ('musammi', 'wali_kelas') then
      raise exception 'Forbidden: Admin Lembaga hanya dapat membatalkan undangan Musammi'' atau Wali Kelas.';
    end if;
  end if;

  if v_grant.id is not null and v_grant.status = 'active' then
    raise exception 'Akses ini sudah aktif sehingga bukan undangan lagi. Gunakan "Cabut akses".';
  end if;

  if v_inv.id is not null and v_inv.status = 'pending' then
    update public.tenant_invitations
    set status = 'revoked', revoked_at = now(), revoked_by = v_caller_id, updated_at = now()
    where id = v_inv.id;
  end if;
  if v_grant.id is not null and v_grant.status <> 'revoked' then
    update public.access_grants set status = 'revoked', revoked_at = now(), updated_at = now() where id = v_grant.id;
  end if;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, after_state)
  values (v_org_id, v_caller_id, case when v_is_super then 'superadmin' else 'admin' end, 'invitation.revoked',
          'tenant_invitations', coalesce(v_inv.id::text, v_grant.id::text),
          coalesce(nullif(trim(p_reason), ''), 'Pencabutan undangan akses'),
          jsonb_build_object('invitation_id', v_inv.id, 'grant_id', v_grant.id, 'email', coalesce(v_inv.email, v_grant.invited_email),
                             'role', v_target_role, 'status', 'revoked'));

  return jsonb_build_object('invitation_id', v_inv.id, 'grant_id', v_grant.id, 'status', 'revoked');
end;
$$;
revoke all on function public.rpc_revoke_invitation(uuid, uuid, text) from public, anon;
grant execute on function public.rpc_revoke_invitation(uuid, uuid, text) to authenticated, service_role;

-- Undangan yang dibuat untuk akun baru (penerima membuat kata sandinya sendiri lewat tautan)
alter table public.tenant_invitations add column if not exists akun_baru boolean not null default false;

-- Pencarian akun berdasarkan email login, persis (khusus server /api/invitations)
create or replace function public.fn_cari_user_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(coalesce(p_email, ''))) limit 1;
$$;
revoke all on function public.fn_cari_user_email(text) from public, anon, authenticated;
grant execute on function public.fn_cari_user_email(text) to service_role;

-- ---------------------------------------------------------------------
-- 4. Hapus lembaga kosong
-- ---------------------------------------------------------------------
create or replace function public.rpc_hapus_lembaga_kosong(p_org uuid, p_alasan text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nama text;
  v_isi text[] := '{}';
  v_n bigint;
  r record;
  v_putaran int;
  v_sisa int;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  select name into v_nama from public.organizations where id = p_org for update;
  if not found then
    raise exception 'Lembaga tidak ditemukan.';
  end if;

  for r in
    select * from (values
      ('santri', 'santri'), ('halaqah', 'halaqah'), ('musammi', 'musammi'''), ('wali_kelas', 'wali kelas'),
      ('attendance', 'absensi'), ('attendance_records', 'absensi'), ('setoran_harian', 'setoran'),
      ('recitation_entries', 'setoran'), ('exam_attempts', 'nilai ujian'), ('report_cards', 'raport'),
      ('period_recaps', 'rekap periode'), ('pembayaran_lembaga', 'pembayaran'), ('access_grants', 'akun')
    ) as t(tabel, label)
  loop
    if to_regclass('public.' || r.tabel) is not null then
      execute format('select count(*) from public.%I where organization_id = $1', r.tabel) into v_n using p_org;
      if v_n > 0 then v_isi := v_isi || format('%s %s', v_n, r.label); end if;
    end if;
  end loop;
  if array_length(v_isi, 1) > 0 then
    raise exception 'Lembaga "%" tidak kosong (%). Tangguhkan atau arsipkan saja.', v_nama, array_to_string(v_isi, ', ');
  end if;

  -- Profil akun tidak ikut terhapus: penunjuk lembaganya dilepas dulu.
  update public.profiles set organization_id = null where organization_id = p_org;

  for v_putaran in 1..5 loop
    v_sisa := 0;
    for r in
      select c.conrelid::regclass as tabel, a.attname as kolom, cl.relname as nama, not a.attnotnull as bisa_null
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_class cl on cl.oid = c.conrelid
      where c.contype = 'f' and c.confrelid = 'public.organizations'::regclass and array_length(c.conkey, 1) = 1
        and c.confdeltype in ('a', 'r')
    loop
      begin
        if r.nama in ('profiles', 'audit_logs') and r.bisa_null then
          execute format('update %s set %I = null where %I = $1', r.tabel, r.kolom, r.kolom) using p_org;
        else
          execute format('delete from %s where %I = $1', r.tabel, r.kolom) using p_org;
        end if;
      exception when foreign_key_violation or restrict_violation then
        v_sisa := v_sisa + 1;
      end;
    end loop;
    exit when v_sisa = 0;
  end loop;
  if v_sisa > 0 then
    raise exception 'Lembaga "%" masih punya data terkait yang tidak bisa dihapus otomatis. Arsipkan saja.', v_nama;
  end if;

  delete from public.organizations where id = p_org;

  insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, reason, before_state)
  values (auth.uid(), 'superadmin', 'tenant.deleted', 'organizations', p_org::text,
          nullif(btrim(coalesce(p_alasan, '')), ''), jsonb_build_object('nama', v_nama));

  return jsonb_build_object('id', p_org, 'nama', v_nama);
end;
$$;
revoke all on function public.rpc_hapus_lembaga_kosong(uuid, text) from public, anon;
grant execute on function public.rpc_hapus_lembaga_kosong(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Sesi bantuan
-- ---------------------------------------------------------------------
drop policy if exists support_sessions_insert on public.support_access_sessions;
drop policy if exists support_sessions_update on public.support_access_sessions;

create or replace function public.rpc_end_support_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_pemilik uuid;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Unauthorized: Hanya Superadmin yang dapat mengakhiri sesi bantuan.';
  end if;

  update public.support_access_sessions
  set ended_at = now()
  where id = p_session_id and ended_at is null
  returning organization_id, superadmin_user_id into v_org_id, v_pemilik;

  if v_org_id is null then
    return false;
  end if;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, after_state)
  values (v_org_id, auth.uid(), 'superadmin', 'end_support_session', 'support_access_sessions', p_session_id::text,
          jsonb_build_object('pemilik_sesi', v_pemilik, 'diakhiri_pemilik', v_pemilik = auth.uid()));
  return true;
end;
$$;
revoke all on function public.rpc_end_support_session(uuid) from public, anon;
grant execute on function public.rpc_end_support_session(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Log audit dari aplikasi
-- ---------------------------------------------------------------------
create or replace function public.fn_jaga_audit_klien()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Hanya sisipan langsung dari aplikasi (fungsi resmi berjalan sebagai pemilik database).
  if current_user in ('authenticated', 'anon') then
    if coalesce(new.action, '') ~* '^(access_grant\.|invitation\.|tenant\.(status|plan|deleted|provision)|pembayaran\.|pendaftaran\.|start_support_session|end_support_session|support_session\.|platform\.settings)' then
      raise exception 'Catatan audit "%" hanya boleh ditulis oleh sistem.', new.action using errcode = '42501';
    end if;
    new.actor_id := auth.uid();
    new.actor_user_id := auth.uid();
    new.actor_role := coalesce(public.get_canonical_role(), 'pending');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_zz_jaga_audit_klien on public.audit_logs;
create trigger trg_zz_jaga_audit_klien
before insert on public.audit_logs
for each row execute function public.fn_jaga_audit_klien();

-- ---------------------------------------------------------------------
-- 7. Pengaturan platform
-- ---------------------------------------------------------------------
create or replace function public.rpc_simpan_pengaturan_platform(p_nilai jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama jsonb;
  v_baru jsonb;
  v_durasi int := coalesce(nullif(p_nilai->>'defaultSupportDurationMinutes', '')::int, 30);
  v_mode text := coalesce(p_nilai->>'defaultSupportMode', 'read_only');
  v_paket text := coalesce(nullif(p_nilai->>'defaultTenantPlan', ''), 'standard');
  v_zona text := coalesce(nullif(trim(p_nilai->>'defaultTimezone'), ''), 'Asia/Jakarta');
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if v_durasi < 5 or v_durasi > 240 then
    raise exception 'Durasi sesi bantuan harus 5–240 menit.' using errcode = '22023';
  end if;
  if v_mode not in ('read_only', 'read_write') then
    raise exception 'Mode sesi bantuan tidak valid.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.platform_plans where id = v_paket) then
    raise exception 'Paket % tidak ditemukan.', v_paket using errcode = '22023';
  end if;
  v_baru := jsonb_build_object('defaultSupportDurationMinutes', v_durasi, 'defaultSupportMode', v_mode,
                               'defaultTenantPlan', v_paket, 'defaultTimezone', v_zona);

  select nilai into v_lama from public.platform_konfigurasi where kunci = 'pengaturan_platform';
  insert into public.platform_konfigurasi (kunci, nilai, diubah_pada, diubah_oleh)
  values ('pengaturan_platform', v_baru, now(), auth.uid())
  on conflict (kunci) do update set nilai = excluded.nilai, diubah_pada = excluded.diubah_pada, diubah_oleh = excluded.diubah_oleh;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
  values (null, auth.uid(), 'superadmin', 'platform.settings.updated', 'platform_settings', 'pengaturan_platform', v_lama, v_baru);

  return v_baru;
end;
$$;
revoke all on function public.rpc_simpan_pengaturan_platform(jsonb) from public, anon;
grant execute on function public.rpc_simpan_pengaturan_platform(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Celah lain
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.chat') is not null then
    execute 'drop policy if exists "Tenant Isolation Chat" on public.chat';
    execute 'drop policy if exists chat_akses_aktif on public.chat';
    execute 'create policy chat_akses_aktif on public.chat for all to authenticated
               using (organization_id = public.get_my_org_id()) with check (organization_id = public.get_my_org_id())';
  end if;
end $$;

drop policy if exists "Delete Profiles" on public.profiles;
create policy "Delete Profiles" on public.profiles for delete using (public.is_super_admin());

create or replace function public.fn_kunci_email_profil()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon')
     and new.email is distinct from old.email
     and coalesce(current_setting('app.syncing_from_grant', true), '') <> 'true'
     and not coalesce(public.is_super_admin(), false) then
    new.email := old.email;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_kunci_email_profil on public.profiles;
create trigger trg_kunci_email_profil before update on public.profiles
for each row execute function public.fn_kunci_email_profil();

drop trigger if exists trg_kunci_email_profil on public.user_profiles;
create trigger trg_kunci_email_profil before update on public.user_profiles
for each row execute function public.fn_kunci_email_profil();

do $$
begin
  if to_regclass('storage.buckets') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute $q$update storage.buckets
               set file_size_limit = 2097152,
                   allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
               where id = 'landing'$q$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Sesi bantuan "Hanya lihat" bisa membaca semua laporan lembaga
-- ---------------------------------------------------------------------
create or replace function public.fn_baca_semua_lembaga(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_org is not null and (
    coalesce(public.is_admin_of_org(p_org), false)
    or coalesce(public.has_active_support_session(p_org, false), false)
  );
$$;
revoke all on function public.fn_baca_semua_lembaga(uuid) from public, anon;
grant execute on function public.fn_baca_semua_lembaga(uuid) to authenticated;

-- Hanya bagian yang MEMBACA data yang diganti; pemeriksaan untuk menulis tidak disentuh.
do $$
declare
  v_ganti record;
  v_def text;
  v_baru text;
begin
  for v_ganti in
    select * from (values
      ('public.fn_analitik_halaqah(uuid, text)',
       'if not coalesce(public.is_admin_of_org(p_org), false) then',
       'if not coalesce(public.fn_baca_semua_lembaga(p_org), false) then'),
      ('public.rpc_kehadiran_bulanan(date, date)',
       'v_admin := coalesce(public.is_admin_of_org(v_org), false);',
       'v_admin := coalesce(public.fn_baca_semua_lembaga(v_org), false);'),
      ('public.rpc_kehadiran_musammi(date, date)',
       'v_admin := coalesce(public.is_admin_of_org(v_org), false);',
       'v_admin := coalesce(public.fn_baca_semua_lembaga(v_org), false);'),
      ('public.rpc_status_periode(uuid)',
       'v_admin := coalesce(public.is_admin_of_org(v_per.organization_id), false);',
       'v_admin := coalesce(public.fn_baca_semua_lembaga(v_per.organization_id), false);'),
      ('public.rpc_komponen_raport(bigint, text, bigint[])',
       'v_is_admin := coalesce(public.is_admin_of_org(v_org), false);',
       'v_is_admin := coalesce(public.fn_baca_semua_lembaga(v_org), false);'),
      ('public.rpc_posisi_hafalan(bigint)',
       'v_ok := coalesce(public.is_admin_of_org(v_org), false)',
       'v_ok := coalesce(public.fn_baca_semua_lembaga(v_org), false)'),
      ('public.rpc_check_academic_year_closing_readiness(bigint)',
       'NOT public.is_admin_of_org(v_year.organization_id)',
       'NOT public.fn_baca_semua_lembaga(v_year.organization_id)'),
      -- Form periode: sesi "Hanya lihat" boleh membuka, tetapi form tidak dibuat/diubah
      ('public.rpc_buka_form_periode(uuid, bigint)',
       'if not public.fn_pegang_halaqah_periode(v_per.organization_id, p_halaqah, v_per.id) then',
       'if not (public.fn_pegang_halaqah_periode(v_per.organization_id, p_halaqah, v_per.id)
          or public.fn_baca_semua_lembaga(v_per.organization_id)) then'),
      ('public.rpc_buka_form_periode(uuid, bigint)',
       'v_form := public.fn_siapkan_form(v_per.id, p_halaqah);',
       'if public.fn_pegang_halaqah_periode(v_per.organization_id, p_halaqah, v_per.id) then
    v_form := public.fn_siapkan_form(v_per.id, p_halaqah);
  else
    select f.* into v_form from public.period_forms f
    where f.period_id = v_per.id and f.halaqah_id = p_halaqah
    limit 1;
  end if;')
    ) as t(fungsi, lama, baru)
  loop
    if to_regprocedure(v_ganti.fungsi) is null then
      raise notice 'Lewati %: fungsi tidak ada.', v_ganti.fungsi;
      continue;
    end if;
    v_def := pg_get_functiondef(to_regprocedure(v_ganti.fungsi));
    if position(v_ganti.baru in v_def) > 0 then
      continue; -- sudah diterapkan (aman dijalankan ulang)
    end if;
    v_baru := replace(v_def, v_ganti.lama, v_ganti.baru);
    if v_baru = v_def then
      raise exception 'Paket 35 bagian 10: pola tidak ditemukan di % (%).', v_ganti.fungsi, left(v_ganti.lama, 60);
    end if;
    execute v_baru;
  end loop;
end $$;

alter policy period_forms_select on public.period_forms
  using (public.fn_pegang_halaqah_periode(organization_id, halaqah_id, period_id)
         or public.fn_baca_semua_lembaga(organization_id));
alter policy period_recaps_select on public.period_recaps
  using (public.fn_baca_semua_lembaga(organization_id)
         or (halaqah_id is not null and public.fn_pegang_halaqah_periode(organization_id, halaqah_id, period_id)));
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'halaqah_arsip_anggota' and policyname = 'halaqah_arsip_anggota_admin_baca') then
    execute 'alter policy halaqah_arsip_anggota_admin_baca on public.halaqah_arsip_anggota using (public.fn_baca_semua_lembaga(organization_id))';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'notification_queue' and policyname = 'notification_queue_admin_select') then
    execute 'alter policy notification_queue_admin_select on public.notification_queue using (public.fn_baca_semua_lembaga(organization_id))';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 11. Paket & langganan: kuota santri ditegakkan, turun paket ditolak bila melebihi batas,
--     pembayaran tidak mengubah paket, rekening & kontak pembayaran, info langganan untuk Admin
-- ---------------------------------------------------------------------

-- 11a. Kuota santri aktif per paket (berlaku untuk semua akun aplikasi, termasuk Superadmin)
create or replace function public.fn_hitung_santri_aktif(p_org uuid, p_kecuali bigint default null)
returns bigint
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  -- Dipanggil penjaga kuota (oleh akun yang sedang menyimpan santri) & fungsi Superadmin.
  if auth.uid() is not null and not (coalesce(public.is_super_admin(), false)
       or coalesce(public.fn_baca_semua_lembaga(p_org), false)
       or coalesce(public.get_role_for_org(p_org) is not null, false)) then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  return (select count(*) from public.santri s
          where s.organization_id = p_org and coalesce(s.status, 'active') in ('active', 'aktif')
            and (p_kecuali is null or s.id <> p_kecuali));
end;
$$;
revoke all on function public.fn_hitung_santri_aktif(uuid, bigint) from public, anon;
grant execute on function public.fn_hitung_santri_aktif(uuid, bigint) to authenticated;

create or replace function public.fn_jaga_kuota_santri()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_batas integer;
  v_nama text;
begin
  -- Hanya perubahan dari aplikasi; skrip pemindahan data/server tidak dibatasi.
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if coalesce(new.status, 'active') not in ('active', 'aktif') then return new; end if;
  if tg_op = 'UPDATE' and coalesce(old.status, 'active') in ('active', 'aktif')
     and old.organization_id is not distinct from new.organization_id then
    return new;
  end if;
  select p.batas_santri, p.nama into v_batas, v_nama
  from public.organizations o join public.platform_plans p on p.id = o.plan_id
  where o.id = new.organization_id;
  if v_batas is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('kuota_santri:' || new.organization_id::text));
  if public.fn_hitung_santri_aktif(new.organization_id, new.id) >= v_batas then
    raise exception 'KUOTA_SANTRI_PENUH: Kuota paket % penuh (% santri aktif). Nonaktifkan santri yang sudah lulus/keluar, atau hubungi pengelola aplikasi untuk naik paket.', v_nama, v_batas
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_jaga_kuota_santri on public.santri;
create trigger trg_jaga_kuota_santri before insert or update of status, organization_id on public.santri
for each row execute function public.fn_jaga_kuota_santri();

-- 11b. Ubah paket: ditolak bila santri aktif melebihi batas paket baru
create or replace function public.rpc_ubah_paket_lembaga(p_org uuid, p_plan text, p_alasan text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama text;
  v_nama text;
  v_batas integer;
  v_nama_paket text;
  v_aktif bigint;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_alasan, ''))) < 5 then
    raise exception 'Alasan perubahan paket wajib diisi minimal 5 karakter.' using errcode = '22023';
  end if;
  select batas_santri, nama into v_batas, v_nama_paket from public.platform_plans where id = p_plan and aktif;
  if v_nama_paket is null then
    raise exception 'Paket % tidak ditemukan atau nonaktif.', p_plan;
  end if;
  select plan_id, name into v_lama, v_nama from public.organizations where id = p_org for update;
  if v_nama is null then
    raise exception 'Lembaga tidak ditemukan.';
  end if;
  if v_lama is not distinct from p_plan then
    raise exception 'Pilih paket yang berbeda dari paket saat ini.';
  end if;
  v_aktif := public.fn_hitung_santri_aktif(p_org);
  if v_batas is not null and v_aktif > v_batas then
    raise exception 'TURUN_PAKET_DITOLAK: Belum bisa pindah ke %: santri aktif %, batas paket %. Lembaga perlu menonaktifkan % santri dulu, atau pilih paket lain.',
      v_nama_paket, v_aktif, v_batas, v_aktif - v_batas using errcode = '22023';
  end if;

  update public.organizations set plan_id = p_plan, updated_at = now() where id = p_org;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
  values (p_org, auth.uid(), 'superadmin', 'tenant.plan_changed.' || p_plan, 'organizations', p_org::text,
          trim(p_alasan), jsonb_build_object('plan_id', v_lama), jsonb_build_object('plan_id', p_plan, 'santri_aktif', v_aktif));

  return jsonb_build_object('id', p_org, 'plan_id', p_plan);
end;
$$;
revoke all on function public.rpc_ubah_paket_lembaga(uuid, text, text) from public, anon;
grant execute on function public.rpc_ubah_paket_lembaga(uuid, text, text) to authenticated;

-- 11c. Simpan paket: batas santri jelas; batas tidak boleh di bawah pemakaian lembaga yang memakai paket itu
create or replace function public.rpc_simpan_paket(
  p_id text, p_nama text, p_batas_santri integer, p_harga_bulanan bigint, p_harga_tahunan bigint,
  p_keterangan text default '', p_aktif boolean default true, p_urutan integer default 0
)
returns public.platform_plans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama public.platform_plans%rowtype;
  v_baru public.platform_plans%rowtype;
  v_id text := lower(trim(coalesce(p_id, '')));
  v_lebih integer;
  v_contoh text;
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin yang dapat mengatur paket.' using errcode = '42501';
  end if;
  if v_id !~ '^[a-z0-9_-]{2,30}$' then
    raise exception 'Kode paket 2–30 huruf kecil/angka, tanpa spasi.' using errcode = '22023';
  end if;
  if coalesce(trim(p_nama), '') = '' then raise exception 'Nama paket wajib diisi.'; end if;
  if p_batas_santri is not null and p_batas_santri < 1 then
    raise exception 'Batas santri minimal 1. Kosongkan bila tanpa batas.' using errcode = '22023';
  end if;
  if coalesce(p_harga_bulanan, 0) < 0 or coalesce(p_harga_tahunan, 0) < 0 then
    raise exception 'Harga tidak boleh negatif.' using errcode = '22023';
  end if;
  select * into v_lama from public.platform_plans where id = v_id;
  -- Hanya saat batas diturunkan (ubah harga/nama tetap boleh walau ada lembaga yang sudah melebihi)
  if v_lama.id is not null and p_batas_santri is not null and p_batas_santri < coalesce(v_lama.batas_santri, 2147483647) then
    select count(*), min(x.name) into v_lebih, v_contoh
    from (select o.name from public.organizations o
          where o.plan_id = v_id and o.status <> 'archived'
            and public.fn_hitung_santri_aktif(o.id) > p_batas_santri) x;
    if v_lebih > 0 then
      raise exception 'Batas % santri lebih kecil dari pemakaian % lembaga yang memakai paket ini (mis. %). Naikkan batas atau pindahkan lembaga tersebut dulu.',
        p_batas_santri, v_lebih, v_contoh using errcode = '22023';
    end if;
  end if;
  insert into public.platform_plans (id, nama, batas_santri, harga_bulanan, harga_tahunan, keterangan, aktif, urutan, updated_at)
  values (v_id, trim(p_nama), p_batas_santri, coalesce(p_harga_bulanan, 0), coalesce(p_harga_tahunan, 0),
          coalesce(p_keterangan, ''), coalesce(p_aktif, true), coalesce(p_urutan, 0), now())
  on conflict (id) do update set
    nama = excluded.nama, batas_santri = excluded.batas_santri, harga_bulanan = excluded.harga_bulanan,
    harga_tahunan = excluded.harga_tahunan, keterangan = excluded.keterangan, aktif = excluded.aktif,
    urutan = excluded.urutan, updated_at = now()
  returning * into v_baru;
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
  values (null, auth.uid(), 'superadmin', 'paket.simpan', 'platform_plans', v_baru.id,
          case when v_lama.id is null then null else to_jsonb(v_lama) end, to_jsonb(v_baru));
  return v_baru;
end;
$$;
revoke all on function public.rpc_simpan_paket(text, text, integer, bigint, bigint, text, boolean, integer) from public, anon;
grant execute on function public.rpc_simpan_paket(text, text, integer, bigint, bigint, text, boolean, integer) to authenticated;
-- Paket hanya diubah lewat rpc_simpan_paket (tercatat di audit)
drop policy if exists platform_plans_tulis on public.platform_plans;
revoke insert, update, delete on public.platform_plans from authenticated;

-- 11d. Membuat lembaga: paket dari daftar paket aktif (paket baru buatan Superadmin ikut berlaku)
do $$
declare
  v_def text;
  v_baru text;
begin
  if to_regprocedure('public.rpc_create_tenant_with_admin(text, text, text, text, text)') is null then
    raise notice 'Lewati: rpc_create_tenant_with_admin tidak ada.';
    return;
  end if;
  v_def := pg_get_functiondef('public.rpc_create_tenant_with_admin(text, text, text, text, text)'::regprocedure);
  if position('PAKET_TIDAK_BERLAKU' in v_def) > 0 then
    return; -- sudah diterapkan
  end if;
  v_baru := regexp_replace(v_def,
    'v_clean_plan := CASE\s+WHEN p_plan_id IN \(''trial'', ''standard'', ''enterprise''\)\s+THEN p_plan_id\s+ELSE ''standard''\s+END;',
    'v_clean_plan := coalesce(nullif(lower(trim(p_plan_id)), ''''), ''standard'');
  IF NOT EXISTS (SELECT 1 FROM public.platform_plans WHERE id = v_clean_plan AND aktif) THEN
    RAISE EXCEPTION ''PAKET_TIDAK_BERLAKU: Paket % tidak ditemukan atau nonaktif.'', v_clean_plan USING ERRCODE = ''22023'';
  END IF;');
  if v_baru = v_def then
    raise exception 'Paket 35 bagian 11d: pola paket di rpc_create_tenant_with_admin tidak ditemukan.';
  end if;
  execute v_baru;
end $$;

-- 11e. Catat pembayaran: tidak mengubah paket lembaga (ganti paket hanya lewat "Ubah paket"); tolak pembayaran ganda
create or replace function public.rpc_catat_pembayaran(
  p_org uuid, p_tanggal date, p_jumlah bigint, p_mulai date, p_selesai date,
  p_plan text default null, p_catatan text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_sampai date;
  v_plan text;
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Superadmin yang dapat mencatat pembayaran.' using errcode = '42501';
  end if;
  if p_jumlah is null or p_jumlah < 0 then raise exception 'Jumlah pembayaran tidak valid.'; end if;
  if p_mulai is null or p_selesai is null or p_selesai < p_mulai then
    raise exception 'Periode langganan tidak valid (tanggal selesai harus setelah tanggal mulai).';
  end if;
  select plan_id into v_plan from public.organizations where id = p_org for update;
  if not found then raise exception 'Lembaga tidak ditemukan.'; end if;
  if exists (select 1 from public.pembayaran_lembaga
             where organization_id = p_org and status = 'sah'
               and periode_mulai = p_mulai and periode_selesai = p_selesai and jumlah = p_jumlah) then
    raise exception 'PEMBAYARAN_GANDA: Pembayaran dengan jumlah dan periode yang sama sudah tercatat untuk lembaga ini.' using errcode = '23505';
  end if;

  insert into public.pembayaran_lembaga (organization_id, plan_id, tanggal_bayar, jumlah, periode_mulai, periode_selesai, catatan, dicatat_oleh)
  values (p_org, v_plan, coalesce(p_tanggal, (now() at time zone 'Asia/Jakarta')::date),
          p_jumlah, p_mulai, p_selesai, coalesce(trim(p_catatan), ''), auth.uid())
  returning id into v_id;

  v_sampai := public.fn_hitung_langganan_sampai(p_org);
  update public.organizations set langganan_sampai = v_sampai, updated_at = now() where id = p_org;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, after_state)
  values (p_org, auth.uid(), 'superadmin', 'pembayaran.catat', 'pembayaran_lembaga', v_id::text,
          jsonb_build_object('jumlah', p_jumlah, 'mulai', p_mulai, 'selesai', p_selesai, 'plan_id', v_plan, 'langganan_sampai', v_sampai));

  return jsonb_build_object('id', v_id, 'langganan_sampai', v_sampai, 'status_langganan', public.fn_status_langganan(v_sampai));
end;
$$;
revoke all on function public.rpc_catat_pembayaran(uuid, date, bigint, date, date, text, text) from public, anon;
grant execute on function public.rpc_catat_pembayaran(uuid, date, bigint, date, date, text, text) to authenticated, service_role;

-- 11f. Pengaturan platform: + rekening & kontak pembayaran (bisa lebih dari satu rekening)
create or replace function public.rpc_simpan_pengaturan_platform(p_nilai jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lama jsonb;
  v_baru jsonb;
  v_durasi int := coalesce(nullif(p_nilai->>'defaultSupportDurationMinutes', '')::int, 30);
  v_mode text := coalesce(p_nilai->>'defaultSupportMode', 'read_only');
  v_paket text := coalesce(nullif(p_nilai->>'defaultTenantPlan', ''), 'standard');
  v_zona text := coalesce(nullif(trim(p_nilai->>'defaultTimezone'), ''), 'Asia/Jakarta');
  v_bayar jsonb := coalesce(p_nilai->'pembayaran', '{}'::jsonb);
  v_rek jsonb := '[]'::jsonb;
  r jsonb;
  v_no text;
  v_wa text := regexp_replace(coalesce(v_bayar->>'whatsapp', ''), '[^0-9+]', '', 'g');
  v_email text := lower(trim(coalesce(v_bayar->>'email', '')));
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if v_durasi < 5 or v_durasi > 240 then
    raise exception 'Durasi sesi bantuan harus 5–240 menit.' using errcode = '22023';
  end if;
  if v_mode not in ('read_only', 'read_write') then
    raise exception 'Mode sesi bantuan tidak valid.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.platform_plans where id = v_paket) then
    raise exception 'Paket % tidak ditemukan.', v_paket using errcode = '22023';
  end if;
  if jsonb_typeof(v_bayar) <> 'object' then v_bayar := '{}'::jsonb; end if;
  if jsonb_typeof(v_bayar->'rekening') = 'array' then
    if jsonb_array_length(v_bayar->'rekening') > 5 then
      raise exception 'Rekening paling banyak 5.' using errcode = '22023';
    end if;
    for r in select * from jsonb_array_elements(v_bayar->'rekening') loop
      v_no := regexp_replace(coalesce(r->>'no_rekening', ''), '[^0-9]', '', 'g');
      continue when v_no = '' and coalesce(trim(r->>'bank'), '') = '' and coalesce(trim(r->>'atas_nama'), '') = '';
      if length(v_no) < 5 or length(v_no) > 30 then
        raise exception 'Nomor rekening harus 5–30 angka.' using errcode = '22023';
      end if;
      if coalesce(trim(r->>'bank'), '') = '' or coalesce(trim(r->>'atas_nama'), '') = '' then
        raise exception 'Setiap rekening wajib diisi nama bank dan atas nama.' using errcode = '22023';
      end if;
      v_rek := v_rek || jsonb_build_array(jsonb_build_object(
        'bank', left(trim(r->>'bank'), 60), 'no_rekening', v_no, 'atas_nama', left(trim(r->>'atas_nama'), 80)));
    end loop;
  end if;
  if v_wa <> '' and length(regexp_replace(v_wa, '\D', '', 'g')) not between 8 and 15 then
    raise exception 'Nomor WhatsApp tidak valid (8–15 angka).' using errcode = '22023';
  end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Alamat email pembayaran tidak valid.' using errcode = '22023';
  end if;

  v_baru := jsonb_build_object('defaultSupportDurationMinutes', v_durasi, 'defaultSupportMode', v_mode,
                               'defaultTenantPlan', v_paket, 'defaultTimezone', v_zona,
                               'pembayaran', jsonb_build_object('rekening', v_rek, 'whatsapp', v_wa, 'email', v_email));

  select nilai into v_lama from public.platform_konfigurasi where kunci = 'pengaturan_platform';
  insert into public.platform_konfigurasi (kunci, nilai, diubah_pada, diubah_oleh)
  values ('pengaturan_platform', v_baru, now(), auth.uid())
  on conflict (kunci) do update set nilai = excluded.nilai, diubah_pada = excluded.diubah_pada, diubah_oleh = excluded.diubah_oleh;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
  values (null, auth.uid(), 'superadmin', 'platform.settings.updated', 'platform_settings', 'pengaturan_platform', v_lama, v_baru);

  return v_baru;
end;
$$;
revoke all on function public.rpc_simpan_pengaturan_platform(jsonb) from public, anon;
grant execute on function public.rpc_simpan_pengaturan_platform(jsonb) to authenticated;

-- 11g. Info langganan untuk Admin lembaga (Musammi' & Wali Kelas tidak lagi melihat harga/langganan)
create or replace function public.rpc_langganan_saya(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_plan public.platform_plans%rowtype;
  v_santri bigint;
  v_hari date := (now() at time zone 'Asia/Jakarta')::date;
  v_kini record;
  v_lanjut record;
  v_bayar jsonb;
begin
  if not (coalesce(public.is_super_admin(), false) or coalesce(public.fn_baca_semua_lembaga(p_org), false)) then
    raise exception 'Akses ditolak: hanya Admin lembaga.' using errcode = '42501';
  end if;
  select * into v_org from public.organizations where id = p_org;
  select * into v_plan from public.platform_plans where id = v_org.plan_id;
  select count(*) into v_santri from public.santri s where s.organization_id = p_org and coalesce(s.status, 'active') in ('active', 'aktif');
  select periode_mulai, periode_selesai into v_kini from public.pembayaran_lembaga
  where organization_id = p_org and status = 'sah' and periode_mulai <= v_hari and periode_selesai >= v_hari
  order by periode_selesai desc limit 1;
  select periode_mulai, periode_selesai into v_lanjut from public.pembayaran_lembaga
  where organization_id = p_org and status = 'sah' and periode_mulai > v_hari
  order by periode_mulai limit 1;
  select nilai->'pembayaran' into v_bayar from public.platform_konfigurasi where kunci = 'pengaturan_platform';
  return jsonb_build_object(
    'plan_id', v_org.plan_id, 'nama_paket', v_plan.nama, 'nama_lembaga', v_org.name, 'batas_santri', v_plan.batas_santri,
    'harga_bulanan', v_plan.harga_bulanan, 'harga_tahunan', v_plan.harga_tahunan,
    'santri_aktif', v_santri, 'langganan_sampai', v_org.langganan_sampai,
    'status_langganan', public.fn_status_langganan(v_org.langganan_sampai),
    'melebihi_kuota', v_plan.batas_santri is not null and v_santri > v_plan.batas_santri,
    'kuota_penuh', v_plan.batas_santri is not null and v_santri >= v_plan.batas_santri,
    'periode_aktif', case when v_kini.periode_mulai is null then null
                          else jsonb_build_object('mulai', v_kini.periode_mulai, 'selesai', v_kini.periode_selesai) end,
    'periode_berikutnya', case when v_lanjut.periode_mulai is null then null
                               else jsonb_build_object('mulai', v_lanjut.periode_mulai, 'selesai', v_lanjut.periode_selesai) end,
    'info_pembayaran', coalesce(v_bayar, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.rpc_langganan_saya(uuid) from public, anon;
grant execute on function public.rpc_langganan_saya(uuid) to authenticated, service_role;

select public.catat_migrasi('2026_12_31_01_paket35_keamanan.sql');

notify pgrst, 'reload schema';
commit;

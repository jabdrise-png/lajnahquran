-- =====================================================================
-- 2026_12_07_02_wali_kelas_telegram.sql
--
-- Tujuan (Paket 3):
--   1. Wali kelas tersambung ke Telegram: kode acak "WK" + 6 karakter (bentuknya sama dengan kode
--      santri, 8 karakter, jadi bot yang ada langsung mengenalinya). Dibuat Admin lewat
--      rpc_wali_kelas_kode; /berhenti juga memutus wali kelas.
--   2. Laporan wali kelas per periode (rentang tanggal bebas): daftar, pratinjau, kirim terpilih
--      dengan isi yang bisa diubah. Pesan teks, tanpa gambar.
--   3. Laporan harian otomatis ke wali kelas, dibuat saat absensi disimpan (tanpa cron):
--        mode 'sesi'   → satu pesan per kelas per sesi, setelah SEMUA santri kelas itu yang punya
--                        halaqah pada sesi tersebut sudah diabsen (absen per halaqah maupun oleh Admin);
--        mode 'harian' → satu ringkasan per kelas per hari, setelah "sesi penutup" (bawaan: sesi
--                        terakhir kelas itu) lengkap. Hari tanpa sesi penutup dikirim manual.
--      Semua jenis halaqah dihitung (utama & ujian). Bawaan: tidak dikirim bila semua hadir.
--   4. rpc_tren_absensi: jumlah absensi per hari/pekan/bulan × status untuk grafik tren rentang
--      panjang, dihitung di server (hemat egress).
--   5. rpc_analitik_absensi: seluruh angka halaman Analitik & Laporan (status, tren harian, peta hari×sesi,
--      per kelas, per sesi, kelengkapan absensi, santri perlu perhatian) dalam satu panggilan.
--
-- Prasyarat: 2026_12_06_03_telegram_tab.sql, 2026_12_07_01_halaqah_utama.sql
-- Rollback:
--   drop trigger if exists trg_wk_harian_ins on public.attendance_records;
--   drop trigger if exists trg_wk_harian_upd on public.attendance_records;
--   drop function if exists public.fn_wk_harian_pemicu(), public.fn_wk_harian_cek(uuid, date, text),
--     public.fn_wk_harian_data(uuid, date, text[], text, text), public.fn_wk_kelas_sisa(uuid, date, text, text, text),
--     public.fn_alpa_beruntun(uuid, bigint, date, text), public.fn_wk_periode_data(uuid, text, text, date, date),
--     public.fn_kode_wali_kelas_baru(), public.rpc_wali_kelas_kode(bigint, boolean), public.rpc_wali_kelas_putus(bigint),
--     public.rpc_wk_periode_daftar(date, date), public.rpc_wk_pratinjau_periode(bigint, date, date),
--     public.rpc_wk_kirim_periode(date, date, bigint[], jsonb), public.rpc_wk_harian_status(date),
--     public.rpc_wk_kirim_harian(bigint, date, text), public.rpc_tren_absensi(date, date, text, text, text, text),
--     public.rpc_analitik_absensi(date, date, text, text, text), public.fn_absensi_basis(uuid, date, date, text, text, text, bigint[]),
--     public.fn_wk_antrikan_harian(uuid, date, text[], text, text, text, boolean), public.fn_wk_sesi_penutup(uuid, date, text, text);
--   alter function public.fn_tautkan_telegram_santri(uuid, text, text) rename to fn_tautkan_telegram;
--   alter table public.wali_kelas drop column if exists kode_telegram, drop column if exists telegram_chat_id,
--     drop column if exists telegram_linked_at;
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public.telegram_settings') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public'
                    and table_name = 'notification_queue' and column_name = 'meta')
     or to_regprocedure('public.fn_halaqah_utama(bigint)') is null then
    raise exception 'Jalankan dulu 2026_12_06_03_telegram_tab.sql dan 2026_12_07_01_halaqah_utama.sql.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. Struktur
-- ---------------------------------------------------------------------
alter table public.wali_kelas add column if not exists kode_telegram text;
alter table public.wali_kelas add column if not exists telegram_chat_id text;
alter table public.wali_kelas add column if not exists telegram_linked_at timestamptz;
create unique index if not exists uq_wali_kelas_kode_telegram on public.wali_kelas (kode_telegram) where kode_telegram is not null;
comment on column public.wali_kelas.kode_telegram is
  'Kode acak WK + 6 karakter untuk menautkan Telegram wali kelas (dibuat Admin, dihapus setelah tertaut).';

alter table public.notification_queue drop constraint if exists notification_queue_jenis;
alter table public.notification_queue add constraint notification_queue_jenis
  check (jenis in ('setoran', 'kehadiran_mingguan', 'progres_periode', 'uji', 'ringkasan_harian', 'pesan_bebas',
                   'wali_kelas_harian', 'wali_kelas_periode'));

alter table public.telegram_settings add column if not exists wk_harian_aktif boolean not null default false;
alter table public.telegram_settings add column if not exists wk_harian_mode text not null default 'sesi';
alter table public.telegram_settings add column if not exists wk_harian_sesi text[];
alter table public.telegram_settings add column if not exists wk_harian_penutup text;
alter table public.telegram_settings add column if not exists wk_harian_opsi jsonb not null
  default '{"statistik": true, "tidak_hadir": true, "terlambat": true, "alpa_beruntun": true, "semua_hadir": false}'::jsonb;
alter table public.telegram_settings drop constraint if exists telegram_settings_wk_mode;
alter table public.telegram_settings add constraint telegram_settings_wk_mode check (wk_harian_mode in ('sesi', 'harian'));

revoke update on public.telegram_settings from authenticated;
grant update (setoran_aktif, setoran_template, mingguan_aktif, mingguan_hari, mingguan_jam, mingguan_template,
  periode_aktif, periode_template, periode_otomatis, harian_aktif, harian_chat_id, harian_opsi, harian_per,
  wk_harian_aktif, wk_harian_mode, wk_harian_sesi, wk_harian_penutup, wk_harian_opsi)
  on public.telegram_settings to authenticated;

-- ---------------------------------------------------------------------
-- 2. Penautan wali kelas
-- ---------------------------------------------------------------------
create or replace function public.fn_kode_wali_kelas_baru()
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_abjad constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_b bytea;
  v text;
  i int;
begin
  loop
    v_b := gen_random_bytes(6);
    v := 'WK';
    for i in 0..5 loop
      v := v || substr(v_abjad, (get_byte(v_b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.wali_kelas w where w.kode_telegram = v)
          and not exists (select 1 from public.santri s where s.kode_telegram = v);
  end loop;
  return v;
end;
$$;
revoke all on function public.fn_kode_wali_kelas_baru() from public, anon, authenticated;

-- Kode santri lama tetap bekerja: fungsi lama diganti nama, fungsi baru memeriksa wali kelas lebih dulu
do $$
begin
  if to_regprocedure('public.fn_tautkan_telegram_santri(uuid, text, text)') is null then
    alter function public.fn_tautkan_telegram(uuid, text, text) rename to fn_tautkan_telegram_santri;
  end if;
end $$;
revoke all on function public.fn_tautkan_telegram_santri(uuid, text, text) from public, anon, authenticated;

create or replace function public.fn_tautkan_telegram(p_org uuid, p_chat text, p_kode text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kode text := upper(regexp_replace(coalesce(p_kode, ''), '[^A-Za-z0-9]', '', 'g'));
  v_chat text := btrim(coalesce(p_chat, ''));
  v_w public.wali_kelas%rowtype;
  v_lembaga text;
begin
  if v_kode like 'WK%' and v_chat ~ '^-?[0-9]{1,20}$' then
    if (select count(*) from public.telegram_link_attempts
        where organization_id = p_org and chat_id = v_chat and not berhasil and created_at > now() - interval '1 hour') >= 5 then
      return jsonb_build_object('ok', false, 'alasan', 'terlalu_banyak');
    end if;
    select * into v_w from public.wali_kelas where organization_id = p_org and kode_telegram = v_kode;
    if v_w.id is not null then
      update public.wali_kelas set telegram_chat_id = v_chat, telegram_linked_at = now(), kode_telegram = null where id = v_w.id;
      insert into public.telegram_link_attempts (organization_id, chat_id, kode, berhasil) values (p_org, v_chat, v_kode, true);
      insert into public.audit_logs (organization_id, actor_role, action, resource_type, resource_id, entity_type, entity_id, reason, after_state)
      values (p_org, 'system', 'TELEGRAM_LINKED', 'wali_kelas', v_w.id::text, 'wali_kelas', v_w.id::text,
        'Wali kelas menautkan Telegram dengan kode', jsonb_build_object('chat_id', v_chat));
      select name into v_lembaga from public.organizations where id = p_org;
      return jsonb_build_object('ok', true, 'peran', 'wali_kelas', 'nama', v_w.nama,
        'kelas', v_w.kelas, 'marhalah', v_w.marhalah, 'lembaga', v_lembaga);
    end if;
  end if;
  return public.fn_tautkan_telegram_santri(p_org, p_chat, p_kode);
end;
$$;
revoke all on function public.fn_tautkan_telegram(uuid, text, text) from public, anon, authenticated;
grant execute on function public.fn_tautkan_telegram(uuid, text, text) to service_role;

create or replace function public.fn_telegram_berhenti(p_org uuid, p_chat text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
  v_w int;
begin
  update public.santri set telegram_chat_id = null
  where organization_id = p_org and telegram_chat_id = btrim(coalesce(p_chat, ''));
  get diagnostics v_n = row_count;
  update public.wali_kelas set telegram_chat_id = null, telegram_linked_at = null
  where organization_id = p_org and telegram_chat_id = btrim(coalesce(p_chat, ''));
  get diagnostics v_w = row_count;
  update public.notification_queue set status = 'batal', last_error = 'Penerima berhenti berlangganan'
  where organization_id = p_org and chat_id = btrim(coalesce(p_chat, '')) and status in ('antri', 'proses');
  if v_n + v_w > 0 then
    insert into public.audit_logs (organization_id, actor_role, action, resource_type, reason, after_state)
    values (p_org, 'system', 'TELEGRAM_UNLINKED', case when v_w > 0 then 'wali_kelas' else 'santri' end,
      'Penerima mengirim /berhenti ke bot',
      jsonb_build_object('chat_id', btrim(p_chat), 'jumlah_santri', v_n, 'jumlah_wali_kelas', v_w));
  end if;
  return v_n + v_w;
end;
$$;
revoke all on function public.fn_telegram_berhenti(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_telegram_berhenti(uuid, text) to service_role;

-- Admin: buat (atau buat ulang) kode sambung wali kelas
create or replace function public.rpc_wali_kelas_kode(p_id bigint, p_baru boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_kode text;
begin
  select kode_telegram into v_kode from public.wali_kelas where id = p_id and organization_id = v_org;
  if not found then raise exception 'Wali kelas tidak ditemukan.'; end if;
  if v_kode is null or p_baru then
    v_kode := public.fn_kode_wali_kelas_baru();
    update public.wali_kelas set kode_telegram = v_kode where id = p_id;
  end if;
  return v_kode;
end;
$$;
revoke all on function public.rpc_wali_kelas_kode(bigint, boolean) from public, anon;
grant execute on function public.rpc_wali_kelas_kode(bigint, boolean) to authenticated;

create or replace function public.rpc_wali_kelas_putus(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  update public.wali_kelas set telegram_chat_id = null, telegram_linked_at = null
  where id = p_id and organization_id = v_org;
  insert into public.audit_logs (organization_id, actor_user_id, actor_role, action, resource_type, resource_id, reason)
  values (v_org, auth.uid(), 'admin', 'TELEGRAM_UNLINKED', 'wali_kelas', p_id::text, 'Admin memutus Telegram wali kelas');
end;
$$;
revoke all on function public.rpc_wali_kelas_putus(bigint) from public, anon;
grant execute on function public.rpc_wali_kelas_putus(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Bantu: wali kelas aktif, kelengkapan absensi kelas, alpa beruntun
-- ---------------------------------------------------------------------
-- Santri kelas (marhalah, kelas) yang punya halaqah pada sesi itu tetapi belum diabsen.
-- Mengembalikan (target, sisa).
create or replace function public.fn_wk_kelas_sisa(p_org uuid, p_tgl date, p_slot text, p_marhalah text, p_kelas text,
  out target int, out sisa int)
language sql
stable
security definer
set search_path = public
as $$
  with t as (
    select s.id
    from public.santri s
    where s.organization_id = p_org and coalesce(s.status, 'active') = 'active'
      and s.marhalah = p_marhalah and s.kelas = p_kelas
      and exists (
        select 1 from public.halaqah_student_memberships m
        join public.halaqah h on h.id = m.halaqah_id and coalesce(h.is_active, true)
          and (h.academic_year_id is null or exists (select 1 from public.academic_years y
               where y.id = h.academic_year_id and coalesce(y.is_active, false)))
          and (h.waktu is null or cardinality(h.waktu) = 0 or p_slot = any (h.waktu))
        where m.organization_id = p_org and m.student_id = s.id
          and m.valid_from <= p_tgl and (m.valid_to is null or m.valid_to >= p_tgl))
  )
  select count(*)::int,
         count(*) filter (where not exists (select 1 from public.attendance_records a
           where a.organization_id = p_org and a.santri_id = t.id and a.attendance_date = p_tgl and a.session_slot = p_slot))::int
  from t;
$$;
revoke all on function public.fn_wk_kelas_sisa(uuid, date, text, text, text) from public, anon, authenticated;

-- Jumlah sesi alpa berturut-turut sampai (dan termasuk) sesi ini
create or replace function public.fn_alpa_beruntun(p_org uuid, p_santri bigint, p_tgl date, p_slot text)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_n int := 0;
  r record;
  v_urut int;
begin
  select coalesce(sort_order, 100) into v_urut from public.session_slots where organization_id = p_org and code = p_slot;
  for r in
    select a.status
    from public.attendance_records a
    left join public.session_slots ss on ss.organization_id = a.organization_id and ss.code = a.session_slot
    where a.organization_id = p_org and a.santri_id = p_santri and a.attendance_date between p_tgl - 30 and p_tgl
      and (a.attendance_date < p_tgl or coalesce(ss.sort_order, 100) <= coalesce(v_urut, 100))
    order by a.attendance_date desc, coalesce(ss.sort_order, 100) desc
    limit 30
  loop
    exit when lower(r.status) <> 'alpa';
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.fn_alpa_beruntun(uuid, bigint, date, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Pesan harian wali kelas
-- ---------------------------------------------------------------------
create or replace function public.fn_wk_harian_data(p_org uuid, p_tgl date, p_slots text[], p_marhalah text, p_kelas text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_opsi jsonb;
  v_lembaga text;
  v_hari text;
  v_slot text;
  v_nama_slot text;
  v_total int;
  v_hadir int;
  v_bagian text;
  v_daftar text;
  v_telat text;
  v_pesan text;
  v_semua_total int := 0;
  v_semua_absen int := 0;
  v_n_absen int;
begin
  select coalesce(wk_harian_opsi, '{}'::jsonb) into v_opsi from public.telegram_settings where organization_id = p_org;
  v_opsi := coalesce(v_opsi, '{}'::jsonb);
  select name into v_lembaga from public.organizations where id = p_org;
  v_hari := (array['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'])[extract(dow from p_tgl)::int + 1];
  v_pesan := 'Absensi Kelas ' || p_kelas || ' (' || p_marhalah || ')' || E'\n' || v_hari || ', ' || public.fn_tanggal_id(p_tgl);

  foreach v_slot in array p_slots loop
    select name into v_nama_slot from public.session_slots where organization_id = p_org and code = v_slot;
    select count(*), count(*) filter (where coalesce(st.counts_as_present, false))
    into v_total, v_hadir
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = v_slot;
    continue when v_total = 0;
    v_semua_total := v_semua_total + v_total;

    select count(*), string_agg('• ' || s.nama || ' — ' || coalesce(st.name, a.status)
             || case when coalesce((v_opsi->>'alpa_beruntun')::boolean, true) and lower(a.status) = 'alpa'
                     and public.fn_alpa_beruntun(p_org, s.id, p_tgl, v_slot) >= 2
                     then ' (' || public.fn_alpa_beruntun(p_org, s.id, p_tgl, v_slot) || ' sesi berturut-turut)' else '' end,
             E'\n' order by coalesce(st.sort_order, 100), s.nama)
    into v_n_absen, v_daftar
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = v_slot
      and not coalesce(st.counts_as_present, false);

    select string_agg(s.nama, ', ' order by s.nama) into v_telat
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = v_slot and lower(a.status) = 'terlambat';

    v_bagian := E'\n\n' || 'Sesi ' || coalesce(v_nama_slot, v_slot);
    if coalesce((v_opsi->>'statistik')::boolean, true) then
      v_bagian := v_bagian || E'\n' || 'Hadir ' || v_hadir || ' dari ' || v_total || ' santri ('
        || public.fn_angka_id(round(100.0 * v_hadir / v_total, 1)) || '%)';
    end if;
    if coalesce((v_opsi->>'tidak_hadir')::boolean, true) then
      v_bagian := v_bagian || E'\n' || case when v_daftar is null then 'Alhamdulillah, semua hadir.'
        else 'Tidak hadir:' || E'\n' || v_daftar end;
    end if;
    if coalesce((v_opsi->>'terlambat')::boolean, true) and v_telat is not null then
      v_bagian := v_bagian || E'\n' || 'Terlambat: ' || v_telat;
    end if;
    v_pesan := v_pesan || v_bagian;
    v_semua_absen := v_semua_absen + coalesce(v_n_absen, 0) + case when v_telat is not null then 1 else 0 end;
  end loop;

  v_pesan := left(v_pesan || E'\n\n— ' || coalesce(v_lembaga, ''), 4000);
  return jsonb_build_object('pesan', v_pesan, 'sidik', md5(v_pesan), 'total', v_semua_total,
    'ada_catatan', v_semua_absen > 0);
end;
$$;
revoke all on function public.fn_wk_harian_data(uuid, date, text[], text, text) from public, anon, authenticated;

-- Antrikan / perbarui satu pesan harian untuk setiap wali kelas tertaut
create or replace function public.fn_wk_antrikan_harian(p_org uuid, p_tgl date, p_slots text[], p_marhalah text, p_kelas text,
  p_kunci text, p_paksa boolean default false)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d jsonb;
  v_w record;
  v_q public.notification_queue%rowtype;
  v_n int := 0;
  v_semua boolean;
begin
  v_d := public.fn_wk_harian_data(p_org, p_tgl, p_slots, p_marhalah, p_kelas);
  if (v_d->>'total')::int = 0 then return 0; end if;
  select coalesce((wk_harian_opsi->>'semua_hadir')::boolean, false) into v_semua from public.telegram_settings where organization_id = p_org;
  if not p_paksa and not (v_d->>'ada_catatan')::boolean and not coalesce(v_semua, false) then return 0; end if;
  for v_w in
    select w.id, btrim(w.telegram_chat_id) as chat
    from public.wali_kelas w
    where w.organization_id = p_org and w.marhalah = p_marhalah and w.kelas = p_kelas
      and nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null
      and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false))
  loop
    select * into v_q from public.notification_queue where organization_id = p_org and dedup_key = p_kunci || ':' || v_w.id;
    if v_q.id is null or p_paksa then
      insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
      values (p_org, null, v_w.chat, 'wali_kelas_harian', v_d->>'pesan',
        p_kunci || ':' || v_w.id || case when p_paksa then ':manual:' || md5(clock_timestamp()::text) else '' end,
        jsonb_build_object('tanggal', p_tgl, 'slot', case when p_kunci not like '%:hari:%' then p_slots[1] end,
          'marhalah', p_marhalah, 'kelas', p_kelas, 'wali_kelas_id', v_w.id, 'sidik', v_d->>'sidik', 'manual', p_paksa));
      v_n := v_n + 1;
    elsif v_q.status = 'antri' and v_q.meta->>'sidik' is distinct from v_d->>'sidik' then
      update public.notification_queue set pesan = v_d->>'pesan', meta = meta || jsonb_build_object('sidik', v_d->>'sidik') where id = v_q.id;
    elsif v_q.status in ('proses', 'terkirim') and v_q.meta->>'sidik' is distinct from v_d->>'sidik' then
      update public.notification_queue set meta = meta || jsonb_build_object('berubah', true) where id = v_q.id;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.fn_wk_antrikan_harian(uuid, date, text[], text, text, text, boolean) from public, anon, authenticated;

-- Sesi terakhir (urutan) yang dijadwalkan untuk kelas itu
create or replace function public.fn_wk_sesi_penutup(p_org uuid, p_tgl date, p_marhalah text, p_kelas text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select ss.code from public.session_slots ss
  where ss.organization_id = p_org and ss.is_active
    and (public.fn_wk_kelas_sisa(p_org, p_tgl, ss.code, p_marhalah, p_kelas)).target > 0
  order by ss.sort_order desc, ss.code desc limit 1;
$$;
revoke all on function public.fn_wk_sesi_penutup(uuid, date, text, text) from public, anon, authenticated;

create or replace function public.fn_wk_harian_cek(p_org uuid, p_tgl date, p_slot text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set public.telegram_settings%rowtype;
  r record;
  v_sisa record;
  v_penutup text;
  v_slots text[];
begin
  select * into v_set from public.telegram_settings where organization_id = p_org;
  if not coalesce(v_set.wk_harian_aktif, false) or not public.fn_telegram_siap(p_org) then return; end if;
  if p_tgl < public.fn_hari_ini_lembaga(p_org) - 1 then return; end if;
  if v_set.wk_harian_mode = 'sesi' and v_set.wk_harian_sesi is not null and cardinality(v_set.wk_harian_sesi) > 0
     and not (p_slot = any (v_set.wk_harian_sesi)) then
    return;
  end if;
  for r in
    select distinct s.marhalah, s.kelas
    from public.attendance_records a join public.santri s on s.id = a.santri_id
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot
      and exists (select 1 from public.wali_kelas w where w.organization_id = p_org and w.marhalah = s.marhalah
                  and w.kelas = s.kelas and nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null)
  loop
    if v_set.wk_harian_mode = 'harian' then
      v_penutup := coalesce(nullif(v_set.wk_harian_penutup, ''), public.fn_wk_sesi_penutup(p_org, p_tgl, r.marhalah, r.kelas));
      continue when v_penutup is distinct from p_slot;
    end if;
    select * into v_sisa from public.fn_wk_kelas_sisa(p_org, p_tgl, p_slot, r.marhalah, r.kelas);
    continue when v_sisa.target = 0 or v_sisa.sisa > 0;
    if v_set.wk_harian_mode = 'harian' then
      select array_agg(ss.code order by ss.sort_order, ss.code) into v_slots
      from public.session_slots ss where ss.organization_id = p_org
        and exists (select 1 from public.attendance_records a join public.santri s on s.id = a.santri_id
                    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = ss.code
                      and s.marhalah = r.marhalah and s.kelas = r.kelas);
      perform public.fn_wk_antrikan_harian(p_org, p_tgl, coalesce(v_slots, array[p_slot]), r.marhalah, r.kelas,
        'wk:' || p_tgl || ':hari:' || r.marhalah || ':' || r.kelas);
    else
      perform public.fn_wk_antrikan_harian(p_org, p_tgl, array[p_slot], r.marhalah, r.kelas,
        'wk:' || p_tgl || ':' || p_slot || ':' || r.marhalah || ':' || r.kelas);
    end if;
  end loop;
end;
$$;
revoke all on function public.fn_wk_harian_cek(uuid, date, text) from public, anon, authenticated;

create or replace function public.fn_wk_harian_pemicu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if public.fn_is_legacy_migration() then return null; end if;
  for r in select distinct organization_id, attendance_date, session_slot from baru loop
    begin
      perform public.fn_wk_harian_cek(r.organization_id, r.attendance_date, r.session_slot);
    exception when others then
      raise warning 'Laporan harian wali kelas gagal: %', sqlerrm;
    end;
  end loop;
  return null;
end;
$$;
drop trigger if exists trg_wk_harian_ins on public.attendance_records;
create trigger trg_wk_harian_ins after insert on public.attendance_records
  referencing new table as baru for each statement execute function public.fn_wk_harian_pemicu();
drop trigger if exists trg_wk_harian_upd on public.attendance_records;
create trigger trg_wk_harian_upd after update on public.attendance_records
  referencing new table as baru for each statement execute function public.fn_wk_harian_pemicu();

-- Status hari ini per wali kelas × sesi (tab Laporan harian)
create or replace function public.rpc_wk_harian_status(p_tanggal date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'nama', w.nama, 'marhalah', w.marhalah, 'kelas', w.kelas,
      'tertaut', nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null,
      'sesi', (
        select coalesce(jsonb_agg(jsonb_build_object('slot', ss.code, 'nama', ss.name,
          'target', k.target, 'sisa', k.sisa,
          'kiriman', (select jsonb_build_object('status', q.status, 'sent_at', q.sent_at, 'created_at', q.created_at,
                        'berubah', coalesce((q.meta->>'berubah')::boolean, false))
                      from public.notification_queue q
                      where q.organization_id = v_org and q.jenis = 'wali_kelas_harian'
                        and q.meta->>'tanggal' = p_tanggal::text and (q.meta->>'wali_kelas_id')::bigint = w.id
                        and coalesce(q.meta->>'slot', '') = ss.code
                      order by q.created_at desc limit 1)
        ) order by ss.sort_order, ss.code), '[]'::jsonb)
        from public.session_slots ss
        cross join lateral public.fn_wk_kelas_sisa(v_org, p_tanggal, ss.code, w.marhalah, w.kelas) k
        where ss.organization_id = v_org and ss.is_active),
      'harian', (select jsonb_build_object('status', q.status, 'sent_at', q.sent_at)
                 from public.notification_queue q
                 where q.organization_id = v_org and q.jenis = 'wali_kelas_harian'
                   and q.meta->>'tanggal' = p_tanggal::text and (q.meta->>'wali_kelas_id')::bigint = w.id
                   and q.meta->>'slot' is null
                 order by q.created_at desc limit 1)
    ) order by w.marhalah, w.kelas, w.nama)
    from public.wali_kelas w
    where w.organization_id = v_org
      and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false))
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.rpc_wk_harian_status(date) from public, anon;
grant execute on function public.rpc_wk_harian_status(date) to authenticated;

-- Kirim manual (mis. hari tanpa sesi penutup). p_slot null = semua sesi hari itu.
create or replace function public.rpc_wk_kirim_harian(p_wali_kelas bigint, p_tanggal date, p_slot text default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_w public.wali_kelas%rowtype;
  v_slots text[];
begin
  perform public.fn_wajib_bot(v_org);
  select * into v_w from public.wali_kelas where id = p_wali_kelas and organization_id = v_org;
  if v_w.id is null then raise exception 'Wali kelas tidak ditemukan.'; end if;
  if nullif(btrim(coalesce(v_w.telegram_chat_id, '')), '') is null then
    raise exception 'Wali kelas % belum tersambung ke Telegram.', v_w.nama;
  end if;
  if p_slot is not null then
    v_slots := array[p_slot];
  else
    select array_agg(ss.code order by ss.sort_order, ss.code) into v_slots
    from public.session_slots ss where ss.organization_id = v_org
      and exists (select 1 from public.attendance_records a join public.santri s on s.id = a.santri_id
                  where a.organization_id = v_org and a.attendance_date = p_tanggal and a.session_slot = ss.code
                    and s.marhalah = v_w.marhalah and s.kelas = v_w.kelas);
  end if;
  if v_slots is null then raise exception 'Belum ada absensi kelas % pada tanggal ini.', v_w.kelas; end if;
  -- Paksa = antrikan walau semua hadir; hanya ke wali kelas yang dipilih
  return (
    with x as (
      select public.fn_wk_antrikan_harian(v_org, p_tanggal, v_slots, v_w.marhalah, v_w.kelas,
        'wk:' || p_tanggal || ':' || coalesce(p_slot, 'hari') || ':' || v_w.marhalah || ':' || v_w.kelas, true) as n)
    select n from x);
end;
$$;
revoke all on function public.rpc_wk_kirim_harian(bigint, date, text) from public, anon;
grant execute on function public.rpc_wk_kirim_harian(bigint, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Laporan periode wali kelas (rentang tanggal bebas)
-- ---------------------------------------------------------------------
create or replace function public.fn_wk_periode_data(p_org uuid, p_marhalah text, p_kelas text, p_mulai date, p_selesai date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hari int := p_selesai - p_mulai + 1;
  v_total int;
  v_hadir int;
  v_lalu_total int;
  v_lalu_hadir int;
  v_rincian text;
  v_perhatian text;
  v_n_santri int;
  v_lembaga text;
  v_persen numeric;
  v_selisih numeric;
  v_pesan text;
begin
  select name into v_lembaga from public.organizations where id = p_org;
  select count(*) into v_n_santri from public.santri s
  where s.organization_id = p_org and s.marhalah = p_marhalah and s.kelas = p_kelas and coalesce(s.status, 'active') = 'active';

  select count(*), count(*) filter (where coalesce(st.counts_as_present, false)) into v_total, v_hadir
  from public.attendance_records a
  join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = p_org and a.attendance_date between p_mulai and p_selesai;

  select count(*), count(*) filter (where coalesce(st.counts_as_present, false)) into v_lalu_total, v_lalu_hadir
  from public.attendance_records a
  join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = p_org and a.attendance_date between p_mulai - v_hari and p_mulai - 1;

  select string_agg(nama || ' ' || public.fn_angka_id(round(100.0 * n / nullif(v_total, 0), 1)) || '%', ' · ' order by urut)
  into v_rincian
  from (
    select coalesce(min(st.name), a.status) as nama, count(*) as n, min(coalesce(st.sort_order, 100)) as urut
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.attendance_date between p_mulai and p_selesai
    group by a.status
  ) t;

  select string_agg(no || '. ' || nama || ' — ' || public.fn_angka_id(persen) || '%'
           || case when beruntun >= 2 then ', alpa ' || beruntun || ' sesi berturut-turut' else '' end, E'\n' order by persen, nama)
  into v_perhatian
  from (
    select row_number() over (order by p.persen, p.nama) as no, p.*
    from (
      select s.nama, round(100.0 * count(*) filter (where coalesce(st.counts_as_present, false)) / count(*), 1) as persen,
             public.fn_alpa_beruntun(p_org, s.id, p_selesai, coalesce(
               (select ss.code from public.session_slots ss where ss.organization_id = p_org order by ss.sort_order desc limit 1), 'Isya')) as beruntun
      from public.attendance_records a
      join public.santri s on s.id = a.santri_id and s.marhalah = p_marhalah and s.kelas = p_kelas
      left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
      where a.organization_id = p_org and a.attendance_date between p_mulai and p_selesai
      group by s.id, s.nama
    ) p
    where p.persen < 80 or p.beruntun >= 2
    limit 10
  ) t;

  v_persen := case when v_total > 0 then round(100.0 * v_hadir / v_total, 1) end;
  v_selisih := case when v_total > 0 and v_lalu_total > 0 then v_persen - round(100.0 * v_lalu_hadir / v_lalu_total, 1) end;
  v_pesan := 'Laporan kehadiran Kelas ' || p_kelas || ' (' || p_marhalah || ')' || E'\n'
    || public.fn_tanggal_id(p_mulai) || ' – ' || public.fn_tanggal_id(p_selesai) || ' (' || v_n_santri || ' santri)';
  if v_total = 0 then
    v_pesan := v_pesan || E'\n\n' || 'Belum ada catatan absensi pada rentang ini.';
  else
    v_pesan := v_pesan || E'\n\n' || 'Kehadiran: ' || public.fn_angka_id(v_persen) || '%'
      || case when v_selisih is null then ''
              when v_selisih > 0 then ' (naik ' || public.fn_angka_id(v_selisih) || ' poin dari periode sebelumnya)'
              when v_selisih < 0 then ' (turun ' || public.fn_angka_id(abs(v_selisih)) || ' poin dari periode sebelumnya)'
              else ' (sama dengan periode sebelumnya)' end
      || E'\n' || coalesce(v_rincian, '')
      || E'\n\n' || coalesce('Perlu perhatian:' || E'\n' || v_perhatian, 'Alhamdulillah, tidak ada santri yang perlu perhatian khusus.');
  end if;
  v_pesan := left(v_pesan || E'\n\n— ' || coalesce(v_lembaga, ''), 4000);
  return jsonb_build_object('pesan', v_pesan, 'total', v_total, 'persen', v_persen, 'selisih', v_selisih, 'santri', v_n_santri);
end;
$$;
revoke all on function public.fn_wk_periode_data(uuid, text, text, date, date) from public, anon, authenticated;

create or replace function public.rpc_wk_periode_daftar(p_mulai date, p_selesai date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  if p_selesai < p_mulai then raise exception 'Tanggal selesai sebelum tanggal mulai.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', w.id, 'nama', w.nama, 'marhalah', w.marhalah, 'kelas', w.kelas,
      'tertaut', nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null,
      'santri', d.santri, 'persen', d.persen, 'selisih', d.selisih, 'total', d.total) order by w.marhalah, w.kelas, w.nama)
    from public.wali_kelas w
    cross join lateral (
      select (x->>'santri')::int as santri, (x->>'persen')::numeric as persen, (x->>'selisih')::numeric as selisih, (x->>'total')::int as total
      from (select public.fn_wk_periode_data(v_org, w.marhalah, w.kelas, p_mulai, p_selesai) as x) y) d
    where w.organization_id = v_org
      and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false))
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.rpc_wk_periode_daftar(date, date) from public, anon;
grant execute on function public.rpc_wk_periode_daftar(date, date) to authenticated;

create or replace function public.rpc_wk_pratinjau_periode(p_wali_kelas bigint, p_mulai date, p_selesai date)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_w public.wali_kelas%rowtype;
begin
  select * into v_w from public.wali_kelas where id = p_wali_kelas and organization_id = v_org;
  if v_w.id is null then raise exception 'Wali kelas tidak ditemukan.'; end if;
  return 'Assalamu''alaikum, ' || v_w.nama || '.' || E'\n'
    || (public.fn_wk_periode_data(v_org, v_w.marhalah, v_w.kelas, p_mulai, p_selesai)->>'pesan');
end;
$$;
revoke all on function public.rpc_wk_pratinjau_periode(bigint, date, date) from public, anon;
grant execute on function public.rpc_wk_pratinjau_periode(bigint, date, date) to authenticated;

create or replace function public.rpc_wk_kirim_periode(p_mulai date, p_selesai date, p_wali_kelas bigint[], p_ubahan jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_w record;
  v_pesan text;
  v_n int := 0;
begin
  perform public.fn_wajib_bot(v_org);
  for v_w in
    select w.* from public.wali_kelas w
    where w.organization_id = v_org and w.id = any (coalesce(p_wali_kelas, '{}'))
      and nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null
  loop
    v_pesan := coalesce(nullif(btrim(coalesce(p_ubahan->>(v_w.id::text), '')), ''),
      public.rpc_wk_pratinjau_periode(v_w.id, p_mulai, p_selesai));
    insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
    values (v_org, null, btrim(v_w.telegram_chat_id), 'wali_kelas_periode', left(v_pesan, 4000),
      'wkp:' || v_w.id || ':' || p_mulai || ':' || p_selesai || ':' || md5(clock_timestamp()::text || v_w.id),
      jsonb_build_object('mulai', p_mulai, 'selesai', p_selesai, 'kelas', v_w.kelas, 'marhalah', v_w.marhalah, 'wali_kelas_id', v_w.id));
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('antri', v_n, 'dipilih', coalesce(cardinality(p_wali_kelas), 0));
end;
$$;
revoke all on function public.rpc_wk_kirim_periode(date, date, bigint[], jsonb) from public, anon;
grant execute on function public.rpc_wk_kirim_periode(date, date, bigint[], jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Tren absensi rentang panjang (dihitung di server)
-- ---------------------------------------------------------------------
create or replace function public.rpc_tren_absensi(p_mulai date, p_selesai date, p_satuan text default 'pekan',
  p_marhalah text default null, p_kelas text default null, p_slot text default null)
returns table (periode date, status text, n int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_admin boolean;
  v_halaqah bigint[];
begin
  if auth.uid() is null or v_org is null then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  if p_selesai < p_mulai or p_selesai - p_mulai > 800 then
    raise exception 'Rentang tanggal tidak valid (maksimal sekitar 2 tahun).';
  end if;
  v_admin := coalesce(public.is_admin_of_org(v_org), false);
  if not v_admin then
    select coalesce(array_agg(h.id), '{}') into v_halaqah from public.halaqah h
    where h.organization_id = v_org and public.fn_bisa_mencatat(v_org, h.id, current_date);
  end if;
  return query
    select (case p_satuan when 'hari' then a.attendance_date
                          when 'bulan' then date_trunc('month', a.attendance_date)::date
                          else date_trunc('week', a.attendance_date)::date end) as periode,
           lower(a.status) as status, count(*)::int as n
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id
    where a.organization_id = v_org and a.attendance_date between p_mulai and p_selesai
      and (v_admin or a.halaqah_id = any (v_halaqah))
      and (p_marhalah is null or s.marhalah = p_marhalah)
      and (p_kelas is null or s.kelas = p_kelas)
      and (p_slot is null or a.session_slot = p_slot)
    group by 1, 2
    order by 1, 2;
end;
$$;
revoke all on function public.rpc_tren_absensi(date, date, text, text, text, text) from public, anon;
grant execute on function public.rpc_tren_absensi(date, date, text, text, text, text) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Analitik absensi (Ringkasan, Per kelas, Per sesi) dalam satu panggilan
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
  select a.santri_id, s.nama, s.marhalah, s.kelas, a.halaqah_id, a.attendance_date, a.session_slot,
         lower(a.status), coalesce(st.counts_as_present, false)
  from public.attendance_records a
  join public.santri s on s.id = a.santri_id
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = p_org and a.attendance_date between p_mulai and p_selesai
    and (p_halaqah is null or a.halaqah_id = any (p_halaqah))
    and (p_marhalah is null or s.marhalah = p_marhalah)
    and (p_kelas is null or s.kelas = p_kelas)
    and (p_slot is null or a.session_slot = p_slot);
$$;
revoke all on function public.fn_absensi_basis(uuid, date, date, text, text, text, bigint[]) from public, anon, authenticated;

create or replace function public.rpc_analitik_absensi(p_mulai date, p_selesai date, p_marhalah text default null,
  p_kelas text default null, p_slot text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v_lama int := p_selesai - p_mulai + 1;
  v_lm date := p_mulai - (p_selesai - p_mulai + 1);
  v_ls date := p_mulai - 1;
  v_penutup text;
  v jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_selesai < p_mulai or v_lama > 800 then raise exception 'Rentang tanggal tidak valid.'; end if;
  if not coalesce(public.is_admin_of_org(v_org), false) then
    select coalesce(array_agg(h.id), '{}') into v_h from public.halaqah h
    where h.organization_id = v_org and public.fn_bisa_mencatat(v_org, h.id, current_date);
  end if;
  select code into v_penutup from public.session_slots where organization_id = v_org order by sort_order desc, code desc limit 1;

  -- Status: periode ini & periode sebelumnya
  v := v || jsonb_build_object('status', coalesce((
    select jsonb_agg(jsonb_build_object('kode', x.kode, 'nama', coalesce(st.name, initcap(x.kode)), 'urut', coalesce(st.sort_order, 100),
      'hadir', coalesce(st.counts_as_present, false), 'n', x.n, 'n_lalu', x.n_lalu) order by coalesce(st.sort_order, 100), x.kode)
    from (
      select kode, sum(n)::int as n, sum(n_lalu)::int as n_lalu from (
        select kode, count(*) as n, 0 as n_lalu from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by kode
        union all
        select kode, 0, count(*) from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by kode
      ) u group by kode
    ) x
    left join public.attendance_statuses st on st.organization_id = v_org and lower(st.code) = x.kode), '[]'::jsonb));

  -- Tren harian (periode ini, dan periode lalu menurut urutan hari)
  v := v || jsonb_build_object('harian', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - p_mulai, 'tgl', tgl, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by tgl) t), '[]'::jsonb),
    'harian_lalu', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - v_lm, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by tgl) t), '[]'::jsonb));

  -- Peta hari × sesi
  v := v || jsonb_build_object('peta', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'slot', slot, 'total', total, 'hadir', hadir))
    from (select extract(dow from tgl)::int as dow, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by 1, 2) t), '[]'::jsonb));

  -- Per kelas (status) + periode lalu + wali kelas
  v := v || jsonb_build_object('kelas', coalesce((
    select jsonb_agg(jsonb_build_object('marhalah', k.marhalah, 'kelas', k.kelas, 'status', k.status, 'total', k.total, 'hadir', k.hadir,
      'total_lalu', coalesce(l.total, 0), 'hadir_lalu', coalesce(l.hadir, 0), 'santri', k.santri,
      'wali', (select string_agg(w.nama, ', ' order by w.nama) from public.wali_kelas w where w.organization_id = v_org
               and w.marhalah = k.marhalah and w.kelas = k.kelas
               and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false)))))
    from (
      select marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir, count(distinct santri_id) as santri,
             (select jsonb_object_agg(kode, n) from (select b2.kode, count(*) as n
                from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b2
                where b2.marhalah = b.marhalah and b2.kelas = b.kelas group by b2.kode) z) as status
      from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b
      group by marhalah, kelas
    ) k
    left join (
      select marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir
      from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by marhalah, kelas
    ) l on l.marhalah = k.marhalah and l.kelas = k.kelas), '[]'::jsonb));

  -- Per sesi (status), per pekan, dan periode lalu
  v := v || jsonb_build_object('sesi', coalesce((
    select jsonb_agg(jsonb_build_object('slot', x.slot, 'nama', coalesce(ss.name, x.slot), 'urut', coalesce(ss.sort_order, 100),
      'status', x.status, 'total', x.total, 'hadir', x.hadir, 'total_lalu', coalesce(l.total, 0), 'hadir_lalu', coalesce(l.hadir, 0))
      order by coalesce(ss.sort_order, 100))
    from (
      select slot, count(*) as total, count(*) filter (where hadir) as hadir,
             (select jsonb_object_agg(kode, n) from (select b2.kode, count(*) as n
                from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b2
                where b2.slot = b.slot group by b2.kode) z) as status
      from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b group by slot
    ) x
    left join public.session_slots ss on ss.organization_id = v_org and ss.code = x.slot
    left join (select slot, count(*) as total, count(*) filter (where hadir) as hadir
               from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by slot) l on l.slot = x.slot), '[]'::jsonb),
    'sesi_pekan', coalesce((
    select jsonb_agg(jsonb_build_object('pekan', pekan, 'slot', slot, 'total', total, 'hadir', hadir) order by pekan, slot)
    from (select date_trunc('week', tgl)::date as pekan, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by 1, 2) t), '[]'::jsonb));

  -- Kelengkapan: (halaqah, tanggal, sesi) yang dijadwalkan pada sesi yang memang berjalan hari itu
  v := v || jsonb_build_object('kelengkapan', (
    with jalan as (
      select distinct a.attendance_date as tgl, a.session_slot as slot
      from public.attendance_records a
      where a.organization_id = v_org and a.attendance_date between p_mulai and least(p_selesai, public.fn_hari_ini_lembaga(v_org))
        and (p_slot is null or a.session_slot = p_slot)
    ), harap as (
      select h.id as halaqah_id, h.nama, j.tgl, j.slot
      from jalan j
      join public.halaqah h on h.organization_id = v_org and coalesce(h.is_active, true)
        and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
        and (h.waktu is null or cardinality(h.waktu) = 0 or j.slot = any (h.waktu))
        and (v_h is null or h.id = any (v_h))
        and (p_marhalah is null or h.marhalah = p_marhalah)
    ), cek as (
      select hp.*, exists (select 1 from public.attendance_records a where a.organization_id = v_org and a.halaqah_id = hp.halaqah_id
                           and a.attendance_date = hp.tgl and a.session_slot = hp.slot) as ada
      from harap hp
    )
    select jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where ada),
      'belum', coalesce((select jsonb_agg(jsonb_build_object('halaqah', nama, 'tgl', tgl, 'slot', slot) order by tgl desc, slot)
                         from (select * from cek where not ada order by tgl desc, slot limit 50) z), '[]'::jsonb))
    from cek));

  -- Santri perlu perhatian
  v := v || jsonb_build_object('perhatian', coalesce((
    select jsonb_agg(p order by (p->>'persen')::numeric, p->>'nama')
    from (
      select jsonb_build_object('santri_id', santri_id, 'nama', nama, 'marhalah', marhalah, 'kelas', kelas,
        'halaqah', (select hh.nama from public.halaqah hh where hh.id = public.fn_halaqah_santri_pada(v_org, santri_id, p_selesai)),
        'total', total, 'hadir', hadir_n, 'persen', round(100.0 * hadir_n / total, 1),
        'beruntun', public.fn_alpa_beruntun(v_org, santri_id, p_selesai, coalesce(v_penutup, 'Isya')),
        'alpa_tgl', alpa_tgl, 'alpa_slot', alpa_slot) as p
      from (
        select santri_id, nama, marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir_n,
               (array_agg(tgl order by tgl desc) filter (where kode = 'alpa'))[1] as alpa_tgl,
               (array_agg(slot order by tgl desc) filter (where kode = 'alpa'))[1] as alpa_slot
        from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h)
        group by santri_id, nama, marhalah, kelas
      ) t
    ) q
    where (p->>'persen')::numeric < 80 or (p->>'beruntun')::int >= 2), '[]'::jsonb));

  return v || jsonb_build_object('mulai', p_mulai, 'selesai', p_selesai, 'mulai_lalu', v_lm, 'selesai_lalu', v_ls);
end;
$$;
revoke all on function public.rpc_analitik_absensi(date, date, text, text, text) from public, anon;
grant execute on function public.rpc_analitik_absensi(date, date, text, text, text) to authenticated;

commit;

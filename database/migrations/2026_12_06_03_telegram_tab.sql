-- =====================================================================
-- 2026_12_06_03_telegram_tab.sql
--
-- Tujuan: Notifikasi Telegram per tab, dikirim lewat Database Webhook → Supabase Edge Function
-- (tanpa cron, tanpa hosting).
--   1. notification_queue: kolom meta (keterangan ringkas untuk tabel), jenis baru
--      'ringkasan_harian' (ke grup) dan 'pesan_bebas'.
--   2. telegram_settings: ringkasan harian ke grup (aktif, chat ID grup, isi, per marhalah/gabung),
--      periode_otomatis (bawaan MATI: progres periode dikirim manual oleh Admin).
--      Templat progres periode bawaan dibuat rinci sesuai form musammi' (isian bebas lewat {penilaian}).
--   3. Ringkasan kehadiran harian (fitur v1): setelah absensi disimpan dan SEMUA halaqah pada sesi itu
--      (per marhalah) sudah diabsen, satu ringkasan masuk antrian untuk grup. Perubahan absensi setelah
--      terkirim ditandai "berubah" dan bisa dikirim ulang dari tab Ringkasan harian.
--   4. RPC tab: daftar & kirim terpilih untuk kehadiran mingguan, progres periode, pesan bebas,
--      ringkasan harian; pratinjau pesan per santri; isi pesan bisa diubah sebelum dikirim.
--   5. Riwayat: batalkan banyak pesan yang menunggu, hapus banyak riwayat selesai (hemat penyimpanan).
--
-- Prasyarat: 2026_12_01_02_f6_telegram_fungsi
-- Rollback:
--   drop trigger if exists trg_ringkasan_harian_ins on public.attendance_records;
--   drop trigger if exists trg_ringkasan_harian_upd on public.attendance_records;
--   drop function if exists public.fn_ringkasan_harian_pemicu(), public.fn_ringkasan_harian_cek(uuid, date, text),
--     public.fn_ringkasan_harian_data(uuid, date, text, text), public.fn_antrikan(uuid, bigint, text, text, text, jsonb),
--     public.fn_pesan_mingguan(uuid, bigint, date), public.fn_pesan_periode(uuid, bigint),
--     public.rpc_ringkasan_harian(date), public.rpc_kirim_ringkasan_harian(date, text, text, text),
--     public.rpc_uji_grup_telegram(text), public.rpc_mingguan_daftar(date), public.rpc_pratinjau_mingguan(bigint, date),
--     public.rpc_kirim_mingguan_pilih(date, bigint[], jsonb), public.rpc_periode_daftar(uuid),
--     public.rpc_pratinjau_periode(uuid, bigint), public.rpc_kirim_periode_pilih(uuid, bigint[], jsonb),
--     public.rpc_kirim_pesan_bebas(bigint[], text), public.rpc_antrian_batal_banyak(uuid[]),
--     public.rpc_antrian_hapus_banyak(uuid[]);
--   jalankan ulang fn_antrian_setoran, fn_antrian_progres_periode, fn_antrikan_progres_form dari
--   2026_12_01_02_f6_telegram_fungsi.sql.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Struktur
-- ---------------------------------------------------------------------
alter table public.notification_queue add column if not exists meta jsonb not null default '{}'::jsonb;
alter table public.notification_queue drop constraint if exists notification_queue_jenis;
alter table public.notification_queue add constraint notification_queue_jenis
  check (jenis in ('setoran', 'kehadiran_mingguan', 'progres_periode', 'uji', 'ringkasan_harian', 'pesan_bebas'));
create index if not exists idx_notification_queue_org_jenis on public.notification_queue (organization_id, jenis, created_at desc);
comment on column public.notification_queue.meta is
  'Keterangan ringkas untuk layar (mis. setoran: "Ziyadah An-Naba'' 1–10"; harian: tanggal, sesi, marhalah, sidik).';

alter table public.telegram_settings add column if not exists harian_aktif boolean not null default false;
alter table public.telegram_settings add column if not exists harian_chat_id text;
alter table public.telegram_settings add column if not exists harian_opsi jsonb not null
  default '{"statistik": true, "tidak_hadir": true, "terlambat": true, "musammi": true, "kelas": true}'::jsonb;
alter table public.telegram_settings add column if not exists harian_per text not null default 'marhalah';
alter table public.telegram_settings add column if not exists periode_otomatis boolean not null default false;
alter table public.telegram_settings drop constraint if exists telegram_settings_harian_per;
alter table public.telegram_settings add constraint telegram_settings_harian_per check (harian_per in ('marhalah', 'gabung'));
alter table public.telegram_settings drop constraint if exists telegram_settings_harian_chat;
alter table public.telegram_settings add constraint telegram_settings_harian_chat
  check (harian_chat_id is null or harian_chat_id ~ '^(-?[0-9]{5,20}|@[A-Za-z0-9_]{5,32})$');

-- Templat progres periode bawaan yang rinci (sama dengan TEMPLATE_BAWAAN.periode di lib/telegramPesan.ts)
alter table public.telegram_settings alter column periode_template set default
  E'Assalamu''alaikum warahmatullah.\nLaporan capaian ananda {nama_santri} ({kelas} · {halaqah})\nPeriode {periode} ({mulai} – {selesai})\n\nHafalan\n• Ziyadah: {ziyadah} halaman\n• Murojaah: {murojaah} halaman\n• Posisi hafalan: {posisi}\n• Total hafalan: {total_hafalan} juz\n• Kelancaran: {kelancaran}\n\nKehadiran: {kehadiran} ({hadir} dari {total_sesi} sesi)\n\nPenilaian musammi''\n{penilaian}\n\nCatatan musammi'' ({musammi}):\n{catatan}\n\n— {lembaga}';
update public.telegram_settings set periode_template = default
where periode_template = E'Assalamu''alaikum. Capaian ananda {nama_santri} ({halaqah}) — {periode}\nZiyadah: {ziyadah} halaman\nMurojaah: {murojaah} halaman\nPosisi hafalan: {posisi}\nTotal hafalan: {total_hafalan} juz\nKelancaran: {kelancaran}\nKehadiran: {kehadiran}\nCatatan: {catatan}\n— {lembaga}';

-- Admin hanya boleh mengubah kolom yang dipakai layar
revoke update on public.telegram_settings from authenticated;
grant update (setoran_aktif, setoran_template, mingguan_aktif, mingguan_hari, mingguan_jam, mingguan_template,
  periode_aktif, periode_template, periode_otomatis, harian_aktif, harian_chat_id, harian_opsi, harian_per)
  on public.telegram_settings to authenticated;

-- ---------------------------------------------------------------------
-- 2. Antrian dengan meta
-- ---------------------------------------------------------------------
create or replace function public.fn_antrikan(p_org uuid, p_santri bigint, p_jenis text, p_pesan text, p_dedup text, p_meta jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat text;
begin
  select nullif(btrim(coalesce(s.telegram_chat_id, '')), '') into v_chat
  from public.santri s where s.id = p_santri and s.organization_id = p_org;
  if v_chat is null or not public.fn_telegram_siap(p_org) or nullif(btrim(coalesce(p_pesan, '')), '') is null then
    return false;
  end if;
  insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
  values (p_org, p_santri, v_chat, p_jenis, left(btrim(p_pesan), 4000), p_dedup, coalesce(p_meta, '{}'::jsonb))
  on conflict (organization_id, dedup_key) do nothing;
  return found;
end;
$$;
revoke all on function public.fn_antrikan(uuid, bigint, text, text, text, jsonb) from public, anon, authenticated;

create or replace function public.fn_antrikan(p_org uuid, p_santri bigint, p_jenis text, p_pesan text, p_dedup text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select public.fn_antrikan(p_org, p_santri, p_jenis, p_pesan, p_dedup, '{}'::jsonb);
$$;
revoke all on function public.fn_antrikan(uuid, bigint, text, text, text) from public, anon, authenticated;

-- Pesan setoran: sama seperti Fase 6, ditambah meta.ringkas untuk tab Setoran
create or replace function public.fn_antrian_setoran()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set public.telegram_settings%rowtype;
  v_mode text;
  v_hnama text;
  v_jenis text;
  v_vars jsonb;
  v_lembaga text;
  v_nama text;
begin
  if new.status <> 'accepted' or public.fn_is_legacy_migration() then return new; end if;
  begin
    select * into v_set from public.telegram_settings where organization_id = new.organization_id;
    if not coalesce(v_set.setoran_aktif, false) then return new; end if;
    select h.recording_mode, h.nama into v_mode, v_hnama from public.halaqah h where h.id = new.halaqah_id;
    if coalesce(v_mode, 'harian') = 'rekap' then return new; end if;
    select k.name into v_jenis from public.recitation_kinds k where k.organization_id = new.organization_id and k.code = new.kind;
    select o.name into v_lembaga from public.organizations o where o.id = new.organization_id;
    select s.nama into v_nama from public.santri s where s.id = new.santri_id;
    v_vars := jsonb_build_object(
      'nama_santri', v_nama, 'halaqah', coalesce(v_hnama, '-'), 'lembaga', coalesce(v_lembaga, ''),
      'tanggal', public.fn_tanggal_id(new.recitation_date), 'waktu', new.session_slot,
      'jenis', coalesce(v_jenis, new.kind), 'surat', public.fn_teks_surat(new.surah_start_no, new.ayah_start, new.surah_end_no, new.ayah_end),
      'ayat', coalesce(new.ayah_start::text, '-') || '–' || coalesce(new.ayah_end::text, '-'),
      'halaman', public.fn_angka_id(new.calculated_pages), 'kabir', coalesce(new.major_mistakes, 0)::text,
      'shoghir', coalesce(new.minor_mistakes, 0)::text, 'predikat', coalesce(new.predicate, '-'),
      'ulang', case when coalesce(new.is_repeat, false) then ' (diulang)' else '' end,
      'catatan', coalesce(nullif(btrim(coalesce(new.notes, '')), ''), '-'));
    v_vars := v_vars || jsonb_build_object('skema', v_vars->>'jenis', 'jumlah_halaman', v_vars->>'halaman',
      'khoto_kabir', v_vars->>'kabir', 'khoto_shoghir', v_vars->>'shoghir', 'nilai', v_vars->>'predikat',
      'keterangan', v_vars->>'catatan');
    perform public.fn_antrikan(new.organization_id, new.santri_id, 'setoran',
      public.fn_render_template(v_set.setoran_template, v_vars), 'setoran:' || new.id,
      jsonb_build_object('ringkas', (v_vars->>'jenis') || ' ' || (v_vars->>'surat'), 'halaqah_id', new.halaqah_id,
        'tanggal', new.recitation_date));
  exception when others then
    raise warning 'Antrian pesan setoran gagal: %', sqlerrm;
  end;
  return new;
end;
$$;

-- Progres periode otomatis saat form dikirim hanya bila periode_otomatis dinyalakan
create or replace function public.fn_antrian_progres_periode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' and not public.fn_is_legacy_migration() then
    begin
      if exists (select 1 from public.telegram_settings t
                 where t.organization_id = new.organization_id and t.periode_aktif and t.periode_otomatis) then
        perform public.fn_antrikan_progres_form(new.id);
      end if;
    exception when others then
      raise warning 'Antrian pesan progres periode gagal: %', sqlerrm;
    end;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Isi pesan per santri (dipakai pratinjau dan kirim)
-- ---------------------------------------------------------------------
create or replace function public.fn_pesan_mingguan(p_org uuid, p_santri bigint, p_selesai date)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tpl text;
  v_lembaga text;
  v_mulai date := p_selesai - 6;
  r record;
begin
  select mingguan_template into v_tpl from public.telegram_settings where organization_id = p_org;
  select name into v_lembaga from public.organizations where id = p_org;
  with rek as (
    select a.status, count(*) as n, bool_or(coalesce(st.counts_as_present, false)) as hadir,
           min(coalesce(st.name, a.status)) as nama_status, min(coalesce(st.sort_order, 100)) as urut
    from public.attendance_records a
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.santri_id = p_santri and a.attendance_date between v_mulai and p_selesai
    group by a.status
  )
  select s.nama, s.kelas,
         (select coalesce(sum(n), 0) from rek where hadir) as hadir,
         (select coalesce(sum(n), 0) from rek) as total,
         (select string_agg(nama_status || ' ' || n, ', ' order by urut, nama_status) from rek) as rincian,
         (select h.nama from public.halaqah h where h.id = public.fn_halaqah_santri_pada(p_org, s.id, p_selesai)) as halaqah
  into r
  from public.santri s where s.id = p_santri and s.organization_id = p_org;
  if r.nama is null then return null; end if;
  return public.fn_render_template(coalesce(v_tpl, ''), jsonb_build_object(
    'nama_santri', r.nama, 'kelas', coalesce(r.kelas, '-'), 'halaqah', coalesce(r.halaqah, '-'), 'lembaga', coalesce(v_lembaga, ''),
    'mulai', public.fn_tanggal_id(v_mulai), 'selesai', public.fn_tanggal_id(p_selesai),
    'hadir', r.hadir::text, 'total', r.total::text,
    'kehadiran', case when r.total = 0 then '-' else public.fn_angka_id(round(100.0 * r.hadir / r.total, 1)) || '%' end,
    'rincian', coalesce(r.rincian, '-')));
end;
$$;
revoke all on function public.fn_pesan_mingguan(uuid, bigint, date) from public, anon, authenticated;

-- Progres periode rinci: semua isian form musammi' (sistem + isian bebas + catatan)
create or replace function public.fn_pesan_periode(p_period uuid, p_santri bigint)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_per public.evaluation_periods%rowtype;
  v_r public.period_recaps%rowtype;
  v_tpl text;
  v_lembaga text;
  v_nama text;
  v_kelas text;
  v_hnama text;
  v_musammi text;
  v_penilaian text;
begin
  select * into v_per from public.evaluation_periods where id = p_period;
  select * into v_r from public.period_recaps where period_id = p_period and santri_id = p_santri;
  if v_per.id is null or v_r.id is null then return null; end if;
  select periode_template into v_tpl from public.telegram_settings where organization_id = v_per.organization_id;
  select name into v_lembaga from public.organizations where id = v_per.organization_id;
  select nama, kelas into v_nama, v_kelas from public.santri where id = p_santri;
  select h.nama, m.nama into v_hnama, v_musammi
  from public.halaqah h left join public.musammi m on m.id = h.musammi_id where h.id = v_r.halaqah_id;
  select string_agg('• ' || f.label || ': ' || coalesce(
           case jsonb_typeof(v_r.free_answers -> f.id::text)
             when 'boolean' then case when (v_r.free_answers ->> f.id::text)::boolean then 'Ya' else 'Tidak' end
             when 'number' then public.fn_angka_id((v_r.free_answers ->> f.id::text)::numeric)
             else nullif(btrim(v_r.free_answers ->> f.id::text), '') end, '-'),
         E'\n' order by f.sort_order, f.label)
  into v_penilaian
  from public.period_form_fields f
  where f.organization_id = v_per.organization_id and f.scope = 'santri' and f.system_key is null and f.is_active;
  return public.fn_render_template(coalesce(v_tpl, ''), jsonb_build_object(
    'nama_santri', v_nama, 'kelas', coalesce(v_kelas, '-'), 'halaqah', coalesce(v_hnama, '-'),
    'musammi', coalesce(v_musammi, '-'), 'lembaga', coalesce(v_lembaga, ''),
    'periode', v_per.name, 'mulai', public.fn_tanggal_id(v_per.start_date), 'selesai', public.fn_tanggal_id(v_per.end_date),
    'ziyadah', public.fn_angka_id(v_r.ziyadah_pages), 'murojaah', public.fn_angka_id(v_r.murojaah_pages),
    'posisi', public.fn_teks_posisi(v_r.posisi_maju_surah, v_r.posisi_maju_ayah, v_r.posisi_mundur_surah, v_r.posisi_mundur_ayah),
    'total_hafalan', public.fn_angka_id(v_r.total_juz), 'kelancaran', coalesce(v_r.kelancaran, '-'),
    'kehadiran', case when v_r.kehadiran_persen is null then '-' else public.fn_angka_id(v_r.kehadiran_persen) || '%' end,
    'hadir', coalesce(v_r.hadir_count::text, '-'), 'total_sesi', coalesce(v_r.kehadiran_total::text, '-'),
    'penilaian', coalesce(v_penilaian, '-'),
    'catatan', coalesce(nullif(btrim(coalesce(v_r.notes, '')), ''), '-')));
end;
$$;
revoke all on function public.fn_pesan_periode(uuid, bigint) from public, anon, authenticated;

-- Pengiriman otomatis (bila dinyalakan) & rpc_kirim_progres_periode lama memakai isi rinci yang sama
create or replace function public.fn_antrikan_progres_form(p_form uuid, p_akhiran text default '')
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_form public.period_forms%rowtype;
  r record;
  v_n int := 0;
begin
  select * into v_form from public.period_forms where id = p_form;
  if v_form.id is null or not public.fn_telegram_siap(v_form.organization_id)
     or not exists (select 1 from public.telegram_settings where organization_id = v_form.organization_id) then
    return 0;
  end if;
  for r in select pr.santri_id from public.period_recaps pr where pr.form_id = v_form.id loop
    if public.fn_antrikan(v_form.organization_id, r.santri_id, 'progres_periode',
         public.fn_pesan_periode(v_form.period_id, r.santri_id),
         'periode:' || v_form.period_id || ':' || r.santri_id || p_akhiran,
         jsonb_build_object('period_id', v_form.period_id)) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.fn_antrikan_progres_form(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Ringkasan kehadiran harian ke grup (fitur v1)
-- ---------------------------------------------------------------------
-- Data & isi pesan satu sesi (tanggal + waktu), untuk satu marhalah (p_marhalah) atau semua (null).
create or replace function public.fn_ringkasan_harian_data(p_org uuid, p_tgl date, p_slot text, p_marhalah text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_set public.telegram_settings%rowtype;
  v_opsi jsonb;
  v_lembaga text;
  v_slot_nama text;
  v_jumlah int;
  v_selesai int;
  v_total int;
  v_hadir int;
  v_rincian jsonb;
  v_daftar text;
  v_n_daftar int;
  v_musammi text;
  v_pesan text;
  v_hari text;
  v_ids bigint[];
begin
  select * into v_set from public.telegram_settings where organization_id = p_org;
  v_opsi := coalesce(v_set.harian_opsi, '{}'::jsonb);
  select name into v_lembaga from public.organizations where id = p_org;
  select name into v_slot_nama from public.session_slots where organization_id = p_org and code = p_slot;

  select coalesce(array_agg(h.id), '{}'::bigint[]) into v_ids
  from public.halaqah h
  where h.organization_id = p_org and coalesce(h.is_active, true)
    and (h.academic_year_id is null or exists (select 1 from public.academic_years y
         where y.id = h.academic_year_id and coalesce(y.is_active, false)))
    and (h.waktu is null or cardinality(h.waktu) = 0 or p_slot = any (h.waktu))
    and (p_marhalah is null or h.marhalah = p_marhalah);
  v_jumlah := cardinality(v_ids);
  select count(distinct a.halaqah_id) into v_selesai
  from public.attendance_records a 
  where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot and a.halaqah_id = any (v_ids);

  select count(*), count(*) filter (where coalesce(st.counts_as_present, false))
  into v_total, v_hadir
  from public.attendance_records a
  
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot and a.halaqah_id = any (v_ids);

  select coalesce(jsonb_agg(jsonb_build_object('kode', kode, 'nama', nama, 'n', n, 'hadir', hadir) order by urut, nama), '[]'::jsonb)
  into v_rincian
  from (
    select a.status as kode, coalesce(min(st.name), a.status) as nama, count(*) as n,
           bool_or(coalesce(st.counts_as_present, false)) as hadir, min(coalesce(st.sort_order, 100)) as urut
    from public.attendance_records a
    
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot and a.halaqah_id = any (v_ids)
    group by a.status
  ) t;

  select count(*), string_agg(baris, E'\n' order by urut, kelas, nama)
  into v_n_daftar, v_daftar
  from (
    select coalesce(st.sort_order, 100) as urut, coalesce(s.kelas, '') as kelas, s.nama,
           case when coalesce((v_opsi->>'kelas')::boolean, true) and nullif(btrim(coalesce(s.kelas, '')), '') is not null
                then '[' || s.kelas || '] ' else '' end || s.nama || ' (' || coalesce(st.name, a.status) || ')' as baris
    from public.attendance_records a
    
    join public.santri s on s.id = a.santri_id
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot and a.halaqah_id = any (v_ids)
      and (not coalesce(st.counts_as_present, false)
           or (a.status = 'terlambat' and coalesce((v_opsi->>'terlambat')::boolean, true)))
  ) t;

  if coalesce((v_opsi->>'musammi')::boolean, true) then
    select string_agg(m.nama || ' (' || coalesce(st.name, ma.status) || ')'
             || case when ma.is_badal and b.nama is not null then ' - badal: ' || b.nama else '' end, E'\n' order by m.nama)
    into v_musammi
    from public.musammi_attendance_records ma
    
    join public.musammi m on m.id = ma.musammi_id
    left join public.musammi b on b.id = ma.badal_musammi_id
    left join public.attendance_statuses st on st.organization_id = ma.organization_id and st.code = ma.status
    where ma.organization_id = p_org and ma.attendance_date = p_tgl and ma.session_slot = p_slot and ma.halaqah_id = any (v_ids)
      and (ma.is_badal or not coalesce(st.counts_as_present, false));
  end if;

  v_hari := (array['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'])[extract(dow from p_tgl)::int + 1];
  v_pesan := 'LAPORAN KEHADIRAN HALAQAH' || E'\n' || 'Tanggal: ' || v_hari || ', ' || public.fn_tanggal_id(p_tgl)
    || E'\n' || 'Sesi: ' || coalesce(v_slot_nama, p_slot)
    || case when p_marhalah is not null then E'\n' || 'Marhalah: ' || p_marhalah else '' end;
  if coalesce((v_opsi->>'statistik')::boolean, true) then
    v_pesan := v_pesan || E'\n\n' || 'Statistik kehadiran' || E'\n' || '• Total peserta: ' || v_total
      || E'\n' || '• Hadir: ' || v_hadir
      || case when v_total > 0 then ' (' || public.fn_angka_id(round(100.0 * v_hadir / v_total, 1)) || '%)' else '' end
      || coalesce((select string_agg(E'\n' || '• ' || (e->>'nama') || ': ' || (e->>'n'), '' order by o)
                   from jsonb_array_elements(v_rincian) with ordinality as t(e, o)
                   where not (e->>'hadir')::boolean or (e->>'kode') = 'terlambat'), '');
  end if;
  if coalesce((v_opsi->>'tidak_hadir')::boolean, true) then
    v_pesan := v_pesan || E'\n\n' || case when coalesce(v_n_daftar, 0) = 0
      then 'Alhamdulillah, seluruh santri hadir.'
      else 'Tidak hadir' || case when coalesce((v_opsi->>'terlambat')::boolean, true) then ' / terlambat' else '' end
           || ' (' || v_n_daftar || ')' || E'\n'
           || (select string_agg(n || '. ' || b, E'\n' order by n)
               from unnest(string_to_array(v_daftar, E'\n')) with ordinality as u(b, n)) end;
  end if;
  if v_musammi is not null then
    v_pesan := v_pesan || E'\n\n' || 'Musammi''' || E'\n'
      || (select string_agg(n || '. ' || b, E'\n' order by n) from unnest(string_to_array(v_musammi, E'\n')) with ordinality as u(b, n));
  end if;
  v_pesan := left(v_pesan || E'\n\n— ' || coalesce(v_lembaga, ''), 4000);

  return jsonb_build_object('pesan', v_pesan, 'sidik', md5(v_pesan), 'total', v_total, 'hadir', v_hadir,
    'rincian', v_rincian, 'jumlah_halaqah', v_jumlah, 'selesai_halaqah', v_selesai,
    'sesi', coalesce(v_slot_nama, p_slot));
end;
$$;
revoke all on function public.fn_ringkasan_harian_data(uuid, date, text, text) from public, anon, authenticated;

-- Setelah absensi disimpan: antrikan ringkasan bila sesi (per marhalah) sudah lengkap
create or replace function public.fn_ringkasan_harian_cek(p_org uuid, p_tgl date, p_slot text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set public.telegram_settings%rowtype;
  v_grup text;
  v_d jsonb;
  v_kunci text;
  v_q public.notification_queue%rowtype;
begin
  select * into v_set from public.telegram_settings where organization_id = p_org;
  if not coalesce(v_set.harian_aktif, false) or nullif(btrim(coalesce(v_set.harian_chat_id, '')), '') is null
     or not public.fn_telegram_siap(p_org) then
    return;
  end if;
  -- Otomatis hanya untuk absensi hari ini & kemarin; koreksi absensi lama (atau riwayat yang sudah dihapus)
  -- tidak mengirim ringkasan lama ke grup. Kirim manual tetap bisa dari tab Ringkasan harian.
  if p_tgl < (now() at time zone coalesce((select nullif(timezone, '') from public.organizations where id = p_org), 'Asia/Jakarta'))::date - 1 then
    return;
  end if;
  for v_grup in
    select distinct case when v_set.harian_per = 'gabung' then null else h.marhalah end
    from public.attendance_records a join public.halaqah h on h.id = a.halaqah_id
    where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = p_slot
  loop
    v_d := public.fn_ringkasan_harian_data(p_org, p_tgl, p_slot, v_grup);
    continue when (v_d->>'total')::int = 0 or (v_d->>'selesai_halaqah')::int < (v_d->>'jumlah_halaqah')::int;
    v_kunci := 'harian:' || p_tgl || ':' || p_slot || ':' || coalesce(v_grup, '*');
    select * into v_q from public.notification_queue where organization_id = p_org and dedup_key = v_kunci;
    if v_q.id is null then
      insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
      values (p_org, null, btrim(v_set.harian_chat_id), 'ringkasan_harian', v_d->>'pesan', v_kunci,
        jsonb_build_object('tanggal', p_tgl, 'slot', p_slot, 'marhalah', v_grup, 'sidik', v_d->>'sidik'));
    elsif v_q.status = 'antri' and v_q.meta->>'sidik' is distinct from v_d->>'sidik' then
      update public.notification_queue set pesan = v_d->>'pesan', meta = meta || jsonb_build_object('sidik', v_d->>'sidik')
      where id = v_q.id;
    elsif v_q.status in ('proses', 'terkirim') and v_q.meta->>'sidik' is distinct from v_d->>'sidik' then
      update public.notification_queue set meta = meta || jsonb_build_object('berubah', true) where id = v_q.id;
    end if;
  end loop;
end;
$$;
revoke all on function public.fn_ringkasan_harian_cek(uuid, date, text) from public, anon, authenticated;

create or replace function public.fn_ringkasan_harian_pemicu()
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
      perform public.fn_ringkasan_harian_cek(r.organization_id, r.attendance_date, r.session_slot);
    exception when others then
      -- Ringkasan grup tidak boleh menggagalkan penyimpanan absensi
      raise warning 'Ringkasan harian Telegram gagal: %', sqlerrm;
    end;
  end loop;
  return null;
end;
$$;
drop trigger if exists trg_ringkasan_harian_ins on public.attendance_records;
create trigger trg_ringkasan_harian_ins after insert on public.attendance_records
  referencing new table as baru for each statement execute function public.fn_ringkasan_harian_pemicu();
drop trigger if exists trg_ringkasan_harian_upd on public.attendance_records;
create trigger trg_ringkasan_harian_upd after update on public.attendance_records
  referencing new table as baru for each statement execute function public.fn_ringkasan_harian_pemicu();

-- ---------------------------------------------------------------------
-- 5. RPC Admin per tab
-- ---------------------------------------------------------------------
create or replace function public.fn_org_admin_telegram()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
begin
  if auth.uid() is null or v_org is null or not coalesce(public.is_admin_of_org(v_org), false) then
    raise exception 'Akses ditolak: hanya Admin lembaga.' using errcode = '42501';
  end if;
  return v_org;
end;
$$;
revoke all on function public.fn_org_admin_telegram() from public, anon;
grant execute on function public.fn_org_admin_telegram() to authenticated;

create or replace function public.fn_wajib_bot(p_org uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.fn_telegram_siap(p_org) then
    raise exception 'Token Bot Telegram lembaga belum diatur atau dinonaktifkan (Pengaturan > Integrasi).';
  end if;
end;
$$;
revoke all on function public.fn_wajib_bot(uuid) from public, anon, authenticated;

-- Ringkasan harian: semua sesi pada tanggal, per marhalah (atau gabung), dengan status kiriman terakhir
create or replace function public.rpc_ringkasan_harian(p_tanggal date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_per text;
  v_hasil jsonb := '[]'::jsonb;
  r record;
  v_d jsonb;
  v_q record;
begin
  select coalesce(harian_per, 'marhalah') into v_per from public.telegram_settings where organization_id = v_org;
  for r in
    select distinct s.code as slot, s.sort_order, case when v_per = 'gabung' then null else h.marhalah end as marhalah
    from public.session_slots s
    join public.halaqah h on h.organization_id = s.organization_id and coalesce(h.is_active, true)
      and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
      and (h.waktu is null or cardinality(h.waktu) = 0 or s.code = any (h.waktu))
    where s.organization_id = v_org and s.is_active
    order by s.sort_order, s.code, 3
  loop
    v_d := public.fn_ringkasan_harian_data(v_org, p_tanggal, r.slot, r.marhalah);
    select q.id, q.status, q.sent_at, q.created_at, q.last_error, coalesce((q.meta->>'berubah')::boolean, false) as berubah
    into v_q
    from public.notification_queue q
    where q.organization_id = v_org and q.jenis = 'ringkasan_harian'
      and q.meta->>'tanggal' = p_tanggal::text and q.meta->>'slot' = r.slot
      and coalesce(q.meta->>'marhalah', '*') = coalesce(r.marhalah, '*')
    order by q.created_at desc limit 1;
    v_hasil := v_hasil || jsonb_build_array(jsonb_build_object('slot', r.slot, 'marhalah', r.marhalah) || (v_d - 'sidik')
      || jsonb_build_object('kiriman', case when v_q.id is null then null else to_jsonb(v_q) end));
  end loop;
  return v_hasil;
end;
$$;

create or replace function public.rpc_kirim_ringkasan_harian(p_tanggal date, p_slot text, p_marhalah text default null, p_pesan text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_chat text;
  v_d jsonb;
  v_id uuid;
begin
  perform public.fn_wajib_bot(v_org);
  select nullif(btrim(coalesce(harian_chat_id, '')), '') into v_chat from public.telegram_settings where organization_id = v_org;
  if v_chat is null then raise exception 'Chat ID grup belum diisi.'; end if;
  v_d := public.fn_ringkasan_harian_data(v_org, p_tanggal, p_slot, nullif(p_marhalah, ''));
  insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
  values (v_org, null, v_chat, 'ringkasan_harian', left(btrim(coalesce(nullif(btrim(p_pesan), ''), v_d->>'pesan')), 4000),
    'harian:' || p_tanggal || ':' || p_slot || ':' || coalesce(nullif(p_marhalah, ''), '*') || ':manual:' || md5(clock_timestamp()::text),
    jsonb_build_object('tanggal', p_tanggal, 'slot', p_slot, 'marhalah', nullif(p_marhalah, ''), 'sidik', v_d->>'sidik', 'manual', true))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.rpc_uji_grup_telegram(p_chat text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_chat text;
  v_lembaga text;
  v_id uuid;
begin
  perform public.fn_wajib_bot(v_org);
  select coalesce(nullif(btrim(coalesce(p_chat, '')), ''), nullif(btrim(coalesce(harian_chat_id, '')), ''))
  into v_chat from public.telegram_settings where organization_id = v_org;
  if v_chat is null or v_chat !~ '^(-?[0-9]{5,20}|@[A-Za-z0-9_]{5,32})$' then
    raise exception 'Chat ID grup tidak valid.';
  end if;
  select name into v_lembaga from public.organizations where id = v_org;
  insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
  values (v_org, null, v_chat, 'uji', 'Pesan uji dari ' || coalesce(v_lembaga, 'lembaga')
    || E'.\nGrup ini akan menerima ringkasan kehadiran harian.', 'uji-grup:' || md5(clock_timestamp()::text),
    jsonb_build_object('grup', true))
  returning id into v_id;
  return v_id;
end;
$$;

-- Kehadiran mingguan: daftar santri aktif + rekap 7 hari + status kiriman minggu itu (tanpa isi pesan)
create or replace function public.rpc_mingguan_daftar(p_selesai date)
returns table (santri_id bigint, nama text, kelas text, halaqah_id bigint, halaqah text, tertaut boolean,
  hadir int, total int, rincian jsonb, kirim_status text, kirim_waktu timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  return query
  with rek as (
    select a.santri_id, a.status, count(*)::int as n, bool_or(coalesce(st.counts_as_present, false)) as h,
           min(coalesce(st.name, a.status)) as nm, min(coalesce(st.sort_order, 100)) as urut
    from public.attendance_records a
    left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
    where a.organization_id = v_org and a.attendance_date between p_selesai - 6 and p_selesai
    group by a.santri_id, a.status
  ), agg as (
    select rek.santri_id, coalesce(sum(n) filter (where h), 0)::int as hadir, sum(n)::int as total,
           jsonb_agg(jsonb_build_object('nama', nm, 'n', n, 'hadir', h) order by urut, nm) as rincian
    from rek group by rek.santri_id
  ), kirim as (
    select distinct on (q.santri_id) q.santri_id, q.status, coalesce(q.sent_at, q.created_at) as waktu
    from public.notification_queue q
    where q.organization_id = v_org and q.jenis = 'kehadiran_mingguan'
      and (q.meta->>'selesai' = p_selesai::text or q.dedup_key like 'mingguan:%:' || p_selesai::text)
    order by q.santri_id, q.created_at desc
  )
  select s.id, s.nama, s.kelas, hs.hid, h.nama,
         nullif(btrim(coalesce(s.telegram_chat_id, '')), '') is not null,
         coalesce(agg.hadir, 0), coalesce(agg.total, 0), coalesce(agg.rincian, '[]'::jsonb),
         kirim.status, kirim.waktu
  from public.santri s
  cross join lateral (select public.fn_halaqah_santri_pada(v_org, s.id, p_selesai) as hid) hs
  left join public.halaqah h on h.id = hs.hid
  left join agg on agg.santri_id = s.id
  left join kirim on kirim.santri_id = s.id
  where s.organization_id = v_org and coalesce(s.status, 'active') = 'active'
  order by s.nama;
end;
$$;

create or replace function public.rpc_pratinjau_mingguan(p_santri bigint, p_selesai date)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public.fn_pesan_mingguan(public.fn_org_admin_telegram(), p_santri, p_selesai);
end;
$$;

-- Kirim ke santri terpilih; p_ubahan = {"<santri_id>": "isi pesan yang diubah Admin"}
create or replace function public.rpc_kirim_mingguan_pilih(p_selesai date, p_santri bigint[], p_ubahan jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_id bigint;
  v_n int := 0;
  v_tag text := md5(clock_timestamp()::text);
begin
  perform public.fn_wajib_bot(v_org);
  if coalesce(cardinality(p_santri), 0) > 2000 then raise exception 'Terlalu banyak santri dalam satu kiriman.'; end if;
  foreach v_id in array coalesce(p_santri, '{}'::bigint[]) loop
    if public.fn_antrikan(v_org, v_id, 'kehadiran_mingguan',
         coalesce(nullif(btrim(coalesce(p_ubahan ->> v_id::text, '')), ''), public.fn_pesan_mingguan(v_org, v_id, p_selesai)),
         'mingguan:' || v_id || ':' || p_selesai || ':' || v_tag,
         jsonb_build_object('selesai', p_selesai, 'diubah', p_ubahan ? v_id::text)) then
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('antri', v_n, 'dipilih', coalesce(cardinality(p_santri), 0));
end;
$$;

-- Progres periode: santri dalam rekap periode, ringkasan isian, status form & kiriman
create or replace function public.rpc_periode_daftar(p_period uuid)
returns table (santri_id bigint, nama text, kelas text, halaqah_id bigint, halaqah text, tertaut boolean,
  ziyadah numeric, murojaah numeric, posisi text, kelancaran text, form_status text, kirim_status text, kirim_waktu timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  if not exists (select 1 from public.evaluation_periods where id = p_period and organization_id = v_org) then
    raise exception 'Periode tidak ditemukan.';
  end if;
  return query
  with kirim as (
    select distinct on (q.santri_id) q.santri_id, q.status, coalesce(q.sent_at, q.created_at) as waktu
    from public.notification_queue q
    where q.organization_id = v_org and q.jenis = 'progres_periode'
      and (q.meta->>'period_id' = p_period::text or q.dedup_key like 'periode:' || p_period::text || ':%')
    order by q.santri_id, q.created_at desc
  )
  select s.id, s.nama, s.kelas, pr.halaqah_id, h.nama,
         nullif(btrim(coalesce(s.telegram_chat_id, '')), '') is not null,
         pr.ziyadah_pages, pr.murojaah_pages,
         public.fn_teks_posisi(pr.posisi_maju_surah, pr.posisi_maju_ayah, pr.posisi_mundur_surah, pr.posisi_mundur_ayah),
         pr.kelancaran, coalesce(f.status, 'belum_diisi'), kirim.status, kirim.waktu
  from public.period_recaps pr
  join public.santri s on s.id = pr.santri_id
  left join public.halaqah h on h.id = pr.halaqah_id
  left join public.period_forms f on f.id = pr.form_id
  left join kirim on kirim.santri_id = s.id
  where pr.period_id = p_period and pr.organization_id = v_org
  order by s.nama;
end;
$$;

create or replace function public.rpc_pratinjau_periode(p_period uuid, p_santri bigint)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
begin
  if not exists (select 1 from public.evaluation_periods where id = p_period and organization_id = v_org) then
    raise exception 'Periode tidak ditemukan.';
  end if;
  return public.fn_pesan_periode(p_period, p_santri);
end;
$$;

create or replace function public.rpc_kirim_periode_pilih(p_period uuid, p_santri bigint[], p_ubahan jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_id bigint;
  v_n int := 0;
  v_tag text := md5(clock_timestamp()::text);
begin
  perform public.fn_wajib_bot(v_org);
  if not exists (select 1 from public.evaluation_periods where id = p_period and organization_id = v_org) then
    raise exception 'Periode tidak ditemukan.';
  end if;
  if coalesce(cardinality(p_santri), 0) > 2000 then raise exception 'Terlalu banyak santri dalam satu kiriman.'; end if;
  foreach v_id in array coalesce(p_santri, '{}'::bigint[]) loop
    if public.fn_antrikan(v_org, v_id, 'progres_periode',
         coalesce(nullif(btrim(coalesce(p_ubahan ->> v_id::text, '')), ''), public.fn_pesan_periode(p_period, v_id)),
         'periode:' || p_period || ':' || v_id || ':' || v_tag,
         jsonb_build_object('period_id', p_period, 'diubah', p_ubahan ? v_id::text)) then
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('antri', v_n, 'dipilih', coalesce(cardinality(p_santri), 0));
end;
$$;

-- Pesan bebas ke wali terpilih. Variabel: {nama_santri} {kelas} {halaqah} {lembaga}
create or replace function public.rpc_kirim_pesan_bebas(p_santri bigint[], p_pesan text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_lembaga text;
  r record;
  v_n int := 0;
  v_tag text := md5(clock_timestamp()::text);
begin
  perform public.fn_wajib_bot(v_org);
  if length(btrim(coalesce(p_pesan, ''))) < 2 then raise exception 'Isi pesan masih kosong.'; end if;
  if length(p_pesan) > 3500 then raise exception 'Pesan terlalu panjang (maksimal 3.500 karakter).'; end if;
  if coalesce(cardinality(p_santri), 0) > 2000 then raise exception 'Terlalu banyak santri dalam satu kiriman.'; end if;
  select name into v_lembaga from public.organizations where id = v_org;
  for r in
    select s.id, s.nama, s.kelas,
           (select h.nama from public.halaqah h where h.id = public.fn_halaqah_santri_pada(v_org, s.id, current_date)) as halaqah
    from public.santri s where s.organization_id = v_org and s.id = any (p_santri)
  loop
    if public.fn_antrikan(v_org, r.id, 'pesan_bebas',
         public.fn_render_template(p_pesan, jsonb_build_object('nama_santri', r.nama, 'kelas', coalesce(r.kelas, '-'),
           'halaqah', coalesce(r.halaqah, '-'), 'lembaga', coalesce(v_lembaga, ''))),
         'bebas:' || r.id || ':' || v_tag, jsonb_build_object('ringkas', left(btrim(p_pesan), 80))) then
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('antri', v_n, 'dipilih', coalesce(cardinality(p_santri), 0));
end;
$$;

-- Ulangi pesan gagal/dibatalkan: SALINAN baru masuk antrian, supaya Database Webhook (INSERT) memicu kirim.
create or replace function public.rpc_antrian_ulangi(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_q public.notification_queue%rowtype;
begin
  select * into v_q from public.notification_queue where id = p_id;
  if v_q.id is null or auth.uid() is null or not public.is_admin_of_org(v_q.organization_id) then
    raise exception 'Akses ditolak: hanya Admin lembaga.' using errcode = '42501';
  end if;
  if v_q.status not in ('gagal', 'batal') then return; end if;
  insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
  values (v_q.organization_id, v_q.santri_id, v_q.chat_id, v_q.jenis, v_q.pesan,
    left(v_q.dedup_key, 200) || ':ulang:' || md5(clock_timestamp()::text), v_q.meta || jsonb_build_object('ulang_dari', v_q.id));
  update public.notification_queue set status = 'batal', last_error = coalesce(last_error, '') || ' (diulang)'
  where id = p_id and status = 'gagal';
end;
$$;


-- Batalkan banyak pesan yang masih menunggu sekaligus (tab Riwayat)
create or replace function public.rpc_antrian_batal_banyak(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_n int;
begin
  if coalesce(cardinality(p_ids), 0) > 5000 then raise exception 'Terlalu banyak pesan dalam satu permintaan.'; end if;
  update public.notification_queue set status = 'batal', locked_until = null
  where organization_id = v_org and id = any (p_ids) and status in ('antri', 'proses');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Hapus permanen riwayat pesan yang sudah selesai (terkirim / gagal / dibatalkan) untuk menghemat penyimpanan.
-- Pesan yang masih menunggu tidak ikut terhapus (batalkan dulu).
create or replace function public.rpc_antrian_hapus_banyak(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_n int;
begin
  if coalesce(cardinality(p_ids), 0) > 5000 then raise exception 'Terlalu banyak pesan dalam satu permintaan.'; end if;
  delete from public.notification_queue
  where organization_id = v_org and id = any (p_ids) and status in ('terkirim', 'gagal', 'batal');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.rpc_antrian_batal_banyak(uuid[]) from public, anon;
revoke all on function public.rpc_antrian_hapus_banyak(uuid[]) from public, anon;
grant execute on function public.rpc_antrian_batal_banyak(uuid[]) to authenticated;
grant execute on function public.rpc_antrian_hapus_banyak(uuid[]) to authenticated;

revoke all on function public.rpc_ringkasan_harian(date) from public, anon;
revoke all on function public.rpc_kirim_ringkasan_harian(date, text, text, text) from public, anon;
revoke all on function public.rpc_uji_grup_telegram(text) from public, anon;
revoke all on function public.rpc_mingguan_daftar(date) from public, anon;
revoke all on function public.rpc_pratinjau_mingguan(bigint, date) from public, anon;
revoke all on function public.rpc_kirim_mingguan_pilih(date, bigint[], jsonb) from public, anon;
revoke all on function public.rpc_periode_daftar(uuid) from public, anon;
revoke all on function public.rpc_pratinjau_periode(uuid, bigint) from public, anon;
revoke all on function public.rpc_kirim_periode_pilih(uuid, bigint[], jsonb) from public, anon;
revoke all on function public.rpc_kirim_pesan_bebas(bigint[], text) from public, anon;
grant execute on function public.rpc_ringkasan_harian(date) to authenticated;
grant execute on function public.rpc_kirim_ringkasan_harian(date, text, text, text) to authenticated;
grant execute on function public.rpc_uji_grup_telegram(text) to authenticated;
grant execute on function public.rpc_mingguan_daftar(date) to authenticated;
grant execute on function public.rpc_pratinjau_mingguan(bigint, date) to authenticated;
grant execute on function public.rpc_kirim_mingguan_pilih(date, bigint[], jsonb) to authenticated;
grant execute on function public.rpc_periode_daftar(uuid) to authenticated;
grant execute on function public.rpc_pratinjau_periode(uuid, bigint) to authenticated;
grant execute on function public.rpc_kirim_periode_pilih(uuid, bigint[], jsonb) to authenticated;
grant execute on function public.rpc_kirim_pesan_bebas(bigint[], text) to authenticated;

commit;

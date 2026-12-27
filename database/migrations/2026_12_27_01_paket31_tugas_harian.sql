-- =====================================================================
-- 2026_12_27_01_paket31_tugas_harian.sql  (Paket 31 · keandalan & tugas otomatis harian)
--
--  A. Rekap berantai: hitung ulang periode SETELAH setoran berurutan dari yang terlama
--     (sebelumnya tanpa urutan, sehingga total juz periode berikutnya bisa memakai posisi lama).
--     fn_hitung_ulang_rekap_harian(org) menghitung ulang semua rekap harian sekali (langkah 2 panduan).
--  B. Setoran anti-ganda: kunci per (lembaga, kunci idempotensi) di rpc_submit_recitation_entry
--     + indeks unik sebagai pengaman terakhir.
--  C. Kode Telegram santri sekali pakai: setelah dipakai menautkan, kode diganti; chat wali lama
--     diberi tahu bila tautannya digantikan chat lain.
--  D. Tugas otomatis harian (pg_cron, 06.00 WIB = 23.00 UTC):
--       - kehadiran mingguan otomatis (telegram_settings.mingguan_otomatis, bawaan mati);
--       - rekap pagi wali kelas (mode 'pagi', menggantikan mode 'harian');
--       - sapu antrian Telegram yang tertunda (pg_net → Edge Function kirim-telegram);
--       - bersih log lama; hasil dicatat di tugas_harian_log ("Terakhir berjalan").
--     Jadwal hanya dipasang bila ekstensi pg_cron aktif (jalankan ulang file ini setelah mengaktifkannya).
--
-- Aman dijalankan ulang. Rollback D: select cron.unschedule('lq-tugas-harian');
-- =====================================================================
begin;

-- A ---------------------------------------------------------------------
create or replace function public.fn_rekap_ikut_setoran()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid; v_santri bigint; v_date date; v_id uuid;
begin
  if public.fn_is_legacy_migration() then return null; end if;
  for v_org, v_santri, v_date in
    select new.organization_id, new.santri_id, new.recitation_date where tg_op <> 'DELETE'
    union
    select old.organization_id, old.santri_id, old.recitation_date where tg_op <> 'INSERT'
  loop
    -- Paket 31: berurutan dari periode terlama, karena posisi hafalan periode berikutnya
    -- dibaca dari rekap periode sebelumnya yang tersimpan.
    for v_id in
      select pr.id from public.period_recaps pr join public.evaluation_periods p on p.id = pr.period_id
      where pr.organization_id = v_org and pr.santri_id = v_santri and pr.sumber = 'harian' and p.end_date >= v_date
      order by p.end_date, p.start_date, pr.id
    loop
      perform public.fn_terapkan_hitung(v_id);
    end loop;
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_rekap_ikut_setoran() from public, anon, authenticated;

-- Hitung ulang semua rekap harian satu lembaga (atau semua bila null), berurutan per santri.
-- Rekap di tahun ajaran yang sudah ditutup dilewati (dikunci). Mengembalikan jumlah rekap.
create or replace function public.fn_hitung_ulang_rekap_harian(p_org uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_ok int := 0;
  v_lewat int := 0;
begin
  for r in
    select pr.id from public.period_recaps pr join public.evaluation_periods p on p.id = pr.period_id
    where pr.sumber = 'harian' and (p_org is null or pr.organization_id = p_org)
    order by pr.organization_id, pr.santri_id, p.end_date, p.start_date, pr.id
  loop
    begin
      perform public.fn_terapkan_hitung(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_lewat := v_lewat + 1;
    end;
  end loop;
  return jsonb_build_object('dihitung', v_ok, 'dilewati', v_lewat);
end;
$$;
revoke all on function public.fn_hitung_ulang_rekap_harian(uuid) from public, anon, authenticated;

-- B ---------------------------------------------------------------------
drop index if exists public.idx_recitation_entries_idempotency;
create unique index if not exists uq_recitation_entries_idempotency
  on public.recitation_entries (organization_id, idempotency_key) where idempotency_key is not null;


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
     -- Paket 31: kunci per (lembaga, kunci) agar dua kiriman bersamaan tidak sama-sama lolos cek
     perform pg_advisory_xact_lock(hashtextextended(v_org::text || ':' || p_idempotency_key, 31));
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
revoke all on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text) to authenticated, service_role;

-- C ---------------------------------------------------------------------
create or replace function public.fn_tautkan_telegram_santri(p_org uuid, p_chat text, p_kode text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kode text := upper(regexp_replace(coalesce(p_kode, ''), '[^A-Za-z0-9]', '', 'g'));
  v_chat text := btrim(coalesce(p_chat, ''));
  v_salah int;
  v_s public.santri%rowtype;
  v_sudah boolean;
  v_lama text;
  v_hnama text;
  v_lembaga text;
begin
  if v_chat !~ '^-?[0-9]{1,20}$' then
    return jsonb_build_object('ok', false, 'alasan', 'chat_tidak_valid');
  end if;
  select count(*) into v_salah from public.telegram_link_attempts
  where organization_id = p_org and chat_id = v_chat and not berhasil and created_at > now() - interval '1 hour';
  if v_salah >= 5 then
    return jsonb_build_object('ok', false, 'alasan', 'terlalu_banyak');
  end if;
  if v_kode !~ '^[A-Z0-9]{8}$' then
    insert into public.telegram_link_attempts (organization_id, chat_id, kode, berhasil) values (p_org, v_chat, left(v_kode, 16), false);
    return jsonb_build_object('ok', false, 'alasan', 'kode_salah', 'sisa', greatest(0, 4 - v_salah));
  end if;
  select * into v_s from public.santri where organization_id = p_org and kode_telegram = v_kode;
  if v_s.id is null then
    -- kode lama yang sudah dipakai chat ini sendiri (wali mengirim ulang kode yang sama) → tetap "sudah tertaut"
    select s.* into v_s from public.audit_logs l
    join public.santri s on s.organization_id = p_org and s.id::text = l.resource_id and s.telegram_chat_id = v_chat
    where l.organization_id = p_org and l.action = 'TELEGRAM_LINKED'
      and l.after_state->>'kode_lama' = v_kode and l.after_state->>'chat_id' = v_chat
    order by l.created_at desc limit 1;
  end if;
  if v_s.id is null then
    insert into public.telegram_link_attempts (organization_id, chat_id, kode, berhasil) values (p_org, v_chat, v_kode, false);
    return jsonb_build_object('ok', false, 'alasan', 'kode_salah', 'sisa', greatest(0, 4 - v_salah));
  end if;
  select name into v_lembaga from public.organizations where id = p_org;
  v_sudah := v_s.telegram_chat_id is not distinct from v_chat;
  v_lama := nullif(btrim(coalesce(v_s.telegram_chat_id, '')), '');
  if not v_sudah then
    -- Paket 31: kode sekali pakai. Setelah menautkan, kode diganti agar kode yang sama
    -- (mis. di lembar cetak atau foto) tidak bisa dipakai orang lain mengambil alih laporan.
    perform set_config('app.kode_telegram_rpc', 'on', true);  -- izinkan trg_kode_telegram mengganti kode
    update public.santri set telegram_chat_id = v_chat, kode_telegram = public.fn_kode_telegram_baru() where id = v_s.id;
    perform set_config('app.kode_telegram_rpc', '', true);
    insert into public.audit_logs (organization_id, actor_role, action, resource_type, resource_id, entity_type, entity_id, reason, after_state)
    values (p_org, 'system', 'TELEGRAM_LINKED', 'santri', v_s.id::text, 'santri', v_s.id::text,
      'Wali menautkan Telegram dengan kode santri',
      jsonb_build_object('chat_id', v_chat, 'chat_lama', v_s.telegram_chat_id, 'kode_lama', v_kode));
    if v_lama is not null and v_lama <> v_chat then
      insert into public.notification_queue (organization_id, santri_id, chat_id, jenis, pesan, dedup_key, meta)
      values (p_org, v_s.id, v_lama, 'pesan_bebas',
        'Assalamu''alaikum. Laporan Telegram untuk ananda ' || v_s.nama || ' kini dikirim ke akun Telegram lain. '
          || 'Bila ini bukan atas sepengetahuan Bapak/Ibu, mohon segera hubungi Admin ' || coalesce(v_lembaga, 'lembaga') || '.',
        'ganti_chat:' || v_s.id || ':' || md5(clock_timestamp()::text),
        jsonb_build_object('alasan', 'tautan_diganti'))
      on conflict do nothing;
    end if;
  end if;
  insert into public.telegram_link_attempts (organization_id, chat_id, kode, berhasil) values (p_org, v_chat, v_kode, true);
  select h.nama into v_hnama from public.halaqah h where h.id = public.fn_halaqah_santri_pada(p_org, v_s.id, public.fn_hari_ini_lembaga(p_org));
  return jsonb_build_object('ok', true, 'sudah', v_sudah, 'santri_id', v_s.id, 'nama', v_s.nama,
    'halaqah', v_hnama, 'lembaga', v_lembaga, 'anak', public.fn_telegram_anak(p_org, v_chat));
end;
$$;
revoke all on function public.fn_tautkan_telegram_santri(uuid, text, text) from public, anon, authenticated;

-- D ---------------------------------------------------------------------
alter table public.telegram_settings add column if not exists mingguan_otomatis boolean not null default false;
comment on column public.telegram_settings.mingguan_otomatis is
  'Paket 31: kirim kehadiran mingguan otomatis oleh tugas harian 06.00 pada hari sesudah mingguan_hari (akhir minggu).';
grant update (mingguan_otomatis) on public.telegram_settings to authenticated;

alter table public.telegram_settings drop constraint if exists telegram_settings_wk_mode;
update public.telegram_settings set wk_harian_mode = 'pagi' where wk_harian_mode = 'harian';
alter table public.telegram_settings add constraint telegram_settings_wk_mode check (wk_harian_mode in ('sesi', 'pagi'));

drop function if exists public.fn_wk_harian_data(uuid, date, text[], text, text);
drop function if exists public.fn_wk_antrikan_harian(uuid, date, text[], text, text, text, boolean);
create or replace function public.fn_wk_harian_data(p_org uuid, p_tgl date, p_slots text[], p_marhalah text, p_kelas text,
  p_tandai boolean default false)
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
  v_sisa record;
  v_kurang int := 0;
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
    -- Paket 31 · rekap pagi: sesi yang belum (lengkap) diabsen tetap ditandai
    if p_tandai then
      select * into v_sisa from public.fn_wk_kelas_sisa(p_org, p_tgl, v_slot, p_marhalah, p_kelas);
      if v_total = 0 then
        if coalesce(v_sisa.target, 0) > 0 then
          select name into v_nama_slot from public.session_slots where organization_id = p_org and code = v_slot;
          v_pesan := v_pesan || E'\n\n' || 'Sesi ' || coalesce(v_nama_slot, v_slot) || E'\n' || '⚠ Belum diabsen.';
          v_kurang := v_kurang + 1;
        end if;
        continue;
      end if;
    end if;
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
    -- (bersarang: rekaman v_sisa hanya terisi saat p_tandai)
    if p_tandai then
      if coalesce(v_sisa.sisa, 0) > 0 then
        v_bagian := v_bagian || E'\n' || '⚠ Belum diabsen: ' || v_sisa.sisa || ' santri';
        v_kurang := v_kurang + 1;
      end if;
    end if;
    v_pesan := v_pesan || v_bagian;
    v_semua_absen := v_semua_absen + coalesce(v_n_absen, 0) + case when v_telat is not null then 1 else 0 end;
  end loop;

  v_pesan := left(v_pesan || E'\n\n— ' || coalesce(v_lembaga, ''), 4000);
  return jsonb_build_object('pesan', v_pesan, 'sidik', md5(v_pesan), 'total', v_semua_total,
    'ada_catatan', v_semua_absen > 0 or v_kurang > 0, 'kurang', v_kurang);
end;
$$;
revoke all on function public.fn_wk_harian_data(uuid, date, text[], text, text, boolean) from public, anon, authenticated;

create or replace function public.fn_wk_antrikan_harian(p_org uuid, p_tgl date, p_slots text[], p_marhalah text, p_kelas text,
  p_kunci text, p_paksa boolean default false, p_tandai boolean default false)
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
  v_d := public.fn_wk_harian_data(p_org, p_tgl, p_slots, p_marhalah, p_kelas, p_tandai);
  if (v_d->>'total')::int = 0 and coalesce((v_d->>'kurang')::int, 0) = 0 then return 0; end if;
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
        jsonb_build_object('tanggal', p_tgl, 'slot', case when p_kunci not like '%:hari:%' and p_kunci not like '%:pagi:%' then p_slots[1] end,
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
revoke all on function public.fn_wk_antrikan_harian(uuid, date, text[], text, text, text, boolean, boolean) from public, anon, authenticated;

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
  -- Paket 31: mode 'pagi' dikirim oleh tugas harian (fn_tugas_harian), bukan saat absensi disimpan
  if v_set.wk_harian_mode <> 'sesi' then return; end if;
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

-- Rekap pagi wali kelas: satu pesan per kelas untuk hari p_tgl (kemarin), semua sesi terjadwal
create or replace function public.fn_wk_rekap_pagi(p_org uuid, p_tgl date)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_slots text[];
  v_n int := 0;
begin
  for r in
    select distinct w.marhalah, w.kelas
    from public.wali_kelas w
    where w.organization_id = p_org and nullif(btrim(coalesce(w.telegram_chat_id, '')), '') is not null
      and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false))
  loop
    select array_agg(ss.code order by ss.sort_order, ss.code) into v_slots
    from public.session_slots ss
    where ss.organization_id = p_org and ss.is_active
      -- hanya sesi yang hari itu berjalan di lembaga (ada absensi di halaqah mana pun), supaya
      -- sesi yang memang tidak diadakan (mis. libur sore) tidak ditandai "belum diabsen"
      and exists (select 1 from public.attendance_records a
                  where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = ss.code)
      and ((public.fn_wk_kelas_sisa(p_org, p_tgl, ss.code, r.marhalah, r.kelas)).target > 0
           or exists (select 1 from public.attendance_records a join public.santri s on s.id = a.santri_id
                      where a.organization_id = p_org and a.attendance_date = p_tgl and a.session_slot = ss.code
                        and s.marhalah = r.marhalah and s.kelas = r.kelas));
    -- hari tanpa absensi sama sekali (libur) → tidak ada sesi → tidak dikirim
    continue when v_slots is null;
    v_n := v_n + public.fn_wk_antrikan_harian(p_org, p_tgl, v_slots, r.marhalah, r.kelas,
      'wk:' || p_tgl || ':pagi:' || r.marhalah || ':' || r.kelas, false, true);
  end loop;
  return v_n;
end;
$$;
revoke all on function public.fn_wk_rekap_pagi(uuid, date) from public, anon, authenticated;

-- Catatan setiap kali tugas harian berjalan
create table if not exists public.tugas_harian_log (
  id bigserial primary key,
  mulai timestamptz not null default now(),
  selesai timestamptz,
  hasil jsonb not null default '{}'::jsonb,
  galat text
);
alter table public.tugas_harian_log enable row level security;
revoke all on public.tugas_harian_log from anon, authenticated;
create index if not exists idx_tugas_harian_log_mulai on public.tugas_harian_log (mulai desc);

-- Minta Edge Function memproses antrian satu lembaga (pg_net + rahasia di Vault). Tanpa pg_net,
-- URL, atau rahasia: dilewati (false). Tidak pernah menggagalkan tugas harian.
create or replace function public.fn_picu_kirim_telegram(p_org uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_rahasia text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return false; end if;
  begin
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_url using 'lq_url_kirim_telegram';
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_rahasia using 'lq_rahasia_webhook';
  exception when others then
    return false;
  end;
  if coalesce(v_url, '') = '' or coalesce(v_rahasia, '') = '' then return false; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using v_url,
          jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_rahasia),
          jsonb_build_object('type', 'INSERT', 'table', 'notification_queue',
            'record', jsonb_build_object('organization_id', p_org, 'status', 'antri'));
  return true;
exception when others then
  raise warning 'Picu kirim Telegram gagal: %', sqlerrm;
  return false;
end;
$$;
revoke all on function public.fn_picu_kirim_telegram(uuid) from public, anon, authenticated;

-- Tugas harian (06.00 WIB). Setiap bagian berdiri sendiri: kegagalan satu lembaga tidak menghentikan yang lain.
create or replace function public.fn_tugas_harian(p_sekarang timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_log bigint;
  r record;
  v_lokal date;
  v_lembaga jsonb := '{}'::jsonb;
  v_m int;
  v_w int;
  v_sapu int := 0;
  v_bersih jsonb := '{}'::jsonb;
  v_n int;
  v_galat text;
begin
  insert into public.tugas_harian_log (mulai) values (p_sekarang) returning id into v_log;

  for r in
    select t.*, coalesce(nullif(o.timezone, ''), 'Asia/Jakarta') as tz
    from public.telegram_settings t
    join public.organizations o on o.id = t.organization_id
    where coalesce(lower(o.status), 'active') in ('active', 'trial')
  loop
    begin
      continue when not public.fn_telegram_siap(r.organization_id);
      begin
        v_lokal := (p_sekarang at time zone r.tz)::date;
      exception when others then
        v_lokal := (p_sekarang at time zone 'Asia/Jakarta')::date;
      end;
      v_m := 0; v_w := 0;
      -- Kehadiran mingguan: dikirim sehari sesudah akhir minggu (mingguan_hari), untuk 7 hari s.d. kemarin
      if r.mingguan_aktif and r.mingguan_otomatis
         and extract(dow from v_lokal)::int = (r.mingguan_hari + 1) % 7
         and (r.mingguan_terakhir is null or r.mingguan_terakhir < v_lokal) then
        v_m := public.fn_antrikan_kehadiran_mingguan(r.organization_id, v_lokal - 1);
        update public.telegram_settings set mingguan_terakhir = v_lokal where organization_id = r.organization_id;
      end if;
      -- Rekap pagi wali kelas untuk kemarin
      if r.wk_harian_aktif and r.wk_harian_mode = 'pagi' then
        v_w := public.fn_wk_rekap_pagi(r.organization_id, v_lokal - 1);
      end if;
      if v_m + v_w > 0 then
        v_lembaga := v_lembaga || jsonb_build_object(r.organization_id::text, jsonb_build_object('mingguan', v_m, 'wali_kelas', v_w));
      end if;
    exception when others then
      v_lembaga := v_lembaga || jsonb_build_object(r.organization_id::text, jsonb_build_object('galat', sqlerrm));
    end;
  end loop;

  -- Sapu antrian: lembaga dengan pesan siap kirim yang belum terproses (jadwal ulang, atau macet di 'proses')
  for r in
    select distinct q.organization_id from public.notification_queue q
    where (q.status = 'antri' and coalesce(q.next_attempt_at, q.created_at) <= p_sekarang)
       or (q.status = 'proses' and coalesce(q.locked_until, q.created_at) < p_sekarang)
  loop
    if public.fn_picu_kirim_telegram(r.organization_id) then v_sapu := v_sapu + 1; end if;
  end loop;

  -- Bersih log lama
  begin
    delete from public.notification_queue
    where (status in ('terkirim', 'batal') and created_at < p_sekarang - interval '90 days')
       or (status = 'gagal' and created_at < p_sekarang - interval '180 days');
    get diagnostics v_n = row_count; v_bersih := v_bersih || jsonb_build_object('antrian', v_n);
    delete from public.telegram_link_attempts where created_at < p_sekarang - interval '30 days';
    get diagnostics v_n = row_count; v_bersih := v_bersih || jsonb_build_object('penautan', v_n);
    if to_regclass('public.client_errors') is not null then
      execute 'delete from public.client_errors where terakhir_pada < $1' using p_sekarang - interval '90 days';
      get diagnostics v_n = row_count; v_bersih := v_bersih || jsonb_build_object('galat_aplikasi', v_n);
    end if;
    delete from public.tugas_harian_log where mulai < p_sekarang - interval '90 days';
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
      execute 'delete from cron.job_run_details where end_time < $1' using p_sekarang - interval '14 days';
      get diagnostics v_n = row_count; v_bersih := v_bersih || jsonb_build_object('riwayat_cron', v_n);
    end if;
  exception when others then
    v_galat := 'Bersih log: ' || sqlerrm;
  end;

  update public.tugas_harian_log
  set selesai = clock_timestamp(), galat = v_galat,
      hasil = jsonb_build_object('lembaga', v_lembaga, 'sapu', v_sapu, 'bersih', v_bersih)
  where id = v_log;
  return jsonb_build_object('lembaga', v_lembaga, 'sapu', v_sapu, 'bersih', v_bersih, 'galat', v_galat);
end;
$$;
revoke all on function public.fn_tugas_harian(timestamptz) from public, anon, authenticated;
grant execute on function public.fn_tugas_harian(timestamptz) to service_role;

-- Jadwal lama (cron Netlify) tidak dipakai lagi: dialihkan supaya tidak mengirim ganda
create or replace function public.rpc_proses_jadwal_telegram(p_sekarang timestamptz default now())
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object('diproses', '[]'::jsonb, 'catatan', 'Dipindah ke fn_tugas_harian (pg_cron 06.00).');
$$;
revoke all on function public.rpc_proses_jadwal_telegram(timestamptz) from public, anon, authenticated;
grant execute on function public.rpc_proses_jadwal_telegram(timestamptz) to service_role;

-- Status untuk Pengaturan Telegram (Admin lembaga) & Konsol Platform (superadmin)
create or replace function public.rpc_tugas_harian_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_super boolean := coalesce(public.is_super_admin(), false);
  v_log public.tugas_harian_log%rowtype;
  v_jadwal boolean := false;
begin
  if auth.uid() is null or not (v_super or coalesce(public.is_admin_of_org(v_org), false)) then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  select * into v_log from public.tugas_harian_log order by mulai desc limit 1;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      execute 'select exists (select 1 from cron.job where jobname = $1 and active)' into v_jadwal using 'lq-tugas-harian';
    exception when others then v_jadwal := false;
    end;
  end if;
  return jsonb_build_object(
    'terjadwal', v_jadwal,
    'terakhir', v_log.mulai,
    'selesai', v_log.selesai,
    'galat', v_log.galat,
    'lembaga', case when v_org is not null then v_log.hasil->'lembaga'->(v_org::text) end,
    'sapu', v_log.hasil->'sapu',
    'pg_net', exists (select 1 from pg_extension where extname = 'pg_net'));
end;
$$;
revoke all on function public.rpc_tugas_harian_status() from public, anon;
grant execute on function public.rpc_tugas_harian_status() to authenticated;

-- Pasang jadwal bila pg_cron aktif: 23.00 UTC = 06.00 WIB
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $j$select cron.schedule('lq-tugas-harian', '0 23 * * *', 'select public.fn_tugas_harian()')$j$;
  else
    raise notice 'pg_cron belum aktif: jadwal belum dipasang. Aktifkan pg_cron lalu jalankan ulang file ini.';
  end if;
end $$;

select public.catat_migrasi('2026_12_27_01_paket31_tugas_harian.sql');

notify pgrst, 'reload schema';
commit;

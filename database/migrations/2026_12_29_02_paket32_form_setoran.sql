-- =====================================================================
-- 2026_12_29_02_paket32_form_setoran.sql  (Paket 32, lanjutan)
--
--  A. Sisi hafalan (depan/belakang) dipilih musammi' di form dan dikirim ke server (p_sisi),
--     dipakai apa adanya. Tebakan server (fn_sisi_dari_posisi) tinggal untuk data lama/impor.
--  B. Ziyadah "mengulang" (p_mengulang): ayat Sampai dipilih sebelum Mulai. Disimpan sesuai urutan
--     baca, tidak menambah hafalan, tidak menggeser posisi, tidak dihitung murojaah.
--     Kolom baru recitation_entries.mengulang. Rasib (is_repeat dari predikat) tidak berubah.
--  C. Jenis setoran tanpa rentang Al-Qur'an (recitation_kinds.tanpa_rentang), mis. Iqro':
--     tanpa surat/ayat, khoto & predikat; catatan wajib; tidak menambah hafalan/murojaah.
--
-- Aman dijalankan ulang. Rollback: jalankan ulang rpc_submit_recitation_entry dari 2026_12_27_01,
-- fn_isi_sisi_recitation & fn_hitung_rekap_santri dari 2026_12_06_01, lalu hapus kolom baru.
-- =====================================================================
begin;

-- Kolom ---------------------------------------------------------------
alter table public.recitation_entries add column if not exists mengulang boolean not null default false;
comment on column public.recitation_entries.mengulang is 'Paket 32: ziyadah mengulang hafalan lama (Sampai sebelum Mulai); tidak menambah hafalan.';
alter table public.recitation_kinds add column if not exists tanpa_rentang boolean not null default false;
comment on column public.recitation_kinds.tanpa_rentang is 'Paket 32: setoran tanpa surat/ayat (mis. Iqro''); cukup catatan.';
alter table public.recitation_kinds drop constraint if exists recitation_kinds_tanpa_rentang_check;
alter table public.recitation_kinds add constraint recitation_kinds_tanpa_rentang_check
  check (not tanpa_rentang or (not adds_memorization and not counts_as_murojaah));

-- A + B: RPC simpan setoran -------------------------------------------
drop function if exists public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text);
create or replace function public.rpc_submit_recitation_entry(p_santri_id bigint, p_halaqah_id bigint, p_recitation_date date, p_session_slot text, p_kind text, p_surah_start_no integer, p_ayah_start integer, p_surah_end_no integer, p_ayah_end integer, p_calculated_pages numeric DEFAULT NULL::numeric, p_minor_mistakes integer DEFAULT 0, p_major_mistakes integer DEFAULT 0, p_predicate text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text, p_existing_entry_id uuid DEFAULT NULL::uuid, p_session_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_predikat_manual text DEFAULT NULL::text, p_sisi text DEFAULT NULL::text, p_mengulang boolean DEFAULT false)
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
   v_tanpa boolean := false;
   v_tambah boolean := false;
   v_ulang boolean := false;
   v_sisi text;
   v_catatan text := nullif(btrim(coalesce(p_notes, '')), '');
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

   select coalesce(k.tanpa_rentang, false), coalesce(k.adds_memorization, false) into v_tanpa, v_tambah
   from public.recitation_kinds k where k.organization_id = v_org and k.code = v_kind;

   if v_tanpa then
     -- Paket 32: jenis setoran tanpa rentang Al-Qur'an (mis. Iqro'): cukup catatan; tanpa khoto & predikat
     if v_catatan is null then
       raise exception 'Isi catatan setoran.' using errcode = '22023';
     end if;
     v_pages := 0; v_pp := null; v_pr := false; v_sistem := null; v_manual := false;
   else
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

     -- Paket 32: ziyadah "mengulang" (ayat Sampai sebelum Mulai): rentang dikirim sesuai urutan baca,
     -- tidak menambah hafalan & tidak menggeser posisi. Sisi dipilih musammi' di form.
     v_ulang := v_tambah and coalesce(p_mengulang, false);
     v_sisi := case when v_tambah and not v_ulang and p_sisi in ('depan', 'belakang') then p_sisi end;
     if v_sisi = 'depan' and v_s1 > v_s2 then
       raise exception 'Hafalan depan dicatat dari surat awal ke surat sesudahnya.' using errcode = '22023';
     end if;
   end if;
   perform set_config('app.sisi_pilihan', coalesce(v_sisi, ''), true);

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
         'predicate', v_existing.predicate, 'is_repeat', v_existing.is_repeat, 'mengulang', v_existing.mengulang,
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
         surah_start_no = v_s1, ayah_start = v_a1, surah_end_no = v_s2, ayah_end = v_a2, mengulang = v_ulang,
         calculated_pages = v_pages,
         minor_mistakes = coalesce(p_minor_mistakes, 0),
         major_mistakes = coalesce(p_major_mistakes, 0),
         predicate = v_pp,
         is_repeat = v_pr,
         predikat_sistem = v_sistem,
         predikat_manual = v_manual,
         notes = v_catatan,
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
       surah_start_no, ayah_start, surah_end_no, ayah_end, mengulang,
       calculated_pages, minor_mistakes, major_mistakes, predicate, is_repeat, predikat_sistem, predikat_manual, notes,
       status, revision_no, idempotency_key, created_by
     ) values (
       v_org, v_year, v_session, p_halaqah_id, p_santri_id,
       p_recitation_date, p_session_slot, v_kind,
       v_s1, v_a1, v_s2, v_a2, v_ulang,
       v_pages, coalesce(p_minor_mistakes, 0), coalesce(p_major_mistakes, 0), v_pp, v_pr, v_sistem, v_manual, v_catatan,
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
     'predikat_sistem', v_sistem, 'predikat_manual', v_manual, 'mengulang', v_ulang
   );
 end;
 $function$;
revoke all on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text, text, boolean) to authenticated, service_role;

-- A + B: pengisi sisi ---------------------------------------------------
create or replace function public.fn_isi_sisi_recitation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_add boolean; v_p jsonb; v_pilih text := nullif(current_setting('app.sisi_pilihan', true), '');
begin
  if new.status = 'voided' then return new; end if;
  select coalesce(k.adds_memorization, false) into v_add
  from public.recitation_kinds k where k.organization_id = new.organization_id and k.code = new.kind;
  if not coalesce(v_add, false) or coalesce(new.is_repeat, false) or coalesce(new.mengulang, false)
     or new.surah_start_no is null or new.surah_end_no is null then
    new.sisi := null;
    return new;
  end if;
  if v_pilih in ('depan', 'belakang') then
    -- Paket 32: sisi dipilih musammi' di form
    new.sisi := v_pilih;
  else
    v_p := public.fn_posisi_hafalan(new.organization_id, new.santri_id, new.recitation_date, new.id);
    new.sisi := public.fn_sisi_dari_posisi(new.surah_start_no, new.ayah_start, new.surah_end_no, new.ayah_end,
      (v_p->>'maju_surah')::int, (v_p->>'maju_ayah')::int, (v_p->>'mundur_surah')::int, (v_p->>'mundur_ayah')::int);
  end if;
  if new.sisi = 'belakang' and new.surah_start_no < new.surah_end_no and auth.uid() is not null then
    raise exception 'Hafalan dari belakang lintas surat dicatat sesuai urutan baca: dari surat yang lebih akhir ke surat sebelumnya (mis. An-Nas 1 sampai Al-Kafirun 3).'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_recitation_sisi on public.recitation_entries;
create trigger trg_recitation_sisi
  before insert or update of kind, surah_start_no, ayah_start, surah_end_no, ayah_end, recitation_date, status, is_repeat, mengulang
  on public.recitation_entries
  for each row execute function public.fn_isi_sisi_recitation();

-- B: posisi hafalan tidak digeser setoran mengulang (sisi null; dijaga juga di sini)
create or replace function public.fn_posisi_hafalan(p_org uuid, p_santri bigint, p_sampai date, p_kecuali uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_prev record; v_row record; v_pos int[];
  v_ms int; v_ma int; v_us int; v_ua int;
begin
  select pr.posisi_maju_surah, pr.posisi_maju_ayah, pr.posisi_mundur_surah, pr.posisi_mundur_ayah, p.end_date
  into v_prev
  from public.period_recaps pr
  join public.evaluation_periods p on p.id = pr.period_id
  where pr.organization_id = p_org and pr.santri_id = p_santri and not p.needs_review
    and p.end_date < coalesce(p_sampai, 'infinity'::date)
  order by p.end_date desc limit 1;
  v_ms := v_prev.posisi_maju_surah; v_ma := v_prev.posisi_maju_ayah;
  v_us := v_prev.posisi_mundur_surah; v_ua := v_prev.posisi_mundur_ayah;

  for v_row in
    select r.surah_start_no s1, r.ayah_start a1, r.surah_end_no s2, r.ayah_end a2, r.sisi
    from public.recitation_entries r
    where r.organization_id = p_org and r.santri_id = p_santri and r.status = 'accepted'
      and not coalesce(r.is_repeat, false) and not coalesce(r.mengulang, false) and r.sisi is not null
      and (p_kecuali is null or r.id <> p_kecuali)
      and (p_sampai is null or r.recitation_date <= p_sampai)
      and (v_prev.end_date is null or r.recitation_date > v_prev.end_date)
    order by r.recitation_date, r.created_at
  loop
    v_pos := public.fn_posisi_dari_setoran(v_row.s1, v_row.a1, v_row.s2, v_row.a2,
                                          case when v_row.sisi = 'depan' then 'maju' else 'mundur' end);
    if v_pos is null then continue; end if;
    if v_row.sisi = 'depan' then
      if v_ms is null or (v_pos[1], v_pos[2]) > (v_ms, v_ma) then v_ms := v_pos[1]; v_ma := v_pos[2]; end if;
    else
      if v_us is null or v_pos[1] < v_us or (v_pos[1] = v_us and v_pos[2] > v_ua) then v_us := v_pos[1]; v_ua := v_pos[2]; end if;
    end if;
  end loop;

  return jsonb_build_object('maju_surah', v_ms, 'maju_ayah', v_ma, 'mundur_surah', v_us, 'mundur_ayah', v_ua);
end;
$$;

-- B: rekap (ziyadah tanpa setoran mengulang)
create or replace function public.fn_hitung_rekap_santri(p_period uuid, p_santri bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_per public.evaluation_periods%rowtype;
  v_z numeric; v_m numeric;
  v_prev record;
  v_pos int[];
  v_ms int; v_ma int; v_us int; v_ua int;
  v_total numeric; v_juz numeric;
  v_kel text;
  v_z_row record;
  v_hadir int; v_jml int;
begin
  select * into v_per from public.evaluation_periods where id = p_period;
  if v_per.id is null then return null; end if;

  select
    coalesce(sum(case when k.adds_memorization and not coalesce(r.is_repeat, false) and not coalesce(r.mengulang, false) then r.calculated_pages end), 0),
    coalesce(sum(case when k.counts_as_murojaah and not coalesce(k.adds_memorization, false) then r.calculated_pages end), 0)
  into v_z, v_m
  from public.recitation_entries r
  left join public.recitation_kinds k on k.organization_id = r.organization_id and k.code = r.kind
  where r.organization_id = v_per.organization_id and r.santri_id = p_santri and r.status = 'accepted'
    and r.recitation_date between v_per.start_date and v_per.end_date;

  -- Rekap periode sebelumnya (untuk posisi yang belum berubah)
  select pr.posisi_maju_surah, pr.posisi_maju_ayah, pr.posisi_mundur_surah, pr.posisi_mundur_ayah,
         pr.total_pages, pr.total_juz, p.end_date
  into v_prev
  from public.period_recaps pr
  join public.evaluation_periods p on p.id = pr.period_id
  where pr.organization_id = v_per.organization_id and pr.santri_id = p_santri
    and p.end_date < v_per.start_date and not p.needs_review
  order by p.end_date desc limit 1;

  v_ms := v_prev.posisi_maju_surah; v_ma := v_prev.posisi_maju_ayah;
  v_us := v_prev.posisi_mundur_surah; v_ua := v_prev.posisi_mundur_ayah;

  -- Posisi = lanjutan dari rekap sebelumnya, ditambah semua ziyadah sah (per sisi) sesudahnya.
  -- Sisi ditetapkan server saat setoran disimpan (kolom sisi); Rasib tidak menggeser posisi.
  for v_z_row in
    select r.surah_start_no s1, r.ayah_start a1, r.surah_end_no s2, r.ayah_end a2, r.sisi
    from public.recitation_entries r
    where r.organization_id = v_per.organization_id and r.santri_id = p_santri and r.status = 'accepted'
      and not coalesce(r.is_repeat, false) and not coalesce(r.mengulang, false) and r.sisi is not null
      and r.recitation_date <= v_per.end_date
      and (v_prev.end_date is null or r.recitation_date > v_prev.end_date)
    order by r.recitation_date, r.created_at
  loop
    v_pos := public.fn_posisi_dari_setoran(v_z_row.s1, v_z_row.a1, v_z_row.s2, v_z_row.a2,
                                          case when v_z_row.sisi = 'depan' then 'maju' else 'mundur' end);
    if v_pos is null then continue; end if;
    if v_z_row.sisi = 'depan' then
      if v_ms is null or (v_pos[1], v_pos[2]) > (v_ms, v_ma) then v_ms := v_pos[1]; v_ma := v_pos[2]; end if;
    else
      if v_us is null or v_pos[1] < v_us or (v_pos[1] = v_us and v_pos[2] > v_ua) then v_us := v_pos[1]; v_ua := v_pos[2]; end if;
    end if;
  end loop;

  if v_ms is not null or v_us is not null then
    select t.halaman, t.juz into v_total, v_juz from public.fn_total_hafalan(v_ms, v_ma, v_us, v_ua) t;
  elsif v_prev.total_pages is not null then
    -- Rekap lama tanpa posisi: total sebelumnya + ziyadah periode ini
    v_total := v_prev.total_pages + v_z;
    v_juz := round(coalesce(v_prev.total_juz, v_prev.total_pages / 20) + v_z / 20, 2);
  end if;

  -- Kelancaran: rata-rata peringkat predikat (0 = terbaik) dibulatkan ke predikat terdekat
  with rules as (
    select f.predicate, (row_number() over (order by f.is_repeat, f.sort_order, f.predicate) - 1)::numeric as rk
    from public.fluency_rules f where f.organization_id = v_per.organization_id and f.is_active
  ), vals as (
    select rl.rk from public.recitation_entries r join rules rl on rl.predicate = r.predicate
    where r.organization_id = v_per.organization_id and r.santri_id = p_santri and r.status = 'accepted'
      and r.recitation_date between v_per.start_date and v_per.end_date
  )
  select (select rules.predicate from rules where rules.rk = (select round(avg(vals.rk)) from vals)) into v_kel;

  select count(*) filter (where st.counts_as_present), count(*)
  into v_hadir, v_jml
  from public.attendance_records a
  left join public.attendance_statuses st on st.organization_id = a.organization_id and st.code = a.status
  where a.organization_id = v_per.organization_id and a.santri_id = p_santri
    and a.attendance_date between v_per.start_date and v_per.end_date;

  return jsonb_build_object(
    'ziyadah_pages', round(v_z, 2), 'murojaah_pages', round(v_m, 2),
    'posisi_maju_surah', v_ms, 'posisi_maju_ayah', v_ma,
    'posisi_mundur_surah', v_us, 'posisi_mundur_ayah', v_ua,
    'total_pages', v_total, 'total_juz', v_juz,
    'kelancaran', v_kel,
    'hadir_count', v_hadir, 'kehadiran_total', v_jml,
    'kehadiran_persen', case when v_jml > 0 then round(100.0 * v_hadir / v_jml, 2) end
  );
end;
$$;

-- Pesan wali: setoran tanpa rentang memakai catatan; setoran mengulang ditandai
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
      'jenis', coalesce(v_jenis, new.kind), 'surat', case when new.surah_start_no is null then coalesce(nullif(btrim(coalesce(new.notes, '')), ''), '-')
                else public.fn_teks_surat(new.surah_start_no, new.ayah_start, new.surah_end_no, new.ayah_end) end,
      'ayat', coalesce(new.ayah_start::text, '-') || '–' || coalesce(new.ayah_end::text, '-'),
      'halaman', public.fn_angka_id(new.calculated_pages), 'kabir', coalesce(new.major_mistakes, 0)::text,
      'shoghir', coalesce(new.minor_mistakes, 0)::text, 'predikat', coalesce(new.predicate, '-'),
      'ulang', case when coalesce(new.mengulang, false) then ' (mengulang)' when coalesce(new.is_repeat, false) then ' (diulang)' else '' end,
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

select public.catat_migrasi('2026_12_29_02_paket32_form_setoran.sql');

notify pgrst, 'reload schema';
commit;

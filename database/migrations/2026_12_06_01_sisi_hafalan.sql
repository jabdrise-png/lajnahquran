-- =====================================================================
-- 2026_12_06_01_sisi_hafalan.sql
-- Posisi hafalan dua ujung (depan/belakang) yang andal dan sederhana untuk setoran harian.
--
-- Tujuan:
--   1. recitation_entries.sisi ('depan' | 'belakang'): ditetapkan SERVER untuk setiap ziyadah sah,
--      dari titik lanjutan santri (fn_sisi_dari_posisi); tebakan jarak hanya bila belum jelas.
--   2. fn_posisi_hafalan / rpc_posisi_hafalan: posisi depan & belakang santri dari rekap terakhir
--      ditambah seluruh setoran per sisi (idempoten, bukan hanya setoran terakhir).
--   3. Hafalan belakang lintas surat disimpan sesuai urutan baca (surat mulai > surat selesai,
--      mis. An-Nas 1 -> Al-Kafirun 3); halaman (fn_halaman_setoran) & posisi mengikuti urutan itu.
--      Validator & rpc_submit_recitation_entry tidak lagi membalik rentang turun.
--      Rentang naik lintas surat untuk sisi belakang ditolak (data migrasi tanpa login tidak).
--   4. fn_hitung_rekap_santri memakai kolom sisi (tidak lagi bergantung santri.arah_hafalan).
--
-- Prasyarat: 2026_12_04_03_t5_predikat_per_halaman
-- Rollback:
--   drop trigger if exists trg_recitation_sisi on public.recitation_entries;
--   (hapus dulu setoran dengan surah_start_no > surah_end_no atau balik urutannya, lalu jalankan ulang
--    fn_validate_recitation_state_machine & fn_posisi_dari_setoran dari 2026_11_30_04 / 2026_11_29_02 dan
--    rpc_submit_recitation_entry dari 2026_12_04_03; drop function public.fn_halaman_setoran(int,int,int,int);)
--   drop function if exists public.rpc_posisi_hafalan(bigint), public.fn_posisi_hafalan(uuid, bigint, date, uuid),
--     public.fn_sisi_dari_posisi(int, int, int, int, int, int, int, int), public.fn_isi_sisi_recitation();
--   alter table public.recitation_entries drop column if exists sisi;
--   (fn_hitung_rekap_santri: jalankan ulang versi di 2026_11_30_04_keputusan_f3_f4.sql)
-- =====================================================================

begin;

alter table public.recitation_entries add column if not exists sisi text;
alter table public.recitation_entries drop constraint if exists recitation_entries_sisi_check;
alter table public.recitation_entries
  add constraint recitation_entries_sisi_check check (sisi is null or sisi in ('depan', 'belakang'));

-- Halaman setoran sesuai urutan baca. Rentang naik = fn_hitung_halaman; rentang turun (hafalan
-- belakang, mis. An-Nas 1 -> Al-Kafirun 3) = s1 ayat a1..akhir + surat-surat di antaranya + s2 ayat 1..a2.
-- Sama dengan halamanSetoran() di lib/arahHafalan.ts.
create or replace function public.fn_halaman_setoran(p_s1 int, p_a1 int, p_s2 int, p_a2 int)
returns numeric
language plpgsql
stable
set search_path = public
as $$
declare
  c1 int; c2 int; v numeric := 0;
begin
  if p_s1 is null or p_s2 is null then return 0; end if;
  if p_s1 <= p_s2 then return public.fn_hitung_halaman(p_s1, p_a1, p_s2, p_a2); end if;
  select ayah_count into c1 from public.quran_surahs where no = p_s1;
  select ayah_count into c2 from public.quran_surahs where no = p_s2;
  if coalesce(p_a1, 1) <= 1 and coalesce(p_a2, 1) >= c2 then
    return public.fn_hitung_halaman(p_s2, 1, p_s1, c1);
  end if;
  v := public.fn_hitung_halaman(p_s2, 1, p_s2, least(coalesce(p_a2, 1), c2));
  if coalesce(p_a1, 1) <= 1 then
    return v + public.fn_hitung_halaman(p_s2 + 1, 1, p_s1, c1);
  end if;
  if p_s1 - 1 >= p_s2 + 1 then
    v := v + public.fn_hitung_halaman(p_s2 + 1, 1, p_s1 - 1, (select ayah_count from public.quran_surahs where no = p_s1 - 1));
  end if;
  return v + public.fn_hitung_halaman(p_s1, p_a1, p_s1, c1);
end;
$$;
grant execute on function public.fn_halaman_setoran(int, int, int, int) to authenticated, service_role;

-- Posisi setelah setoran ziyadah. Tambahan: rentang turun (urutan baca belakang) -> posisi = (s2, a2).
create or replace function public.fn_posisi_dari_setoran(p_s1 int, p_a1 int, p_s2 int, p_a2 int, p_arah text)
returns int[]
language sql
stable
set search_path = public
as $$
  select case
    when p_s1 is null or p_s2 is null then null
    when p_s1 > p_s2 then array[p_s2, greatest(coalesce(p_a2, 1), 1)]
    when coalesce(p_arah, 'mundur') = 'maju' or p_s1 = p_s2 then array[p_s2, greatest(coalesce(p_a2, 1), 1)]
    when coalesce(p_a1, 1) = 1 then array[p_s1, (select s.ayah_count::int from public.quran_surahs s where s.no = p_s1)]
    else array[p_s2, greatest(coalesce(p_a2, 1), 1)]
  end;
$$;

-- Validator setoran: izinkan rentang lintas surat turun (urutan baca hafalan belakang)
create or replace function public.fn_validate_recitation_state_machine()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_content_changed boolean;
begin
  if new.surah_start_no is not null and (new.surah_start_no < 1 or new.surah_start_no > 114) then
    raise exception 'Nomor surat mulai tidak valid (harus 1-114).';
  end if;
  if new.surah_end_no is not null and (new.surah_end_no < 1 or new.surah_end_no > 114) then
    raise exception 'Nomor surat selesai tidak valid (harus 1-114).';
  end if;
  if new.surah_start_no is not null and new.surah_end_no is not null then
    -- Surat selesai < surat mulai = urutan baca hafalan belakang (mis. An-Nas 1 -> Al-Kafirun 3)
    if new.surah_end_no = new.surah_start_no and new.ayah_end < new.ayah_start then
      raise exception 'Ayat selesai tidak boleh lebih kecil dari ayat mulai pada surat yang sama.';
    end if;
  end if;
  if new.ayah_start is not null and new.ayah_start < 1 then
    raise exception 'Ayat mulai harus lebih besar dari 0.';
  end if;
  if new.ayah_end is not null and new.ayah_end < 1 then
    raise exception 'Ayat selesai harus lebih besar dari 0.';
  end if;
  if coalesce(new.minor_mistakes, 0) < 0 or coalesce(new.major_mistakes, 0) < 0 then
    raise exception 'Jumlah kesalahan tidak boleh negatif.';
  end if;

  if public.fn_is_legacy_migration() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'accepted' then
      raise exception 'Setoran baru langsung sah (status accepted).';
    end if;
    if not exists (select 1 from public.recitation_kinds k
                   where k.organization_id = new.organization_id and k.code = new.kind and k.is_active) then
      raise exception 'Jenis setoran "%" tidak aktif atau tidak dikenal.', new.kind using errcode = '22023';
    end if;
    return new;
  end if;

  if old.status = 'voided' then
    raise exception 'Setoran yang telah dibatalkan bersifat final dan tidak dapat diubah.';
  end if;

  v_content_changed := (
    new.surah_start_no is distinct from old.surah_start_no or new.ayah_start is distinct from old.ayah_start or
    new.surah_end_no is distinct from old.surah_end_no or new.ayah_end is distinct from old.ayah_end or
    new.calculated_pages is distinct from old.calculated_pages or new.kind is distinct from old.kind or
    new.major_mistakes is distinct from old.major_mistakes or new.minor_mistakes is distinct from old.minor_mistakes or
    new.santri_id is distinct from old.santri_id or new.recitation_date is distinct from old.recitation_date
  );

  -- Pembatalan: hanya Admin + alasan
  if new.status = 'voided' and old.status is distinct from 'voided' then
    if not coalesce(public.is_admin_of_org(old.organization_id), false) then
      raise exception 'Pembatalan setoran hanya oleh Admin.' using errcode = '42501';
    end if;
    if not public.fn_alasan_valid(new.review_reason, 5) then
      raise exception 'Alasan pembatalan wajib diisi dengan jelas (minimal 5 karakter).';
    end if;
  elsif v_content_changed then
    -- Koreksi isi (keputusan 26-11-2026): Admin, atau musammi' yang boleh mencatat halaqah setoran
    -- itu pada tanggal lama DAN tanggal/halaqah barunya; alasan opsional.
    if not coalesce(public.is_admin_of_org(old.organization_id), false)
       and not (public.fn_bisa_mencatat(old.organization_id, old.halaqah_id, old.recitation_date)
                and public.fn_bisa_mencatat(new.organization_id, new.halaqah_id, new.recitation_date)) then
      raise exception 'Koreksi setoran hanya oleh Admin atau musammi'' halaqah tersebut.' using errcode = '42501';
    end if;
  end if;

  if new.status not in ('accepted', 'voided') then
    raise exception 'Status setoran tidak sah: %', new.status;
  end if;
  return new;
end;
$$;

-- Simpan setoran: rentang turun tidak lagi dibalik; halaman sesuai urutan baca
create or replace function public.rpc_submit_recitation_entry(
  p_santri_id bigint,
  p_halaqah_id bigint,
  p_recitation_date date,
  p_session_slot text,
  p_kind text,
  p_surah_start_no integer,
  p_ayah_start integer,
  p_surah_end_no integer,
  p_ayah_end integer,
  p_calculated_pages numeric default null,
  p_minor_mistakes integer default 0,
  p_major_mistakes integer default 0,
  p_predicate text default null,
  p_notes text default null,
  p_status text default null,
  p_idempotency_key text default null,
  p_existing_entry_id uuid default null,
  p_session_id uuid default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
        predicate = v_pred.predicate,
        is_repeat = v_pred.is_repeat,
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
        'predicate', v_pred.predicate, 'is_repeat', v_pred.is_repeat),
      v_caller, v_caller
    );
    v_id := v_existing.id;
  else
    insert into public.recitation_entries (
      organization_id, academic_year_id, session_id, halaqah_id, santri_id,
      recitation_date, session_slot, kind,
      surah_start_no, ayah_start, surah_end_no, ayah_end,
      calculated_pages, minor_mistakes, major_mistakes, predicate, is_repeat, notes,
      status, revision_no, idempotency_key, created_by
    ) values (
      v_org, v_year, v_session, p_halaqah_id, p_santri_id,
      p_recitation_date, p_session_slot, v_kind,
      v_s1, v_a1, v_s2, v_a2,
      v_pages, coalesce(p_minor_mistakes, 0), coalesce(p_major_mistakes, 0), v_pred.predicate, v_pred.is_repeat, p_notes,
      'accepted', 1, p_idempotency_key, v_caller
    ) returning id into v_id;
    v_rev := 1;

    insert into public.recitation_revisions (
      organization_id, entry_id, recitation_entry_id, revision_no, action,
      previous_status, new_status, reason, before_snapshot, after_snapshot, actor_id, changed_by
    ) values (
      v_org, v_id, v_id, 1, 'create', null, 'accepted', 'Setoran dicatat', '{}'::jsonb,
      jsonb_build_object('kind', v_kind, 'surah_start_no', v_s1, 'ayah_start', v_a1, 'surah_end_no', v_s2, 'ayah_end', v_a2,
        'calculated_pages', v_pages, 'predicate', v_pred.predicate, 'is_repeat', v_pred.is_repeat),
      v_caller, v_caller
    );
  end if;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, before_state, after_state)
  values (
    v_org, v_caller, case when v_is_admin then 'admin' else 'musammi' end,
    case when v_existing.id is not null then 'correct_recitation' else 'create_recitation' end,
    'recitation_entries', v_id::text, nullif(btrim(coalesce(p_reason, '')), ''),
    case when v_existing.id is not null then jsonb_build_object('predicate', v_existing.predicate, 'pages', v_existing.calculated_pages) else '{}'::jsonb end,
    jsonb_build_object('kind', v_kind, 'predicate', v_pred.predicate, 'is_repeat', v_pred.is_repeat, 'pages', v_pages)
  );

  return jsonb_build_object(
    'success', true, 'id', v_id, 'status', 'accepted', 'kind', v_kind, 'revision_no', v_rev,
    'calculated_pages', v_pages, 'predicate', v_pred.predicate, 'is_repeat', v_pred.is_repeat
  );
end;
$$;
revoke all on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text) from public, anon;
grant execute on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text) to authenticated, service_role;

-- Titik lanjutan tiap sisi, lalu sisi yang cocok dengan awal setoran.
create or replace function public.fn_sisi_dari_posisi(
  p_s1 int, p_a1 int, p_s2 int, p_a2 int, p_ms int, p_ma int, p_us int, p_ua int
) returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_nd int[]; v_nb int[]; v_cnt int;
begin
  if p_s1 > p_s2 then return 'belakang'; end if;
  if p_ms is null then v_nd := array[1, 1];
  else
    select ayah_count into v_cnt from public.quran_surahs where no = p_ms;
    v_nd := case when p_ma >= v_cnt and p_ms < 114 then array[p_ms + 1, 1] else array[p_ms, p_ma + 1] end;
  end if;
  if p_us is null then v_nb := array[114, 1];
  else
    select ayah_count into v_cnt from public.quran_surahs where no = p_us;
    v_nb := case when p_ua >= v_cnt and p_us > 1 then array[p_us - 1, 1] else array[p_us, p_ua + 1] end;
  end if;
  if p_s1 = v_nd[1] and p_a1 = v_nd[2] and not (p_s1 = v_nb[1] and p_a1 = v_nb[2]) then return 'depan'; end if;
  if p_s1 = v_nb[1] and p_a1 = v_nb[2] and not (p_s1 = v_nd[1] and p_a1 = v_nd[2]) then return 'belakang'; end if;
  return case public.fn_sisi_setoran(p_s1, p_s2, p_ms, p_us) when 'maju' then 'depan' else 'belakang' end;
end;
$$;

-- Posisi santri sampai tanggal tertentu (rekap terakhir + setoran sesudahnya).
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
      and not coalesce(r.is_repeat, false) and r.sisi is not null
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
revoke all on function public.fn_posisi_hafalan(uuid, bigint, date, uuid) from public, anon, authenticated;

-- Pengisi sisi saat setoran disimpan / dikoreksi
create or replace function public.fn_isi_sisi_recitation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_add boolean; v_p jsonb;
begin
  if new.status = 'voided' then return new; end if;
  select coalesce(k.adds_memorization, false) into v_add
  from public.recitation_kinds k where k.organization_id = new.organization_id and k.code = new.kind;
  if not coalesce(v_add, false) or coalesce(new.is_repeat, false)
     or new.surah_start_no is null or new.surah_end_no is null then
    new.sisi := null;
    return new;
  end if;
  v_p := public.fn_posisi_hafalan(new.organization_id, new.santri_id, new.recitation_date, new.id);
  new.sisi := public.fn_sisi_dari_posisi(new.surah_start_no, new.ayah_start, new.surah_end_no, new.ayah_end,
    (v_p->>'maju_surah')::int, (v_p->>'maju_ayah')::int, (v_p->>'mundur_surah')::int, (v_p->>'mundur_ayah')::int);
  if new.sisi = 'belakang' and new.surah_start_no < new.surah_end_no and auth.uid() is not null then
    raise exception 'Hafalan dari belakang lintas surat dicatat sesuai urutan baca: dari surat yang lebih akhir ke surat sebelumnya (mis. An-Nas 1 sampai Al-Kafirun 3).'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_recitation_sisi on public.recitation_entries;
create trigger trg_recitation_sisi
  before insert or update of kind, surah_start_no, ayah_start, surah_end_no, ayah_end, recitation_date, status, is_repeat
  on public.recitation_entries
  for each row execute function public.fn_isi_sisi_recitation();

-- Isi sisi untuk setoran yang sudah ada: urut waktu per santri, titik lanjut dihitung dari
-- rekap periode terakhir (posisi hasil migrasi v1) ditambah setoran yang sudah diberi sisi.
do $$
declare
  r record; v_p jsonb;
begin
  for r in
    select e.id, e.organization_id, e.santri_id, e.recitation_date,
           e.surah_start_no s1, e.ayah_start a1, e.surah_end_no s2, e.ayah_end a2
    from public.recitation_entries e
    join public.recitation_kinds k on k.organization_id = e.organization_id and k.code = e.kind and k.adds_memorization
    where e.status = 'accepted' and not coalesce(e.is_repeat, false) and e.sisi is null
      and e.surah_start_no is not null and e.surah_end_no is not null
    order by e.santri_id, e.recitation_date, e.created_at
  loop
    v_p := public.fn_posisi_hafalan(r.organization_id, r.santri_id, r.recitation_date, r.id);
    update public.recitation_entries
    set sisi = public.fn_sisi_dari_posisi(r.s1, r.a1, r.s2, r.a2,
      (v_p->>'maju_surah')::int, (v_p->>'maju_ayah')::int, (v_p->>'mundur_surah')::int, (v_p->>'mundur_ayah')::int)
    where id = r.id;
  end loop;
end $$;

-- Posisi untuk tampilan setoran (titik awal berikutnya)
create or replace function public.rpc_posisi_hafalan(p_santri bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid; v_ok boolean;
begin
  if auth.uid() is null then raise exception 'Akses ditolak: Autentikasi diperlukan.'; end if;
  select organization_id into v_org from public.santri where id = p_santri;
  if v_org is null then raise exception 'Santri dengan ID % tidak ditemukan.', p_santri; end if;
  v_ok := coalesce(public.is_admin_of_org(v_org), false) or exists (
    select 1 from public.halaqah_student_memberships m
    where m.organization_id = v_org and m.student_id = p_santri and m.valid_to is null
      and public.fn_bisa_mencatat(v_org, m.halaqah_id, public.fn_hari_ini_lembaga(v_org))
  );
  if not v_ok then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  return public.fn_posisi_hafalan(v_org, p_santri, null, null);
end;
$$;
revoke all on function public.rpc_posisi_hafalan(bigint) from public, anon;
grant execute on function public.rpc_posisi_hafalan(bigint) to authenticated, service_role;

-- Rekap periode memakai kolom sisi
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
    coalesce(sum(case when k.adds_memorization and not coalesce(r.is_repeat, false) then r.calculated_pages end), 0),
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
      and not coalesce(r.is_repeat, false) and r.sisi is not null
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

commit;

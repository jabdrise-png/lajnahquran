-- =====================================================================
-- Predikat kelancaran setoran mengikuti jumlah halaman
--
-- Batas khoto kabir & shoghir di Tabel Kelancaran kini berlaku PER HALAMAN:
--   batas efektif = floor(batas × jumlah halaman), minimal 1 halaman.
--   Contoh Maqbul (kabir ≤ 2): 1 halaman → 2 kabir = Maqbul; 5 halaman → batas 10 → 2 kabir lebih baik dari Maqbul.
-- rpc_submit_recitation_entry memakai jumlah halaman hasil hitungan server.
-- Predikat setoran lama TIDAK diubah (riwayat tetap).
--
-- Prasyarat: 2026_11_30_04
-- Rollback: jalankan ulang definisi rpc_submit_recitation_entry dari 2026_11_30_04;
--   drop function public.fn_predikat_kelancaran(uuid, int, int, numeric);
-- =====================================================================

begin;

create or replace function public.fn_predikat_kelancaran(p_org uuid, p_major int, p_minor int, p_pages numeric)
returns table (predicate text, is_repeat boolean)
language sql
stable
security definer
set search_path = public
as $$
  select x.predicate, x.is_repeat from (
    select r.predicate, false as is_repeat, 0 as prio, r.sort_order as urut, r.max_major, r.max_minor
    from public.fluency_rules r
    where r.organization_id = p_org and r.is_active and not r.is_repeat
      and coalesce(p_major, 0) <= floor(r.max_major * greatest(1, coalesce(p_pages, 1)) + 1e-9)
      and coalesce(p_minor, 0) <= floor(r.max_minor * greatest(1, coalesce(p_pages, 1)) + 1e-9)
    union all
    select coalesce(
             (select r.predicate from public.fluency_rules r
               where r.organization_id = p_org and r.is_active and r.is_repeat order by r.sort_order limit 1),
             'Rasib'), true, 1, 0, null, null
  ) x
  order by x.prio, x.urut, x.max_major, x.max_minor
  limit 1;
$$;

revoke all on function public.fn_predikat_kelancaran(uuid, int, int, numeric) from public, anon;
grant execute on function public.fn_predikat_kelancaran(uuid, int, int, numeric) to authenticated, service_role;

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
  if p_surah_end_no < p_surah_start_no or (p_surah_end_no = p_surah_start_no and p_ayah_end < p_ayah_start) then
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
  v_pages := public.fn_hitung_halaman(v_s1, v_a1, v_s2, v_a2);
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

notify pgrst, 'reload schema';

commit;

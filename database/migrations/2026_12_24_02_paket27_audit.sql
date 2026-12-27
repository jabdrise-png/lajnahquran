-- =====================================================================
-- 2026_12_24_02_paket27_audit.sql  (Paket 27 · perbaikan hasil audit 24 Des 2026)
--
--  S1  rpc_kirim_pesan_santri: pesan per santri (Kirim ke wali Ujian Bulanan, Profil Capaian) masuk
--      antrian notification_queue seperti fitur Telegram lain (sebelumnya lewat /api/notify/telegram
--      yang selalu menolak karena meminta kolom santri.halaqah_id yang tidak ada). Admin saja (lihat S3).
--  S5  rpc_analitik_absensi: basis absensi dihitung sekali (tabel sementara) + kelengkapan berbasis join.
--      Hasil identik; ± 3 detik → ± 1 detik untuk satu semester PP Kalibagor.
--  S6  hapus rpc_get_halaqah_roster_as_of (memanggil has_org_access yang tidak ada; tidak dipakai).
--  K4  draf website (cms_landing_page status draft) hanya terbaca pengelola platform.
--  K6  fn_rubrik_aktif menolak pemanggil yang bukan anggota lembaga itu.
--  K7  kode verifikasi raport baru memakai 10 heksa acak (kode lama tetap berlaku).
--  D1/D2 rpc_absensi_ringkas: absensi santri dalam bentuk ringkas (larik tanpa nama kolom, satu
--      permintaan) untuk jendela 14 hari dan riwayat semester. ± 80% lebih kecil dari baris biasa.
--      SECURITY INVOKER: tetap tunduk pada RLS attendance_records.
--
-- Rollback: jalankan ulang definisi lama dari 2026_12_23_02 (rpc_analitik_absensi), 2026_11_27_01
-- (enforce_report_card_immutability), policy cms lama; drop fungsi baru.
-- =====================================================================

begin;

-- ---------------------------------------------------------------- S1
create or replace function public.rpc_kirim_pesan_santri(p_items jsonb, p_sumber text default 'pesan_santri')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_telegram();
  v_item jsonb;
  v_sid bigint;
  v_pesan text;
  v_n int := 0;
  v_tanpa int := 0;
  v_tag text := md5(clock_timestamp()::text || random()::text);
  v_sumber text := left(regexp_replace(coalesce(p_sumber, 'pesan_santri'), '[^a-z_]', '', 'g'), 40);
begin
  perform public.fn_wajib_bot(v_org);
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Daftar pesan tidak valid.' using errcode = '22023'; end if;
  if jsonb_array_length(p_items) > 2000 then raise exception 'Terlalu banyak santri dalam satu kiriman.' using errcode = '22023'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sid := nullif(v_item->>'santri_id', '')::bigint;
    v_pesan := btrim(coalesce(v_item->>'pesan', ''));
    if v_sid is null or not exists (select 1 from public.santri s where s.id = v_sid and s.organization_id = v_org) then
      raise exception 'Santri tidak ditemukan.' using errcode = '22023';
    end if;
    if length(v_pesan) < 2 then raise exception 'Isi pesan masih kosong.' using errcode = '22023'; end if;
    if length(v_pesan) > 3500 then raise exception 'Pesan terlalu panjang (maksimal 3.500 karakter).' using errcode = '22023'; end if;
    if public.fn_antrikan(v_org, v_sid, 'pesan_bebas', v_pesan, v_sumber || ':' || v_sid || ':' || v_tag,
         jsonb_build_object('sumber', v_sumber, 'ringkas', left(v_pesan, 80))) then
      v_n := v_n + 1;
    else
      v_tanpa := v_tanpa + 1; -- wali belum menautkan Telegram / bot belum siap
    end if;
  end loop;
  return jsonb_build_object('antri', v_n, 'tanpa_telegram', v_tanpa, 'dipilih', jsonb_array_length(p_items));
end;
$$;
revoke all on function public.rpc_kirim_pesan_santri(jsonb, text) from public, anon;
grant execute on function public.rpc_kirim_pesan_santri(jsonb, text) to authenticated;

-- ---------------------------------------------------------------- S5
create or replace function public.rpc_analitik_absensi(p_mulai date, p_selesai date, p_marhalah text default null,
  p_kelas text default null, p_slot text default null, p_jenis text default null)
returns jsonb
language plpgsql
volatile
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
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);
  select code into v_penutup from public.session_slots where organization_id = v_org order by sort_order desc, code desc limit 1;

  -- Paket 27 (S5): basis absensi dihitung SEKALI per periode (sebelumnya fungsi basis dipanggil ±14 kali,
  -- ditambah sekali per kelas & per sesi di subkueri status).
  drop table if exists _ab_kini; drop table if exists _ab_lalu;
  create temp table _ab_kini on commit drop as select * from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h);
  create temp table _ab_lalu on commit drop as select * from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h);
  create index on _ab_kini (marhalah, kelas); create index on _ab_kini (slot); analyze _ab_kini;

  -- Status: periode ini & periode sebelumnya
  v := v || jsonb_build_object('status', coalesce((
    select jsonb_agg(jsonb_build_object('kode', x.kode, 'nama', coalesce(st.name, initcap(x.kode)), 'urut', coalesce(st.sort_order, 100),
      'hadir', coalesce(st.counts_as_present, false), 'n', x.n, 'n_lalu', x.n_lalu) order by coalesce(st.sort_order, 100), x.kode)
    from (
      select kode, sum(n)::int as n, sum(n_lalu)::int as n_lalu from (
        select kode, count(*) as n, 0 as n_lalu from _ab_kini group by kode
        union all
        select kode, 0, count(*) from _ab_lalu group by kode
      ) u group by kode
    ) x
    left join public.attendance_statuses st on st.organization_id = v_org and lower(st.code) = x.kode), '[]'::jsonb));

  -- Tren harian (periode ini, dan periode lalu menurut urutan hari)
  v := v || jsonb_build_object('harian', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - p_mulai, 'tgl', tgl, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from _ab_kini group by tgl) t), '[]'::jsonb),
    'harian_lalu', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - v_lm, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from _ab_lalu group by tgl) t), '[]'::jsonb));

  -- Peta hari × sesi
  v := v || jsonb_build_object('peta', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'slot', slot, 'total', total, 'hadir', hadir))
    from (select extract(dow from tgl)::int as dow, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from _ab_kini group by 1, 2) t), '[]'::jsonb));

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
                from _ab_kini b2
                where b2.marhalah = b.marhalah and b2.kelas = b.kelas group by b2.kode) z) as status
      from _ab_kini b
      group by marhalah, kelas
    ) k
    left join (
      select marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir
      from _ab_lalu group by marhalah, kelas
    ) l on l.marhalah = k.marhalah and l.kelas = k.kelas), '[]'::jsonb));

  -- Per sesi (status), per pekan, dan periode lalu
  v := v || jsonb_build_object('sesi', coalesce((
    select jsonb_agg(jsonb_build_object('slot', x.slot, 'nama', coalesce(ss.name, x.slot), 'urut', coalesce(ss.sort_order, 100),
      'status', x.status, 'total', x.total, 'hadir', x.hadir, 'total_lalu', coalesce(l.total, 0), 'hadir_lalu', coalesce(l.hadir, 0))
      order by coalesce(ss.sort_order, 100))
    from (
      select slot, count(*) as total, count(*) filter (where hadir) as hadir,
             (select jsonb_object_agg(kode, n) from (select b2.kode, count(*) as n
                from _ab_kini b2
                where b2.slot = b.slot group by b2.kode) z) as status
      from _ab_kini b group by slot
    ) x
    left join public.session_slots ss on ss.organization_id = v_org and ss.code = x.slot
    left join (select slot, count(*) as total, count(*) filter (where hadir) as hadir
               from _ab_lalu group by slot) l on l.slot = x.slot), '[]'::jsonb),
    'sesi_pekan', coalesce((
    select jsonb_agg(jsonb_build_object('pekan', pekan, 'slot', slot, 'total', total, 'hadir', hadir) order by pekan, slot)
    from (select date_trunc('week', tgl)::date as pekan, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from _ab_kini group by 1, 2) t), '[]'::jsonb));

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
    ), catat as (
      select distinct a.halaqah_id, a.attendance_date as tgl, a.session_slot as slot
      from public.attendance_records a
      where a.organization_id = v_org and a.attendance_date between p_mulai and least(p_selesai, public.fn_hari_ini_lembaga(v_org))
        and (p_slot is null or a.session_slot = p_slot)
    ), cek as (
      select hp.*, (c.halaqah_id is not null) as ada
      from harap hp left join catat c on c.halaqah_id = hp.halaqah_id and c.tgl = hp.tgl and c.slot = hp.slot
    )
    select jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where ada),
      'belum', coalesce((select jsonb_agg(jsonb_build_object('halaqah', nama, 'tgl', tgl, 'slot', slot) order by tgl desc, slot, nama)
                         from (select * from cek where not ada order by tgl desc, slot, nama limit 50) z), '[]'::jsonb))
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
        from _ab_kini
        group by santri_id, nama, marhalah, kelas
      ) t
    ) q
    where (p->>'persen')::numeric < 80 or (p->>'beruntun')::int >= 2), '[]'::jsonb));

  return v || jsonb_build_object('mulai', p_mulai, 'selesai', p_selesai, 'mulai_lalu', v_lm, 'selesai_lalu', v_ls);
end;
$$;

-- ---------------------------------------------------------------- S6
drop function if exists public.rpc_get_halaqah_roster_as_of(bigint, date);
do $$ declare r record; begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'rpc_get_halaqah_roster_as_of' loop
    execute 'drop function ' || r.f;
  end loop;
end $$;

-- ---------------------------------------------------------------- K4
drop policy if exists "Enable read access for all users" on public.cms_landing_page;
drop policy if exists cms_landing_page_baca_terbit on public.cms_landing_page;
create policy cms_landing_page_baca_terbit on public.cms_landing_page for select
  using (status = 'published' or coalesce(public.is_super_admin(), false));

-- ---------------------------------------------------------------- K6
create or replace function public.fn_rubrik_aktif(p_org uuid)
returns public.rubric_versions
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.rubric_versions;
begin
  -- Pemanggil langsung (PostgREST) harus anggota lembaga itu; fungsi server lain (tanpa auth.uid) tetap boleh.
  if auth.uid() is not null and public.get_role_for_org(p_org) is null and not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  select x.* into r from public.rubric_versions x
  where x.organization_id = p_org and x.is_active
  order by x.version_no desc, x.created_at desc limit 1;
  return r;
end;
$$;

-- ---------------------------------------------------------------- K7
CREATE OR REPLACE FUNCTION public.enforce_report_card_immutability()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('published', 'amended', 'archived') THEN
      RAISE EXCEPTION 'Snapshot raport yang telah diterbitkan bersifat immutable dan tidak dapat dihapus.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('published', 'amended', 'archived') THEN
      -- Validasi transisi status:
      -- published -> amended atau archived (diizinkan)
      -- amended / archived -> status apa pun yang berbeda (DITOLAK)
      IF OLD.status = 'published' AND NEW.status NOT IN ('published', 'amended', 'archived') THEN
        RAISE EXCEPTION 'Transisi status raport tidak valid: Raport published hanya dapat diubah menjadi amended atau archived.';
      END IF;
      IF OLD.status IN ('amended', 'archived') AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Snapshot raport berstatus % bersifat final dan statusnya tidak dapat diubah kembali.', OLD.status;
      END IF;

      -- Lindungi seluruh kolom metadata & isi snapshot dari mutasi
      IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
         OR NEW.academic_year_id IS DISTINCT FROM OLD.academic_year_id
         OR NEW.semester_name IS DISTINCT FROM OLD.semester_name
         OR NEW.santri_id IS DISTINCT FROM OLD.santri_id
         OR NEW.version_no IS DISTINCT FROM OLD.version_no
         OR NEW.final_score IS DISTINCT FROM OLD.final_score
         OR NEW.predikat IS DISTINCT FROM OLD.predikat
         OR NEW.snapshot_json IS DISTINCT FROM OLD.snapshot_json
         OR NEW.snapshot_hash IS DISTINCT FROM OLD.snapshot_hash
         OR NEW.verification_code IS DISTINCT FROM OLD.verification_code
         OR NEW.parent_report_card_id IS DISTINCT FROM OLD.parent_report_card_id
         OR NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
         OR NEW.published_by IS DISTINCT FROM OLD.published_by
         OR NEW.published_at IS DISTINCT FROM OLD.published_at
      THEN
        RAISE EXCEPTION 'Snapshot raport yang telah diterbitkan bersifat immutable. Gunakan fitur Amendment untuk menerbitkan versi revisi baru.';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    IF NEW.snapshot_hash IS NULL AND NEW.snapshot_json IS NOT NULL THEN
      NEW.snapshot_hash := encode(digest(convert_to(NEW.snapshot_json::text, 'UTF8'), 'sha256'), 'hex');
    END IF;
    IF NEW.verification_code IS NULL AND NEW.snapshot_hash IS NOT NULL THEN
      -- Paket 27 (K7): 6 heksa dari hash + 10 heksa acak (± 40 bit acak; kode lama tetap berlaku)
      NEW.verification_code := 'LQ-' || UPPER(SUBSTRING(NEW.snapshot_hash FROM 1 FOR 6)) || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', '') FROM 1 FOR 10));
    END IF;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------- D1/D2
-- Absensi santri ringkas. Bentuk:
--   { "mulai": "2026-07-01", "k": [kode status], "s": [sesi], "o": [nama pencatat],
--     "r": [[id_base64, santri_id, halaqah_id|0, hari_ke, i_sesi, i_kode, i_pencatat|-1, menit_ubah|null], ...] }
create or replace function public.rpc_absensi_ringkas(p_org uuid, p_mulai date, p_selesai date)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with a as (
    select x.id, x.santri_id, x.halaqah_id, x.attendance_date, x.session_slot, x.status, x.marked_by_name, x.updated_at
    from public.attendance_records x
    where x.organization_id = p_org and x.attendance_date between p_mulai and p_selesai
  ),
  k as (select coalesce(array_agg(distinct status order by status), '{}') v from a),
  s as (select coalesce(array_agg(distinct session_slot order by session_slot), '{}') v from a),
  o as (select coalesce(array_agg(distinct marked_by_name order by marked_by_name) filter (where marked_by_name is not null), '{}') v from a)
  select jsonb_build_object(
    'mulai', p_mulai, 'k', to_jsonb(k.v), 's', to_jsonb(s.v), 'o', to_jsonb(o.v),
    'r', coalesce((
      select jsonb_agg(jsonb_build_array(
        rtrim(encode(uuid_send(a.id), 'base64'), '='), a.santri_id, coalesce(a.halaqah_id, 0), a.attendance_date - p_mulai,
        array_position(s.v, a.session_slot) - 1, array_position(k.v, a.status) - 1,
        coalesce(array_position(o.v, a.marked_by_name) - 1, -1),
        case when a.updated_at is null then null else floor(extract(epoch from a.updated_at) / 60)::bigint end)
        order by a.attendance_date, a.id)
      from a), '[]'::jsonb))
  from k, s, o;
$$;
revoke all on function public.rpc_absensi_ringkas(uuid, date, date) from public, anon;
grant execute on function public.rpc_absensi_ringkas(uuid, date, date) to authenticated;

select public.catat_migrasi('2026_12_24_02_paket27_audit.sql');

notify pgrst, 'reload schema';

commit;

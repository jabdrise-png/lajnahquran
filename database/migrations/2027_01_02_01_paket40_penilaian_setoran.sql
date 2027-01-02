-- =====================================================================
-- 2027_01_02_01_paket40_penilaian_setoran.sql  (Paket 40, Tahap 1)
--
-- Komponen penilaian setoran yang diatur Admin, satu kelancaran per periode.
--  A. setoran_komponen: komponen per kelompok (ziyadah / murojaah). Jenis: kesalahan (per halaman/per setoran),
--     kualitas (skala sendiri), yatidak. Bawaan: Khoto kabir & Khoto shoghir, batasnya sama seperti sebelumnya.
--  B. fluency_rules: kolom nilai (0-100, untuk rata-rata) dan batas {komponen: maks.}. Kolom lama max_major/
--     max_minor tetap ada; perubahan dari aplikasi versi lama ikut disalin ke batas.
--  C. recitation_entries.nilai_komponen: isi komponen tiap setoran. Setoran lama (kosong) dibaca dari
--     major_mistakes/minor_mistakes. Predikat setoran lama TIDAK dihitung ulang.
--  D. period_recaps.kelancaran_nilai & penilaian: kelancaran periode = rata-rata nilai predikat semua setoran
--     (ziyadah + murojaah, Rasib ikut). Halaqah mode rekap memilih satu kelancaran langsung.
--  E. Hubungkan isian lama (mis. lancar/cukup/hancur) ke predikat; isian asli tidak diubah, bisa dibatalkan.
--  F. Pesan wali per setoran: variabel {penilaian}; templat bawaan disesuaikan.
--
-- Aman dijalankan ulang. Rollback:
--   jalankan ulang rpc_submit_recitation_entry, fn_hitung_rekap_santri, fn_antrian_setoran (2026_12_29_02),
--   fn_terapkan_hitung & rpc_simpan_form_periode (2026_11_30_04), fn_rekap_ikut_setoran (2026_11_29_02),
--   fn_kunci_tahun_ditutup (2026_12_03_02), fn_seed_reference_data (2026_12_27_01),
--   fn_validate_fluency_rule (2026_11_28_01), rpc_kelas_saya (2026_12_14_01), lalu:
--   update telegram_settings set setoran_template = replace(setoran_template, 'Penilaian: {penilaian}', 'Khoto kabir/shoghir: {kabir}/{shoghir}');
--   update period_recaps set kelancaran = null where kelancaran_asal is not null;
--   hapus kolom baru dan tabel setoran_komponen.
-- =====================================================================
begin;

-- A. Komponen ----------------------------------------------------------
create table if not exists public.setoran_komponen (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kelompok text not null check (kelompok in ('ziyadah', 'murojaah')),
  kode text check (kode in ('kabir', 'shoghir')),
  nama text not null check (btrim(nama) <> '' and length(nama) <= 60),
  jenis text not null check (jenis in ('kesalahan', 'kualitas', 'yatidak')),
  satuan text not null default 'per_halaman' check (satuan in ('per_halaman', 'per_setoran')),
  skala jsonb,
  urutan smallint not null default 100,
  aktif boolean not null default true,
  di_rekap boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.setoran_komponen is 'Paket 40: komponen penilaian setoran per lembaga. kode = komponen bawaan (khoto kabir/shoghir) untuk membaca setoran lama.';
create unique index if not exists setoran_komponen_nama_aktif on public.setoran_komponen (organization_id, kelompok, lower(btrim(nama))) where aktif;
create unique index if not exists setoran_komponen_kode on public.setoran_komponen (organization_id, kelompok, kode) where kode is not null;
alter table public.setoran_komponen enable row level security;
drop policy if exists setoran_komponen_select on public.setoran_komponen;
create policy setoran_komponen_select on public.setoran_komponen for select to authenticated
  using (public.get_role_for_org(organization_id) is not null);
revoke all on public.setoran_komponen from anon, authenticated;
grant select on public.setoran_komponen to authenticated;
grant all on public.setoran_komponen to service_role;

-- B, C, D. Kolom -------------------------------------------------------
alter table public.fluency_rules add column if not exists nilai numeric(5,2) check (nilai between 0 and 100);
alter table public.fluency_rules add column if not exists batas jsonb not null default '{}'::jsonb;
alter table public.recitation_entries add column if not exists nilai_komponen jsonb;
alter table public.period_recaps add column if not exists kelancaran_nilai numeric(5,2);
alter table public.period_recaps add column if not exists penilaian jsonb not null default '{}'::jsonb;
alter table public.period_recaps add column if not exists kelancaran_asal uuid;
alter table public.period_form_fields add column if not exists peta_kelancaran jsonb;
comment on column public.fluency_rules.nilai is 'Paket 40: nilai angka predikat (0-100) untuk rata-rata kelancaran.';
comment on column public.fluency_rules.batas is 'Paket 40: batas kesalahan per komponen {id komponen: maks.}; komponen yang tidak ada = tanpa batas.';
comment on column public.recitation_entries.nilai_komponen is 'Paket 40: {id komponen: angka}. Kosong = setoran lama (pakai major_mistakes/minor_mistakes).';
comment on column public.period_recaps.kelancaran_nilai is 'Paket 40: rata-rata nilai semua setoran (mode harian). Kosong = pakai nilai predikat kelancaran.';
comment on column public.period_recaps.penilaian is 'Paket 40: rincian (kelancaran ziyadah/murojaah & komponen). Tidak tampil di laporan.';
comment on column public.period_recaps.kelancaran_asal is 'Paket 40: kelancaran berasal dari isian lama ini (period_form_fields.id).';

create or replace function public.fn_seed_komponen(p_org uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.setoran_komponen (organization_id, kelompok, kode, nama, jenis, urutan)
  select p_org, g, k.kode, k.nama, 'kesalahan', k.u
  from unnest(array['ziyadah', 'murojaah']) g cross join (values ('kabir', 'Khoto kabir', 1), ('shoghir', 'Khoto shoghir', 2)) k(kode, nama, u)
  where not exists (select 1 from public.setoran_komponen x where x.organization_id = p_org);
$$;

-- Nilai awal predikat & salinan batas dari kolom lama
create or replace function public.fn_validate_fluency_rule()
returns trigger
language plpgsql
set search_path = public
as $$
declare v_atas numeric; v_bawah numeric;
begin
  new.predicate := btrim(new.predicate);
  if new.predicate = '' then
    raise exception 'Nama predikat wajib diisi.' using errcode = '22023';
  end if;
  new.batas := coalesce(new.batas, '{}'::jsonb);
  if new.is_repeat then
    new.batas := '{}'::jsonb;
  elsif tg_op = 'INSERT' or new.max_major is distinct from old.max_major or new.max_minor is distinct from old.max_minor then
    select new.batas || coalesce(jsonb_object_agg(k.id::text, case k.kode when 'kabir' then new.max_major else new.max_minor end), '{}'::jsonb)
    into new.batas
    from public.setoran_komponen k
    where k.organization_id = new.organization_id and k.kode is not null
      and case k.kode when 'kabir' then new.max_major else new.max_minor end is not null
      and not (tg_op = 'INSERT' and new.batas ? k.id::text);
  end if;
  if tg_op = 'INSERT' and not new.is_repeat and new.batas = '{}'::jsonb and exists (
      select 1 from public.setoran_komponen k where k.organization_id = new.organization_id and k.aktif and k.jenis = 'kesalahan') then
    raise exception 'Predikat "%" wajib punya batas kesalahan.', new.predicate using errcode = '22023';
  end if;
  if new.nilai is null then
    new.nilai := case lower(new.predicate) when 'mumtaz' then 95 when 'jayyid jiddan' then 85 when 'jayyid' then 75
                   when 'maqbul' then 65 when 'rasib' then 50 end;
    if new.nilai is null and new.is_repeat then new.nilai := 50; end if;
    if new.nilai is null then
      select min(f.nilai) into v_atas from public.fluency_rules f
        where f.organization_id = new.organization_id and f.id <> new.id and not f.is_repeat and f.sort_order <= new.sort_order;
      select max(f.nilai) into v_bawah from public.fluency_rules f
        where f.organization_id = new.organization_id and f.id <> new.id and (f.is_repeat or f.sort_order > new.sort_order);
      new.nilai := round((coalesce(v_atas, 100) + coalesce(v_bawah, 50)) / 2, 2);
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare v_org uuid; r record;
begin
  for v_org in select distinct organization_id from public.fluency_rules
               union select distinct organization_id from public.recitation_kinds loop
    perform public.fn_seed_komponen(v_org);
  end loop;
  -- Berurutan dari predikat terbaik, supaya nilai predikat buatan sendiri diisi di antara tetangganya
  for r in select id from public.fluency_rules where nilai is null order by organization_id, is_repeat desc, sort_order loop
    update public.fluency_rules f set
      nilai = null,
      batas = case when f.is_repeat then '{}'::jsonb else coalesce((
        select jsonb_object_agg(k.id::text, case k.kode when 'kabir' then f.max_major else f.max_minor end)
        from public.setoran_komponen k where k.organization_id = f.organization_id and k.kode is not null
          and case k.kode when 'kabir' then f.max_major else f.max_minor end is not null), '{}'::jsonb) end
    where f.id = r.id;
  end loop;
end $$;

-- Pembantu hitungan ----------------------------------------------------
create or replace function public.fn_kelompok_setoran(p_org uuid, p_kind text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select case when k.counts_as_murojaah and not coalesce(k.adds_memorization, false) then 'murojaah' else 'ziyadah' end
                   from public.recitation_kinds k where k.organization_id = p_org and k.code = p_kind), 'ziyadah');
$$;

-- Isi komponen satu setoran; setoran lama dibaca dari kolom khoto
create or replace function public.fn_nilai_setoran(p_org uuid, p_kelompok text, p_nilai jsonb, p_major int, p_minor int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(p_nilai, (select jsonb_object_agg(k.id::text, case k.kode when 'kabir' then coalesce(p_major, 0) else coalesce(p_minor, 0) end)
    from public.setoran_komponen k where k.organization_id = p_org and k.kelompok = p_kelompok and k.kode is not null), '{}'::jsonb);
$$;

create or replace function public.fn_predikat_komponen(p_org uuid, p_kelompok text, p_nilai jsonb, p_pages numeric)
returns table (predicate text, is_repeat boolean)
language sql stable security definer set search_path = public as $$
  select x.predicate, x.is_repeat from (
    select f.predicate, false as is_repeat, 0 as prio, f.sort_order as urut, f.nilai
    from public.fluency_rules f
    where f.organization_id = p_org and f.is_active and not f.is_repeat
      and not exists (
        select 1 from public.setoran_komponen k
        where k.organization_id = p_org and k.kelompok = p_kelompok and k.aktif and k.jenis = 'kesalahan'
          and (f.batas ->> k.id::text) is not null
          and coalesce((p_nilai ->> k.id::text)::numeric, 0)
              > (f.batas ->> k.id::text)::numeric * case when k.satuan = 'per_halaman' then greatest(1, coalesce(p_pages, 1)) else 1 end + 1e-9)
    union all
    select coalesce((select f.predicate from public.fluency_rules f
                     where f.organization_id = p_org and f.is_active and f.is_repeat order by f.sort_order limit 1), 'Rasib'), true, 1, 0, 0
  ) x
  where exists (select 1 from public.setoran_komponen k where k.organization_id = p_org and k.kelompok = p_kelompok and k.aktif and k.jenis = 'kesalahan')
  order by x.prio, x.urut, x.nilai desc
  limit 1;
$$;

-- Rata-rata nilai -> predikat; batas bawah tiap predikat = titik tengah dengan predikat di bawahnya
create or replace function public.fn_predikat_dari_nilai(p_org uuid, p_nilai numeric)
returns text language sql stable security definer set search_path = public as $$
  select x.predicate from (
    select f.predicate, f.nilai, ceil((f.nilai + lead(f.nilai) over (order by f.nilai desc, f.sort_order)) / 2) as dari
    from public.fluency_rules f where f.organization_id = p_org and f.is_active
  ) x
  where p_nilai is not null and p_nilai >= coalesce(x.dari, 0)
  order by x.nilai desc limit 1;
$$;

-- Periksa & rapikan isi komponen dari layar
create or replace function public.fn_bersihkan_komponen(p_org uuid, p_kelompok text, p_baru jsonb, p_lama jsonb, p_rekap boolean)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_out jsonb := '{}'::jsonb; v_key text; v_val jsonb; k public.setoran_komponen%rowtype; n numeric;
begin
  if p_baru is null or jsonb_typeof(p_baru) <> 'object' then return v_out; end if;
  for v_key, v_val in select * from jsonb_each(p_baru) loop
    select * into k from public.setoran_komponen where organization_id = p_org and id::text = v_key;
    if k.id is null or (p_kelompok is not null and k.kelompok <> p_kelompok) then
      raise exception 'Komponen penilaian sudah berubah. Muat ulang halaman.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_val) = 'null' then continue; end if;
    if jsonb_typeof(v_val) <> 'number' then
      raise exception 'Isian "%" harus berupa angka.', k.nama using errcode = '22023';
    end if;
    n := (v_val #>> '{}')::numeric;
    if (p_lama ->> v_key)::numeric is distinct from n then
      if not k.aktif then continue; end if;
      if p_rekap and (k.jenis = 'kesalahan' or not k.di_rekap) then continue; end if;
      if k.jenis = 'kesalahan' and (n < 0 or n <> trunc(n) or n > 9999) then
        raise exception 'Jumlah "%" harus bilangan bulat mulai dari 0.', k.nama using errcode = '22023';
      elsif k.jenis = 'yatidak' and n not in (0, 1) then
        raise exception 'Isian "%" harus Ya atau Tidak.', k.nama using errcode = '22023';
      elsif k.jenis = 'kualitas' and not exists (select 1 from jsonb_array_elements(k.skala) s where (s ->> 'nilai')::numeric = n) then
        raise exception 'Pilihan untuk "%" tidak tersedia. Muat ulang halaman.', k.nama using errcode = '22023';
      end if;
    end if;
    v_out := v_out || jsonb_build_object(v_key, n);
  end loop;
  return v_out;
end;
$$;

create or replace function public.fn_teks_penilaian(p_org uuid, p_nilai jsonb)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(k.nama || ' ' || case k.jenis
      when 'yatidak' then case when (p_nilai ->> k.id::text)::numeric = 1 then 'ya' else 'tidak' end
      when 'kualitas' then coalesce((select s ->> 'label' from jsonb_array_elements(k.skala) s where (s ->> 'nilai')::numeric = (p_nilai ->> k.id::text)::numeric limit 1),
                                    public.fn_angka_id((p_nilai ->> k.id::text)::numeric))
      else public.fn_angka_id((p_nilai ->> k.id::text)::numeric) end, ' · ' order by k.urutan, k.nama), '-')
  from public.setoran_komponen k
  where k.organization_id = p_org and (p_nilai ->> k.id::text) is not null;
$$;

-- Rincian satu santri dalam satu rentang: kelancaran per kelompok & rata-rata tiap komponen
create or replace function public.fn_ringkas_penilaian(p_org uuid, p_santri bigint, p_mulai date, p_selesai date)
returns jsonb language sql stable security definer set search_path = public as $$
  with e as (
    select g.kel, f.nilai as np, greatest(1, coalesce(r.calculated_pages, 1)) as hal,
           public.fn_nilai_setoran(p_org, g.kel, r.nilai_komponen, r.major_mistakes, r.minor_mistakes) as nk
    from public.recitation_entries r
    cross join lateral (select public.fn_kelompok_setoran(p_org, r.kind) as kel) g
    join public.fluency_rules f on f.organization_id = p_org and f.predicate = r.predicate
    where r.organization_id = p_org and r.santri_id = p_santri and r.status = 'accepted'
      and r.recitation_date between p_mulai and p_selesai
  ), kel as (
    select jsonb_object_agg(x.kel, jsonb_build_object('nilai', x.n, 'jumlah', x.j)) as j
    from (select kel, round(avg(np), 1) as n, count(*) as j from e group by kel) x
  ), komp as (
    select jsonb_object_agg(x.id, x.v) as j from (
      select k.id::text as id, case when k.jenis = 'yatidak' then round(100 * avg((e.nk ->> k.id::text)::numeric))
               when k.jenis = 'kesalahan' and k.satuan = 'per_halaman' then round(sum((e.nk ->> k.id::text)::numeric) / sum(e.hal), 2)
               else round(avg((e.nk ->> k.id::text)::numeric), 2) end as v
      from e join public.setoran_komponen k on k.organization_id = p_org and k.kelompok = e.kel and (e.nk ->> k.id::text) is not null
      group by k.id, k.jenis, k.satuan) x
  )
  select case when (select j from kel) is null then '{}'::jsonb
    else (select j from kel) || jsonb_build_object('komponen', coalesce((select j from komp), '{}'::jsonb)) end;
$$;

-- Hitung ulang kelancaran semua rekap mode harian (dipakai saat nilai predikat diubah)
create or replace function public.fn_segarkan_kelancaran(p_org uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform set_config('app.penilaian_sistem', 'on', true);
  update public.period_recaps pr
  set kelancaran_nilai = h.n, kelancaran = public.fn_predikat_dari_nilai(p_org, h.n)
  from (
    select x.id, round(avg(f.nilai), 1) as n
    from public.period_recaps x
    join public.evaluation_periods p on p.id = x.period_id
    join public.recitation_entries r on r.organization_id = p_org and r.santri_id = x.santri_id and r.status = 'accepted'
      and r.recitation_date between p.start_date and p.end_date
    join public.fluency_rules f on f.organization_id = p_org and f.predicate = r.predicate
    where x.organization_id = p_org and x.sumber = 'harian' and not (x.overrides ? 'kelancaran')
    group by x.id
  ) h
  where pr.id = h.id and (pr.kelancaran_nilai is distinct from h.n or pr.kelancaran is distinct from public.fn_predikat_dari_nilai(p_org, h.n));
  perform set_config('app.penilaian_sistem', '', true);
end;
$$;

-- Ganti nama predikat / nilai tidak memicu hitung ulang per baris
create or replace function public.fn_rekap_ikut_setoran()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid; v_santri bigint; v_date date; v_id uuid;
begin
  if public.fn_is_legacy_migration() or coalesce(current_setting('app.penilaian_sistem', true), '') = 'on' then return null; end if;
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

create or replace function public.fn_kunci_tahun_ditutup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_baris jsonb := to_jsonb(coalesce(new, old));
  v_lama jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_tahun bigint;
  v_tahun_lama bigint;
  v_cara text := coalesce(tg_argv[0], 'langsung');
begin
  -- Paket 40: ganti nama predikat & hubungkan isian lama berlaku juga untuk tahun yang sudah ditutup
  -- (isian asli tidak berubah). Penanda ini hanya bisa dipasang fungsi server.
  if auth.uid() is null or (tg_op = 'UPDATE' and coalesce(current_setting('app.penilaian_sistem', true), '') = 'on') then
    return coalesce(new, old);
  end if;

  if v_cara = 'langsung' then
    v_tahun := nullif(v_baris->>'academic_year_id', '')::bigint;
    v_tahun_lama := nullif(v_lama->>'academic_year_id', '')::bigint;
  elsif v_cara = 'sesi' then
    select s.academic_year_id into v_tahun from public.halaqah_sessions s where s.id = nullif(v_baris->>'session_id', '')::uuid;
  elsif v_cara = 'periode' then
    select p.academic_year_id into v_tahun from public.evaluation_periods p where p.id = nullif(v_baris->>'period_id', '')::uuid;
  end if;

  if (v_tahun is not null and public.fn_tahun_ditutup(v_tahun))
     or (v_tahun_lama is not null and public.fn_tahun_ditutup(v_tahun_lama)) then
    raise exception 'Tahun ajaran ini sudah ditutup. Data tidak bisa diubah. Admin dapat membuka kembali tahun ajaran di menu Tahun Ajaran bila perlu koreksi.'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

-- C. Simpan setoran ----------------------------------------------------
drop function if exists public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text, text, boolean);
create or replace function public.rpc_submit_recitation_entry(p_santri_id bigint, p_halaqah_id bigint, p_recitation_date date, p_session_slot text, p_kind text, p_surah_start_no integer, p_ayah_start integer, p_surah_end_no integer, p_ayah_end integer, p_calculated_pages numeric DEFAULT NULL::numeric, p_minor_mistakes integer DEFAULT 0, p_major_mistakes integer DEFAULT 0, p_predicate text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text, p_existing_entry_id uuid DEFAULT NULL::uuid, p_session_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_predikat_manual text DEFAULT NULL::text, p_sisi text DEFAULT NULL::text, p_mengulang boolean DEFAULT false, p_nilai jsonb DEFAULT NULL::jsonb)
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
   v_kel text;
   v_nilai jsonb;
   v_mj int := 0;
   v_mn int := 0;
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
     v_pages := 0; v_pp := null; v_pr := false; v_sistem := null; v_manual := false; v_nilai := '{}'::jsonb;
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
     -- Paket 40: komponen penilaian lembaga; aplikasi versi lama hanya mengirim khoto kabir & shoghir
     v_kel := public.fn_kelompok_setoran(v_org, v_kind);
     if p_nilai is null then
       v_nilai := public.fn_nilai_setoran(v_org, v_kel, null, p_major_mistakes, p_minor_mistakes);
       v_mj := coalesce(p_major_mistakes, 0); v_mn := coalesce(p_minor_mistakes, 0);
     else
       v_nilai := public.fn_bersihkan_komponen(v_org, v_kel, p_nilai,
         (select public.fn_nilai_setoran(v_org, v_kel, e.nilai_komponen, e.major_mistakes, e.minor_mistakes)
          from public.recitation_entries e where e.id = p_existing_entry_id and e.organization_id = v_org), false);
       select coalesce(max((v_nilai ->> k.id::text)::numeric) filter (where k.kode = 'kabir'), 0)::int,
              coalesce(max((v_nilai ->> k.id::text)::numeric) filter (where k.kode = 'shoghir'), 0)::int
       into v_mj, v_mn
       from public.setoran_komponen k where k.organization_id = v_org and k.kelompok = v_kel and k.kode is not null;
     end if;
     select * into v_pred from public.fn_predikat_komponen(v_org, v_kel, v_nilai, v_pages);
     -- Paket 29: predikat boleh dipilih manual oleh musammi'/admin (harus dari Tabel Kelancaran lembaga)
     v_pp := v_pred.predicate; v_pr := coalesce(v_pred.is_repeat, false); v_sistem := v_pred.predicate;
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
     if v_pp is null then
       raise exception 'Pilih predikat kelancaran dulu.' using errcode = '22023';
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
         minor_mistakes = v_mn,
         major_mistakes = v_mj,
         nilai_komponen = v_nilai,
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
         'calculated_pages', v_pages, 'major_mistakes', v_mj, 'minor_mistakes', v_mn, 'nilai_komponen', v_nilai,
         'predicate', v_pp, 'is_repeat', v_pr),
       v_caller, v_caller
     );
     v_id := v_existing.id;
   else
     insert into public.recitation_entries (
       organization_id, academic_year_id, session_id, halaqah_id, santri_id,
       recitation_date, session_slot, kind,
       surah_start_no, ayah_start, surah_end_no, ayah_end, mengulang,
       calculated_pages, minor_mistakes, major_mistakes, nilai_komponen, predicate, is_repeat, predikat_sistem, predikat_manual, notes,
       status, revision_no, idempotency_key, created_by
     ) values (
       v_org, v_year, v_session, p_halaqah_id, p_santri_id,
       p_recitation_date, p_session_slot, v_kind,
       v_s1, v_a1, v_s2, v_a2, v_ulang,
       v_pages, v_mn, v_mj, v_nilai, v_pp, v_pr, v_sistem, v_manual, v_catatan,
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
revoke all on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text, text, boolean, jsonb) from public, anon;
grant execute on function public.rpc_submit_recitation_entry(bigint, bigint, date, text, text, integer, integer, integer, integer, numeric, integer, integer, text, text, text, text, uuid, uuid, text, text, text, boolean, jsonb) to authenticated, service_role;

-- D. Rekap periode -----------------------------------------------------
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
  v_nilai numeric;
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

  -- Paket 40: kelancaran = rata-rata nilai predikat semua setoran periode ini (Rasib ikut)
  select round(avg(f.nilai), 1) into v_nilai
  from public.recitation_entries r
  join public.fluency_rules f on f.organization_id = v_per.organization_id and f.predicate = r.predicate
  where r.organization_id = v_per.organization_id and r.santri_id = p_santri and r.status = 'accepted'
    and r.recitation_date between v_per.start_date and v_per.end_date;
  v_kel := public.fn_predikat_dari_nilai(v_per.organization_id, v_nilai);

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
    'kelancaran', v_kel, 'kelancaran_nilai', v_nilai,
    'penilaian', public.fn_ringkas_penilaian(v_per.organization_id, p_santri, v_per.start_date, v_per.end_date),
    'hadir_count', v_hadir, 'kehadiran_total', v_jml,
    'kehadiran_persen', case when v_jml > 0 then round(100.0 * v_hadir / v_jml, 2) end
  );
end;
$$;

create or replace function public.fn_terapkan_hitung(p_recap uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.period_recaps%rowtype;
  v jsonb;
begin
  select * into r from public.period_recaps where id = p_recap;
  if r.id is null or r.sumber = 'migrasi' then return; end if;
  v := public.fn_hitung_rekap_santri(r.period_id, r.santri_id);
  if v is null then return; end if;
  if r.sumber = 'harian' then
    update public.period_recaps set
      ziyadah_pages = case when overrides ? 'ziyadah' then ziyadah_pages else (v->>'ziyadah_pages')::numeric end,
      murojaah_pages = case when overrides ? 'murojaah' then murojaah_pages else (v->>'murojaah_pages')::numeric end,
      posisi_maju_surah = case when overrides ? 'posisi' then posisi_maju_surah else (v->>'posisi_maju_surah')::smallint end,
      posisi_maju_ayah = case when overrides ? 'posisi' then posisi_maju_ayah else (v->>'posisi_maju_ayah')::smallint end,
      posisi_mundur_surah = case when overrides ? 'posisi' then posisi_mundur_surah else (v->>'posisi_mundur_surah')::smallint end,
      posisi_mundur_ayah = case when overrides ? 'posisi' then posisi_mundur_ayah else (v->>'posisi_mundur_ayah')::smallint end,
      total_pages = case when overrides ? 'posisi' then total_pages else (v->>'total_pages')::numeric end,
      total_juz = case when overrides ? 'posisi' then total_juz else (v->>'total_juz')::numeric end,
      kelancaran = case when overrides ? 'kelancaran' then kelancaran else v->>'kelancaran' end,
      kelancaran_nilai = case when overrides ? 'kelancaran' then null else (v->>'kelancaran_nilai')::numeric end,
      penilaian = coalesce(v->'penilaian', '{}'::jsonb),
      hadir_count = (v->>'hadir_count')::int,
      kehadiran_total = (v->>'kehadiran_total')::int,
      kehadiran_persen = (v->>'kehadiran_persen')::numeric,
      computed_at = now()
    where id = r.id;
  else
    -- Mode Rekap: kehadiran selalu dari absensi (tidak bisa diisi manual)
    update public.period_recaps set
      hadir_count = (v->>'hadir_count')::int,
      kehadiran_total = (v->>'kehadiran_total')::int,
      kehadiran_persen = (v->>'kehadiran_persen')::numeric,
      computed_at = now()
    where id = r.id;
  end if;
end;
$$;

create or replace function public.rpc_simpan_form_periode(
  p_period uuid,
  p_halaqah bigint,
  p_rows jsonb,
  p_activity jsonb default null,
  p_kirim boolean default false,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_per public.evaluation_periods%rowtype;
  v_form public.period_forms%rowtype;
  v_admin boolean;
  v_koreksi boolean;
  v_perlu_alasan boolean := false;
  v_item jsonb;
  v_sid bigint;
  r public.period_recaps%rowtype;
  n public.period_recaps%rowtype;
  v_over jsonb;
  v_count int := 0;
  v_kurang int;
  v_status text;
  v_max int;
  v_key text;
begin
  if auth.uid() is null then raise exception 'Unauthorized'; end if;
  select * into v_per from public.evaluation_periods where id = p_period;
  if v_per.id is null then raise exception 'Periode tidak ditemukan.'; end if;
  if not public.fn_pegang_halaqah_periode(v_per.organization_id, p_halaqah, v_per.id) then
    raise exception 'Akses ditolak: Anda tidak memegang halaqah ini pada periode tersebut.' using errcode = '42501';
  end if;
  if v_per.needs_review then
    raise exception 'Tanggal periode "%" perlu dicek Admin dulu.', v_per.name using errcode = '22023';
  end if;
  if p_rows is not null and jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Data rekap tidak valid.';
  end if;
  v_admin := coalesce(public.is_admin_of_org(v_per.organization_id), false);
  v_form := public.fn_siapkan_form(v_per.id, p_halaqah);
  if v_form.status = 'submitted' and not v_admin then
    raise exception 'Form periode ini sudah dikirim. Perbaikan dilakukan oleh Admin.' using errcode = '42501';
  end if;
  v_koreksi := v_form.status = 'submitted';

  for v_item in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_sid := nullif(v_item->>'santri_id', '')::bigint;
    select * into r from public.period_recaps where period_id = v_per.id and santri_id = v_sid and form_id = v_form.id;
    if r.id is null then
      raise exception 'Santri % tidak termasuk rekap halaqah ini pada periode tersebut.', coalesce(v_sid::text, '?');
    end if;
    n := r;
    v_over := r.overrides;
    if v_item ? 'reset_overrides' and (v_item->>'reset_overrides')::boolean then
      if not v_admin then raise exception 'Hanya Admin yang bisa mengembalikan isian ke hitungan otomatis.' using errcode = '42501'; end if;
      v_over := '{}'::jsonb;
      v_perlu_alasan := true;
    end if;

    -- Nilai isian sistem dari kiriman (hanya kunci yang dikirim)
    if v_item ? 'ziyadah_pages' then n.ziyadah_pages := nullif(v_item->>'ziyadah_pages', '')::numeric; end if;
    if v_item ? 'murojaah_pages' then n.murojaah_pages := nullif(v_item->>'murojaah_pages', '')::numeric; end if;
    if v_item ? 'posisi_maju_surah' or v_item ? 'posisi_mundur_surah' then
      n.posisi_maju_surah := nullif(v_item->>'posisi_maju_surah', '')::smallint;
      n.posisi_maju_ayah := nullif(v_item->>'posisi_maju_ayah', '')::smallint;
      n.posisi_mundur_surah := nullif(v_item->>'posisi_mundur_surah', '')::smallint;
      n.posisi_mundur_ayah := nullif(v_item->>'posisi_mundur_ayah', '')::smallint;
    end if;
    if v_item ? 'total_juz' then n.total_juz := nullif(v_item->>'total_juz', '')::numeric; n.total_pages := round(n.total_juz * 20, 2); end if;
    if v_item ? 'kelancaran' then n.kelancaran := nullif(btrim(v_item->>'kelancaran'), ''); end if;
    -- Paket 40: komponen kualitas / ya-tidak, hanya halaqah mode rekap
    if v_item ? 'penilaian' and r.sumber <> 'harian' then
      n.penilaian := jsonb_build_object('komponen',
        public.fn_bersihkan_komponen(v_per.organization_id, null, v_item->'penilaian', r.penilaian->'komponen', true));
    end if;
    if n.kelancaran is distinct from r.kelancaran then n.kelancaran_asal := null; n.kelancaran_nilai := null; end if;
    -- Kehadiran selalu dihitung dari absensi (keputusan 26-11-2026): tidak bisa diisi manual
    if v_item ? 'kehadiran_persen' and nullif(v_item->>'kehadiran_persen', '') is not null
       and nullif(v_item->>'kehadiran_persen', '')::numeric is distinct from r.kehadiran_persen then
      raise exception 'Kehadiran dihitung otomatis dari absensi dan tidak bisa diisi manual. Perbaiki lewat menu Absensi.' using errcode = '22023';
    end if;

    if coalesce(n.ziyadah_pages, 0) < 0 or coalesce(n.murojaah_pages, 0) < 0 then
      raise exception 'Ziyadah dan murojaah tidak boleh negatif.' using errcode = '22023';
    end if;
    foreach v_key in array array['maju', 'mundur'] loop
      if (v_key = 'maju' and n.posisi_maju_surah is not null) or (v_key = 'mundur' and n.posisi_mundur_surah is not null) then
        select s.ayah_count into v_max from public.quran_surahs s
        where s.no = case when v_key = 'maju' then n.posisi_maju_surah else n.posisi_mundur_surah end;
        if v_max is null then raise exception 'Nomor surat posisi hafalan tidak valid.' using errcode = '22023'; end if;
        if coalesce(case when v_key = 'maju' then n.posisi_maju_ayah else n.posisi_mundur_ayah end, 0) < 1
           or coalesce(case when v_key = 'maju' then n.posisi_maju_ayah else n.posisi_mundur_ayah end, 0) > v_max then
          raise exception 'Ayat posisi hafalan harus 1–% untuk surat %.', v_max,
            case when v_key = 'maju' then n.posisi_maju_surah else n.posisi_mundur_surah end using errcode = '22023';
        end if;
      end if;
    end loop;
    if n.kelancaran is not null and not exists (
         select 1 from public.fluency_rules f where f.organization_id = v_per.organization_id and f.predicate = n.kelancaran) then
      raise exception 'Kelancaran "%" tidak ada di Tabel Kelancaran.', n.kelancaran using errcode = '22023';
    end if;

    if r.sumber = 'harian' then
      -- Mode Harian: isian sistem otomatis; hanya Admin yang boleh mengoreksi (beralasan)
      if n.ziyadah_pages is distinct from r.ziyadah_pages
         or n.murojaah_pages is distinct from r.murojaah_pages
         or n.posisi_maju_surah is distinct from r.posisi_maju_surah or n.posisi_maju_ayah is distinct from r.posisi_maju_ayah
         or n.posisi_mundur_surah is distinct from r.posisi_mundur_surah or n.posisi_mundur_ayah is distinct from r.posisi_mundur_ayah
         or (v_item ? 'total_juz' and n.total_juz is distinct from r.total_juz)
         or n.kelancaran is distinct from r.kelancaran then
        if not v_admin then
          raise exception 'Isian sistem Mode Harian terisi otomatis dari setoran & absensi harian. Perbaiki lewat setoran harian, atau minta Admin.' using errcode = '42501';
        end if;
        v_perlu_alasan := true;
        if n.ziyadah_pages is distinct from r.ziyadah_pages then v_over := v_over || '{"ziyadah": true}'; end if;
        if n.murojaah_pages is distinct from r.murojaah_pages then v_over := v_over || '{"murojaah": true}'; end if;
        if n.posisi_maju_surah is distinct from r.posisi_maju_surah or n.posisi_maju_ayah is distinct from r.posisi_maju_ayah
           or n.posisi_mundur_surah is distinct from r.posisi_mundur_surah or n.posisi_mundur_ayah is distinct from r.posisi_mundur_ayah
           or (v_item ? 'total_juz' and n.total_juz is distinct from r.total_juz) then
          v_over := v_over || '{"posisi": true}';
        end if;
        if n.kelancaran is distinct from r.kelancaran then v_over := v_over || '{"kelancaran": true}'; end if;
      end if;
    else
      if v_koreksi and (n.ziyadah_pages is distinct from r.ziyadah_pages or n.murojaah_pages is distinct from r.murojaah_pages
         or n.kelancaran is distinct from r.kelancaran
         or coalesce(n.penilaian->'komponen', '{}'::jsonb) is distinct from coalesce(r.penilaian->'komponen', '{}'::jsonb)
         or n.posisi_maju_surah is distinct from r.posisi_maju_surah
         or n.posisi_maju_ayah is distinct from r.posisi_maju_ayah or n.posisi_mundur_surah is distinct from r.posisi_mundur_surah
         or n.posisi_mundur_ayah is distinct from r.posisi_mundur_ayah) then
        v_perlu_alasan := true;
      end if;
    end if;

    -- Total hafalan dari posisi
    if (n.posisi_maju_surah is not null or n.posisi_mundur_surah is not null)
       and (n.posisi_maju_surah is distinct from r.posisi_maju_surah or n.posisi_maju_ayah is distinct from r.posisi_maju_ayah
            or n.posisi_mundur_surah is distinct from r.posisi_mundur_surah or n.posisi_mundur_ayah is distinct from r.posisi_mundur_ayah
            or r.total_pages is null) then
      select t.halaman, t.juz into n.total_pages, n.total_juz
      from public.fn_total_hafalan(n.posisi_maju_surah, n.posisi_maju_ayah, n.posisi_mundur_surah, n.posisi_mundur_ayah) t;
    end if;

    if v_item ? 'free_answers' then
      n.free_answers := public.fn_bersihkan_jawaban(v_per.organization_id, 'santri', v_item->'free_answers', r.free_answers);
      if v_koreksi and n.free_answers is distinct from r.free_answers then v_perlu_alasan := true; end if;
    end if;
    if v_item ? 'notes' then
      n.notes := nullif(btrim(v_item->>'notes'), '');
      if v_koreksi and n.notes is distinct from r.notes then v_perlu_alasan := true; end if;
    end if;

    update public.period_recaps set
      ziyadah_pages = n.ziyadah_pages, murojaah_pages = n.murojaah_pages,
      posisi_maju_surah = n.posisi_maju_surah, posisi_maju_ayah = n.posisi_maju_ayah,
      posisi_mundur_surah = n.posisi_mundur_surah, posisi_mundur_ayah = n.posisi_mundur_ayah,
      total_pages = n.total_pages, total_juz = n.total_juz,
      kelancaran = n.kelancaran, kelancaran_nilai = n.kelancaran_nilai, kelancaran_asal = n.kelancaran_asal, penilaian = n.penilaian,
      free_answers = n.free_answers, notes = n.notes, overrides = v_over,
      updated_by = auth.uid(), updated_at = now()
    where id = r.id;
    -- Kunci override dicabut → isi lagi dari hitungan otomatis
    if v_over is distinct from r.overrides then
      perform public.fn_terapkan_hitung(r.id);
    end if;
    v_count := v_count + 1;
  end loop;

  if p_activity is not null then
    update public.period_forms
    set activity_answers = public.fn_bersihkan_jawaban(v_per.organization_id, 'kegiatan', p_activity, activity_answers)
    where id = v_form.id and activity_answers is distinct from
      public.fn_bersihkan_jawaban(v_per.organization_id, 'kegiatan', p_activity, activity_answers);
    if found and v_koreksi then v_perlu_alasan := true; end if;
  end if;

  if v_perlu_alasan and not public.fn_alasan_valid(p_reason) then
    raise exception 'Koreksi rekap periode wajib menyertakan alasan yang jelas (minimal 5 karakter).' using errcode = '22023';
  end if;

  if p_kirim and v_form.status <> 'submitted' then
    select count(*) into v_kurang from public.period_recaps
    where form_id = v_form.id and sumber <> 'harian'
      and (ziyadah_pages is null or murojaah_pages is null or kelancaran is null
           or (posisi_maju_surah is null and posisi_mundur_surah is null and total_pages is null));
    if v_kurang > 0 then
      raise exception 'Belum bisa dikirim: % santri belum lengkap isian sistemnya (ziyadah, murojaah, posisi hafalan, kelancaran).', v_kurang
        using errcode = '22023';
    end if;
    v_status := 'submitted';
  elsif v_form.status = 'belum_diisi' then
    v_status := 'draft';
  else
    v_status := v_form.status;
  end if;

  update public.period_forms set
    status = v_status,
    submitted_at = case when v_status = 'submitted' and v_form.status <> 'submitted' then now() else submitted_at end,
    submitted_by = case when v_status = 'submitted' and v_form.status <> 'submitted' then auth.uid() else submitted_by end,
    updated_by = auth.uid(), updated_at = now()
  where id = v_form.id;

  if v_perlu_alasan or v_koreksi or (v_status = 'submitted' and v_form.status <> 'submitted') then
    insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, reason, after_state)
    values (v_per.organization_id, auth.uid(), public.get_role_for_org(v_per.organization_id),
      case when v_koreksi or v_perlu_alasan then 'correct_period_form' else 'submit_period_form' end,
      'period_forms', v_form.id::text, nullif(btrim(coalesce(p_reason, '')), ''),
      jsonb_build_object('period_id', v_per.id, 'halaqah_id', p_halaqah, 'status', v_status, 'rows', v_count));
  end if;

  return jsonb_build_object('form_id', v_form.id, 'status', v_status, 'updated_count', v_count);
end;
$$;

create or replace function public.rpc_kelas_saya(p_academic_year_id bigint DEFAULT NULL::bigint)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE SECURITY DEFINER
  SET search_path TO 'public'
 AS $function$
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
    -- Paket 40: daftar predikat untuk kolom Kelancaran
    'predikat', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'predicate', f.predicate, 'nilai', f.nilai, 'sort_order', f.sort_order,
                            'is_repeat', f.is_repeat, 'is_active', f.is_active) order by f.sort_order)
                   from public.fluency_rules f where f.organization_id = v_wali.organization_id), '[]'::jsonb),
     'periode', coalesce((select jsonb_agg(to_jsonb(p) order by p.start_date)
                    from (select id, academic_year_id, name, start_date, end_date, needs_review from public.evaluation_periods
                           where organization_id = v_wali.organization_id
                             and (academic_year_id = v_tahun or id = any(v_periode_tanpa_tahun))) p), '[]'::jsonb),
     -- rekap hanya periode yang beririsan dengan masa santri di kelas ini
     'recaps', coalesce((select jsonb_agg(jsonb_build_object(
                      'id', r.id, 'period_id', r.period_id, 'santri_id', r.santri_id, 'halaqah_id', r.halaqah_id,
                      'ziyadah_pages', r.ziyadah_pages, 'murojaah_pages', r.murojaah_pages, 'total_juz', r.total_juz,
                      'kelancaran', r.kelancaran, 'kelancaran_nilai', r.kelancaran_nilai, 'hadir_count', r.hadir_count, 'kehadiran_total', r.kehadiran_total, 'hari_halaqah', r.hari_halaqah,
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
 $function$;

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

  -- Paket 40: komponen penilaian bawaan (hanya bila lembaga belum punya)
  perform public.fn_seed_komponen(p_org);

  -- Fase 3: Tabel Kelancaran bawaan (spesifikasi bagian 5; bisa diubah Admin)
  if not exists (select 1 from public.fluency_rules where organization_id = p_org) then
  insert into public.fluency_rules (organization_id, predicate, sort_order, max_major, max_minor, is_repeat)
  values
    (p_org, 'Mumtaz',        1, 0,    1,    false),
    (p_org, 'Jayyid Jiddan', 2, 1,    3,    false),
    (p_org, 'Jayyid',        3, 1,    4,    false),
    (p_org, 'Maqbul',        4, 2,    5,    false),
    (p_org, 'Rasib',         5, null, null, true)
  on conflict (organization_id, predicate) do nothing;
  end if;
end;
$$;

-- F. Pesan wali per setoran --------------------------------------------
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
      'keterangan', v_vars->>'catatan',
      'penilaian', case when new.predicate is null then '-' else public.fn_teks_penilaian(new.organization_id,
        public.fn_nilai_setoran(new.organization_id, public.fn_kelompok_setoran(new.organization_id, new.kind),
          new.nilai_komponen, new.major_mistakes, new.minor_mistakes)) end);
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
alter table public.telegram_settings alter column setoran_template set default
  E'Assalamu''alaikum. Setoran {jenis} ananda {nama_santri} ({halaqah})\n{tanggal}, {waktu}\nSurat: {surat}\nHalaman: {halaman}\nPenilaian: {penilaian}\nPredikat: {predikat}{ulang}\nCatatan: {catatan}\n— {lembaga}';
update public.telegram_settings
set setoran_template = replace(setoran_template, 'Khoto kabir/shoghir: {kabir}/{shoghir}', 'Penilaian: {penilaian}')
where setoran_template like '%Khoto kabir/shoghir: {kabir}/{shoghir}%';


-- RPC pengaturan (Admin) ------------------------------------------------
create or replace function public.fn_org_admin_penilaian()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := public.get_my_org_id();
begin
  if auth.uid() is null or v_org is null or not coalesce(public.is_admin_of_org(v_org), false) then
    raise exception 'Pengaturan penilaian hanya bisa diubah Admin lembaga.' using errcode = '42501';
  end if;
  return v_org;
end;
$$;

create or replace function public.fn_komponen_dipakai(p_id uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select (select count(*) from public.recitation_entries e
          where e.organization_id = k.organization_id and e.nilai_komponen ? k.id::text)
       + (select case when k.kode is null then 0 else count(*) end from public.recitation_entries e
          where k.kode is not null and e.organization_id = k.organization_id and e.nilai_komponen is null and e.predicate is not null
            and public.fn_kelompok_setoran(k.organization_id, e.kind) = k.kelompok)
       + (select count(*) from public.period_recaps r
          where r.organization_id = k.organization_id and r.sumber = 'rekap' and (r.penilaian->'komponen') ? k.id::text)
  from public.setoran_komponen k where k.id = p_id;
$$;

create or replace function public.rpc_pakai_komponen()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(k.id::text, public.fn_komponen_dipakai(k.id)), '{}'::jsonb)
  from public.setoran_komponen k where k.organization_id = public.fn_org_admin_penilaian();
$$;

create or replace function public.fn_cek_skala(p_skala jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare v jsonb;
begin
  if p_skala is null or jsonb_typeof(p_skala) <> 'array' or jsonb_array_length(p_skala) not between 2 and 10 then
    raise exception 'Skala harus berisi 2 sampai 10 pilihan.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_skala) s where nullif(btrim(s ->> 'label'), '') is null or jsonb_typeof(s -> 'nilai') is distinct from 'number') then
    raise exception 'Setiap pilihan skala wajib punya nama dan nilai.' using errcode = '22023';
  end if;
  if (select count(distinct (s ->> 'nilai')::numeric) < count(*) or count(distinct lower(btrim(s ->> 'label'))) < count(*) from jsonb_array_elements(p_skala) s) then
    raise exception 'Nama dan nilai pilihan skala tidak boleh kembar.' using errcode = '22023';
  end if;
  select jsonb_agg(jsonb_build_object('label', btrim(s ->> 'label'), 'nilai', (s ->> 'nilai')::numeric) order by (s ->> 'nilai')::numeric desc)
  into v from jsonb_array_elements(p_skala) s;
  return v;
end;
$$;

create or replace function public.rpc_simpan_komponen(p_id uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_penilaian();
  k public.setoran_komponen%rowtype;
  v_nama text := btrim(coalesce(p_data->>'nama', ''));
  v_jenis text := p_data->>'jenis';
  v_kel text := p_data->>'kelompok';
  v_id uuid;
begin
  if v_nama = '' then raise exception 'Nama komponen wajib diisi.' using errcode = '22023'; end if;
  if p_id is not null then
    select * into k from public.setoran_komponen where id = p_id and organization_id = v_org for update;
    if k.id is null then raise exception 'Komponen tidak ditemukan. Muat ulang halaman.' using errcode = '22023'; end if;
    v_kel := k.kelompok;
    if v_jenis is distinct from k.jenis and public.fn_komponen_dipakai(k.id) > 0 then
      raise exception 'Cara menilai "%" tidak bisa diganti karena sudah dipakai.', k.nama using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.setoran_komponen x where x.organization_id = v_org and x.kelompok = v_kel and x.aktif
             and lower(btrim(x.nama)) = lower(v_nama) and x.id is distinct from p_id) then
    raise exception 'Komponen "%" sudah ada di %.', v_nama, v_kel using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.setoran_komponen (organization_id, kelompok, nama, jenis, satuan, skala, di_rekap, urutan)
    values (v_org, v_kel, v_nama, v_jenis, coalesce(p_data->>'satuan', 'per_halaman'),
      case when v_jenis = 'kualitas' then public.fn_cek_skala(p_data->'skala') end, coalesce((p_data->>'di_rekap')::boolean, true),
      coalesce((select max(urutan) from public.setoran_komponen where organization_id = v_org and kelompok = v_kel), 0) + 1)
    returning id into v_id;
  else
    update public.setoran_komponen set nama = v_nama, jenis = v_jenis, satuan = coalesce(p_data->>'satuan', satuan),
      skala = case when v_jenis = 'kualitas' then public.fn_cek_skala(p_data->'skala') end,
      di_rekap = coalesce((p_data->>'di_rekap')::boolean, di_rekap), aktif = coalesce((p_data->>'aktif')::boolean, aktif), updated_at = now()
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Komponen terpakai diarsipkan (datanya tetap), yang belum dipakai dihapus
create or replace function public.rpc_hapus_komponen(p_id uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.fn_org_admin_penilaian();
begin
  if not exists (select 1 from public.setoran_komponen where id = p_id and organization_id = v_org) then
    raise exception 'Komponen tidak ditemukan. Muat ulang halaman.' using errcode = '22023';
  end if;
  if public.fn_komponen_dipakai(p_id) > 0 then
    update public.setoran_komponen set aktif = false, updated_at = now() where id = p_id;
    return 'diarsipkan';
  end if;
  update public.fluency_rules set batas = batas - p_id::text where organization_id = v_org and batas ? p_id::text;
  delete from public.setoran_komponen where id = p_id;
  return 'dihapus';
end;
$$;

-- Ganti seluruh komponen satu kelompok (templat / salin). batas: [per predikat bukan ulang, urut terbaik]
create or replace function public.rpc_ganti_komponen(p_kelompok text, p_komponen jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.fn_org_admin_penilaian(); v_item jsonb; v_id uuid; v_baru uuid[] := '{}'; v_i int := 0; r record;
begin
  if p_kelompok not in ('ziyadah', 'murojaah') or jsonb_typeof(p_komponen) <> 'array' or jsonb_array_length(p_komponen) = 0 then
    raise exception 'Daftar komponen tidak valid.' using errcode = '22023';
  end if;
  -- lepaskan dulu nama yang aktif, lalu pakai lagi komponen yang nama & jenisnya sama
  update public.setoran_komponen set aktif = false, updated_at = now() where organization_id = v_org and kelompok = p_kelompok and aktif;
  for v_item in select * from jsonb_array_elements(p_komponen) loop
    v_i := v_i + 1;
    select id into v_id from public.setoran_komponen where organization_id = v_org and kelompok = p_kelompok
      and lower(btrim(nama)) = lower(btrim(v_item->>'nama')) and jenis = v_item->>'jenis' and not id = any (v_baru)
      order by kode nulls last, updated_at desc limit 1;
    if v_id is null then
      insert into public.setoran_komponen (organization_id, kelompok, nama, jenis, satuan, skala, di_rekap, urutan)
      values (v_org, p_kelompok, btrim(v_item->>'nama'), v_item->>'jenis', coalesce(v_item->>'satuan', 'per_halaman'),
        case when v_item->>'jenis' = 'kualitas' then public.fn_cek_skala(v_item->'skala') end, coalesce((v_item->>'di_rekap')::boolean, true), v_i)
      returning id into v_id;
    else
      update public.setoran_komponen set aktif = true, urutan = v_i, satuan = coalesce(v_item->>'satuan', satuan),
        skala = case when jenis = 'kualitas' then public.fn_cek_skala(v_item->'skala') end,
        di_rekap = coalesce((v_item->>'di_rekap')::boolean, di_rekap), updated_at = now() where id = v_id;
    end if;
    v_baru := v_baru || v_id;
    if v_item->>'jenis' = 'kesalahan' then
      for r in select id, (row_number() over (order by sort_order) - 1)::int as i from public.fluency_rules
               where organization_id = v_org and is_active and not is_repeat loop
        update public.fluency_rules f set batas = case
            when jsonb_typeof(coalesce(v_item->'batas'->r.i, v_item->'batas'->-1)) = 'number'
              then f.batas || jsonb_build_object(v_id::text, coalesce(v_item->'batas'->r.i, v_item->'batas'->-1))
            else f.batas - v_id::text end
        where f.id = r.id;
      end loop;
    end if;
  end loop;
  for v_id in select id from public.setoran_komponen where organization_id = v_org and kelompok = p_kelompok and not aktif loop
    if public.fn_komponen_dipakai(v_id) = 0 then perform public.rpc_hapus_komponen(v_id); end if;
  end loop;
end;
$$;

create or replace function public.fn_urutkan_predikat(p_org uuid)
returns void language sql security definer set search_path = public as $$
  update public.fluency_rules f set sort_order = x.n
  from (select id, row_number() over (order by is_active desc, is_repeat, nilai desc, sort_order) as n
        from public.fluency_rules where organization_id = p_org) x
  where x.id = f.id and f.sort_order is distinct from x.n;
$$;

create or replace function public.rpc_simpan_predikat(p_id uuid, p_nama text, p_nilai numeric, p_batas jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_org uuid := public.fn_org_admin_penilaian();
  f public.fluency_rules%rowtype;
  v_nama text := btrim(coalesce(p_nama, ''));
  v_id uuid := p_id;
  v_batas jsonb;
begin
  if v_nama = '' then raise exception 'Nama predikat wajib diisi.' using errcode = '22023'; end if;
  if p_nilai is null or p_nilai < 0 or p_nilai > 100 then raise exception 'Nilai predikat harus 0 sampai 100.' using errcode = '22023'; end if;
  if v_id is null then -- nama yang pernah dipakai diaktifkan lagi
    select id into v_id from public.fluency_rules where organization_id = v_org and lower(btrim(predicate)) = lower(v_nama) and not is_active;
  end if;
  if exists (select 1 from public.fluency_rules x where x.organization_id = v_org and lower(btrim(x.predicate)) = lower(v_nama) and x.id is distinct from v_id) then
    raise exception 'Predikat "%" sudah ada.', v_nama using errcode = '23505';
  end if;
  if v_id is not null then
    select * into f from public.fluency_rules where id = v_id and organization_id = v_org for update;
    if f.id is null then raise exception 'Predikat tidak ditemukan. Muat ulang halaman.' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.fluency_rules x where x.organization_id = v_org and x.is_active and x.id is distinct from v_id and x.nilai = p_nilai) then
    raise exception 'Nilai % sudah dipakai predikat lain.', public.fn_angka_id(p_nilai) using errcode = '22023';
  end if;
  if exists (select 1 from public.fluency_rules x where x.organization_id = v_org and x.is_active and x.id is distinct from v_id
             and x.is_repeat is distinct from coalesce(f.is_repeat, false)
             and case when x.is_repeat then p_nilai <= x.nilai else p_nilai >= x.nilai end) then
    raise exception 'Predikat "diulang" harus punya nilai paling rendah.' using errcode = '22023';
  end if;
  -- hanya komponen kesalahan milik lembaga ini; angka 0 ke atas
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_batas
  from jsonb_each(coalesce(p_batas, '{}'::jsonb)) e
  join public.setoran_komponen k on k.organization_id = v_org and k.id::text = e.key and k.jenis = 'kesalahan'
  where jsonb_typeof(e.value) = 'number' and (e.value #>> '{}')::numeric >= 0;

  if not coalesce(f.is_repeat, false) and v_batas = '{}'::jsonb and exists (
      select 1 from public.setoran_komponen k where k.organization_id = v_org and k.aktif and k.jenis = 'kesalahan') then
    raise exception 'Isi minimal satu batas kesalahan untuk "%".', v_nama using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.fluency_rules (organization_id, predicate, sort_order, is_repeat, nilai, batas)
    values (v_org, v_nama, 99, false, p_nilai, v_batas) returning id into v_id;
  else
    update public.fluency_rules set predicate = v_nama, nilai = p_nilai, batas = case when is_repeat then '{}'::jsonb else v_batas end, is_active = true where id = v_id;
    if f.predicate is distinct from v_nama then
      -- nama baru berlaku di semua data lama; isi setoran lain tidak berubah
      perform set_config('app.penilaian_sistem', 'on', true);
      update public.recitation_entries set predicate = v_nama where organization_id = v_org and predicate = f.predicate and status <> 'voided';
      update public.recitation_entries set predikat_sistem = v_nama where organization_id = v_org and predikat_sistem = f.predicate and status <> 'voided';
      update public.period_recaps set kelancaran = v_nama where organization_id = v_org and kelancaran = f.predicate;
      perform set_config('app.penilaian_sistem', '', true);
    end if;
  end if;
  perform public.fn_urutkan_predikat(v_org);
  if f.id is null or f.nilai is distinct from p_nilai or not f.is_active then perform public.fn_segarkan_kelancaran(v_org); end if;
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
  values (v_org, auth.uid(), 'admin', 'simpan_predikat', 'fluency_rules', v_id::text,
    jsonb_build_object('predicate', f.predicate, 'nilai', f.nilai, 'batas', f.batas), jsonb_build_object('predicate', v_nama, 'nilai', p_nilai, 'batas', v_batas));
  return v_id;
end;
$$;

-- Predikat terpakai dinonaktifkan: setoran lama tetap memakai nama & nilainya
create or replace function public.rpc_hapus_predikat(p_id uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.fn_org_admin_penilaian(); f public.fluency_rules%rowtype; v_hasil text := 'dihapus';
begin
  select * into f from public.fluency_rules where id = p_id and organization_id = v_org for update;
  if f.id is null then raise exception 'Predikat tidak ditemukan. Muat ulang halaman.' using errcode = '22023'; end if;
  if f.is_repeat then raise exception 'Predikat untuk setoran diulang tidak bisa dihapus.' using errcode = '22023'; end if;
  if (select count(*) from public.fluency_rules where organization_id = v_org and is_active and not is_repeat) <= 1 then
    raise exception 'Sisakan minimal satu predikat selain "diulang".' using errcode = '22023';
  end if;
  if exists (select 1 from public.recitation_entries where organization_id = v_org and predicate = f.predicate)
     or exists (select 1 from public.period_recaps where organization_id = v_org and kelancaran = f.predicate)
     or exists (select 1 from public.period_form_fields where organization_id = v_org and peta_kelancaran::text like '%' || p_id::text || '%') then
    update public.fluency_rules set is_active = false where id = p_id; v_hasil := 'dinonaktifkan';
  else
    delete from public.fluency_rules where id = p_id;
  end if;
  perform public.fn_urutkan_predikat(v_org);
  perform public.fn_segarkan_kelancaran(v_org);
  return v_hasil;
end;
$$;

-- E. Isian lama ---------------------------------------------------------
create or replace function public.rpc_isian_kelancaran_lama()
returns jsonb language sql stable security definer set search_path = public as $$
  with j as (
    select f.id, f.field_type, lower(btrim(r.free_answers ->> f.id::text)) as teks, count(*) as n,
           count(*) filter (where r.kelancaran is null) as kosong, count(*) filter (where r.kelancaran_asal = f.id) as dipindah
    from public.period_form_fields f
    join public.period_recaps r on r.organization_id = f.organization_id and r.free_answers ? f.id::text
    where f.organization_id = public.fn_org_admin_penilaian() and f.scope = 'santri' and f.system_key is null
      and f.field_type in ('choice', 'text') and nullif(btrim(r.free_answers ->> f.id::text), '') is not null
      and (r.kelancaran is null or r.kelancaran_asal = f.id)
    group by 1, 2, 3
  ), teks as ( -- angka (sisa pemindahan data lama) bukan jawaban kelancaran: dihitung, tidak ditawarkan
    select *, teks ~ '^[0-9.,]+$' as angka, row_number() over (partition by id, teks ~ '^[0-9.,]+$' order by n desc, teks) as ke from j
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label, 'peta', f.peta_kelancaran,
      'mirip', f.label ~* 'kualitas hafalan|kelancaran', 'dipindah', a.dipindah, 'belum', a.belum, 'angka', a.angka, 'jawaban', a.jawaban)
      order by (f.label ~* 'kualitas hafalan|kelancaran') desc, a.total desc), '[]'::jsonb)
  from public.period_form_fields f
  join (select id, sum(n) filter (where not angka) as total, sum(dipindah) as dipindah, sum(kosong) filter (where not angka) as belum,
               coalesce(sum(n) filter (where angka), 0) as angka,
               jsonb_agg(jsonb_build_object('teks', teks, 'jumlah', n) order by n desc, teks) filter (where not angka and ke <= 30) as jawaban
        from teks group by id, field_type
        having count(*) filter (where not angka) between 1 and case when field_type = 'choice' then 1000 else 30 end) a on a.id = f.id;
$$;

-- p_peta {"lancar": "<id predikat>", ...}; null = batalkan
create or replace function public.rpc_hubungkan_isian_lama(p_isian uuid, p_peta jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare v_org uuid := public.fn_org_admin_penilaian(); v_n int := 0;
begin
  if not exists (select 1 from public.period_form_fields where id = p_isian and organization_id = v_org and scope = 'santri' and system_key is null) then
    raise exception 'Isian tidak ditemukan. Muat ulang halaman.' using errcode = '22023';
  end if;
  perform set_config('app.penilaian_sistem', 'on', true);
  update public.period_recaps set kelancaran = null, kelancaran_asal = null where organization_id = v_org and kelancaran_asal = p_isian;
  if p_peta is not null then
    update public.period_recaps r set kelancaran = f.predicate, kelancaran_asal = p_isian, kelancaran_nilai = null
    from jsonb_each_text(p_peta) m
    join public.fluency_rules f on f.organization_id = v_org and f.is_active and f.id::text = m.value
    where r.organization_id = v_org and r.kelancaran is null and r.sumber <> 'harian'
      and lower(btrim(r.free_answers ->> p_isian::text)) = lower(btrim(m.key));
    get diagnostics v_n = row_count;
  end if;
  perform set_config('app.penilaian_sistem', '', true);
  update public.period_form_fields set peta_kelancaran = p_peta where id = p_isian;
  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, after_state)
  values (v_org, auth.uid(), 'admin', case when p_peta is null then 'batal_hubungkan_kelancaran' else 'hubungkan_kelancaran' end,
    'period_form_fields', p_isian::text, jsonb_build_object('peta', p_peta, 'jumlah', v_n));
  return v_n;
end;
$$;

do $$
declare v text;
begin
  foreach v in array array['rpc_pakai_komponen()', 'rpc_simpan_komponen(uuid, jsonb)', 'rpc_hapus_komponen(uuid)', 'rpc_ganti_komponen(text, jsonb)',
    'rpc_simpan_predikat(uuid, text, numeric, jsonb)', 'rpc_hapus_predikat(uuid)', 'rpc_isian_kelancaran_lama()', 'rpc_hubungkan_isian_lama(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', v);
    execute format('grant execute on function public.%s to authenticated, service_role', v);
  end loop;
  foreach v in array array['fn_seed_komponen(uuid)', 'fn_kelompok_setoran(uuid, text)', 'fn_nilai_setoran(uuid, text, jsonb, int, int)',
    'fn_predikat_komponen(uuid, text, jsonb, numeric)', 'fn_predikat_dari_nilai(uuid, numeric)', 'fn_bersihkan_komponen(uuid, text, jsonb, jsonb, boolean)',
    'fn_teks_penilaian(uuid, jsonb)', 'fn_ringkas_penilaian(uuid, bigint, date, date)', 'fn_segarkan_kelancaran(uuid)',
    'fn_org_admin_penilaian()', 'fn_komponen_dipakai(uuid)', 'fn_cek_skala(jsonb)', 'fn_urutkan_predikat(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', v);
    execute format('grant execute on function public.%s to service_role', v);
  end loop;
end $$;

-- Rekap mode harian yang sudah ada: isi nilai rata-ratanya
do $$
declare v_org uuid;
begin
  for v_org in select distinct organization_id from public.period_recaps where sumber = 'harian' loop
    perform public.fn_segarkan_kelancaran(v_org);
  end loop;
end $$;

select public.catat_migrasi('2027_01_02_01_paket40_penilaian_setoran.sql');

notify pgrst, 'reload schema';
commit;

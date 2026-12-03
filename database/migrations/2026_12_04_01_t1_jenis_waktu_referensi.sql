-- =====================================================================
-- Tahap 1 · Jenis halaqah per tahun ajaran & waktu halaqah dari satu sumber
-- =====================================================================
--   1. halaqah_types.academic_year_id: jenis milik satu tahun ajaran; jenis tahun lalu
--      tidak bercampur dengan tahun berjalan. Nama unik per tahun ajaran (tanpa beda huruf besar/kecil).
--   2. halaqah.halaqah_type_id → halaqah_types(id). Kolom teks halaqah.jenis tetap ada sebagai
--      salinan nama (diisi otomatis) supaya kode lama tetap berjalan.
--   3. Jenis yang dipakai di beberapa tahun dipecah per tahun; jenis kembar dalam satu tahun
--      disatukan; jenis yang tidak dipakai halaqah mana pun DIHAPUS.
--   4. Trigger halaqah: jenis/waktu yang diketik dicocokkan ke referensi tahun ajaran halaqah itu
--      (dibuat bila belum ada). Ganti nama jenis ikut ke semua halaqahnya.
--   5. rpc_salin_jenis_halaqah(tahun): salin daftar jenis dari tahun ajaran sebelumnya.
--   6. Jenis yang masih dipakai halaqah tidak bisa dihapus.
-- Aman dijalankan ulang, juga bila versi awal file ini (dengan fitur gabung) sudah pernah dijalankan.
-- Rollback: drop trigger trg_halaqah_referensi on public.halaqah;
--           drop trigger trg_jenis_halaqah_rapikan_nama, trg_jenis_halaqah_ganti_nama,
--                trg_lindungi_jenis_halaqah on public.halaqah_types;
--           drop function public.rpc_salin_jenis_halaqah(bigint);
--           alter table public.halaqah drop column halaqah_type_id;
--           alter table public.halaqah_types drop column academic_year_id;
-- =====================================================================
begin;

create or replace function public.fn_rapikan_nama(p text)
returns text
language sql
immutable
as $$ select nullif(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'), '') $$;

-- Versi awal file ini: fitur gabung & keunikan nama tanpa tahun ajaran — dilepas
drop function if exists public.rpc_gabung_jenis_halaqah(uuid, uuid);
drop function if exists public.fn_jenis_halaqah_id(uuid, text);
drop index if exists public.halaqah_types_org_nama_unik;
alter table public.halaqah_types drop constraint if exists halaqah_types_org_name_key;

alter table public.halaqah_types
  add column if not exists academic_year_id bigint references public.academic_years(id) on delete cascade;
comment on column public.halaqah_types.academic_year_id is 'Tahap 1: jenis halaqah berlaku untuk satu tahun ajaran.';

alter table public.halaqah
  add column if not exists halaqah_type_id uuid references public.halaqah_types(id) on update cascade on delete restrict;
create index if not exists idx_halaqah_type on public.halaqah (organization_id, halaqah_type_id);
comment on column public.halaqah.halaqah_type_id is 'Jenis halaqah (referensi tahun ajaran yang sama). Kolom jenis = salinan nama, diisi trigger.';

-- ---------------------------------------------------------------------
-- 1. Cari / buat jenis (per tahun ajaran) dan waktu dari teks
-- ---------------------------------------------------------------------
create or replace function public.fn_jenis_halaqah_id(p_org uuid, p_tahun bigint, p_nama text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nama text := public.fn_rapikan_nama(p_nama);
  v_id uuid;
begin
  if p_org is null or v_nama is null then
    return null;
  end if;
  select id into v_id from public.halaqah_types
  where organization_id = p_org and academic_year_id is not distinct from p_tahun and lower(name) = lower(v_nama)
  order by is_active desc, sort_order, created_at limit 1;
  if v_id is null and p_tahun is not null then
    -- jenis lama tanpa tahun ajaran dengan nama persis sama: diklaim untuk tahun ini
    update public.halaqah_types set academic_year_id = p_tahun
    where id = (select id from public.halaqah_types
                where organization_id = p_org and academic_year_id is null and public.fn_rapikan_nama(name) = v_nama
                order by is_active desc, sort_order, created_at limit 1)
    returning id into v_id;
  end if;
  if v_id is null then
    insert into public.halaqah_types (organization_id, academic_year_id, name, sort_order)
    values (p_org, p_tahun, v_nama, coalesce(
      (select min(sort_order) from public.halaqah_types where organization_id = p_org and lower(name) = lower(v_nama)),
      (select coalesce(max(sort_order), 0) + 1 from public.halaqah_types where organization_id = p_org and academic_year_id is not distinct from p_tahun)))
    on conflict do nothing;
    select id into v_id from public.halaqah_types
    where organization_id = p_org and academic_year_id is not distinct from p_tahun and lower(name) = lower(v_nama) limit 1;
  end if;
  return v_id;
end;
$$;

create or replace function public.fn_kode_waktu(p_org uuid, p_waktu text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w text := public.fn_rapikan_nama(p_waktu);
  v_kode text;
  v_jenis text;
begin
  if p_org is null or v_w is null then
    return null;
  end if;
  select code into v_kode from public.session_slots where organization_id = p_org and code = v_w;
  if v_kode is null then
    select code into v_kode from public.session_slots
    where organization_id = p_org and (lower(code) = lower(v_w) or lower(name) = lower(v_w))
    order by is_active desc, sort_order limit 1;
  end if;
  if v_kode is null then
    select code into v_jenis from public.recitation_kinds where organization_id = p_org and code = 'murojaah';
    insert into public.session_slots (organization_id, code, name, default_kind_code, sort_order)
    values (p_org, v_w, v_w, v_jenis, (select coalesce(max(sort_order), 0) + 1 from public.session_slots where organization_id = p_org))
    on conflict do nothing;
    v_kode := v_w;
  end if;
  return v_kode;
end;
$$;

revoke all on function public.fn_jenis_halaqah_id(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.fn_kode_waktu(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Trigger halaqah: jenis & waktu selalu menunjuk referensi
-- ---------------------------------------------------------------------
create or replace function public.fn_halaqah_referensi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nama text;
  v_w text;
  v_kode text;
  v_hasil text[] := array[]::text[];
begin
  -- Jenis: nama dari ID yang dipilih, atau dari teks yang diketik
  if new.halaqah_type_id is not null and (tg_op = 'INSERT' or new.halaqah_type_id is distinct from old.halaqah_type_id) then
    select name into v_nama from public.halaqah_types where id = new.halaqah_type_id and organization_id = new.organization_id;
    if v_nama is null then
      raise exception 'Jenis halaqah tidak ditemukan di lembaga ini.' using errcode = '23503';
    end if;
  else
    v_nama := public.fn_rapikan_nama(new.jenis);
  end if;

  if v_nama is null then
    new.halaqah_type_id := null;
  else
    -- Tetap memakai ID yang ada bila cocok (nama & tahun ajaran); selain itu cari/buat di tahun ajaran halaqah
    if new.halaqah_type_id is null or not exists (
      select 1 from public.halaqah_types t
      where t.id = new.halaqah_type_id and t.organization_id = new.organization_id
        and t.academic_year_id is not distinct from new.academic_year_id and lower(t.name) = lower(v_nama)
    ) then
      new.halaqah_type_id := public.fn_jenis_halaqah_id(new.organization_id, new.academic_year_id, v_nama);
    end if;
    select name into new.jenis from public.halaqah_types where id = new.halaqah_type_id;
  end if;

  -- Waktu: kode dari referensi waktu lembaga, tanpa duplikat
  if new.waktu is not null and (tg_op = 'INSERT' or new.waktu is distinct from old.waktu) then
    foreach v_w in array new.waktu loop
      v_kode := public.fn_kode_waktu(new.organization_id, v_w);
      if v_kode is not null and not (v_kode = any(v_hasil)) then
        v_hasil := v_hasil || v_kode;
      end if;
    end loop;
    new.waktu := v_hasil;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Data yang sudah ada: tiap halaqah menunjuk jenis di tahun ajarannya
-- ---------------------------------------------------------------------
drop trigger if exists trg_halaqah_referensi on public.halaqah;

do $$
declare
  r record;
  v_id uuid;
begin
  for r in
    select organization_id, academic_year_id, lower(public.fn_rapikan_nama(jenis)) as k,
           mode() within group (order by public.fn_rapikan_nama(jenis)) as nama -- ejaan yang paling sering dipakai
    from public.halaqah where public.fn_rapikan_nama(jenis) is not null
    group by 1, 2, 3
  loop
    v_id := public.fn_jenis_halaqah_id(r.organization_id, r.academic_year_id, r.nama);
    update public.halaqah h set halaqah_type_id = v_id
    where h.organization_id = r.organization_id and h.academic_year_id is not distinct from r.academic_year_id
      and lower(public.fn_rapikan_nama(h.jenis)) = r.k and h.halaqah_type_id is distinct from v_id;
  end loop;
end $$;

-- Jenis kembar dalam satu tahun ajaran (beda huruf besar/kecil/spasi) disatukan
do $$
declare
  r record;
  v_kanon uuid;
begin
  for r in
    select organization_id, academic_year_id, lower(public.fn_rapikan_nama(name)) as k
    from public.halaqah_types group by 1, 2, 3 having count(*) > 1
  loop
    select t.id into v_kanon from public.halaqah_types t
    where t.organization_id = r.organization_id and t.academic_year_id is not distinct from r.academic_year_id
      and lower(public.fn_rapikan_nama(t.name)) = r.k
    order by (select count(*) from public.halaqah h where h.halaqah_type_id = t.id) desc, t.is_active desc, t.sort_order, t.created_at
    limit 1;
    update public.halaqah set halaqah_type_id = v_kanon
    where halaqah_type_id in (
      select id from public.halaqah_types
      where organization_id = r.organization_id and academic_year_id is not distinct from r.academic_year_id
        and lower(public.fn_rapikan_nama(name)) = r.k and id <> v_kanon);
  end loop;
end $$;

-- Jenis yang tidak dipakai halaqah mana pun dihapus
drop trigger if exists trg_lindungi_jenis_halaqah on public.halaqah_types;
delete from public.halaqah_types t
where not exists (select 1 from public.halaqah h where h.halaqah_type_id = t.id);

update public.halaqah_types set name = public.fn_rapikan_nama(name)
where public.fn_rapikan_nama(name) is not null and name <> public.fn_rapikan_nama(name);

update public.halaqah h set jenis = t.name
from public.halaqah_types t
where t.id = h.halaqah_type_id and h.jenis is distinct from t.name;

create unique index if not exists halaqah_types_org_tahun_nama_unik
  on public.halaqah_types (organization_id, coalesce(academic_year_id, 0), lower(name));
create index if not exists idx_halaqah_types_tahun on public.halaqah_types (organization_id, academic_year_id);

create trigger trg_halaqah_referensi
  before insert or update of jenis, halaqah_type_id, waktu, academic_year_id on public.halaqah
  for each row execute function public.fn_halaqah_referensi();

-- ---------------------------------------------------------------------
-- 4. Ganti nama jenis → semua halaqah ikut; jenis terpakai tidak bisa dihapus
-- ---------------------------------------------------------------------
create or replace function public.fn_jenis_halaqah_rapikan_nama()
returns trigger
language plpgsql
as $$
begin
  new.name := coalesce(public.fn_rapikan_nama(new.name), old.name);
  return new;
end;
$$;

drop trigger if exists trg_jenis_halaqah_rapikan_nama on public.halaqah_types;
create trigger trg_jenis_halaqah_rapikan_nama
  before update of name on public.halaqah_types
  for each row execute function public.fn_jenis_halaqah_rapikan_nama();

create or replace function public.fn_jenis_halaqah_ganti_nama()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    update public.halaqah set jenis = new.name
    where halaqah_type_id = new.id and jenis is distinct from new.name;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_jenis_halaqah_ganti_nama on public.halaqah_types;
create trigger trg_jenis_halaqah_ganti_nama
  after update of name on public.halaqah_types
  for each row execute function public.fn_jenis_halaqah_ganti_nama();

create or replace function public.fn_lindungi_jenis_halaqah()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.halaqah h where h.halaqah_type_id = old.id) then
    raise exception 'Jenis halaqah "%" masih dipakai halaqah. Pindahkan halaqahnya ke jenis lain atau nonaktifkan saja.', old.name
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger trg_lindungi_jenis_halaqah
  before delete on public.halaqah_types
  for each row execute function public.fn_lindungi_jenis_halaqah();

-- ---------------------------------------------------------------------
-- 5. Salin daftar jenis dari tahun ajaran sebelumnya (Admin)
-- ---------------------------------------------------------------------
create or replace function public.rpc_salin_jenis_halaqah(p_tahun bigint)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_dari bigint;
  v_n int;
begin
  select organization_id into v_org from public.academic_years where id = p_tahun;
  if v_org is null then
    raise exception 'Tahun ajaran tidak ditemukan.' using errcode = 'P0002';
  end if;
  if auth.uid() is null or not (coalesce(public.is_admin_of_org(v_org), false) or public.is_super_admin()) then
    raise exception 'Akses ditolak: hanya Admin.' using errcode = '42501';
  end if;
  -- tahun ajaran terakhir sebelum tahun ini yang punya daftar jenis
  select t.academic_year_id into v_dari from public.halaqah_types t
  where t.organization_id = v_org and t.academic_year_id is not null and t.academic_year_id < p_tahun
  order by t.academic_year_id desc limit 1;
  if v_dari is null then
    return 0;
  end if;
  insert into public.halaqah_types (organization_id, academic_year_id, name, sort_order, is_active)
  select v_org, p_tahun, t.name, t.sort_order, t.is_active
  from public.halaqah_types t where t.organization_id = v_org and t.academic_year_id = v_dari
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.rpc_salin_jenis_halaqah(bigint) from public, anon;
grant execute on function public.rpc_salin_jenis_halaqah(bigint) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 6. Nilai bawaan lembaga baru: jenis halaqah tidak lagi tanpa tahun ajaran
-- ---------------------------------------------------------------------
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
    (p_org, 'sabqi',    'Sabqi',    false, true,  5, true),
    (p_org, 'manzil',   'Manzil',   false, true,  6, true)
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

notify pgrst, 'reload schema';

commit;

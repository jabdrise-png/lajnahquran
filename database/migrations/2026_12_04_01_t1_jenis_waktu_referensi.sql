-- =====================================================================
-- Tahap 1 · Satu sumber kebenaran untuk jenis & waktu halaqah
-- =====================================================================
--   1. halaqah.halaqah_type_id → halaqah_types(id). Kolom teks halaqah.jenis tetap ada
--      sebagai salinan nama (diisi otomatis), supaya kode lama tetap berjalan.
--   2. Jenis kembar karena beda huruf besar/kecil atau spasi digabung; nama jenis unik
--      per lembaga tanpa membedakan huruf besar/kecil.
--   3. Trigger halaqah: jenis/waktu yang diketik dicocokkan ke referensi (dibuat bila belum ada),
--      mengganti nama jenis di Pengaturan ikut memperbarui semua halaqah.
--   4. rpc_gabung_jenis_halaqah(dari, ke): Admin menyatukan dua jenis.
--   5. Jenis yang masih dipakai halaqah tidak bisa dihapus (gabungkan atau nonaktifkan).
-- Aman dijalankan ulang.
-- Rollback: drop trigger trg_halaqah_referensi on public.halaqah;
--           drop trigger trg_jenis_halaqah_rapikan_nama on public.halaqah_types;
--           drop trigger trg_jenis_halaqah_ganti_nama on public.halaqah_types;
--           drop trigger trg_lindungi_jenis_halaqah on public.halaqah_types;
--           drop function public.rpc_gabung_jenis_halaqah(uuid, uuid);
--           alter table public.halaqah drop column halaqah_type_id;
-- =====================================================================
begin;

create or replace function public.fn_rapikan_nama(p text)
returns text
language sql
immutable
as $$ select nullif(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'), '') $$;

alter table public.halaqah
  add column if not exists halaqah_type_id uuid references public.halaqah_types(id) on update cascade on delete restrict;
create index if not exists idx_halaqah_type on public.halaqah (organization_id, halaqah_type_id);
comment on column public.halaqah.halaqah_type_id is 'Jenis halaqah (referensi). Kolom jenis = salinan nama, diisi trigger.';

-- ---------------------------------------------------------------------
-- 1. Gabungkan jenis kembar (beda huruf besar/kecil/spasi) lalu kunci keunikannya
-- ---------------------------------------------------------------------
do $$
declare
  r record;
  v_kanon uuid;
begin
  for r in
    select organization_id, lower(public.fn_rapikan_nama(name)) as k
    from public.halaqah_types
    group by 1, 2 having count(*) > 1
  loop
    select id into v_kanon from public.halaqah_types
    where organization_id = r.organization_id and lower(public.fn_rapikan_nama(name)) = r.k
    order by is_active desc, sort_order, created_at limit 1;
    update public.halaqah set halaqah_type_id = v_kanon
    where organization_id = r.organization_id and halaqah_type_id in (
      select id from public.halaqah_types
      where organization_id = r.organization_id and lower(public.fn_rapikan_nama(name)) = r.k and id <> v_kanon);
    delete from public.halaqah_types
    where organization_id = r.organization_id and lower(public.fn_rapikan_nama(name)) = r.k and id <> v_kanon;
  end loop;
end $$;

update public.halaqah_types set name = public.fn_rapikan_nama(name)
where public.fn_rapikan_nama(name) is not null and name <> public.fn_rapikan_nama(name);

create unique index if not exists halaqah_types_org_nama_unik on public.halaqah_types (organization_id, lower(name));

-- ---------------------------------------------------------------------
-- 2. Cari / buat jenis dan waktu dari teks
-- ---------------------------------------------------------------------
create or replace function public.fn_jenis_halaqah_id(p_org uuid, p_nama text)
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
  where organization_id = p_org and lower(name) = lower(v_nama) limit 1;
  if v_id is null then
    insert into public.halaqah_types (organization_id, name, sort_order)
    values (p_org, v_nama, (select coalesce(max(sort_order), 0) + 1 from public.halaqah_types where organization_id = p_org))
    on conflict do nothing;
    select id into v_id from public.halaqah_types
    where organization_id = p_org and lower(name) = lower(v_nama) limit 1;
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

revoke all on function public.fn_jenis_halaqah_id(uuid, text) from public, anon, authenticated;
revoke all on function public.fn_kode_waktu(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Isi halaqah_type_id untuk data yang sudah ada
-- ---------------------------------------------------------------------
update public.halaqah h
set halaqah_type_id = public.fn_jenis_halaqah_id(h.organization_id, h.jenis)
where h.halaqah_type_id is null and public.fn_rapikan_nama(h.jenis) is not null;

update public.halaqah h set jenis = t.name
from public.halaqah_types t
where t.id = h.halaqah_type_id and h.jenis is distinct from t.name;

-- ---------------------------------------------------------------------
-- 4. Trigger: halaqah selalu menunjuk referensi jenis & waktu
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
  -- Jenis
  if new.halaqah_type_id is not null and (tg_op = 'INSERT' or new.halaqah_type_id is distinct from old.halaqah_type_id) then
    select name into v_nama from public.halaqah_types where id = new.halaqah_type_id and organization_id = new.organization_id;
    if v_nama is null then
      raise exception 'Jenis halaqah tidak ditemukan di lembaga ini.' using errcode = '23503';
    end if;
    new.jenis := v_nama;
  elsif public.fn_rapikan_nama(new.jenis) is not null then
    if new.halaqah_type_id is not null then
      select name into v_nama from public.halaqah_types
      where id = new.halaqah_type_id and lower(name) = lower(public.fn_rapikan_nama(new.jenis));
    end if;
    if v_nama is null then
      new.halaqah_type_id := public.fn_jenis_halaqah_id(new.organization_id, new.jenis);
      select name into v_nama from public.halaqah_types where id = new.halaqah_type_id;
    end if;
    new.jenis := v_nama;
  elsif tg_op = 'UPDATE' and new.jenis is distinct from old.jenis then
    new.halaqah_type_id := null;
  end if;

  -- Waktu: kode dari referensi waktu, tanpa duplikat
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

drop trigger if exists trg_halaqah_referensi on public.halaqah;
create trigger trg_halaqah_referensi
  before insert or update of jenis, halaqah_type_id, waktu on public.halaqah
  for each row execute function public.fn_halaqah_referensi();

-- Ganti nama jenis di Pengaturan → semua halaqah ikut (AFTER: nama baru sudah tersimpan)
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

-- Jenis yang masih dipakai tidak boleh dihapus
create or replace function public.fn_lindungi_jenis_halaqah()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.halaqah h where h.halaqah_type_id = old.id) then
    raise exception 'Jenis halaqah "%" masih dipakai halaqah. Gabungkan ke jenis lain atau nonaktifkan saja.', old.name
      using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_lindungi_jenis_halaqah on public.halaqah_types;
create trigger trg_lindungi_jenis_halaqah
  before delete on public.halaqah_types
  for each row execute function public.fn_lindungi_jenis_halaqah();

-- ---------------------------------------------------------------------
-- 5. Gabungkan dua jenis halaqah (Admin)
-- ---------------------------------------------------------------------
create or replace function public.rpc_gabung_jenis_halaqah(p_dari uuid, p_ke uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dari public.halaqah_types%rowtype;
  v_ke public.halaqah_types%rowtype;
  v_n int;
begin
  select * into v_dari from public.halaqah_types where id = p_dari;
  select * into v_ke from public.halaqah_types where id = p_ke;
  if v_dari.id is null or v_ke.id is null then
    raise exception 'Jenis halaqah tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_dari.organization_id <> v_ke.organization_id then
    raise exception 'Kedua jenis harus dari lembaga yang sama.' using errcode = '22023';
  end if;
  if v_dari.id = v_ke.id then
    raise exception 'Pilih dua jenis yang berbeda.' using errcode = '22023';
  end if;
  if auth.uid() is null or not (coalesce(public.is_admin_of_org(v_dari.organization_id), false) or public.is_super_admin()) then
    raise exception 'Akses ditolak: hanya Admin.' using errcode = '42501';
  end if;

  update public.halaqah set halaqah_type_id = v_ke.id
  where organization_id = v_dari.organization_id and halaqah_type_id = v_dari.id;
  get diagnostics v_n = row_count;
  delete from public.halaqah_types where id = v_dari.id;

  insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type, resource_id, before_state, after_state)
  values (v_dari.organization_id, auth.uid(), 'admin', 'jenis_halaqah.gabung', 'halaqah_types', v_ke.id::text,
          jsonb_build_object('dari', v_dari.name, 'dari_id', v_dari.id),
          jsonb_build_object('ke', v_ke.name, 'halaqah_dipindah', v_n));

  return jsonb_build_object('ke', v_ke.name, 'halaqah_dipindah', v_n);
end;
$$;

revoke all on function public.rpc_gabung_jenis_halaqah(uuid, uuid) from public, anon;
grant execute on function public.rpc_gabung_jenis_halaqah(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;

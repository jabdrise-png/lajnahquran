-- Paket 14 · Kop surat & blok tanda tangan untuk Laporan Lembaga (PDF).
--
--  Tabel terpisah (bukan app_settings) agar gambar kop/logo/tanda tangan TIDAK ikut terunduh
--  setiap kali aplikasi dibuka: hanya dibaca di halaman Laporan Lembaga & Pengaturan.
--   rpc_kop_laporan()            → jsonb (anggota lembaga; null bila belum diatur)
--   rpc_simpan_kop_laporan(jsonb) → admin saja; ukuran dibatasi 900 KB
--
-- Rollback: drop function public.rpc_simpan_kop_laporan(jsonb); drop function public.rpc_kop_laporan(); drop table public.kop_laporan;

begin;

create table if not exists public.kop_laporan (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint kop_laporan_ukuran check (octet_length(data::text) <= 900000)
);
alter table public.kop_laporan enable row level security;
-- tanpa policy: hanya lewat RPC di bawah
revoke all on public.kop_laporan from public, anon, authenticated;

create or replace function public.rpc_kop_laporan()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_org uuid := public.get_my_org_id();
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  return (select data from public.kop_laporan where organization_id = v_org);
end;
$$;

create or replace function public.rpc_simpan_kop_laporan(p_data jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare v_org uuid := public.get_my_org_id();
begin
  if auth.uid() is null or v_org is null or not coalesce(public.is_admin_of_org(v_org), false) then
    raise exception 'Hanya admin lembaga yang dapat mengubah kop surat.' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Data kop tidak valid.'; end if;
  if octet_length(p_data::text) > 900000 then raise exception 'Gambar kop/logo/tanda tangan terlalu besar (maks. ±900 KB total).'; end if;
  insert into public.kop_laporan (organization_id, data, updated_at, updated_by)
  values (v_org, p_data, now(), auth.uid())
  on conflict (organization_id) do update set data = excluded.data, updated_at = now(), updated_by = auth.uid();
end;
$$;

revoke all on function public.rpc_kop_laporan() from public, anon;
revoke all on function public.rpc_simpan_kop_laporan(jsonb) from public, anon;
grant execute on function public.rpc_kop_laporan() to authenticated;
grant execute on function public.rpc_simpan_kop_laporan(jsonb) to authenticated;

select public.catat_migrasi('2026_12_12_01_kop_laporan.sql');

commit;

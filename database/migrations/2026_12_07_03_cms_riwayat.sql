-- =====================================================================
-- 2026_12_07_03_cms_riwayat.sql
--
-- Tujuan (Paket 4 · Editor Website v2):
--   1. Riwayat terbit landing page: setiap kali diterbitkan, satu versi (config + alasan + penerbit)
--      disimpan di cms_landing_revisions (maks. 50 terakhir). Bisa dilihat & dipulihkan menjadi draft.
--   2. rpc_cms_terbitkan: simpan draft + versi terbit + riwayat dalam satu transaksi (Superadmin).
--   3. Bucket Storage "landing" (publik baca, tulis hanya Superadmin) untuk unggah gambar landing.
--      OPSIONAL: bila skema storage tidak ada (mis. database uji), bagian ini dilewati.
--
-- Prasyarat: tabel cms_landing_page & fungsi is_super_admin() (supabase_production_security_fix.sql)
-- Rollback:
--   drop function if exists public.rpc_cms_terbitkan(jsonb, text), public.rpc_cms_riwayat();
--   drop table if exists public.cms_landing_revisions;
--   (bucket) delete from storage.buckets where id = 'landing';
-- =====================================================================

begin;

create table if not exists public.cms_landing_revisions (
  id uuid primary key default gen_random_uuid(),
  config jsonb not null,
  alasan text,
  penerbit uuid,
  penerbit_nama text,
  created_at timestamptz not null default now()
);
create index if not exists idx_cms_landing_revisions_waktu on public.cms_landing_revisions (created_at desc);
alter table public.cms_landing_revisions enable row level security;
drop policy if exists "Superadmin baca riwayat CMS" on public.cms_landing_revisions;
create policy "Superadmin baca riwayat CMS" on public.cms_landing_revisions
  for select to authenticated using (public.is_super_admin());
revoke insert, update, delete on public.cms_landing_revisions from authenticated, anon;

create or replace function public.rpc_cms_terbitkan(p_config jsonb, p_alasan text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nama text;
  v_id uuid;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  if p_config is null or jsonb_typeof(p_config) <> 'object' or coalesce(jsonb_typeof(p_config->'sections'), '') <> 'array' then
    raise exception 'Konfigurasi landing page tidak valid.';
  end if;
  update public.cms_landing_page set config = p_config, updated_at = now() where status = 'draft';
  if not found then insert into public.cms_landing_page (status, config, updated_at) values ('draft', p_config, now()); end if;
  update public.cms_landing_page set config = p_config, updated_at = now() where status = 'published';
  if not found then insert into public.cms_landing_page (status, config, updated_at) values ('published', p_config, now()); end if;

  select coalesce(nullif(btrim(p.full_name), ''), u.email) into v_nama
  from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  insert into public.cms_landing_revisions (config, alasan, penerbit, penerbit_nama)
  values (p_config, nullif(btrim(coalesce(p_alasan, '')), ''), auth.uid(), v_nama)
  returning id into v_id;
  -- Simpan 50 versi terakhir saja
  delete from public.cms_landing_revisions where id in (
    select id from public.cms_landing_revisions order by created_at desc offset 50);
  return jsonb_build_object('id', v_id, 'waktu', now());
end;
$$;
revoke all on function public.rpc_cms_terbitkan(jsonb, text) from public, anon;
grant execute on function public.rpc_cms_terbitkan(jsonb, text) to authenticated;

create or replace function public.rpc_cms_riwayat()
returns table (id uuid, alasan text, penerbit_nama text, created_at timestamptz, jumlah_blok int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  return query
    select r.id, r.alasan, r.penerbit_nama, r.created_at, jsonb_array_length(coalesce(r.config->'sections', '[]'::jsonb))
    from public.cms_landing_revisions r order by r.created_at desc limit 50;
end;
$$;
revoke all on function public.rpc_cms_riwayat() from public, anon;
grant execute on function public.rpc_cms_riwayat() to authenticated;

-- Bucket gambar landing (opsional)
do $$
begin
  if to_regclass('storage.buckets') is not null then
    execute $q$insert into storage.buckets (id, name, public) values ('landing', 'landing', true) on conflict (id) do nothing$q$;
    execute $q$drop policy if exists "Landing: baca publik" on storage.objects$q$;
    execute $q$create policy "Landing: baca publik" on storage.objects for select using (bucket_id = 'landing')$q$;
    execute $q$drop policy if exists "Landing: tulis Superadmin" on storage.objects$q$;
    execute $q$create policy "Landing: tulis Superadmin" on storage.objects for all to authenticated
      using (bucket_id = 'landing' and public.is_super_admin()) with check (bucket_id = 'landing' and public.is_super_admin())$q$;
  end if;
end $$;

commit;

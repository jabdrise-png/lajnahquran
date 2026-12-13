-- =====================================================================
-- 2026_12_13_02_undangan_pgcrypto.sql
--
-- Tujuan:
--   Tautan undangan gagal dengan "function digest(bytea, unknown) does not exist".
--   rpc_inspect_invitation_token & rpc_accept_invitation memakai digest() (pgcrypto), padahal di
--   Supabase pgcrypto terpasang di skema `extensions`, sedangkan fungsi itu hanya mencari di `public`.
--   Perbaikan: search_path kedua fungsi = public, extensions. Sekaligus, setiap fungsi lain di skema
--   public yang memakai fungsi pgcrypto (digest, hmac, crypt, gen_salt, gen_random_bytes,
--   pgp_sym_*) tetapi search_path-nya belum memuat `extensions` ikut diperbaiki (aman diulang).
--   Kolom tenant_invitations.access_grant_id dipakai rpc_accept_invitation/rpc_inspect_invitation_token/
--   rpc_revoke_invitation, tetapi tidak ada di basis data yang dibangun dari skema v2 awal
--   ("column ti.access_grant_id does not exist" setelah digest() beres). Kolom ditambahkan, undangan yang
--   masih menunggu diisi grant-nya (user + lembaga + peran yang sama), dan api/invitations kini mengisinya.
--
-- Prasyarat: 2026_12_13_01_pindah_kelas_wali_kelas
-- Rollback:
--   alter function public.rpc_inspect_invitation_token(text) set search_path = public;
--   alter function public.rpc_accept_invitation(uuid, text) set search_path = public;
--   alter table public.tenant_invitations drop column if exists access_grant_id;
-- =====================================================================

begin;

alter table public.tenant_invitations
  add column if not exists access_grant_id uuid references public.access_grants(id) on delete cascade;
create index if not exists idx_tenant_invitations_access_grant on public.tenant_invitations(access_grant_id);

update public.tenant_invitations ti
   set access_grant_id = ag.id
  from public.access_grants ag
 where ti.access_grant_id is null
   and ti.user_id is not null
   and ag.user_id = ti.user_id
   and ag.organization_id is not distinct from ti.organization_id
   and ag.role = ti.role;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosrc ~ '\m(digest|hmac|crypt|gen_salt|gen_random_bytes|pgp_sym_encrypt|pgp_sym_decrypt)\s*\('
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c
        where c like 'search_path=%' and c like '%extensions%'
      )
  loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
    raise notice 'search_path diperbaiki: %', f.sig;
  end loop;
end;
$$;

-- Pastikan dua fungsi undangan pasti tercakup (bila ada).
do $$
begin
  if to_regprocedure('public.rpc_inspect_invitation_token(text)') is not null then
    alter function public.rpc_inspect_invitation_token(text) set search_path = public, extensions;
  end if;
  if to_regprocedure('public.rpc_accept_invitation(uuid, text)') is not null then
    alter function public.rpc_accept_invitation(uuid, text) set search_path = public, extensions;
  end if;
end;
$$;

select public.catat_migrasi('2026_12_13_02_undangan_pgcrypto.sql');

notify pgrst, 'reload schema';

commit;

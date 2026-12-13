/**
 * Paket 18 · Akun wali kelas benar-benar bisa dipakai.
 *  - Tautan undangan: digest() (pgcrypto, skema extensions) ditemukan → periksa & aktivasi berhasil.
 *  - Login: Wali Kelas peran lembaga yang sah (dulu tertahan di layar "Menunggu Aktivasi").
 *  - Setelah aktivasi, wali kelas langsung ke Kelas Saya.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, ID } from './helpers/db';
import { ActiveRoleStore } from '../../lib/activeRole';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('tidak ada fungsi public pemakai pgcrypto yang search_path-nya tanpa extensions', async () => {
  const rusak = (await db.query<{ f: string }>(`
    select p.oid::regprocedure::text as f
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prosrc ~ '\\m(digest|hmac|crypt|gen_salt|gen_random_bytes)\\s*\\('
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c like 'search_path=%' and c like '%extensions%')`)).rows;
  assert.deepEqual(rusak, []);
});

test('undangan Wali Kelas: tautan diperiksa lalu diaktifkan tanpa galat digest()', async () => {
  const uid = '00000000-0000-0000-0000-00000000e801';
  const token = 'inv_' + 'ab12'.repeat(12);
  const hash = createHash('sha256').update(token).digest('hex');
  await db.query(`insert into auth.users(id, email) values ($1, 'wali.baru@uji.test')`, [uid]);
  const gid = await one<string>(db,
    `insert into public.access_grants(user_id, organization_id, role, status, invited_email) values ($1, $2, 'wali_kelas', 'invited', 'wali.baru@uji.test') returning id::text`, [uid, ID.org]);
  await db.query(
    `insert into public.tenant_invitations(organization_id, user_id, access_grant_id, email, full_name, role, token_hash, status, expires_at)
     values ($1, $2, $3, 'wali.baru@uji.test', 'Ust. Wali Baru', 'wali_kelas', $4, 'pending', now() + interval '2 days')`, [ID.org, uid, gid, hash]);

  const cek = await as(db, null, () => db.query<{ r: { role?: string } }>(`select public.rpc_inspect_invitation_token($1) as r`, [token]));
  assert.equal(cek.rows[0].r.role, 'wali_kelas');

  await as(db, uid, () => db.query(`select public.rpc_accept_invitation($1::uuid, $2)`, [ID.org, token]));
  assert.equal(await one(db, `select status from public.access_grants where id = $1`, [gid]), 'active');
  assert.equal(await one(db, `select status from public.tenant_invitations where token_hash = $1`, [hash]), 'accepted');
});

test('akun Musammi\' aktif yang diundang jadi Wali Kelas: aktivasi mengenai grant Wali Kelas, Musammi\' tetap', async () => {
  const uid = '00000000-0000-0000-0000-00000000e802';
  const token = 'inv_' + 'cd34'.repeat(12);
  const hash = createHash('sha256').update(token).digest('hex');
  await db.query(`insert into auth.users(id, email) values ($1, 'dua.peran@uji.test')`, [uid]);
  await db.query(`insert into public.access_grants(user_id, organization_id, role, status) values ($1, $2, 'musammi', 'active')`, [uid, ID.org]);
  const gid = await one<string>(db,
    `insert into public.access_grants(user_id, organization_id, role, status, invited_email) values ($1, $2, 'wali_kelas', 'invited', 'dua.peran@uji.test') returning id::text`, [uid, ID.org]);
  await db.query(
    `insert into public.tenant_invitations(organization_id, user_id, email, full_name, role, token_hash, status, expires_at)
     values ($1, $2, 'dua.peran@uji.test', 'Ust. Dua Peran', 'wali_kelas', $3, 'pending', now() + interval '2 days')`, [ID.org, uid, hash]);
  // undangan lama tanpa access_grant_id: diisi migrasi (di sini diulang dengan kueri yang sama)
  await db.query(`update public.tenant_invitations ti set access_grant_id = ag.id from public.access_grants ag
    where ti.access_grant_id is null and ti.user_id is not null and ag.user_id = ti.user_id
      and ag.organization_id is not distinct from ti.organization_id and ag.role = ti.role`);
  assert.equal(await one(db, `select access_grant_id::text from public.tenant_invitations where token_hash = $1`, [hash]), gid);

  await as(db, uid, () => db.query(`select public.rpc_accept_invitation($1::uuid, $2)`, [ID.org, token]));
  const peran = (await db.query<any>(`select role, status from public.access_grants where user_id = $1 order by role`, [uid])).rows;
  assert.deepEqual(peran.map((r) => `${r.role}:${r.status}`), ['musammi:active', 'wali_kelas:active']);
  assert.match(read('api/invitations.ts'), /access_grant_id: upsertedGrant\?\.id \|\| null/);
});

function pasangJendela() {
  const mem = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {},
  };
  (globalThis as any).sessionStorage = (globalThis as any).window.sessionStorage;
  (globalThis as any).CustomEvent = class { constructor(public type: string, public init?: any) {} };
}
const klienPalsu = (grants: any[]) => ({
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u9', email: 'w@b.c' } } } }) },
  from: (table: string) => {
    const q: any = {
      select: () => q, eq: () => q, order: () => q,
      maybeSingle: async () => ({ data: table === 'profiles' ? { id: 'u9', organization_id: 'org-9', full_name: 'Ust. W', role: 'wali_kelas', organizations: { name: 'L', logo_url: '' } } : null }),
      then: (res: any) => res({ data: table === 'access_grants' ? grants : [], error: null }),
    };
    return q;
  },
});

test('login: akun yang hanya Wali Kelas masuk sebagai Wali Kelas (bukan "Menunggu Aktivasi")', async () => {
  pasangJendela();
  const { resolveTenantContext, bersihkanCacheKonteks } = await import('../../lib/permissions');
  ActiveRoleStore.set(null);
  bersihkanCacheKonteks();
  const a = await resolveTenantContext(klienPalsu([
    { id: 'g9', user_id: 'u9', organization_id: 'org-9', role: 'wali_kelas', status: 'active', expires_at: null },
  ]));
  assert.equal(a.isAuthorized, true);
  assert.equal(a.effectiveRole, 'wali_kelas');
  assert.equal(a.organizationId, 'org-9');

  // Musammi' + Wali Kelas: dua peran, pilihan Wali Kelas dihormati
  bersihkanCacheKonteks();
  ActiveRoleStore.set('wali_kelas');
  const b = await resolveTenantContext(klienPalsu([
    { id: 'g8', user_id: 'u9', organization_id: 'org-9', role: 'musammi', status: 'active', expires_at: null },
    { id: 'g9', user_id: 'u9', organization_id: 'org-9', role: 'wali_kelas', status: 'active', expires_at: null },
  ]));
  assert.deepEqual([...(b.availableRoles || [])].sort(), ['musammi', 'wali_kelas']);
  assert.equal(b.effectiveRole, 'wali_kelas');
  assert.equal(b.isAuthorized, true);

  // Undangan Wali Kelas yang belum diterima tetap tertahan
  bersihkanCacheKonteks();
  ActiveRoleStore.set(null);
  const c = await resolveTenantContext(klienPalsu([
    { id: 'g9', user_id: 'u9', organization_id: 'org-9', role: 'wali_kelas', status: 'invited', expires_at: null },
  ]));
  assert.equal(c.isAuthorized, false);
  bersihkanCacheKonteks();
});

test('setelah aktivasi, wali kelas langsung ke Kelas Saya; migrasi terdaftar', () => {
  assert.match(read('pages/AcceptInvitePage.tsx'), /activatedRole === 'wali_kelas'\) \{\s*navigate\('\/app\/kelas-saya'/);
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_13_02_undangan_pgcrypto\.sql/);
  assert.match(read('database/migrations/README.md'), /2026_12_13_02_undangan_pgcrypto\.sql/);
});

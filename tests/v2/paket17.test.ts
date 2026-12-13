/**
 * Paket 17 · Wali kelas: tampilan HP & status akun yang jujur.
 *  - Kelas Saya di HP: kartu ringkas + label status, saring "Perlu perhatian", cari menempel; menu ringkas di kepala halaman.
 *  - Profil santri di HP: riwayat & ujian ringkas, PDF bisa dibagikan.
 *  - Halaman Wali Kelas: kolom Akun membaca peran sebenarnya (Wali kelas aktif / Undangan belum diterima /
 *    Belum jadi wali kelas + "Jadikan wali kelas" / Buat akun) dan bisa "Lepas".
 *  - Halaman Pengguna: admin bisa mengundang Musammi' atau Wali Kelas (langsung tertaut), label peran benar,
 *    tanda "Belum tertaut".
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, ID } from './helpers/db';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Kelas Saya (HP): kartu ringkas, label status, saring perlu perhatian, cari menempel', () => {
  const src = read('pages/WaliKelas/KelasSayaPage.tsx');
  for (const x of ['useHp()', 'Perlu perhatian (', 'Belum capai target', 'Belum direkap', 'Sesuai jalur', 'Target tercapai', 'sticky top-[57px]', 'perluPerhatian']) assert.ok(src.includes(x), x);
  const shell = read('components/WaliKelasShell.tsx');
  assert.match(shell, /<details className="relative sm:hidden">/);
  assert.match(shell, /Masuk sebagai/);
});

test('Profil santri (HP): riwayat & ujian ringkas, PDF bisa dibagikan', () => {
  const src = read('pages/Laporan/ProfilCapaianSantri.tsx');
  assert.match(src, /navigator\.share\(\{ files: \[berkas\]/);
  assert.match(src, /Bagikan PDF/);
  assert.match(src, /hp \? 'h-\[190px\]'/);
  assert.equal((src.match(/\{hp \? \(/g) || []).length, 1, 'riwayat per periode versi HP');
  assert.match(src, /: hp \? \(\s*<ul className="divide-y divide-slate-100">/, 'ujian versi HP');
  assert.match(read('hooks/useHp.ts'), /max-width: 639px/);
});

test('halaman Wali Kelas: status akun dari peran sebenarnya, bukan sekadar ada akun', () => {
  const src = read('pages/DataMaster/WaliKelasPage.tsx');
  for (const x of ['muatGrant(orgId, ids)', 'Wali kelas aktif', 'Undangan belum diterima', 'Belum jadi wali kelas', 'Jadikan wali kelas', "aturPeran(null, w.user_id, orgId, 'wali_kelas', 'active'", "'wali_kelas', 'revoked'", 'Lepas']) assert.ok(src.includes(x), x);
  assert.doesNotMatch(src, /label="Akun aktif"/);
});

test('halaman Pengguna: admin mengundang Musammi\' atau Wali Kelas (tertaut), label peran benar, tanda belum tertaut', () => {
  const src = read('pages/Users.tsx');
  assert.match(src, /<option value="wali_kelas">Wali Kelas/);
  assert.match(src, /waliKelasId: effectiveRequestedRole === 'wali_kelas'/);
  assert.match(read('lib/tautAkun.ts'), /p_target_user_id: userId/);
  assert.match(read('components/PilihTautAkun.tsx'), /!d.user_id/);
  assert.match(src, /musammiId: effectiveRequestedRole === 'musammi' && tautId/);
  assert.match(src, /LABEL_PERAN\[user\.role\]/);
  assert.doesNotMatch(src, /\) : \(\s*<span className="badge badge-biru">\s*Admin Lembaga\s*<\/span>/, 'peran lain tidak lagi tampil sebagai Admin Lembaga');
  assert.match(src, /Belum tertaut ke data/);
  assert.match(src, /role === 'musammi' \|\| role === 'wali_kelas'/);
});

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('admin menambah peran Wali Kelas ke akun Musammi\' (dua peran), lalu mencabutnya', async () => {
  await as(db, ID.admin, () => db.query(`select public.rpc_manage_access_grant(null, $1::uuid, $2::uuid, 'wali_kelas', 'active', 'uji')`, [ID.musammi, ID.org]));
  const peran = (await db.query<any>(`select role, status from public.access_grants where user_id = $1 and organization_id = $2 order by role`, [ID.musammi, ID.org])).rows;
  assert.deepEqual(peran.map((r) => `${r.role}:${r.status}`), ['musammi:active', 'wali_kelas:active']);
  const g = await one<string>(db, `select id::text from public.access_grants where user_id = $1 and role = 'wali_kelas'`, [ID.musammi]);
  await as(db, ID.admin, () => db.query(`select public.rpc_manage_access_grant($1::uuid, $2::uuid, $3::uuid, 'wali_kelas', 'revoked', 'uji')`, [g, ID.musammi, ID.org]));
  assert.equal(await one(db, `select status from public.access_grants where id = $1`, [g]), 'revoked');
  assert.equal(await one(db, `select status from public.access_grants where user_id = $1 and role = 'musammi'`, [ID.musammi]), 'active', "peran Musammi' tidak tersentuh");
});

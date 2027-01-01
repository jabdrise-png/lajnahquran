/** Paket 28 · perapian UI hasil audit (U1–U10). */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, ID } from './helpers/db';

const read = (p: string) => fs.readFileSync(p, 'utf8');
let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('U10: admin mengisi nama singkat lembaganya sendiri; batas 40 karakter', async () => {
  const r = await as(db, ID.admin, () => db.query<any>(`update organizations set nama_singkat = 'PP Uji' where id = $1 returning nama_singkat`, [ID.org]));
  assert.equal(r.rows[0]?.nama_singkat, 'PP Uji');
  await assert.rejects(as(db, ID.admin, () => db.query(`update organizations set nama_singkat = repeat('a', 41) where id = $1`, [ID.org])));
  const luar = await as(db, '00000000-0000-0000-0000-00000000d999', () => db.query<any>(`update organizations set nama_singkat = 'X' where id = $1 returning id`, [ID.org]));
  assert.equal(luar.rows.length, 0);
});

test('U9/U10: judul tab memakai label rute (Profil saya) dan nama singkat', () => {
  const sb = read('components/Sidebar.tsx');
  assert.match(sb, /SAAS_ROUTE_MAP\.find\(\(r\) => r\.pageKey === currentPage\)/);
  assert.match(sb, /namaSingkat \|\| orgName/);
  assert.match(read('pages/SettingsPage.tsx'), /Nama singkat lembaga/);
});

test('U1/U3/U4: bilah aksi absensi, kartu 2 kolom, menu ⋯ Nilai & Raport di HP', () => {
  const ab = read('pages/Operasional/AbsensiPage.tsx');
  assert.match(ab, /useBilahAksi\(/);
  assert.match(ab, /grid grid-cols-2 gap-3/);
  assert.match(read('pages/UjianRaport/RekapNilaiPage.tsx'), /MenuLainnya/);
});

test('U2/U5/U6/U7/U8: kelas tombol bersama, label filter di atas, warna token, label Indonesia', () => {
  const css = read('index.css');
  for (const k of ['.btn-icon-kecil', '.btn-tautan', '.panel-filter .kontrol-label:not(.kontrol-sebaris):has(> span:first-child)']) assert.ok(css.includes(k), k);
  for (const f of fs.readdirSync('pages').filter((x) => x.startsWith('WebsiteEditorPage'))) {
    assert.doesNotMatch(read(`pages/${f}`), /-\[#[0-9a-fA-F]{6}\]/, f);
  }
  assert.doesNotMatch(read('components/Sidebar.tsx'), /\(Logout\)/);
  assert.doesNotMatch(read('pages/Platform/PlatformConsolePage.bagian-4.tsx'), /\(Restore\)/);
});

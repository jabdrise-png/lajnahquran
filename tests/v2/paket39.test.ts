/**
 * Paket 39 · pengunjung landing page (anon) bisa membaca isi yang sudah terbit dari Editor Website;
 * tombol kepala halaman di HP tetap sebaris.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, ID } from './helpers/db';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('landing page: anon membaca baris terbit tanpa galat is_super_admin, draf tetap tersembunyi', async () => {
  const cfg = { theme: { appName: 'Lajnah Quran' }, seo: { title: 'Uji' }, sections: [{ id: 'hero', type: 'hero', isVisible: true, data: { headline: 'Terbit' } }] };
  await as(db, ID.superadmin, () => db.query(`select public.rpc_cms_terbitkan($1::jsonb, 'Terbit untuk uji anon')`, [JSON.stringify(cfg)]));
  await db.exec('set role anon');
  try {
    const r = await db.query<any>(`select status, config from public.cms_landing_page`);
    assert.deepEqual(r.rows.map((x) => x.status), ['published'], 'anon hanya melihat yang terbit');
    assert.equal(r.rows[0].config.sections[0].data.headline, 'Terbit');
  } finally {
    await db.exec('reset role');
  }
  const draf = await as(db, ID.superadmin, () => db.query<any>(`select count(*)::int n from public.cms_landing_page where status = 'draft'`));
  assert.equal(draf.rows[0].n, 1, 'Superadmin tetap melihat draf');
});

test('HP: tombol kepala halaman (maks. tiga) tidak turun baris', () => {
  const css = readFileSync('index.css', 'utf8');
  assert.match(css, /\.kepala-aksi:not\(:has\(> :nth-child\(4\)\)\) \{ flex-wrap: nowrap; \}/);
});

/**
 * Paket 4 (2026_12_07_03): terbit landing page + riwayat versi (Superadmin saja).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('terbitkan: draft & versi tayang diperbarui, riwayat tercatat dengan alasan; Admin lembaga ditolak', async () => {
  const cfg = { theme: { appName: 'Lajnah Quran' }, seo: { title: 'Uji' }, sections: [{ id: 'hero', type: 'hero', isVisible: true, data: { headline: 'A' } }] };
  await as(db, ID.superadmin, () => db.query(`select public.rpc_cms_terbitkan($1::jsonb, 'Terbit pertama')`, [JSON.stringify(cfg)]));
  cfg.sections[0].data.headline = 'B';
  await as(db, ID.superadmin, () => db.query(`select public.rpc_cms_terbitkan($1::jsonb, null)`, [JSON.stringify(cfg)]));
  const tayang = await one<any>(db, `select config from public.cms_landing_page where status = 'published'`);
  assert.equal(tayang.sections[0].data.headline, 'B');
  const draft = await one<any>(db, `select config from public.cms_landing_page where status = 'draft'`);
  assert.equal(draft.sections[0].data.headline, 'B');
  const r = await as(db, ID.superadmin, () => db.query<any>(`select * from public.rpc_cms_riwayat()`));
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].alasan, 'Terbit pertama');
  assert.equal(r.rows[0].jumlah_blok, 1);
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_cms_terbitkan($1::jsonb, 'x')`, [JSON.stringify(cfg)]), /Superadmin/));
  await as(db, ID.admin, () => expectError(db.query(`select * from public.rpc_cms_riwayat()`), /Superadmin/));
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_cms_terbitkan('{"a":1}'::jsonb, 'x')`), /tidak valid/));
});

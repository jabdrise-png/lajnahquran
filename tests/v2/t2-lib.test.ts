// Tahap 2 · santri non-aktif & halaqah non-aktif/arsip tidak tampil di mana pun (soft delete).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { halaqahAktif, saringHalaqahAktif, saringSantriAktif, santriAktif, statusSantriAktif } from '../../lib/statusAktif';
import { rosterPadaTanggal } from '../../lib/sesiHalaqah';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

test('statusSantriAktif: kosong/active/aktif = aktif; lainnya tidak', () => {
  for (const s of [undefined, null, '', 'active', 'Aktif', ' ACTIVE ']) assert.equal(statusSantriAktif(s as any), true, String(s));
  for (const s of ['non-aktif', 'nonaktif', 'lulus', 'keluar']) assert.equal(statusSantriAktif(s), false, s);
});

test('halaqahAktif & penyaring', () => {
  const hs: any[] = [{ id: 1 }, { id: 2, is_active: false }, { id: 3, is_archived: true }, { id: 4, is_active: true, is_archived: false }];
  assert.deepEqual(saringHalaqahAktif(hs).map((h) => h.id), [1, 4]);
  assert.equal(halaqahAktif(hs[1]), false);
  const ss: any[] = [{ id: 1, status: 'active' }, { id: 2, status: 'non-aktif' }, { id: 3 }];
  assert.deepEqual(saringSantriAktif(ss).map((s) => s.id), [1, 3]);
  assert.equal(santriAktif(ss[1]), false);
});

test('rosterPadaTanggal tidak memuat santri non-aktif', () => {
  const a: any = { id: 1, nama: 'A', status: 'active' };
  const b: any = { id: 2, nama: 'B', status: 'non-aktif' };
  const h: any = { id: 9, santri: [a, b], history: [{ santri_id: 1, start_date: '2026-01-01' }, { santri_id: 2, start_date: '2026-01-01' }] };
  assert.deepEqual(rosterPadaTanggal(h, '2026-06-01', [a, b]).map((s) => s.id), [1]);
  assert.deepEqual(rosterPadaTanggal({ ...h, history: [] }, '2026-06-01', [a, b]).map((s) => s.id), [1]);
});

test('konteks data: daftar santri & halaqah aktif saja, daftar lengkap hanya untuk pengelolaan', () => {
  const ctx = read('hooks/useSupabaseData.tsx');
  assert.match(ctx, /halaqah: halaqahAktifList, halaqahSemua: halaqah/);
  assert.match(read('hooks/useSupabaseData.muat.tsx'), /santriAktif\(s\)/);
  assert.match(read('pages/DataMaster/HalaqahPage.logika.tsx'), /halaqahSemua/);
  assert.doesNotMatch(read('pages/DataMaster/TahunAjaranPage.logika.tsx'), /'nonaktif'/);
  assert.doesNotMatch(read('pages/Laporan/LaporanMudirPage.tsx'), /allSantri/);
});

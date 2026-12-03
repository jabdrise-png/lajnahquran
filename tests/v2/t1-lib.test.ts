// Tahap 1 · waktu & jenis halaqah dari referensi lembaga; tidak ada nilai tertanam di kode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { daftarJenis, daftarWaktu, namaWaktu, opsiWaktuReferensi, samaJenis, waktuDariTeks } from '../../lib/referensiHalaqah';
import { setoranInputToRpcArgs } from '../../lib/v2Adapter';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const slots = [
  { code: 'Ashar', name: 'Ashar', is_active: true, sort_order: 3 },
  { code: 'Shubuh', name: 'Subuh', is_active: true, sort_order: 1 },
  { code: 'Dhuha', name: 'Dhuha', is_active: false, sort_order: 2 },
];

test('daftarWaktu & opsiWaktuReferensi: urut Pengaturan, aktif saja, plus waktu lama yang masih dipakai', () => {
  assert.deepEqual(daftarWaktu(slots), ['Shubuh', 'Ashar']);
  assert.deepEqual(opsiWaktuReferensi(slots, ['Dhuha', 'Ashar', 'Malam']).map((x) => x.value), ['Shubuh', 'Ashar', 'Dhuha', 'Malam']);
  assert.equal(namaWaktu(slots, 'Shubuh'), 'Subuh', 'label memakai nama, kode tetap');
  assert.equal(namaWaktu(slots, 'Malam'), 'Malam');
});

test('daftarJenis & samaJenis: ID diutamakan, nama tanpa membedakan huruf besar/kecil', () => {
  assert.deepEqual(daftarJenis([
    { id: 'b', name: 'Tahsin', is_active: true, sort_order: 2 },
    { id: 'a', name: 'Reguler', is_active: true, sort_order: 1 },
    { id: 'c', name: 'Lama', is_active: false, sort_order: 0 },
  ]), ['Reguler', 'Tahsin']);
  assert.ok(samaJenis('Halaqah  Reguler ', 'halaqah reguler'));
  assert.ok(samaJenis({ jenis: 'A', jenis_id: 'x' }, { jenis: 'B', jenis_id: 'x' }));
  assert.ok(!samaJenis({ jenis: 'A', jenis_id: 'x' }, { jenis: 'A', jenis_id: 'y' }));
  assert.ok(!samaJenis('', ''));
});

test('waktuDariTeks: teks impor dicocokkan ke kode/nama referensi; waktu tak dikenal dibiarkan apa adanya', () => {
  assert.deepEqual(waktuDariTeks(slots, 'subuh, ASHAR'), ['Shubuh', 'Ashar']);
  assert.deepEqual(waktuDariTeks(slots, 'Ba\'da Maghrib'), ['Ba\'da Maghrib']);
  assert.deepEqual(waktuDariTeks(slots, ''), []);
});

test('setoran tanpa waktu ditolak, bukan diam-diam dianggap Shubuh', () => {
  assert.throws(() => setoranInputToRpcArgs({ santri_id: 1, tanggal: '2026-12-01', surah_start_no: 78, ayat_mulai: 1, kind: 'ziyadah' }), /Waktu halaqah belum dipilih/);
});

test('tidak ada daftar waktu / jenis halaqah tertanam di kode aplikasi', () => {
  const dirs = ['pages', 'components', 'hooks'];
  const files: string[] = [];
  const walk = (d: string) => readdirSync(join(root, d)).forEach((f) => {
    const p = join(d, f);
    if (statSync(join(root, p)).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  });
  dirs.forEach(walk);
  const larangan = /['"](Shubuh|Ashar|Isya|Dhuha|Maghrib|Halaqah Utama|Halaqah Pagi)['"]|Waktu\.(Shubuh|Ashar|Isya|Dhuha|Maghrib)|HalaqahType\.(Utama|Pagi)/;
  const temuan = files.filter((f) => larangan.test(read(f)));
  assert.deepEqual(temuan, []);
  const tipe = read('types.ts');
  assert.ok(!/export const Waktu\b/.test(tipe) && !/export const HalaqahType\b/.test(tipe));
});

test('Pengaturan: jenis halaqah per tahun ajaran (bisa disalin dari tahun lalu, tanpa fitur gabung); halaqah memuat ID jenis', () => {
  const panel = read('components/ReferensiLembagaPanel.tsx');
  assert.ok(panel.includes("rpc('rpc_salin_jenis_halaqah'") && !panel.includes('rpc_gabung_jenis_halaqah'));
  assert.ok(panel.includes('academic_year_id: selectedAcademicYear?.id'));
  assert.ok(read('hooks/useSupabaseData.muat.tsx').includes('Number(t.academic_year_id) === Number(selectedAcademicYear.id)'));
  assert.ok(read('hooks/useSupabaseData.muat.tsx').includes('jenis_id: h.halaqah_type_id'));
  const hook = read('hooks/useSupabaseData.tsx');
  assert.ok(hook.includes('daftarWaktu(sessionSlots)') && hook.includes('daftarJenis(halaqahTypes)'));
});

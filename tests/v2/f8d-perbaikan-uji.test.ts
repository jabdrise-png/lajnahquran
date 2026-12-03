// Perbaikan hasil uji peralihan data lama (2 Des 2026): absensi terpotong & halaqah santri di Dasbor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ambilKeyset, kursorBerikut } from '../../lib/ambilKeyset';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

test('kursorBerikut: tanggal jadi batas bawah dan id memecah seri pada hari yang sama', () => {
  const k = kursorBerikut('2026-11-15', 'abc-123', 'attendance_date');
  assert.equal(k.tanggal, '2026-11-15');
  assert.equal(k.filtro, 'attendance_date.gt.2026-11-15,and(attendance_date.eq.2026-11-15,id.gt.abc-123)');
});

test('ambilKeyset: mengambil SEMUA baris lintas halaman tanpa offset dan berhenti di halaman terakhir', async () => {
  const total = 2500;
  const semua = Array.from({ length: total }, (_, i) => ({
    id: String(i).padStart(6, '0'),
    attendance_date: `2026-11-${String(1 + Math.floor(i / 100)).padStart(2, '0')}`,
  }));
  const kursorDipakai: (string | null)[] = [];
  const hasil = await ambilKeyset(async (kursor) => {
    kursorDipakai.push(kursor ? kursor.filtro : null);
    // Tiru PostgREST: urut (tanggal, id), ambil 1000 baris setelah kursor
    const sisa = kursor
      ? semua.filter((r) => r.attendance_date > kursor.tanggal || (r.attendance_date === kursor.tanggal && r.id > kursor.filtro.split('id.gt.')[1].replace(')', '')))
      : semua;
    return { data: sisa.slice(0, 1000), error: null };
  }, 'attendance_date');
  assert.equal(hasil.error, null);
  assert.equal(hasil.data.length, total);
  assert.equal(new Set(hasil.data.map((r) => r.id)).size, total, 'tidak ada baris ganda');
  assert.equal(kursorDipakai.length, 3);
  assert.equal(kursorDipakai[0], null);
});

test('ambilKeyset: galat di tengah jalan dikembalikan (tidak disembunyikan) bersama baris yang sudah terambil', async () => {
  let panggilan = 0;
  const hasil = await ambilKeyset(async () => {
    panggilan++;
    if (panggilan === 2) return { data: null, error: { message: 'canceling statement due to statement timeout' } };
    return { data: Array.from({ length: 1000 }, (_, i) => ({ id: `${panggilan}-${i}`, attendance_date: '2026-11-01' })), error: null };
  }, 'attendance_date');
  assert.equal(hasil.data.length, 1000);
  assert.match((hasil.error as { message: string }).message, /statement timeout/);
});

test('absensi santri & musammi dimuat dengan kursor, bukan offset', () => {
  const h = read('hooks/useSupabaseData.absensi.tsx');
  assert.match(h, /tabelKeyset\('attendance_records'/);
  assert.match(h, /tabelKeyset\('musammi_attendance_records'/);
  assert.doesNotMatch(h, /tabel\('attendance_records'/);
  assert.match(h, /\.gte\('attendance_date', kursor\.tanggal\)/, 'indeks tanggal tetap terpakai pada halaman berikutnya');
});

test('Dasbor: halaqah santri diambil dari keanggotaan aktif v2, bukan kolom santri.halaqah_id', () => {
  const d = read('pages/Dashboard.logika.tsx');
  assert.match(d, /halaqahSantri/);
  assert.match(d, /active_santri/);
  assert.match(d, /h\.is_active === false \|\| h\.is_archived/, 'halaqah nonaktif/arsip tidak dipakai');
});

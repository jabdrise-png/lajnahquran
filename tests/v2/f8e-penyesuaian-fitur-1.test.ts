// Penyesuaian fitur 1 (2 Des 2026): absensi satu tombol simpan, filter evaluasi, mode pencatatan di Data Halaqah.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

test('Absensi: semua kartu terbuka dan hanya ada satu tombol simpan untuk semua halaqah', () => {
  const page = read('pages/Operasional/AbsensiPage.tsx');
  const kartu = read('components/absensi/AbsensiHalaqahCard.tsx');
  assert.ok(page.includes('massal') && page.includes('daftar={daftarKartu}') && page.includes('lapor={laporKartu}'));
  assert.ok(page.includes('Simpan semua'), 'tombol simpan tunggal');
  assert.ok(page.includes('addAttendanceRecords(payload'), 'satu panggilan simpan untuk semua kartu');
  assert.ok(!page.includes('defaultOpen={visible.length <= 6'), 'kartu tidak lagi tertutup otomatis');
  assert.ok(kartu.includes('{!massal && ('), 'footer simpan per kartu disembunyikan pada mode massal');
  assert.ok(kartu.includes('musammi.nama'), 'nama musammi tampil');
});

test('Sesi Halaqah tetap memakai simpan per kartu', () => {
  const sesi = read('pages/Operasional/SesiHalaqahPage.tsx');
  assert.ok(!sesi.includes('massal'));
});

test('Form Evaluasi Periode: filter marhalah dan jenis menyaring pilihan halaqah', () => {
  const f = read('pages/Evaluasi/FormEvaluasiPeriodePage.tsx');
  assert.ok(f.includes('filterMarhalah') && f.includes('filterJenis') && f.includes('halaqahTampil'));
  assert.ok(f.includes('Jenis halaqah') && f.includes('>Marhalah<'));
});

test('Progres & Evaluasi: filter marhalah, jenis, halaqah berlaku juga di Pemantauan Periode', () => {
  const p = read('pages/Evaluasi/ProgresEvaluasiPage.tsx');
  assert.ok(p.includes('filterJenis') && p.includes('statusTampil') && p.includes('halaqahOpsi'));
  assert.ok(p.includes('{statusTampil.map('));
  assert.ok(!p.includes("{tab !== 'pemantauan' && (\n          <>"), 'filter tidak lagi tersembunyi di tab pemantauan');
});

test('Mode pencatatan pindah ke Data Halaqah sebagai dropdown', () => {
  const logika = read('pages/DataMaster/HalaqahPage.logika.tsx');
  const peng = read('pages/PengaturanEvaluasiPage.tsx');
  const mutasi = read('hooks/useSupabaseData.mutasi.tsx');
  assert.ok(logika.includes('Mode Pencatatan') && logika.includes('setModeHalaqah(selectedHalaqah.id, selectedMode)'));
  assert.ok(logika.includes('recording_mode: selectedMode'));
  assert.ok(mutasi.includes("recording_mode: recording_mode === 'rekap'"));
  assert.ok(!peng.includes('ModePencatatanPanel'));
});

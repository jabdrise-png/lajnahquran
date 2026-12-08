// Paket 8: pemberitahuan di layar, simpan musyrif, buku absensi per halaqah, tautan waktu, tab Telegram, penanda raport.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NotificationStore } from '../../lib/NotificationStore';
import { kunciAbsensi } from '../../lib/bukuAbsensi';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('NotificationStore memberi tahu pelanggan pesan baru (untuk pemberitahuan di layar)', () => {
  const masuk: string[] = [];
  const lepas = NotificationStore.subscribeBaru((n) => masuk.push(`${n.type}:${n.message}`));
  NotificationStore.addNotification('Tersimpan.', 'success');
  NotificationStore.addNotification('permission denied for table santri', 'error');
  lepas();
  NotificationStore.addNotification('Tidak terdengar', 'info');
  assert.equal(masuk.length, 2);
  assert.equal(masuk[0], 'success:Tersimpan.');
  assert.doesNotMatch(masuk[1], /permission denied/i, 'pesan galat sudah diramahkan');
});

test('Pemberitahuan di layar dipasang sekali di App', () => {
  const app = read('App.tsx');
  assert.match(app, /<PemberitahuanLayar \/>/);
  const komp = read('components/ui/PemberitahuanLayar.tsx');
  assert.match(komp, /subscribeBaru/);
  assert.match(komp, /role=\{n\.type === 'error' \? 'alert' : 'status'\}/);
});

test('Simpan musyrif tidak mengirim kolom marhalah_id yang tidak ada', () => {
  const src = read('pages/DataMaster/MusyrifDataPage.tsx');
  const submit = src.slice(src.indexOf('const handleSubmit'), src.indexOf('const handleDelete'));
  assert.doesNotMatch(submit, /marhalah_id:\s*mObj/);
  assert.doesNotMatch(submit, /\.\.\.formData/);
  assert.match(submit, /setMenyimpan\(true\)/);
});

test('Buku absensi memisahkan status per halaqah', () => {
  assert.notEqual(kunciAbsensi(7, 'Santri', 1, '2026-12-01', 'Shubuh'), kunciAbsensi(7, 'Santri', 2, '2026-12-01', 'Shubuh'));
  assert.equal(kunciAbsensi(7, 'Santri', null, '2026-12-01', ' Shubuh '), '7_Santri_-_2026-12-01_shubuh');
  const logika = read('pages/BukuAbsensiPage.logika.tsx');
  assert.doesNotMatch(logika, /keySimple/);
});

test('Pilihan waktu dari tautan tidak tertimpa saat data dimuat', () => {
  assert.match(read('pages/Operasional/AbsensiPage.tsx'), /if \(loading \|\| waktuList\.length === 0\) return;/);
  assert.match(read('pages/Operasional/SesiHalaqahPage.tsx'), /slotOptions\.length && /);
});

test('Tab Wali Telegram membaca status tautan segar', () => {
  const src = read('pages/Pengaturan/telegram/TabWali.tsx');
  assert.match(src, /select\('id, telegram_chat_id, telegram_linked_at'\)/);
  assert.match(src, /visibilitychange/);
});

test('Penanda raport berubah tampil menonjol', () => {
  const src = read('pages/UjianRaport/RekapNilaiPage.tsx');
  assert.match(src, /raport terbit<\/b> nilainya sudah berubah/);
  assert.match(src, /Terbitkan amandemen/);
});

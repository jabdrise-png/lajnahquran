/**
 * Paket 6 · Perbaikan peran Musammi'
 *  - kode halaqah tidak terpotong ("HUL002" bukan "HUL00 · 2")
 *  - status jadwal sesuai jam (tidak ada "Sedang berjalan" tengah malam)
 *  - sapaan memakai nama
 *  - layar: setoran kedua per sesi, penjaga perubahan absensi, tombol chat di atas navigasi bawah
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { identitasHalaqah, hitungSesiHariIni, sapaanMusammi, sisaWaktuMenuju } from '../../lib/musammiWorkspace';
import type { Halaqah } from '../../types';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const h = (nama: string, extra: Record<string, unknown> = {}) => ({ id: 1, nama, ...extra }) as unknown as Halaqah;

test('identitasHalaqah: kode utuh, nama dari musammi bila nama halaqah hanya kode', () => {
  assert.deepEqual(identitasHalaqah(h('HUL002', { musammi: { nama: 'Jundi Abdullah' } })), {
    kode: 'HUL002', nama: 'Jundi Abdullah', labelLengkap: 'HUL002 · Jundi Abdullah',
  });
  assert.equal(identitasHalaqah(h('HUL002')).labelLengkap, 'HUL002');
  assert.equal(identitasHalaqah(h('HUB01 · Al-Fatih')).labelLengkap, 'HUB01 · Al-Fatih');
  assert.equal(identitasHalaqah(h('HUL-12 Al-Fatih')).kode, 'HUL-12');
});

test('sapaanMusammi: memakai nama depan, Ustadzah dikenali', () => {
  assert.equal(sapaanMusammi('JUNDI ABDULLAH'), 'Ustadz Jundi');
  assert.equal(sapaanMusammi('Ustadzah Aisyah Putri'), 'Ustadzah Aisyah');
  assert.equal(sapaanMusammi(''), 'Ustadz');
});

const slot = (code: string, start: string) => ({ code, name: code, start_time: start, is_active: true });
const dasar = {
  halaqah: h('HUL002', { id: 9, waktu: ['Shubuh', 'Ashar', 'Isya'] }),
  rosterIds: [1, 2],
  date: '2026-12-08',
  sessionSlots: [slot('Shubuh', '04:30'), slot('Ashar', '15:30'), slot('Isya', '19:30')] as never,
  recitationKinds: [],
  attendance: [],
  attendanceStatuses: [],
  setoranHarian: [],
};

test('hitungSesiHariIni: tengah malam → Shubuh "Berikutnya", bukan "Berjalan"', () => {
  const r = hitungSesiHariIni({ ...dasar, now: new Date(2026, 11, 8, 0, 54) });
  assert.deepEqual(r.daftarSesi.map((s) => s.statusJadwal), ['Berikutnya', 'Nanti', 'Nanti']);
  assert.equal(r.sesiBerjalan?.info.code, 'Shubuh');
  assert.equal(sisaWaktuMenuju(r.sesiBerjalan!.info.urutanJam, new Date(2026, 11, 8, 0, 54)), '3 jam 36 menit lagi');
});

test('hitungSesiHariIni: jam Ashar → Ashar berjalan, Shubuh yang belum lengkap "Terlewat"', () => {
  const r = hitungSesiHariIni({ ...dasar, now: new Date(2026, 11, 8, 16, 0) });
  assert.deepEqual(r.daftarSesi.map((s) => s.statusJadwal), ['Terlewat', 'Berjalan', 'Berikutnya']);
  assert.equal(r.sesiBerjalan?.info.code, 'Ashar');
});

test('hitungSesiHariIni: pukul 10 → sesi Shubuh yang belum lengkap ditonjolkan', () => {
  const r = hitungSesiHariIni({ ...dasar, now: new Date(2026, 11, 8, 10, 0) });
  assert.equal(r.sesiBerjalan?.info.code, 'Shubuh');
  assert.equal(r.sesiBerjalan?.statusJadwal, 'Terlewat');
});

test('layar musammi: setoran kedua, penjaga perubahan, chat & bilah di atas navigasi bawah', () => {
  const setoran = read('components/musammi/MusammiSetoran.tsx');
  assert.match(setoran, /Tambah/);
  const absensi = read('components/musammi/MusammiAbsensi.tsx');
  assert.match(absensi, /useDaftarPerubahan\(jumlahBerubah/);
  const shell = read('components/musammi/MusammiShell.tsx');
  assert.match(shell, /mintaPindah\(/);
  assert.match(shell, /getComputedStyle\(el\)\.display !== 'none'/); // elemen fixed: offsetParent selalu null
  assert.doesNotMatch(shell, /1 baru/);
  assert.match(shell, /bukaAsisten/); // Paket 38: asisten di bilah atas & menu Lainnya, bukan tombol mengambang
  const beranda = read('components/musammi/MusammiBeranda.tsx');
  assert.match(beranda, /exam_type === 'monthly'/);
  assert.doesNotMatch(beranda, /'bulanan'/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titikLanjut, sisiBawaan, geserAkhir, suratSampai, batasAyat, halamanSetoran } from '../../lib/arahHafalan';
import { calculateHalamanSetoran } from '../../lib/quranPageMap';

const kosong = { maju_surah: null, maju_ayah: null, mundur_surah: null, mundur_ayah: null };

test('titik awal pertama tiap sisi', () => {
  assert.deepEqual(titikLanjut(kosong, 'depan'), { surah: 1, ayah: 1 });
  assert.deepEqual(titikLanjut(kosong, 'belakang'), { surah: 114, ayah: 1 });
});

test('belakang: ayat naik dalam surat; surat selesai -> surat sebelumnya ayat 1', () => {
  assert.deepEqual(titikLanjut({ ...kosong, mundur_surah: 18, mundur_ayah: 40 }, 'belakang'), { surah: 18, ayah: 41 });
  assert.deepEqual(titikLanjut({ ...kosong, mundur_surah: 18, mundur_ayah: 110 }, 'belakang'), { surah: 17, ayah: 1 });
});

test('depan: surat selesai -> surat berikutnya ayat 1', () => {
  assert.deepEqual(titikLanjut({ ...kosong, maju_surah: 1, maju_ayah: 7 }, 'depan'), { surah: 2, ayah: 1 });
  assert.deepEqual(titikLanjut({ ...kosong, maju_surah: 2, maju_ayah: 5 }, 'depan'), { surah: 2, ayah: 6 });
});

test('sisi bawaan', () => {
  assert.equal(sisiBawaan(kosong), null);
  assert.equal(sisiBawaan({ ...kosong, mundur_surah: 90, mundur_ayah: 3 }), 'belakang');
  assert.equal(sisiBawaan({ ...kosong, maju_surah: 3, maju_ayah: 3 }), 'depan');
  assert.equal(sisiBawaan({ maju_surah: 3, maju_ayah: 1, mundur_surah: 90, mundur_ayah: 1 }, 4), 'depan');
  assert.equal(sisiBawaan({ maju_surah: 3, maju_ayah: 1, mundur_surah: 90, mundur_ayah: 1 }, 89), 'belakang');
});

test('geser akhir: belakang lanjut ke surat sebelumnya, depan ke surat sesudahnya', () => {
  const awal = { surah: 114, ayah: 1 };
  assert.deepEqual(geserAkhir(awal, { surah: 114, ayah: 6 }, 1, 'belakang'), { surah: 113, ayah: 1 });
  assert.deepEqual(geserAkhir(awal, { surah: 113, ayah: 1 }, -1, 'belakang'), { surah: 114, ayah: 6 });
  assert.deepEqual(geserAkhir(awal, { surah: 114, ayah: 1 }, -1, 'belakang'), { surah: 114, ayah: 1 });
  assert.deepEqual(geserAkhir({ surah: 1, ayah: 1 }, { surah: 1, ayah: 7 }, 1, 'depan'), { surah: 2, ayah: 1 });
  assert.deepEqual(geserAkhir({ surah: 1, ayah: 1 }, { surah: 2, ayah: 1 }, -1, 'depan'), { surah: 1, ayah: 7 });
  assert.deepEqual(geserAkhir({ surah: 1, ayah: 1 }, { surah: 1, ayah: 1 }, 1, 'belakang'), { surah: 1, ayah: 2 });
});

test('pilihan surat sampai & batas ayat', () => {
  assert.deepEqual(suratSampai({ surah: 114, ayah: 1 }, 'belakang').slice(0, 3), [114, 113, 112]);
  assert.deepEqual(suratSampai({ surah: 113, ayah: 1 }, 'depan'), [113, 114]);
  assert.deepEqual(batasAyat({ surah: 18, ayah: 41 }, 18), { min: 41, max: 110 });
  assert.deepEqual(batasAyat({ surah: 18, ayah: 41 }, 17), { min: 1, max: 111 });
});

test('halaman urutan baca belakang', () => {
  const h = (a: number, b: number, c: number, d: number) => calculateHalamanSetoran(a, b, c, d)!.halaman;
  assert.equal(halamanSetoran(2, 1, 2, 10), h(2, 1, 2, 10));
  assert.equal(halamanSetoran(114, 1, 109, 6), h(109, 1, 114, 6), 'surat-surat utuh = satu rentang');
  assert.equal(halamanSetoran(114, 1, 109, 3), h(109, 1, 109, 3) + h(110, 1, 114, 6));
  assert.equal(halamanSetoran(18, 41, 17, 10), h(17, 1, 17, 10) + h(18, 41, 18, 110));
});

/** Paket 20a: Ujian Semester hanya menampilkan nilai semester aktif. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bakuSemester, percobaanSemesterIni } from '../../lib/ujian';

test('nama semester dibakukan seperti server (f5_semester)', () => {
  assert.equal(bakuSemester('Genap'), 'Genap');
  assert.equal(bakuSemester(' genap '), 'Genap');
  assert.equal(bakuSemester('Ganjil'), 'Ganjil');
  assert.equal(bakuSemester('Gasal'), 'Ganjil');
  assert.equal(bakuSemester(null), 'Ganjil');
});

test('nilai Ganjil tidak dihitung sebagai nilai Genap', () => {
  assert.equal(percobaanSemesterIni({ semester_name: 'Ganjil' }, 'Genap'), false);
  assert.equal(percobaanSemesterIni({ semester_name: 'Genap' }, 'Genap'), true);
  assert.equal(percobaanSemesterIni({ semester_name: 'Ganjil' }, 'Ganjil'), true);
});

test('halaman Ujian Semester menyaring percobaan menurut semester aktif', () => {
  const src = fs.readFileSync('pages/UjianRaport/UjianSemesterPage.tsx', 'utf8');
  assert.match(src, /percobaanSemesterIni\(a, semester\)/);
  assert.match(src, /\}, \[examAttempts, semester\]\);/);
});

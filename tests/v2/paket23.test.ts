/** Paket 23: kunci baris unik, urut A–Z bawaan, sortir per kolom, halaman 50 baris. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bandingkan, potongHalaman, urutBerikut, urutkan, PER_HALAMAN } from '../../lib/tabelData';

const santri = [
  { nama: 'Zaid', kelas: '10A', nilai: 80 },
  { nama: 'ahmad', kelas: '2A', nilai: null },
  { nama: 'Bilal', kelas: '1B', nilai: 95 },
  { nama: 'Ahmad', kelas: '1A', nilai: 70 },
];
const kolom = { nama: (s: any) => s.nama, kelas: (s: any) => s.kelas, nilai: (s: any) => s.nilai };

test('perbandingan alami: 1A < 1B < 2A < 10A, huruf besar/kecil sama, kosong di akhir', () => {
  assert.deepEqual(['10A', '2A', '1B', '1A'].sort(bandingkan), ['1A', '1B', '2A', '10A']);
  assert.equal(bandingkan('ahmad', 'Ahmad'), 0);
  assert.ok(bandingkan(null, 'A') > 0 && bandingkan('-', 1) > 0 && bandingkan(2, 10) < 0);
});

test('urut nama A–Z bawaan dengan pemutus seri; Z→A membalik; kosong tetap di akhir', () => {
  assert.deepEqual(urutkan(santri, kolom, { kunci: 'nama', arah: 'asc' }, ['nama', 'kelas']).map((s) => `${s.nama}/${s.kelas}`),
    ['Ahmad/1A', 'ahmad/2A', 'Bilal/1B', 'Zaid/10A']);
  assert.deepEqual(urutkan(santri, kolom, { kunci: 'kelas', arah: 'asc' }).map((s) => s.kelas), ['1A', '1B', '2A', '10A']);
  assert.deepEqual(urutkan(santri, kolom, { kunci: 'nilai', arah: 'desc' }).map((s) => s.nilai), [95, 80, 70, null]);
  assert.deepEqual(urutkan(santri, kolom, null, []).map((s) => s.nama), ['Zaid', 'ahmad', 'Bilal', 'Ahmad'], 'tanpa urut: apa adanya');
});

test('klik judul kolom: A→Z, Z→A, lalu kembali ke bawaan', () => {
  const awal = { kunci: 'nama', arah: 'asc' as const };
  let u = urutBerikut(awal, 'kelas', awal);
  assert.deepEqual(u, { kunci: 'kelas', arah: 'asc' });
  u = urutBerikut(u, 'kelas', awal);
  assert.deepEqual(u, { kunci: 'kelas', arah: 'desc' });
  assert.deepEqual(urutBerikut(u, 'kelas', awal), awal);
});

test('halaman 50 baris: potongan, keterangan "dari–sampai", dan halaman di luar batas dijepit', () => {
  const xs = Array.from({ length: 226 }, (_, i) => i);
  assert.equal(PER_HALAMAN, 50);
  const h1 = potongHalaman(xs, 1);
  assert.deepEqual([h1.isi.length, h1.dari, h1.sampai, h1.total, h1.jumlahHalaman], [50, 1, 50, 226, 5]);
  const h5 = potongHalaman(xs, 5);
  assert.deepEqual([h5.isi.length, h5.dari, h5.sampai], [26, 201, 226]);
  assert.equal(potongHalaman(xs, 99).halaman, 5);
  assert.deepEqual(potongHalaman([], 3), { isi: [], halaman: 1, jumlahHalaman: 1, dari: 0, sampai: 0, total: 0 });
});

test('kunci baris unik: daftar pasangan santri × halaqah tidak boleh memakai ID santri saja', () => {
  const berkas = ['pages/UjianRaport/UjianSemesterPage.tsx', 'pages/UjianRaport/UjianBulananPage.tsx'];
  for (const f of berkas) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /<(tr|label) key=\{s\.id\}/, f);
    assert.match(src, /key=\{`\$\{h\.id\}-\$\{s\.id\}`\}/, f);
  }
  // Aturan umum: setiap .map(({ s, h }) => <tr key=...>) harus memasukkan h.id ke kuncinya
  const semua = fs.readdirSync('pages', { recursive: true }).map(String).filter((f) => f.endsWith('.tsx')).map((f) => `pages/${f}`);
  const langgar = semua.filter((f) => {
    const src = fs.readFileSync(f, 'utf8');
    return /\.map\(\(\{ s, h \}\)/.test(src) && /<tr key=\{s\.id\}/.test(src);
  });
  assert.deepEqual(langgar, []);
});

test('tabel penting memakai sortir & halaman seragam', () => {
  const pakai = (f: string, halaman = true) => {
    const src = fs.readFileSync(f, 'utf8') + (fs.existsSync(f.replace('.tsx', '.logika.tsx')) ? fs.readFileSync(f.replace('.tsx', '.logika.tsx'), 'utf8') : '');
    assert.match(src, /useTabelData/, f);
    assert.match(src, /<TombolUrut /, f);
    if (halaman) assert.match(src, /<BilahHalaman /, f);
  };
  ['pages/UjianRaport/UjianSemesterPage.tsx', 'pages/UjianRaport/UjianBulananPage.tsx', 'pages/UjianRaport/RekapNilaiPage.tsx',
    'pages/StudentProgress.tsx', 'pages/DataMaster/HalaqahPage.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/DataMaster/WaliKelasPage.tsx',
    'pages/DataMaster/MusyrifDataPage.tsx', 'pages/Users.tsx', 'pages/BukuAbsensiPage.rekap.tsx'].forEach((f) => pakai(f));
  pakai('pages/DataMaster/KenaikanKelasPage.tsx', false);
  const buku = fs.readFileSync('pages/BukuAbsensiPage.tsx', 'utf8');
  assert.match(buku, /halamanBaris\.isi\.map/);
  assert.equal((buku.match(/<BilahHalaman t=\{halamanBaris\}/g) || []).length, 2, 'HP & layar lebar');
  assert.match(fs.readFileSync('pages/BukuAbsensiPage.logika.tsx', 'utf8'), /useState<'nama' \| 'kelas' \| 'halaqah' \| 'peran'>\('nama'\)/);
  const santri = fs.readFileSync('pages/DataMaster/SantriPage.logika.tsx', 'utf8');
  assert.match(santri, /const itemsPerPage = 50;/);
  assert.match(santri, /useEffect\(\(\) => \{ setCurrentPage\(1\); \}/);
});

/**
 * Tahap 2 · Pengujian Standar Performa Internasional (SWR Cache, Two-Wave Progressive Loading, Role-Scoped Musammi)
 *
 * Menguji:
 * 1. Cache lokal Stale-While-Revalidate (lib/cacheLokal.ts): simpan, baca instan, pembatasan baris kuota,
 *    masa berlaku (TTL), pemulihan saat kuota penuh (QuotaExceededError), dan pembersihan saat logout.
 * 2. Hidrasi instan SWR di awal fetchData() sebelum pemanggilan jaringan.
 * 3. Two-Wave Progressive Loading: Gelombang 1 (data inti + jendela 14 hari) membuka kunci setLoading(false)
 *    lebih dulu sebelum Gelombang 2 (tabel berat period_recaps, exam_attempts, raport_catatan) berjalan di latar.
 * 4. Pembatasan data awal sesuai peran Musammi' (tanpa muatRiwayat semester penuh di Beranda, tunda period_recaps
 *    & raport_catatan lembaga di Beranda, serta indeks Map O(1) di MusammiBeranda).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bacaModul } from './helpers/baca';
import {
  bacaCacheDataLokal,
  simpanCacheDataLokal,
  bersihkanCacheDataLokal,
  TTL_CACHE_MS,
  type SnapshotCacheLokal,
  type PenyimpananKunciNilai,
} from '../../lib/cacheLokal';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => bacaModul(ROOT, p);

function buatStorageMemori(kuotaMaksKunci = 100): PenyimpananKunciNilai & { peta: Map<string, string> } {
  const peta = new Map<string, string>();
  return {
    peta,
    get length() {
      return peta.size;
    },
    key(index: number) {
      return [...peta.keys()][index] ?? null;
    },
    getItem(k: string) {
      return peta.has(k) ? peta.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (!peta.has(k) && peta.size >= kuotaMaksKunci) {
        throw new Error('QuotaExceededError');
      }
      peta.set(k, v);
    },
    removeItem(k: string) {
      peta.delete(k);
    },
  };
}

function contohSnapshot(orgId: string, yearId: number, disimpanPada = Date.now()): SnapshotCacheLokal {
  return {
    orgId,
    yearId,
    disimpanPada,
    userProfile: { id: 'u-1', name: 'Ustadz Ahmad', role: 'musammi' },
    orgName: 'Mahad Al-Ikhlas',
    orgLogo: '',
    santri: [],
    allSantri: [],
    musammi: [],
    waliKelas: [],
    halaqah: [],
    attendance: Array.from({ length: 1500 }, (_, i) => ({
      id: `att-${i}`,
      date: '2026-11-20',
      waktu: 'Shubuh' as any,
      personId: 1,
      nama: 'Santri 1',
      marhalah: 'Mutawassithah' as any,
      kelas: '1A',
      peran: 'Santri' as any,
      status: 'Hadir' as any,
    })),
    setoranHarian: [],
    recitationKinds: [],
    attendanceStatuses: [],
    sessionSlots: [],
    halaqahTypes: [],
    fluencyRules: [],
    classTargets: [],
    appSettings: [],
    masterKelas: [],
    masterMarhalahs: [],
    masterKelasRelasi: [],
    activeSemesterDates: { startDate: '2026-07-01', endDate: '2026-12-31' },
    evaluationPeriods: [],
    periodForms: [],
    periodeUjianBulanan: [],
  };
}

test('1. SWR Cache Lokal: simpan, baca instan, pangkas baris jendela, dan hormati TTL', () => {
  const storage = buatStorageMemori();
  const sekarang = 1_700_000_000_000;
  const snap = contohSnapshot('org-1', 2026, sekarang);

  assert.equal(simpanCacheDataLokal(snap, storage), true);

  // Baca dengan orgId eksplisit maupun fallback org terakhir
  const hasil = bacaCacheDataLokal(2026, 'org-1', storage, sekarang + 5000);
  assert.ok(hasil, 'Snapshot cache harus ditemukan');
  assert.equal(hasil.orgName, 'Mahad Al-Ikhlas');
  assert.equal(hasil.userProfile?.role, 'musammi');
  // Baris absensi dipangkas maksimal 1200 baris agar aman dari batas kuota 5MB localStorage
  assert.equal(hasil.attendance.length, 1200);

  const hasilFallbackOrg = bacaCacheDataLokal(2026, null, storage, sekarang + 5000);
  assert.ok(hasilFallbackOrg);
  assert.equal(hasilFallbackOrg.orgId, 'org-1');

  // Tahun ajaran berbeda tidak boleh salah baca
  assert.equal(bacaCacheDataLokal(2025, 'org-1', storage, sekarang + 5000), null);

  // Kedaluwarsa melewati TTL 24 jam -> mengembalikan null dan menghapus kunci
  const lewatTtl = bacaCacheDataLokal(2026, 'org-1', storage, sekarang + TTL_CACHE_MS + 1000);
  assert.equal(lewatTtl, null);
});

test('2. SWR Cache Lokal: pulih otomatis saat kuota penuh (QuotaExceededError) & bersih saat logout', () => {
  // Storage hanya muat maksimal 2 kunci (1 kunci org terakhir + 1 snapshot tahun ajaran)
  const storage = buatStorageMemori(2);
  const snapLama = contohSnapshot('org-1', 2025);
  const snapBaru = contohSnapshot('org-1', 2026);

  assert.equal(simpanCacheDataLokal(snapLama, storage), true);
  // Saat menyimpan tahun 2026, storage penuh -> otomatis membersihkan snapshot lama lalu berhasil menyimpan 2026
  assert.equal(simpanCacheDataLokal(snapBaru, storage), true);
  assert.equal(bacaCacheDataLokal(2025, 'org-1', storage), null);
  assert.ok(bacaCacheDataLokal(2026, 'org-1', storage));

  // Pembersihan penuh saat logout
  bersihkanCacheDataLokal(undefined, storage);
  assert.equal(bacaCacheDataLokal(2026, 'org-1', storage), null);
});

test('3. Two-Wave Progressive Loading: Gelombang 1 membuka kunci setLoading(false) sebelum Gelombang 2 (tabel berat)', () => {
  const rawMuat = read('hooks/useSupabaseData.muat.tsx');

  // Hidrasi SWR terjadi di awal fetchData sebelum query jaringan
  const idxFetchData = rawMuat.indexOf('const fetchData = useCallback');
  const idxBacaCache = rawMuat.indexOf('bacaCacheDataLokal(', idxFetchData);
  const idxTerapkanCache = rawMuat.indexOf('terapkanSnapshotCache(', idxFetchData);
  const idxBatch1 = rawMuat.indexOf("executeTableQuery('santri'", idxFetchData);
  assert.ok(idxBacaCache > idxFetchData && idxBacaCache < idxBatch1, 'bacaCacheDataLokal harus dipanggil di awal fetchData');
  assert.ok(idxTerapkanCache > idxFetchData && idxTerapkanCache < idxBatch1, 'terapkanSnapshotCache harus dipanggil sebelum Batch 1');

  // Gelombang 1 merakit absensi, membuka setLoading(false), menyimpan snapshot, lalu (hanya bila diminta
  // halaman atau peran musammi') memanggil muatDataBerat. Tabel berat tidak lagi ada di fetchData.
  const idxSetAttendance = rawMuat.indexOf('setAttendance(attendanceWithNames)', idxBatch1);
  const idxUnlockGelombang1 = rawMuat.indexOf('setLoading(false)', idxSetAttendance);
  const idxSimpanCache = rawMuat.indexOf('simpanCacheDataLokal(snapshotInti)', idxSetAttendance);
  const idxPanggilBerat = rawMuat.indexOf('if (adalahMusammi || pemakaiBeratRef.current > 0)', idxSetAttendance);
  assert.ok(idxSetAttendance > idxBatch1);
  assert.ok(idxUnlockGelombang1 > idxSetAttendance && idxUnlockGelombang1 < idxPanggilBerat,
    'setLoading(false) wajib dipanggil segera setelah Gelombang 1 selesai dan sebelum data berat');
  assert.ok(idxSimpanCache > idxSetAttendance && idxSimpanCache < idxPanggilBerat, 'snapshot data inti disimpan sebelum data berat');

  // Tabel berat hanya di muatDataBerat (di luar fetchData) — Admin tidak mengunduhnya kecuali halaman meminta
  const idxMuatBerat = rawMuat.indexOf('const muatDataBeratInti = async');
  assert.ok(idxMuatBerat > 0 && idxMuatBerat < idxFetchData, 'muatDataBerat terpisah dari fetchData');
  const isiFetch = rawMuat.slice(idxFetchData);
  assert.doesNotMatch(isiFetch.slice(0, isiFetch.indexOf('return { selectedAcademicYear')), /from\('(period_recaps|exam_attempts|raport_catatan|raport_settings)'\)/);
  const rawHook = read('hooks/useSupabaseData.tsx');
  assert.match(rawHook, /export const useDataBerat = /);
  for (const f of ['pages/UjianRaport/RekapNilaiPage.tsx', 'pages/Evaluasi/ProgresEvaluasiPage.tsx', 'components/evaluasi/PeriodeEvaluasiPanel.tsx', 'pages/Laporan/LaporanMudirPage.tsx']) {
    assert.match(read(f), /useDataBerat\(\)/, `${f} memanggil useDataBerat`);
  }
});

test('4. Pembatasan data sesuai peran Musammi: hemat kuota di Beranda & indeks Map O(1)', () => {
  const rawMuat = read('hooks/useSupabaseData.muat.tsx');
  assert.match(rawMuat, /const adalahMusammi = normalizeRole\(peranEfektifRef\.current\) === 'musammi'/);
  assert.match(rawMuat, /if \(k\.adalahMusammi \|\| k\.yearPeriodIds\.length === 0\) return \{ data: \[\] \}/);
  // Musammi': nilai ujian hanya santri halaqahnya; pengaturan & catatan raport tidak diunduh
  assert.match(rawMuat, /\.in\('santri_id', k\.santriIdsMusammi\)/);
  // Halaqah musammi' ditentukan dengan fungsi yang sama seperti aplikasi musammi' (MusammiShell)
  assert.match(rawMuat, /halaqahSaya\(halaqahWithSantri, \{ role: 'musammi'/);
  assert.match(read('components/musammi/MusammiShell.tsx'), /halaqahSaya\(halaqah, \{ role: 'musammi'/);
  assert.match(rawMuat, /k\.adalahMusammi \? kosong<PengaturanRaport\[\]>\(\[\]\)/);

  const rawMusammiBeranda = read('components/musammi/MusammiBeranda.tsx');
  // MusammiBeranda tidak boleh memanggil useRiwayat atau muatRiwayat (tidak mengunduh riwayat semester penuh di Beranda)
  assert.doesNotMatch(rawMusammiBeranda, /useRiwayat\(|muatRiwayat\(/);
  // MusammiBeranda menggunakan indeks Map O(1) per santri
  assert.match(rawMusammiBeranda, /petaSetoranSantri/);
  assert.match(rawMusammiBeranda, /petaAbsensiSantri/);
  assert.match(rawMusammiBeranda, /kodeStatusHadir/);

  // bersihkanCacheKonteks di lib/permissions.ts ikut membersihkan cache SWR lokal
  const rawPerm = read('lib/permissions.ts');
  assert.match(rawPerm, /bersihkanCacheDataLokal\(\)/);
});

/**
 * Tahap 1 · Optimasi Performa Standar Industri (Quick Wins):
 *  1. Login paralel (profiles + access_grants via Promise.all)
 *  2. Perakitan data relasi O(1) dengan Map (beriNamaAbsensi, santri, halaqah)
 *  3. Penggabungan jendela 14 hari dengan riwayat lama tanpa unduh ulang seluruh semester
 *  4. Pemisahan jalur Beranda Musammi dari komputasi Dasbor Admin
 *  5. Penyegaran terarah (segarkanEvaluasi, segarkanUjian, saveAppSetting) & simpan massal paralel
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bacaModul } from './helpers/baca';
import { resolveTenantContextLangsung } from '../../lib/permissions';
import { beriNamaAbsensi, gabungJendelaDenganRiwayatLama } from '../../lib/ambilKeyset';
import { Marhalah } from '../../types';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => bacaModul(ROOT, p);

test('1. Login paralel: resolveTenantContextLangsung memulai query profiles dan access_grants secara bersamaan', async () => {
  const urutanMulai: string[] = [];
  let selesaikanProfiles!: () => void;
  let selesaikanGrants!: () => void;

  const janjiProfiles = new Promise<void>((r) => { selesaikanProfiles = r; });
  const janjiGrants = new Promise<void>((r) => { selesaikanGrants = r; });

  const mockSupabase = {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u-1', email: 'musammi@test.id' } } },
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === 'profiles') {
            urutanMulai.push('profiles');
            return {
              maybeSingle: async () => {
                await janjiProfiles;
                return {
                  data: {
                    id: 'u-1',
                    organization_id: 'org-1',
                    full_name: 'Ustadz Ahmad',
                    role: 'musammi',
                    organizations: { name: 'Mahad Al-Quran', logo_url: '' },
                  },
                  error: null,
                };
              },
            };
          }
          if (table === 'access_grants') {
            urutanMulai.push('access_grants');
            return (async () => {
              await janjiGrants;
              return {
                data: [
                  {
                    id: 'g-1',
                    user_id: 'u-1',
                    organization_id: 'org-1',
                    role: 'musammi',
                    status: 'active',
                    expires_at: null,
                  },
                ],
                error: null,
              };
            })();
          }
          return { maybeSingle: async () => ({ data: null, error: null }) };
        },
      }),
    }),
  };

  const ctxPromise = resolveTenantContextLangsung(mockSupabase);
  // Tunggu microtask getSession selesai
  await new Promise((r) => setTimeout(r, 10));

  // Kedua query harus sudah dimulai sebelum salah satunya selesai (paralel, bukan sekuensial)
  assert.deepEqual(urutanMulai, ['profiles', 'access_grants']);

  selesaikanGrants();
  selesaikanProfiles();

  const ctx = await ctxPromise;
  assert.equal(ctx.isAuthorized, true);
  assert.equal(ctx.effectiveRole, 'musammi');
  assert.equal(ctx.organizationId, 'org-1');
  assert.equal(ctx.fullName, 'Ustadz Ahmad');
});

test('2. Perakitan O(1) beriNamaAbsensi: hasil akurat & 15.000 baris selesai < 150ms', () => {
  const semuaSantri = Array.from({ length: 2000 }, (_, i) => ({
    id: i + 1,
    nama: `Santri Lama ${i + 1}`,
    marhalah: Marhalah.Mutawassithah,
    kelas: '1A',
  }));
  const santriAktif = Array.from({ length: 1500 }, (_, i) => ({
    id: i + 1,
    nama: `Santri Aktif ${i + 1}`,
    marhalah: Marhalah.Aliyah,
    kelas: '2B',
  }));
  const musammiList = Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    nama: `Musammi ${i + 1}`,
    marhalah: Marhalah.Aliyah,
    kelas: '-',
  }));

  const rows = Array.from({ length: 15000 }, (_, i) => ({
    id: `att-${i}`,
    date: '2026-11-20',
    waktu: 'Shubuh',
    personId: (i % 2000) + 1,
    peran: i % 10 === 0 ? 'Musammi' : 'Santri',
    status: 'Hadir',
    halaqahId: (i % 50) + 1,
  }));

  const t0 = performance.now();
  const hasil = beriNamaAbsensi(rows, {
    santriAktif,
    semuaSantri,
    musammiList,
    musammiData: [],
  });
  const durasiMs = performance.now() - t0;

  assert.equal(hasil.length, 15000);
  // Santri aktif (id=2) mengutamakan data santriAktif dibanding semuaSantri
  assert.equal(hasil[1].nama, 'Santri Aktif 2');
  assert.equal(hasil[1].kelas, '2B');
  // Santri non-aktif (id=1800) tetap terbaca dari semuaSantri
  assert.equal(hasil[1799].nama, 'Santri Lama 1800');
  // Musammi (i=0 -> personId=1)
  assert.equal(hasil[0].nama, 'Musammi 1');
  assert.ok(durasiMs < 150, `beriNamaAbsensi 15.000 baris terlalu lambat: ${durasiMs.toFixed(1)}ms`);
});

test('3. gabungJendelaDenganRiwayatLama: pertahankan riwayat sebelum batas jendela & perbarui data dalam jendela 14 hari', () => {
  const batas = '2026-11-15';
  const lamaAtt: any[] = [
    { id: 'a-lama-1', date: '2026-10-01', personId: 1, status: 'Hadir' },
    { id: 'a-jendela-lama', date: '2026-11-16', personId: 1, status: 'Izin' },
  ];
  const baruAtt: any[] = [
    { id: 'a-jendela-lama', date: '2026-11-16', personId: 1, status: 'Hadir' },
    { id: 'a-jendela-baru', date: '2026-11-20', personId: 2, status: 'Hadir' },
  ];

  const lamaSetoran: any[] = [
    { id: 's-lama-1', tanggal: '2026-10-05', santri_id: 1, skema: '1 Halaman' },
    { id: 's-jendela-1', tanggal: '2026-11-18', santri_id: 1, skema: '2 Halaman' },
  ];
  const baruSetoran: any[] = [
    { id: 's-jendela-1', tanggal: '2026-11-18', santri_id: 1, skema: '3 Halaman' },
    { id: 's-jendela-2', tanggal: '2026-11-21', santri_id: 2, skema: '4 Halaman' },
  ];

  const gabung = gabungJendelaDenganRiwayatLama(lamaAtt, baruAtt, lamaSetoran, baruSetoran, batas);

  assert.deepEqual(
    gabung.attendance.map((r) => ({ id: r.id, status: r.status })),
    [
      { id: 'a-lama-1', status: 'Hadir' },
      { id: 'a-jendela-lama', status: 'Hadir' },
      { id: 'a-jendela-baru', status: 'Hadir' },
    ]
  );

  assert.deepEqual(
    gabung.setoran.map((r) => ({ id: r.id, skema: r.skema })),
    [
      { id: 's-lama-1', skema: '1 Halaman' },
      { id: 's-jendela-1', skema: '3 Halaman' },
      { id: 's-jendela-2', skema: '4 Halaman' },
    ]
  );
});

test('4. Beranda Musammi dipisah sebelum menjalankan useDashboardLogika milik Admin', () => {
  const rawDashboard = read('pages/Dashboard.tsx');
  const idxMusammiReturn = rawDashboard.indexOf('return <MusammiBeranda />');
  const idxUseDashboardLogika = rawDashboard.indexOf('useDashboardLogika(props)');
  assert.ok(idxMusammiReturn > 0 && idxUseDashboardLogika > 0);
  assert.ok(
    idxMusammiReturn < idxUseDashboardLogika,
    'Pengecekan MusammiBeranda harus berada sebelum pemanggilan useDashboardLogika di komponen Dashboard'
  );
});

test('5. Penyegaran terarah (segarkanEvaluasi, segarkanUjian, saveAppSetting) & simpan massal paralel terpasang', () => {
  const hook = read('hooks/useSupabaseData.tsx');
  assert.match(hook, /const segarkanEvaluasi = useCallback/);
  assert.match(hook, /const segarkanUjian = useCallback/);
  assert.match(hook, /gabungJendelaDenganRiwayatLama/);
  assert.match(hook, /petaEnrollment = new Map/);
  assert.match(hook, /petaMembershipsByHalaqah = new Map/);
  assert.match(hook, /petaAssignmentsByHalaqah = new Map/);

  // saveAppSetting memperbarui state langsung tanpa fetchData() penuh
  const idxSaveApp = hook.indexOf('const saveAppSetting =');
  const blokSaveApp = hook.slice(idxSaveApp, hook.indexOf('const saveMultipleAppSettings =', idxSaveApp));
  assert.doesNotMatch(blokSaveApp, /await fetchData\(/);
  assert.match(blokSaveApp, /setAppSettings\(/);

  // Halaman Ujian Bulanan, Ujian Semester, dan Rekap Nilai memakai batch Promise.all dan Map O(1)
  const ub = read('pages/UjianRaport/UjianBulananPage.tsx');
  assert.match(ub, /petaPercobaanSantri = useMemo/);
  assert.match(ub, /Promise\.all\(potong\.map/);
  assert.match(ub, /await segarkanUjian\(\)/);

  const us = read('pages/UjianRaport/UjianSemesterPage.tsx');
  assert.match(us, /petaPercobaanSemester = useMemo/);
  assert.match(us, /Promise\.all\(potong\.map/);
  assert.match(us, /await segarkanUjian\(\)/);

  const rn = read('pages/UjianRaport/RekapNilaiPage.tsx');
  assert.match(rn, /petaProgresSantri = useMemo/);
  assert.match(rn, /Promise\.all\(potong\.map/);
});

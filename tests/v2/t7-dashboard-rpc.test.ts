/**
 * Pengujian Arsitektur Dashboard Berbasis 3 RPC PostgreSQL Modular Murni & SWR Cache Sesi.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { bacaModul } from './helpers/baca';
import {
  bacaCacheDashboard,
  simpanCacheDashboard,
  bersihkanCacheDashboard,
  normalisasiHasilKpiRpc,
  normalisasiHasilKehadiranRpc,
  normalisasiHasilAkademikRpc,
  ambilDashboardKpiRpc,
  ambilDashboardKehadiranRpc,
  ambilDashboardAkademikRpc,
  type KlienRpcMinimal,
} from '../../lib/dashboardRpc';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => bacaModul(ROOT, p);

let db: PGlite;
before(async () => {
  db = await buildTestDb();
});

test('1. Keamanan multi-tenant RPC Dashboard: tolak pengguna tanpa sesi login atau di luar organisasi', async () => {
  await expectError(
    as(db, null, () =>
      one(db, `select public.rpc_dashboard_kpi($1, 30, '2026-11-15'::date)`, [ID.academicYear])
    ),
    /Unauthorized/i
  );

  const userLuar = '00000000-0000-0000-0000-00000000f999';
  await expectError(
    as(db, userLuar, () =>
      one(db, `select public.rpc_dashboard_kpi($1, 30, '2026-11-15'::date)`, [ID.academicYear])
    ),
    /Akses ditolak/i
  );
});

test('2. rpc_dashboard_kpi, rpc_dashboard_kehadiran, & rpc_dashboard_akademik menghitung KPI, tren, dan perhatian secara akurat di server', async () => {
  const tglUji = '2026-11-15';

  // Siapkan sesi & presensi pada tanggal uji dan hari sebelumnya
  await as(db, ID.admin, async () => {
    await db.query(
      `select public.rpc_record_attendance($1::jsonb, 'Input uji dashboard')`,
      [
        JSON.stringify([
          { peran: 'Santri', person_id: ID.santri1, date: '2026-11-14', waktu: 'Shubuh', status: 'hadir', halaqah_id: ID.halaqah },
          { peran: 'Santri', person_id: ID.santri2, date: '2026-11-14', waktu: 'Shubuh', status: 'alpa', halaqah_id: ID.halaqah },
          { peran: 'Santri', person_id: ID.santri1, date: tglUji, waktu: 'Shubuh', status: 'hadir', halaqah_id: ID.halaqah },
          { peran: 'Santri', person_id: ID.santri2, date: tglUji, waktu: 'Shubuh', status: 'terlambat', halaqah_id: ID.halaqah },
        ]),
      ]
    );
  });

  // Uji RPC 1: rpc_dashboard_kpi
  const rawKpi = await as(db, ID.admin, () =>
    one<Record<string, unknown>>(
      db,
      `select public.rpc_dashboard_kpi($1, 7, $2::date)`,
      [ID.academicYear, tglUji]
    )
  );
  const kpi = normalisasiHasilKpiRpc(rawKpi);
  assert.ok(kpi.totalSantriAktif >= 2, 'minimal 2 santri aktif terdaftar');
  assert.ok(kpi.totalMusammi >= 1, 'minimal 1 musammi');
  assert.ok(kpi.totalHalaqahAktif >= 1, 'minimal 1 halaqah aktif');
  assert.equal(kpi.attendanceKpi.hasData, true);
  assert.equal(kpi.attendanceKpi.curTotal, 4);
  assert.equal(kpi.attendanceKpi.curHadir, 3); // 2 Hadir + 1 Terlambat = 3 hadir dari 4 (75%)
  assert.equal(kpi.attendanceKpi.currentPct, 75);
  assert.equal(kpi.sessionKpi.completed, 1);
  assert.ok(kpi.actions.alpaSummary !== null, 'ada santri alpa yang terdeteksi di tindakan cepat');
  assert.equal(kpi.actions.alpaSummary?.top_alpa, 1);

  // Uji RPC 2: rpc_dashboard_kehadiran
  const rawKehadiran = await as(db, ID.admin, () =>
    one<Record<string, unknown>>(
      db,
      `select public.rpc_dashboard_kehadiran($1, 7, $2::date)`,
      [ID.academicYear, tglUji]
    )
  );
  const kehadiran = normalisasiHasilKehadiranRpc(rawKehadiran);
  assert.equal(kehadiran.lineTrendData.length, 2, 'hanya 2 hari yang memiliki catatan absensi > 0');
  assert.equal(kehadiran.lineTrendData[0].date, '2026-11-14');
  assert.equal(kehadiran.lineTrendData[0].percentage, 50);
  assert.equal(kehadiran.lineTrendData[1].date, '2026-11-15');
  assert.equal(kehadiran.lineTrendData[1].percentage, 100);
  assert.equal(kehadiran.weeklyBarData.length, 7, 'grafik batang 7 hari selalu 7 titik kalender');
  assert.ok(
    kehadiran.santriPerluPerhatian.allItems.some((s) => s.id === ID.santri2 && s.alpa === 1 && s.terlambat === 1),
    'santri2 masuk daftar perlu perhatian dengan 1 alpa dan 1 terlambat'
  );

  // Uji RPC 3: rpc_dashboard_akademik
  const rawAkademik = await as(db, ID.admin, () =>
    one<Record<string, unknown>>(
      db,
      `select public.rpc_dashboard_akademik($1, 'Total Hafalan', $2::date)`,
      [ID.academicYear, tglUji]
    )
  );
  const akademik = normalisasiHasilAkademikRpc(rawAkademik, tglUji);
  assert.equal(akademik.todaySummary.dateUsed, tglUji);
  assert.equal(akademik.todaySummary.total, 2);
  assert.equal(akademik.todaySummary.hadir, 2);
  assert.equal(akademik.todaySummary.percentage, 100);
  assert.ok(akademik.marhalahStats.length >= 1, 'statistik marhalah tersedia');
});

test('3. Cache Sesi Lokal Dashboard (SWR): simpan, baca instan 0ms, hormati TTL, dan panggil RPC terpisah per bagian', async () => {
  bersihkanCacheDashboard();
  const panggilan: string[] = [];
  const klienPalsu: KlienRpcMinimal = {
    rpc: async (fn, args) => {
      panggilan.push(`${fn}:${JSON.stringify(args)}`);
      if (fn === 'rpc_dashboard_kpi') {
        return {
          data: {
            total_santri_aktif: 120,
            total_musammi: 12,
            total_halaqah_aktif: 10,
            attendance_kpi: { current_pct: 92, prev_pct: 88, diff: 4, has_data: true, has_prev_data: true, cur_total: 200, cur_hadir: 184 },
            session_kpi: { completed: 8, total: 10, unrecorded_count: 2, note: '2 halaqah belum absen' },
            actions: { repeat_recitations_count: 3 },
          },
          error: null,
        };
      }
      if (fn === 'rpc_dashboard_kehadiran') {
        return {
          data: {
            line_trend: [{ date: '2026-11-15', percentage: 92, total: 100, hadir: 92 }],
            weekly_bar: [{ date: '2026-11-15', percentage: 92, has_data: true, hadir: 92, total: 100 }],
            santri_perlu_perhatian: { items: [], total_needing_attention: 0, total_alpa_count: 0, total_terlambat_count: 0 },
          },
          error: null,
        };
      }
      return {
        data: {
          marhalah_stats: [{ marhalah: 'Mutawassithah', shortName: 'Mutawassithah', percentage: 95, hadir: 95, izin: 3, sakit: 2, alpa: 0, total: 100, dateUsed: '2026-11-15' }],
          today_summary: { hadir: 95, izin: 3, sakit: 2, alpa: 0, total: 100, percentage: 95, dateUsed: '2026-11-15' },
          hafalan_trend: [{ name: 'Okt', fullName: 'Oktober', value: 4.5 }],
        },
        error: null,
      };
    },
  };

  const kpiRes = await ambilDashboardKpiRpc(klienPalsu, 9001, 30, '2026-11-15');
  const attRes = await ambilDashboardKehadiranRpc(klienPalsu, 9001, 30, '2026-11-15');
  const akdRes = await ambilDashboardAkademikRpc(klienPalsu, 9001, 'Total Hafalan', '2026-11-15');

  assert.equal(kpiRes.totalSantriAktif, 120);
  assert.equal(attRes.lineTrendData[0].percentage, 92);
  assert.equal(akdRes.hafalanTrendData[0].value, 4.5);
  assert.equal(panggilan.length, 3);

  // Pastikan hasil langsung tersimpan di cache sesi lokal untuk parameter yang sama
  const cacheKpi = bacaCacheDashboard<typeof kpiRes>('kpi', 9001, '30:2026-11-15');
  assert.equal(cacheKpi?.totalSantriAktif, 120);

  // Uji kedaluwarsa TTL (lebih dari 10 menit)
  simpanCacheDashboard('kpi', 9001, '90:2026-11-15', kpiRes, 1000);
  assert.equal(bacaCacheDashboard<typeof kpiRes>('kpi', 9001, '90:2026-11-15', 1000 + 5 * 60 * 1000)?.totalSantriAktif, 120);
  assert.equal(bacaCacheDashboard<typeof kpiRes>('kpi', 9001, '90:2026-11-15', 1000 + 11 * 60 * 1000), null, 'cache kedaluwarsa setelah 10 menit');
});

test('4. Kode Dashboard memakai 3 RPC modular murni dan menonaktifkan unduhan riwayat penuh (useRiwayat aktif: false)', () => {
  const logika = read('pages/Dashboard.logika.tsx');
  assert.match(logika, /ambilDashboardKpiRpc/);
  assert.match(logika, /ambilDashboardKehadiranRpc/);
  assert.match(logika, /ambilDashboardAkademikRpc/);
  assert.match(logika, /useRiwayat\(\{\s*aktif:\s*false\s*\}\)/);
  // Hemat egress: Beranda Admin tidak memakai data berat (dimuat hanya di halaman pemakainya)
  assert.doesNotMatch(logika, /\b(studentProgress|studentEvaluations|periodForms|periodRecaps|examAttempts|useDataBerat)\b/);
});

/**
 * Tahap 2 · Stale-While-Revalidate (SWR) Local Storage Cache
 *
 * Menyimpan snapshot ringan data inti per (organization_id, academic_year_id) agar:
 * 1. Saat aplikasi dibuka kembali atau berpindah tahun ajaran, layar langsung tampil instan (0ms spinner)
 *    menggunakan data cache terakhir yang valid.
 * 2. Di latar belakang, aplikasi tetap menyegarkan data dari Supabase secara senyap (revalidate).
 * 3. Aman dari batas kuota 5MB localStorage (membatasi baris absensi/setoran jendela 14 hari &
 *    otomatis membersihkan snapshot tahun ajaran lama jika penyimpanan penuh).
 */
import type {
  Santri,
  Musammi,
  WaliKelas,
  Halaqah,
  AttendanceRecord,
  ClassTarget,
  AppSetting,
  MasterKelas,
  MasterMarhalah,
  MasterKelasRelasi,
} from '../types';
import type {
  RecitationKind,
  AttendanceStatusRef,
  SessionSlotRef,
  HalaqahTypeRef,
  SetoranRow,
} from './v2Adapter';
import type { FluencyRule } from './kelancaran';
import type { KomponenPenilaian } from './penilaianSetoran';
import type { EvaluationPeriod, PeriodForm } from './rekapAdapter';
import type { PeriodeUjianBulanan } from './ujian';

export const PREFIX_CACHE_SWR = 'lajnah_swr_cache_v2_';
export const KUNCI_ORG_TERAKHIR = 'lajnah_swr_last_org_v2';
export const TTL_CACHE_MS = 24 * 60 * 60 * 1000; // 24 jam
const BATAS_BARIS_JENDELA_CACHE = 1200;

export interface SnapshotCacheLokal {
  orgId: string;
  yearId: number;
  disimpanPada: number;
  userProfile: { id: string; name: string; role: string } | null;
  orgName: string;
  orgLogo: string;
  santri: Santri[];
  allSantri: Santri[];
  musammi: Musammi[];
  waliKelas: WaliKelas[];
  halaqah: Halaqah[];
  attendance: AttendanceRecord[];
  setoranHarian: SetoranRow[];
  recitationKinds: RecitationKind[];
  attendanceStatuses: AttendanceStatusRef[];
  sessionSlots: SessionSlotRef[];
  halaqahTypes: HalaqahTypeRef[];
  fluencyRules: FluencyRule[];
  komponenSetoran?: KomponenPenilaian[];
  classTargets: ClassTarget[];
  appSettings: AppSetting[];
  masterKelas: MasterKelas[];
  masterMarhalahs: MasterMarhalah[];
  masterKelasRelasi: MasterKelasRelasi[];
  activeSemesterDates: { startDate: string | null; endDate: string | null };
  evaluationPeriods: EvaluationPeriod[];
  periodForms: PeriodForm[];
  periodeUjianBulanan: PeriodeUjianBulanan[];
}

export interface PenyimpananKunciNilai {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  length?: number;
}

function dapatkanStorage(custom?: PenyimpananKunciNilai | null): PenyimpananKunciNilai | null {
  if (custom) return custom;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function kunciCacheSwr(orgId: string, yearId: number): string {
  return `${PREFIX_CACHE_SWR}${orgId}_${yearId}`;
}

export function bacaCacheDataLokal(
  yearId: number,
  orgId?: string | null,
  storage?: PenyimpananKunciNilai | null,
  sekarangMs: number = Date.now()
): SnapshotCacheLokal | null {
  const st = dapatkanStorage(storage);
  if (!st || !yearId) return null;
  try {
    const targetOrgId = orgId || st.getItem(KUNCI_ORG_TERAKHIR);
    if (!targetOrgId) return null;
    const raw = st.getItem(kunciCacheSwr(targetOrgId, yearId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SnapshotCacheLokal;
    if (!parsed || parsed.orgId !== targetOrgId || Number(parsed.yearId) !== Number(yearId)) {
      return null;
    }
    if (sekarangMs - Number(parsed.disimpanPada || 0) > TTL_CACHE_MS) {
      st.removeItem(kunciCacheSwr(targetOrgId, yearId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function simpanCacheDataLokal(
  snapshot: SnapshotCacheLokal,
  storage?: PenyimpananKunciNilai | null
): boolean {
  const st = dapatkanStorage(storage);
  if (!st || !snapshot.orgId || !snapshot.yearId) return false;

  const ringkas: SnapshotCacheLokal = {
    ...snapshot,
    attendance: (snapshot.attendance || []).slice(-BATAS_BARIS_JENDELA_CACHE),
    setoranHarian: (snapshot.setoranHarian || []).slice(-BATAS_BARIS_JENDELA_CACHE),
  };

  const kunci = kunciCacheSwr(snapshot.orgId, snapshot.yearId);
  const json = JSON.stringify(ringkas);

  try {
    st.setItem(KUNCI_ORG_TERAKHIR, snapshot.orgId);
    st.setItem(kunci, json);
    return true;
  } catch {
    // Jika kuota penuh, bersihkan cache SWR lama lalu coba sekali lagi
    try {
      bersihkanCacheDataLokal(undefined, st);
      st.setItem(KUNCI_ORG_TERAKHIR, snapshot.orgId);
      st.setItem(kunci, json);
      return true;
    } catch {
      return false;
    }
  }
}

export function bersihkanCacheDataLokal(
  orgId?: string,
  storage?: PenyimpananKunciNilai | null
): void {
  const st = dapatkanStorage(storage);
  if (!st) return;
  try {
    if (!orgId) {
      st.removeItem(KUNCI_ORG_TERAKHIR);
    }
    const prefix = orgId ? `${PREFIX_CACHE_SWR}${orgId}_` : PREFIX_CACHE_SWR;
    const kunciUntukDihapus: string[] = [];
    const total = Number(st.length || 0);
    if (typeof st.key === 'function' && total > 0) {
      for (let i = 0; i < total; i++) {
        const k = st.key(i);
        if (k && k.startsWith(prefix)) kunciUntukDihapus.push(k);
      }
    }
    for (const k of kunciUntukDihapus) {
      st.removeItem(k);
    }
  } catch {
    // Abaikan error akses storage
  }
}

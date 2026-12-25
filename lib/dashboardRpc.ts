/**
 * Klien RPC Modular & Cache Sesi Lokal (Stale-While-Revalidate) untuk Dashboard Admin.
 *
 * Memecah pemanggilan Dashboard menjadi 3 RPC PostgreSQL independen:
 *   1. rpc_dashboard_kpi(p_academic_year_id, p_days, p_today)
 *   2. rpc_dashboard_kehadiran(p_academic_year_id, p_days, p_today)
 *   3. rpc_dashboard_akademik(p_academic_year_id, p_progress_scheme, p_today)
 */
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

export interface AttendanceKpiData {
  currentPct: number;
  prevPct: number;
  diff: number;
  hasData: boolean;
  hasPrevData: boolean;
  curTotal: number;
  curHadir: number;
}

export interface UnrecordedHalaqahInfo {
  halaqah_id: number;
  halaqah_nama: string;
  musammi_nama: string;
  slot: string;
}

export interface SessionKpiData {
  completed: number;
  total: number;
  unrecordedCount: number;
  note: string;
  firstUnrecorded: UnrecordedHalaqahInfo | null;
}

export interface DashboardActionPayload {
  alpaSummary: { student_count: number; top_nama: string; top_alpa: number } | null;
  unrecordedSession: UnrecordedHalaqahInfo | null;
  pendingPeriodForms: { pending_count: number; period_id: string; period_name: string } | null;
  repeatRecitationsCount: number;
}

export interface DashboardKpiRpcResult {
  totalSantriAktif: number;
  totalMusammi: number;
  totalHalaqahAktif: number;
  santriDiHalaqah: number | null;
  attendanceKpi: AttendanceKpiData;
  sessionKpi: SessionKpiData;
  actions: DashboardActionPayload;
}

export interface LineTrendPoint {
  date: string;
  name: string;
  percentage: number;
  total: number;
  hadir: number;
}

export interface WeeklyBarPoint {
  date: string;
  name: string;
  percentage: number;
  hasData: boolean;
  hadir: number;
  total: number;
}

export interface AttentionSantriItem {
  id: number;
  nama: string;
  nis: string;
  kelas: string;
  marhalah: string;
  halaqahNama: string;
  musammiNama: string;
  alpa: number;
  sakit: number;
  izin: number;
  terlambat: number;
  hadir: number;
  total: number;
  attRate: number;
  lastAlpaDate?: string | null;
}

export interface DashboardKehadiranRpcResult {
  lineTrendData: LineTrendPoint[];
  weeklyBarData: WeeklyBarPoint[];
  santriPerluPerhatian: {
    allItems: AttentionSantriItem[];
    totalNeedingAttention: number;
    totalAlpaCount: number;
    totalTerlambatCount: number;
  };
}

export interface MarhalahStatItem {
  marhalah: string;
  shortName: string;
  percentage: number;
  hadir: number;
  izin: number;
  sakit: number;
  alpa: number;
  total: number;
  dateUsed: string;
}

export interface TodaySummaryData {
  hadir: number;
  izin: number;
  sakit: number;
  alpa: number;
  total: number;
  percentage: number;
  dateUsed: string;
}

export interface HafalanTrendPoint {
  name: string;
  fullName: string;
  value: number;
}

export interface DashboardAkademikRpcResult {
  marhalahStats: MarhalahStatItem[];
  todaySummary: TodaySummaryData;
  hafalanTrendData: HafalanTrendPoint[];
}

export interface KlienRpcMinimal {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
}

const AWALAN_CACHE = 'lajnah_dashboard_rpc_v1:';
const TTL_CACHE_MS = 10 * 60 * 1000; // 10 menit
const cacheMemori = new Map<string, { disimpanPada: number; data: unknown }>();

function buatKunciCache(bagian: 'kpi' | 'kehadiran' | 'akademik', academicYearId: number, param: string): string {
  return `${AWALAN_CACHE}${bagian}:${academicYearId}:${param}`;
}

export function bacaCacheDashboard<T>(
  bagian: 'kpi' | 'kehadiran' | 'akademik',
  academicYearId: number | null | undefined,
  param: string,
  sekarangMs = Date.now()
): T | null {
  if (!academicYearId) return null;
  const kunci = buatKunciCache(bagian, Number(academicYearId), param);
  const dariMemori = cacheMemori.get(kunci);
  if (dariMemori) {
    if (sekarangMs - dariMemori.disimpanPada <= TTL_CACHE_MS) {
      return dariMemori.data as T;
    }
    cacheMemori.delete(kunci);
  }
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const mentah = window.sessionStorage.getItem(kunci);
    if (!mentah) return null;
    const terurai = JSON.parse(mentah) as { disimpanPada?: number; data?: T };
    if (!terurai || typeof terurai.disimpanPada !== 'number' || sekarangMs - terurai.disimpanPada > TTL_CACHE_MS) {
      window.sessionStorage.removeItem(kunci);
      return null;
    }
    cacheMemori.set(kunci, { disimpanPada: terurai.disimpanPada, data: terurai.data });
    return (terurai.data ?? null) as T | null;
  } catch {
    return null;
  }
}

export function simpanCacheDashboard<T>(
  bagian: 'kpi' | 'kehadiran' | 'akademik',
  academicYearId: number | null | undefined,
  param: string,
  data: T,
  sekarangMs = Date.now()
): void {
  if (!academicYearId) return;
  const kunci = buatKunciCache(bagian, Number(academicYearId), param);
  cacheMemori.set(kunci, { disimpanPada: sekarangMs, data });
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(kunci, JSON.stringify({ disimpanPada: sekarangMs, data }));
  } catch {
    // Abaikan bila sessionStorage penuh
  }
}

export function bersihkanCacheDashboard(): void {
  cacheMemori.clear();
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const hapus: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(AWALAN_CACHE)) hapus.push(k);
    }
    hapus.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Abaikan
  }
}

function tanggalKeObjekLokal(tglStr: string): Date {
  const bagian = String(tglStr || '').slice(0, 10).split('-').map(Number);
  if (bagian.length === 3 && bagian.every((x) => Number.isFinite(x))) {
    return new Date(bagian[0], bagian[1] - 1, bagian[2]);
  }
  return new Date();
}

export function normalisasiHasilKpiRpc(raw: unknown): DashboardKpiRpcResult {
  const r = (raw || {}) as Record<string, unknown>;
  const att = (r.attendance_kpi || {}) as Record<string, unknown>;
  const ses = (r.session_kpi || {}) as Record<string, unknown>;
  const act = (r.actions || {}) as Record<string, unknown>;

  const rawUnrec = (ses.first_unrecorded || act.unrecorded_session || null) as Record<string, unknown> | null;
  const firstUnrecorded: UnrecordedHalaqahInfo | null = rawUnrec && rawUnrec.halaqah_id != null
    ? {
        halaqah_id: Number(rawUnrec.halaqah_id),
        halaqah_nama: String(rawUnrec.halaqah_nama || 'Halaqah'),
        musammi_nama: String(rawUnrec.musammi_nama || 'Musammi'),
        slot: String(rawUnrec.slot || ''),
      }
    : null;

  const rawAlpa = act.alpa_summary as Record<string, unknown> | null | undefined;
  const rawPending = act.pending_period_forms as Record<string, unknown> | null | undefined;

  return {
    totalSantriAktif: Number(r.total_santri_aktif ?? 0),
    totalMusammi: Number(r.total_musammi ?? 0),
    totalHalaqahAktif: Number(r.total_halaqah_aktif ?? 0),
    /** Paket 30: null bila server belum diperbarui */
    santriDiHalaqah: r.santri_di_halaqah === undefined || r.santri_di_halaqah === null ? null : Number(r.santri_di_halaqah),
    attendanceKpi: {
      currentPct: Number(att.current_pct ?? 0),
      prevPct: Number(att.prev_pct ?? 0),
      diff: Number(att.diff ?? 0),
      hasData: Boolean(att.has_data),
      hasPrevData: Boolean(att.has_prev_data),
      curTotal: Number(att.cur_total ?? 0),
      curHadir: Number(att.cur_hadir ?? 0),
    },
    sessionKpi: {
      completed: Number(ses.completed ?? 0),
      total: Number(ses.total ?? 0),
      unrecordedCount: Number(ses.unrecorded_count ?? 0),
      note: String(ses.note || 'belum ada halaqah aktif'),
      firstUnrecorded,
    },
    actions: {
      alpaSummary: rawAlpa && Number(rawAlpa.student_count) > 0
        ? {
            student_count: Number(rawAlpa.student_count),
            top_nama: String(rawAlpa.top_nama || ''),
            top_alpa: Number(rawAlpa.top_alpa ?? 0),
          }
        : null,
      unrecordedSession: Number(ses.unrecorded_count ?? 0) > 0 ? firstUnrecorded : null,
      pendingPeriodForms: rawPending && Number(rawPending.pending_count) > 0
        ? {
            pending_count: Number(rawPending.pending_count),
            period_id: String(rawPending.period_id || ''),
            period_name: String(rawPending.period_name || ''),
          }
        : null,
      repeatRecitationsCount: Number(act.repeat_recitations_count ?? 0),
    },
  };
}

export function normalisasiHasilKehadiranRpc(raw: unknown): DashboardKehadiranRpcResult {
  const r = (raw || {}) as Record<string, unknown>;
  const rawLine = Array.isArray(r.line_trend) ? (r.line_trend as Record<string, unknown>[]) : [];
  const rawWeekly = Array.isArray(r.weekly_bar) ? (r.weekly_bar as Record<string, unknown>[]) : [];
  const rawAtt = (r.santri_perlu_perhatian || {}) as Record<string, unknown>;
  const rawItems = Array.isArray(rawAtt.items) ? (rawAtt.items as Record<string, unknown>[]) : [];

  const lineTrendData: LineTrendPoint[] = rawLine.map((pt) => {
    const dateStr = String(pt.date || '').slice(0, 10);
    return {
      date: dateStr,
      name: format(tanggalKeObjekLokal(dateStr), 'd MMM', { locale: localeId }),
      percentage: Number(pt.percentage ?? 0),
      total: Number(pt.total ?? 0),
      hadir: Number(pt.hadir ?? 0),
    };
  });

  const weeklyBarData: WeeklyBarPoint[] = rawWeekly.map((pt) => {
    const dateStr = String(pt.date || '').slice(0, 10);
    return {
      date: dateStr,
      name: format(tanggalKeObjekLokal(dateStr), 'eee', { locale: localeId }),
      percentage: Number(pt.percentage ?? 0),
      hasData: Boolean(pt.has_data),
      hadir: Number(pt.hadir ?? 0),
      total: Number(pt.total ?? 0),
    };
  });

  const allItems: AttentionSantriItem[] = rawItems.map((it) => ({
    id: Number(it.id),
    nama: String(it.nama || ''),
    nis: String(it.nis || '-'),
    kelas: String(it.kelas || '-'),
    marhalah: String(it.marhalah || '-'),
    halaqahNama: String(it.halaqahNama || 'Tanpa halaqah'),
    musammiNama: String(it.musammiNama || '-'),
    alpa: Number(it.alpa ?? 0),
    sakit: Number(it.sakit ?? 0),
    izin: Number(it.izin ?? 0),
    terlambat: Number(it.terlambat ?? 0),
    hadir: Number(it.hadir ?? 0),
    total: Number(it.total ?? 0),
    attRate: Number(it.attRate ?? 100),
    lastAlpaDate: it.lastAlpaDate ? String(it.lastAlpaDate) : undefined,
  }));

  return {
    lineTrendData,
    weeklyBarData,
    santriPerluPerhatian: {
      allItems,
      totalNeedingAttention: Number(rawAtt.total_needing_attention ?? allItems.length),
      totalAlpaCount: Number(rawAtt.total_alpa_count ?? 0),
      totalTerlambatCount: Number(rawAtt.total_terlambat_count ?? 0),
    },
  };
}

export function normalisasiHasilAkademikRpc(raw: unknown, todayFallback: string): DashboardAkademikRpcResult {
  const r = (raw || {}) as Record<string, unknown>;
  const rawMarhalah = Array.isArray(r.marhalah_stats) ? (r.marhalah_stats as Record<string, unknown>[]) : [];
  const rawToday = (r.today_summary || {}) as Record<string, unknown>;
  const rawHafalan = Array.isArray(r.hafalan_trend) ? (r.hafalan_trend as Record<string, unknown>[]) : [];

  const marhalahStats: MarhalahStatItem[] = rawMarhalah.map((m) => ({
    marhalah: String(m.marhalah || ''),
    shortName: String(m.shortName || m.marhalah || ''),
    percentage: Number(m.percentage ?? 0),
    hadir: Number(m.hadir ?? 0),
    izin: Number(m.izin ?? 0),
    sakit: Number(m.sakit ?? 0),
    alpa: Number(m.alpa ?? 0),
    total: Number(m.total ?? 0),
    dateUsed: String(m.dateUsed || todayFallback),
  }));

  const todaySummary: TodaySummaryData = {
    hadir: Number(rawToday.hadir ?? 0),
    izin: Number(rawToday.izin ?? 0),
    sakit: Number(rawToday.sakit ?? 0),
    alpa: Number(rawToday.alpa ?? 0),
    total: Number(rawToday.total ?? 0),
    percentage: Number(rawToday.percentage ?? 0),
    dateUsed: String(rawToday.dateUsed || marhalahStats[0]?.dateUsed || todayFallback),
  };

  const hafalanTrendData: HafalanTrendPoint[] = rawHafalan.map((h) => ({
    name: String(h.name || ''),
    fullName: String(h.fullName || h.name || ''),
    value: Number(h.value ?? 0),
  }));

  return {
    marhalahStats,
    todaySummary,
    hafalanTrendData,
  };
}

export async function ambilDashboardKpiRpc(
  klien: KlienRpcMinimal,
  academicYearId: number,
  days: number,
  todayStr: string
): Promise<DashboardKpiRpcResult> {
  const { data, error } = await klien.rpc('rpc_dashboard_kpi', {
    p_academic_year_id: academicYearId,
    p_days: days,
    p_today: todayStr,
  });
  if (error) throw error;
  const hasil = normalisasiHasilKpiRpc(data);
  simpanCacheDashboard('kpi', academicYearId, `${days}:${todayStr}`, hasil);
  return hasil;
}

export async function ambilDashboardKehadiranRpc(
  klien: KlienRpcMinimal,
  academicYearId: number,
  days: number,
  todayStr: string
): Promise<DashboardKehadiranRpcResult> {
  const { data, error } = await klien.rpc('rpc_dashboard_kehadiran', {
    p_academic_year_id: academicYearId,
    p_days: days,
    p_today: todayStr,
  });
  if (error) throw error;
  const hasil = normalisasiHasilKehadiranRpc(data);
  simpanCacheDashboard('kehadiran', academicYearId, `${days}:${todayStr}`, hasil);
  return hasil;
}

export async function ambilDashboardAkademikRpc(
  klien: KlienRpcMinimal,
  academicYearId: number,
  progressScheme: string,
  todayStr: string
): Promise<DashboardAkademikRpcResult> {
  const { data, error } = await klien.rpc('rpc_dashboard_akademik', {
    p_academic_year_id: academicYearId,
    p_progress_scheme: progressScheme,
    p_today: todayStr,
  });
  if (error) throw error;
  const hasil = normalisasiHasilAkademikRpc(data, todayStr);
  simpanCacheDashboard('akademik', academicYearId, `${progressScheme}:${todayStr}`, hasil);
  return hasil;
}

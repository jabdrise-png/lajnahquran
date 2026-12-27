// Dipecah otomatis dari Dashboard.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen Dashboard.
// Ubah perilaku di sini; tampilan ada di Dashboard.tsx.
import { daftarWaktu, opsiWaktuReferensi } from '../lib/referensiHalaqah';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeRole } from '../lib/permissions';
import { useNavigate } from 'react-router-dom';
import { useSupabaseData, useRiwayat } from '../hooks/useSupabaseData';
import { useAcademicYear } from '../lib/AcademicYearContext';
import { supabase } from '../lib/supabaseClient';
import { pesanErrorRamah } from '../lib/pesanError';
import {
  bacaCacheDashboard,
  ambilDashboardKpiRpc,
  ambilDashboardKehadiranRpc,
  ambilDashboardAkademikRpc,
  type DashboardKpiRpcResult,
  type DashboardKehadiranRpcResult,
  type DashboardAkademikRpcResult,
  type KlienRpcMinimal,
} from '../lib/dashboardRpc';
import { format } from 'date-fns';

export interface DashboardProps {
  onNavigate?: (page: string) => void;
  userRole?: string;
}

const KPI_AWAL: DashboardKpiRpcResult = {
  totalSantriAktif: 0,
  totalMusammi: 0,
  totalHalaqahAktif: 0,
  santriDiHalaqah: null,
  attendanceKpi: {
    currentPct: 0,
    prevPct: 0,
    diff: 0,
    hasData: false,
    hasPrevData: false,
    curTotal: 0,
    curHadir: 0,
  },
  sessionKpi: {
    completed: 0,
    total: 0,
    unrecordedCount: 0,
    note: 'belum ada halaqah aktif',
    firstUnrecorded: null,
  },
  actions: {
    alpaSummary: null,
    unrecordedSession: null,
    pendingPeriodForms: null,
    repeatRecitationsCount: 0,
  },
};

const KEHADIRAN_AWAL: DashboardKehadiranRpcResult = {
  lineTrendData: [],
  weeklyBarData: [],
  santriPerluPerhatian: {
    allItems: [],
    totalNeedingAttention: 0,
    totalAlpaCount: 0,
    totalTerlambatCount: 0,
  },
};

export function useDashboardLogika({ onNavigate, userRole }: DashboardProps) {
  const navigate = useNavigate();
  // Beranda Admin: semua angka dari 3 RPC (dashboardRpc). Data berat (rekap/ujian/raport) dan riwayat
  // absensi/setoran sengaja TIDAK dipakai di sini agar tidak perlu diunduh saat aplikasi dibuka.
  const {
    santri,
    musammi,
    halaqah,
    attendanceSantri,
    appSettings,
    periodeEvaluasi,
    loading,
    error,
    masterMarhalahs,
    sessionSlots,
    selectedAcademicYear: dataAcademicYear,
    userProfile,
  } = useSupabaseData();
  const { selectedAcademicYear: ctxAcademicYear } = useAcademicYear();
  const currentAcademicYear = ctxAcademicYear || dataAcademicYear;

  // Dashboard kini menggunakan 3 RPC modular murni di PostgreSQL, sehingga tidak perlu
  // mengunduh riwayat penuh attendance_records & recitation_entries ke memori browser.
  const peranDasbor = normalizeRole(userProfile?.role);
  const dasborAdmin = peranDasbor === 'admin' || peranDasbor === 'superadmin';
  // Paket 31: tunggu peran terbaca agar rentang 7 → 30 hari tidak memicu RPC dua kali saat dibuka
  const peranSiap = Boolean(userProfile?.role);
  const [trendRange, setTrendRange] = useState<'7' | '30' | '90'>(dasborAdmin ? '30' : '7');
  const { riwayatTermuat } = useRiwayat({ aktif: false });
  useEffect(() => {
    if (dasborAdmin) setTrendRange((t) => (t === '7' ? '30' : t));
  }, [dasborAdmin]);

  const [progressScheme, setProgressScheme] = useState<string>('Total Hafalan');
  const [showAllAttention, setShowAllAttention] = useState(false);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const daysCount = trendRange === '90' ? 90 : trendRange === '30' ? 30 : 7;
  const academicYearId = currentAcademicYear?.id ? Number(currentAcademicYear.id) : null;

  // Indeks keanggotaan halaqah aktif v2 (disediakan untuk metadata kompatibilitas)
  const absensiSantri = attendanceSantri || [];
  const halaqahSantri = useMemo(() => {
    const map = new Map<number, number>();
    (halaqah || []).forEach((h) => {
      if (h.is_active === false || h.is_archived) return;
      (h.active_santri || h.santri || []).forEach((x) => {
        if (!map.has(Number(x.id))) map.set(Number(x.id), h.id);
      });
    });
    return map;
  }, [halaqah]);

  // --------------------------------------------------------------------------
  // STATE & PEMUATAN 3 RPC MODULAR MURNI DENGAN CACHE SESI LOKAL (SWR)
  // --------------------------------------------------------------------------
  const [kpiData, setKpiData] = useState<DashboardKpiRpcResult | null>(() =>
    bacaCacheDashboard<DashboardKpiRpcResult>('kpi', academicYearId, `${daysCount}:${todayStr}`)
  );
  const [kehadiranData, setKehadiranData] = useState<DashboardKehadiranRpcResult | null>(() =>
    bacaCacheDashboard<DashboardKehadiranRpcResult>('kehadiran', academicYearId, `${daysCount}:${todayStr}`)
  );
  const [akademikData, setAkademikData] = useState<DashboardAkademikRpcResult | null>(() =>
    bacaCacheDashboard<DashboardAkademikRpcResult>('akademik', academicYearId, `${progressScheme}:${todayStr}`)
  );

  const [memuatKpi, setMemuatKpi] = useState(false);
  const [memuatKehadiran, setMemuatKehadiran] = useState(false);
  const [memuatAkademik, setMemuatAkademik] = useState(false);

  const [galatKpi, setGalatKpi] = useState<string | null>(null);
  const [galatKehadiran, setGalatKehadiran] = useState<string | null>(null);
  const [galatAkademik, setGalatAkademik] = useState<string | null>(null);

  const klienRpc = supabase as unknown as KlienRpcMinimal;

  // Ringkasan dasbor dimuat bersamaan dengan data utama; sesekali gagal (timeout/jaringan/token diperbarui).
  // Coba ulang diam-diam; angka terakhir dari cache tetap tampil dan galat hanya dicatat di konsol.
  const cobaUlang = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    const jeda = [0, 1500, 4000];
    let galat: unknown = null;
    for (const ms of jeda) {
      if (ms) await new Promise((r) => setTimeout(r, ms));
      try { return await fn(); } catch (e) { galat = e; }
    }
    throw galat;
  }, []);

  // Paket 31: hanya jawaban permintaan terbaru yang boleh menimpa angka (cegah balapan rentang hari)
  const rentangAwalBeres = useRef(false);
  const urutKpi = useRef(0);
  const urutKehadiran = useRef(0);
  const muatUlangKpi = useCallback(async () => {
    if (!academicYearId) return;
    const ke = ++urutKpi.current;
    const dariCache = bacaCacheDashboard<DashboardKpiRpcResult>('kpi', academicYearId, `${daysCount}:${todayStr}`);
    if (dariCache) setKpiData(dariCache);
    setMemuatKpi(true);
    setGalatKpi(null);
    try {
      const hasil = await cobaUlang(() => ambilDashboardKpiRpc(klienRpc, academicYearId, daysCount, todayStr));
      if (ke === urutKpi.current) setKpiData(hasil);
    } catch (e) {
      console.warn('[dasbor] ringkasan kpi belum termuat', e);
      if (ke === urutKpi.current) setGalatKpi(pesanErrorRamah(e));
    } finally {
      if (ke === urutKpi.current) setMemuatKpi(false);
    }
  }, [academicYearId, daysCount, todayStr, klienRpc, cobaUlang]);

  const muatUlangKehadiran = useCallback(async () => {
    if (!academicYearId) return;
    const ke = ++urutKehadiran.current;
    const dariCache = bacaCacheDashboard<DashboardKehadiranRpcResult>('kehadiran', academicYearId, `${daysCount}:${todayStr}`);
    if (dariCache) setKehadiranData(dariCache);
    setMemuatKehadiran(true);
    setGalatKehadiran(null);
    try {
      const hasil = await cobaUlang(() => ambilDashboardKehadiranRpc(klienRpc, academicYearId, daysCount, todayStr));
      if (ke === urutKehadiran.current) setKehadiranData(hasil);
    } catch (e) {
      console.warn('[dasbor] ringkasan kehadiran belum termuat', e);
      if (ke === urutKehadiran.current) setGalatKehadiran(pesanErrorRamah(e));
    } finally {
      if (ke === urutKehadiran.current) setMemuatKehadiran(false);
    }
  }, [academicYearId, daysCount, todayStr, klienRpc, cobaUlang]);

  const muatUlangAkademik = useCallback(async () => {
    if (!academicYearId) return;
    const dariCache = bacaCacheDashboard<DashboardAkademikRpcResult>('akademik', academicYearId, `${progressScheme}:${todayStr}`);
    if (dariCache) setAkademikData(dariCache);
    setMemuatAkademik(true);
    setGalatAkademik(null);
    try {
      const hasil = await cobaUlang(() => ambilDashboardAkademikRpc(klienRpc, academicYearId, progressScheme, todayStr));
      setAkademikData(hasil);
    } catch (e) {
      console.warn('[dasbor] ringkasan akademik belum termuat', e);
      setGalatAkademik(pesanErrorRamah(e));
    } finally {
      setMemuatAkademik(false);
    }
  }, [academicYearId, progressScheme, todayStr, klienRpc, cobaUlang]);

  // Efek 1: Muat RPC 1 (KPI & Tindakan) dan RPC 2 (Kehadiran & Perlu Perhatian) secara paralel saat tahun ajaran / rentang hari berubah
  useEffect(() => {
    if (!academicYearId || !peranSiap) return;
    // muatan pertama Admin menunggu rentang 7 → 30 hari agar tidak memanggil RPC dua kali
    if (!rentangAwalBeres.current) {
      if (dasborAdmin && trendRange === '7') return;
      rentangAwalBeres.current = true;
    }
    muatUlangKpi();
    muatUlangKehadiran();
  }, [academicYearId, peranSiap, muatUlangKpi, muatUlangKehadiran]); // eslint-disable-line

  // Efek 2: Muat RPC 3 (Marhalah Hari Ini & Tren Hafalan) secara terpisah saat tahun ajaran / skema hafalan berubah
  useEffect(() => {
    if (!academicYearId) return;
    muatUlangAkademik();
  }, [academicYearId, muatUlangAkademik]);

  const segarkanSemuaRpcDashboard = useCallback(async () => {
    await Promise.all([muatUlangKpi(), muatUlangKehadiran(), muatUlangAkademik()]);
  }, [muatUlangKpi, muatUlangKehadiran, muatUlangAkademik]);

  // Tanpa tombol Segarkan: angka disegarkan otomatis saat tab dasbor aktif lagi (paling cepat tiap 60 detik).
  useEffect(() => {
    let terakhir = Date.now();
    const saatTampil = () => {
      if (document.visibilityState !== 'visible' || Date.now() - terakhir < 60000) return;
      terakhir = Date.now();
      void segarkanSemuaRpcDashboard();
    };
    document.addEventListener('visibilitychange', saatTampil);
    return () => document.removeEventListener('visibilitychange', saatTampil);
  }, [segarkanSemuaRpcDashboard]);

  // --------------------------------------------------------------------------
  // NILAI KELUARAN DARI RPC 1 (KARTU KPI & DAFTAR PERLU TINDAKAN)
  // --------------------------------------------------------------------------
  const kpiAktif = kpiData || KPI_AWAL;
  const totalSantriAktif = kpiAktif.totalSantriAktif;
  const totalMusammi = kpiAktif.totalMusammi;
  const totalHalaqahAktif = kpiAktif.totalHalaqahAktif;
  const santriDiHalaqah = kpiAktif.santriDiHalaqah;
  const attendanceKpi = kpiAktif.attendanceKpi;
  const sessionKpi = kpiAktif.sessionKpi;

  const actionItems = useMemo(() => {
    const list: Array<{
      id: string;
      level: 'mendesak' | 'hari_ini' | 'rutin';
      title: string;
      subtitle: string;
      actionLabel: string;
      onAction: () => void;
    }> = [];

    const actions = kpiAktif.actions;

    // 1. Santri sering alpa
    if (actions.alpaSummary && actions.alpaSummary.student_count > 0) {
      list.push({
        id: 'critical_alpa_santri',
        level: 'mendesak',
        title: `${actions.alpaSummary.student_count} santri sering alpa`,
        subtitle: `Tertinggi: ${actions.alpaSummary.top_nama} (${actions.alpaSummary.top_alpa} alpa)`,
        actionLabel: 'Lihat',
        onAction: () => {
          const el = document.getElementById('santri-perlu-perhatian');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
          else navigate('/app/attendance-book');
        },
      });
    }

    // 2. Halaqah aktif yang belum absen hari ini
    if (actions.unrecordedSession && sessionKpi.unrecordedCount > 0) {
      const unrec = actions.unrecordedSession;
      const slotTujuan = unrec.slot || daftarWaktu(sessionSlots)[0] || '';
      list.push({
        id: 'unrecorded_session',
        level: 'mendesak',
        title: `${sessionKpi.unrecordedCount} halaqah belum absen hari ini`,
        subtitle: `Mulai dari ${unrec.halaqah_nama} · ${unrec.musammi_nama}`,
        actionLabel: 'Buka',
        onAction: () =>
          navigate(
            `/app/sessions?halaqahId=${unrec.halaqah_id}&date=${todayStr}&slot=${encodeURIComponent(slotTujuan)}`
          ),
      });
    }

    // 3. Form evaluasi periode terakhir yang sudah berakhir tetapi belum dikirim
    if (actions.pendingPeriodForms && actions.pendingPeriodForms.pending_count > 0) {
      const pf = actions.pendingPeriodForms;
      list.push({
        id: 'period_forms_pending',
        level: 'hari_ini',
        title: `${pf.pending_count} halaqah belum mengirim rekap`,
        subtitle: `Periode ${pf.period_name}`,
        actionLabel: 'Pantau',
        onAction: () => navigate(`/app/evaluations-master?period=${pf.period_id}`),
      });
    }

    // 4. Setoran Rasib (diulang) 7 hari terakhir
    if (actions.repeatRecitationsCount > 0) {
      list.push({
        id: 'repeat_recitations',
        level: 'hari_ini',
        title: `${actions.repeatRecitationsCount} setoran perlu diulang (Rasib)`,
        subtitle: 'Setoran Rasib 7 hari terakhir',
        actionLabel: 'Lihat',
        onAction: () => navigate('/app/recitations'),
      });
    }

    return list;
  }, [kpiAktif.actions, sessionKpi.unrecordedCount, sessionSlots, todayStr, navigate]);

  // --------------------------------------------------------------------------
  // NILAI KELUARAN DARI RPC 2 (TREN KEHADIRAN, 7 HARI, SANTRI PERLU PERHATIAN)
  // --------------------------------------------------------------------------
  const kehadiranAktif = kehadiranData || KEHADIRAN_AWAL;
  const lineTrendData = kehadiranAktif.lineTrendData;
  const weeklyBarData = kehadiranAktif.weeklyBarData;

  const santriPerluPerhatian = useMemo(() => {
    const sumber = kehadiranAktif.santriPerluPerhatian;
    return {
      items: showAllAttention ? sumber.allItems : sumber.allItems.slice(0, 10),
      allItems: sumber.allItems,
      totalNeedingAttention: sumber.totalNeedingAttention,
      totalAlpaCount: sumber.totalAlpaCount,
      totalTerlambatCount: sumber.totalTerlambatCount,
    };
  }, [kehadiranAktif.santriPerluPerhatian, showAllAttention]);

  // --------------------------------------------------------------------------
  // NILAI KELUARAN DARI RPC 3 (HARI INI PER MARHALAH & RATA-RATA HAFALAN)
  // --------------------------------------------------------------------------
  const marhalahStats = useMemo(() => {
    if (akademikData?.marhalahStats?.length) {
      return akademikData.marhalahStats;
    }
    const fallbackNames =
      masterMarhalahs && masterMarhalahs.length > 0
        ? masterMarhalahs.map((m) => m.nama)
        : ['Marhalah Ula', 'Marhalah Wustha', 'Marhalah Ulya'];
    return fallbackNames.map((mName) => ({
      marhalah: mName,
      shortName: mName.replace(/^Marhalah\s+/i, ''),
      percentage: 0,
      hadir: 0,
      izin: 0,
      sakit: 0,
      alpa: 0,
      total: 0,
      dateUsed: todayStr,
    }));
  }, [akademikData?.marhalahStats, masterMarhalahs, todayStr]);

  const todaySummary = useMemo(() => {
    if (akademikData?.todaySummary) {
      return akademikData.todaySummary;
    }
    return {
      hadir: 0,
      izin: 0,
      sakit: 0,
      alpa: 0,
      total: 0,
      percentage: 0,
      dateUsed: todayStr,
    };
  }, [akademikData?.todaySummary, todayStr]);

  const hafalanTrendData = useMemo(
    () => akademikData?.hafalanTrendData || [],
    [akademikData?.hafalanTrendData]
  );

  const hafalanYAxis = useMemo(() => {
    const vals = hafalanTrendData.map((d) => d.value).filter((v) => v > 0);
    if (vals.length === 0) {
      return { domain: [0, 10] as [number, number], ticks: [0, 5, 10] };
    }
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const spread = Math.max(2, maxVal - minVal);
    const pad = Math.max(1, Math.ceil(spread * 0.6));
    const low = Math.max(0, Math.floor((minVal - pad) * 2) / 2);
    const high = Math.ceil((maxVal + pad) * 2) / 2;
    const mid = Number(((low + high) / 2).toFixed(1));
    return {
      domain: [low, high] as [number, number],
      ticks: [low, mid, high],
    };
  }, [hafalanTrendData]);

  const opsiWaktuDasbor = opsiWaktuReferensi(
    sessionSlots,
    halaqah.flatMap((h) => h.waktu || [])
  );

  // Loading halaman awal hanya selama belum ada cache KPI sama sekali & RPC pertama masih berjalan
  const memuatAwalDasbor = loading && !kpiData && !kehadiranData && !akademikData;

  return {
    opsiWaktuDasbor,
    onNavigate,
    userRole,
    navigate,
    santri,
    musammi,
    halaqah,
    absensiSantri,
    halaqahSantri,
    appSettings,
    periodeEvaluasi,
    loading: memuatAwalDasbor,
    error,
    masterMarhalahs,
    dataAcademicYear,
    userProfile,
    ctxAcademicYear,
    currentAcademicYear,
    peranDasbor,
    dasborAdmin,
    trendRange,
    setTrendRange,
    riwayatTermuat,
    progressScheme,
    setProgressScheme,
    showAllAttention,
    setShowAllAttention,
    todayStr,
    totalSantriAktif,
    totalMusammi,
    totalHalaqahAktif,
    santriDiHalaqah,
    attendanceKpi,
    sessionKpi,
    lineTrendData,
    santriPerluPerhatian,
    actionItems,
    weeklyBarData,
    hafalanTrendData,
    hafalanYAxis,
    marhalahStats,
    todaySummary,
    // Status & kontrol per bagian RPC modular
    memuatKpi,
    memuatKehadiran,
    memuatAkademik,
    kpiTersedia: Boolean(kpiData),
    galatKpi,
    galatKehadiran,
    galatAkademik,
    muatUlangKpi,
    muatUlangKehadiran,
    muatUlangAkademik,
    segarkanSemuaRpcDashboard,
  };
}

export type DashboardLogika = ReturnType<typeof useDashboardLogika>;

// Dipecah otomatis dari Dashboard.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen Dashboard.
// Ubah perilaku di sini; tampilan ada di Dashboard.tsx.
import { daftarWaktu, opsiWaktuReferensi } from '../lib/referensiHalaqah';
import { useEffect, useMemo, useState } from 'react';
import { normalizeRole } from '../lib/permissions';
import { useNavigate } from 'react-router-dom';
import { useSupabaseData, useRiwayat } from '../hooks/useSupabaseData';
import { useAcademicYear } from '../lib/AcademicYearContext';
import { format, subDays } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

export interface DashboardProps {
  onNavigate?: (page: string) => void;
  userRole?: string;
}

export function useDashboardLogika({ onNavigate, userRole }: DashboardProps) {
  const navigate = useNavigate();
  const {
    santri,
    musammi,
    halaqah,
    attendance,
    attendanceSantri,
    attendanceStatuses,
    setoranHarian,
    studentProgress,
    studentEvaluations,
    appSettings,
    periodeEvaluasi,
    periodForms,
    loading,
    error,
    masterMarhalahs,
    sessionSlots,
    selectedAcademicYear: dataAcademicYear,
    userProfile
  } = useSupabaseData();
  const { selectedAcademicYear: ctxAcademicYear } = useAcademicYear();
  const currentAcademicYear = ctxAcademicYear || dataAcademicYear;

  // Fase 7: admin memuat riwayat penuh sesudah dasbor tampil; peran lain (musammi' di HP) tetap
  // memakai data 14 hari & tren 7 hari, riwayat baru dimuat bila memilih 30/90 hari.
  const peranDasbor = normalizeRole(userProfile?.role);
  const dasborAdmin = peranDasbor === 'admin' || peranDasbor === 'superadmin';
  const [trendRange, setTrendRange] = useState<'7' | '30' | '90'>(dasborAdmin ? '30' : '7');
  const { riwayatTermuat } = useRiwayat({ aktif: dasborAdmin || trendRange !== '7', tunda: dasborAdmin ? 1500 : 0 });
  useEffect(() => { if (dasborAdmin) setTrendRange((t) => (t === '7' ? '30' : t)); }, [dasborAdmin]);
  const [progressScheme, setProgressScheme] = useState<string>('Total Hafalan');
  const [showAllAttention, setShowAllAttention] = useState(false);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const daysCount = trendRange === '90' ? 90 : trendRange === '30' ? 30 : 7;
  const rangeStartStr = useMemo(
    () => format(subDays(new Date(), daysCount - 1), 'yyyy-MM-dd'),
    [daysCount]
  );

  // --------------------------------------------------------------------------
  // PERHITUNGAN KPI UTAMA — 100% DATA ASLI DARI DATABASE
  // --------------------------------------------------------------------------

  // 1. Total Santri Aktif
  const totalSantriAktif = useMemo(() => {
    return (santri || []).filter((s) => s.status !== 'Keluar' && s.status !== 'Lulus').length;
  }, [santri]);

  // 2. Total Musammi' Aktif
  const totalMusammi = useMemo(() => {
    return (musammi || []).length;
  }, [musammi]);

  // 3. Total Halaqah Aktif
  const totalHalaqahAktif = useMemo(() => {
    return (halaqah || []).filter((h) => h.is_active !== false && !h.is_archived).length;
  }, [halaqah]);

  // Grafik & statistik kehadiran: HANYA absensi santri (bukan musammi'), semua santri aktif,
  // tidak bergantung pada halaqah (halaqah non-aktif/arsip tetap terhitung). Status hadir dari referensi lembaga.
  const absensiSantri = attendanceSantri || [];
  const statusHadir = useMemo(() => {
    const st = (attendanceStatuses || []).filter((x) => x.counts_as_present);
    const set = new Set<string>(st.flatMap((x) => [String(x.name).toLowerCase(), String(x.code).toLowerCase()]));
    return set.size ? set : new Set(['hadir', 'terlambat']);
  }, [attendanceStatuses]);
  const hadirKah = (status: string | null | undefined) => statusHadir.has(String(status || '').toLowerCase());

  // 3. Kehadiran Sesuai Rentang Terpilih (7/30/90 Hari) & Perbandingan dengan Periode Sebelumnya
  const attendanceKpi = useMemo(() => {
    const now = new Date();
    const curStart = format(subDays(now, daysCount - 1), 'yyyy-MM-dd');
    const prevStart = format(subDays(now, daysCount * 2 - 1), 'yyyy-MM-dd');
    const prevEnd = format(subDays(now, daysCount), 'yyyy-MM-dd');

    let curTotal = 0;
    let curHadir = 0;
    let prevTotal = 0;
    let prevHadir = 0;

    absensiSantri.forEach((a) => {
      const d = a.date;
      const isPresent = hadirKah(a.status);

      if (d >= curStart && d <= todayStr) {
        curTotal++;
        if (isPresent) curHadir++;
      } else if (d >= prevStart && d <= prevEnd) {
        prevTotal++;
        if (isPresent) prevHadir++;
      }
    });

    const currentPct = curTotal > 0 ? Math.round((curHadir / curTotal) * 100) : 0;
    const prevPct = prevTotal > 0 ? Math.round((prevHadir / prevTotal) * 100) : 0;
    const diff = prevTotal > 0 ? currentPct - prevPct : 0;

    return {
      currentPct,
      prevPct,
      diff,
      hasData: curTotal > 0,
      hasPrevData: prevTotal > 0,
      curTotal,
      curHadir
    };
  }, [absensiSantri, statusHadir, todayStr, daysCount]);

  // 4. Sesi Hari Ini
  const sessionKpi = useMemo(() => {
    const activeHalaqahs = (halaqah || []).filter((h) => h.is_active !== false && !h.is_archived);
    const totalExpectedSessions = activeHalaqahs.length;

    const recordedHalaqahIds = new Set(
      (attendance || [])
        .filter((a) => a.date === todayStr)
        .map((a) => a.halaqahId)
    );

    const completed = activeHalaqahs.filter((h) => recordedHalaqahIds.has(h.id)).length;
    const unrecordedCount = Math.max(0, totalExpectedSessions - completed);

    return {
      completed,
      total: totalExpectedSessions,
      unrecordedCount,
      note:
        totalExpectedSessions === 0
          ? 'belum ada halaqah aktif'
          : unrecordedCount > 0
          ? `${unrecordedCount} halaqah belum absen`
          : 'semua halaqah sudah absen'
    };
  }, [halaqah, attendance, todayStr]);

  // --------------------------------------------------------------------------
  // ROW 2 KIRI: KEHADIRAN SANTRI (GARIS BIRU, HANYA HARI DENGAN ABSENSI > 0)
  // Hari libur, Jumat, dan hari tanpa sesi sama sekali dibuang dari sumbu X
  // --------------------------------------------------------------------------
  const lineTrendData = useMemo(() => {
    const result: Array<{
      date: string;
      name: string;
      percentage: number;
      total: number;
      hadir: number;
    }> = [];

    for (let i = daysCount - 1; i >= 0; i--) {
      const d = subDays(new Date(), i);
      const str = format(d, 'yyyy-MM-dd');
      const label = format(d, 'd MMM', { locale: localeId });

      const dayRecords = absensiSantri.filter((a) => a.date === str);
      if (dayRecords.length === 0) continue;

      const hadirCount = dayRecords.filter((a) => hadirKah(a.status)).length;
      const pct = Math.round((hadirCount / dayRecords.length) * 100);

      result.push({
        date: str,
        name: label,
        percentage: pct,
        total: dayRecords.length,
        hadir: hadirCount
      });
    }

    return result;
  }, [absensiSantri, statusHadir, daysCount]);

  // --------------------------------------------------------------------------
  // SANTRI PERLU PERHATIAN (MENGIKUTI RENTANG 7/30/90 HARI TERPILIH)
  // --------------------------------------------------------------------------
  const santriPerluPerhatian = useMemo(() => {
    const halaqahMap = new Map<number, { nama: string; musammiNama: string }>();
    // Halaqah santri = keanggotaan aktif v2 (kolom santri.halaqah_id sudah tidak diisi di v2)
    const halaqahSantri = new Map<number, number>();
    (halaqah || []).forEach((h) => {
      halaqahMap.set(h.id, {
        nama: h.nama,
        musammiNama: h.musammi?.nama || 'Musammi'
      });
      // Halaqah nonaktif/arsip (sisa tahun lama) tidak dipakai sebagai halaqah santri
      if (h.is_active === false || h.is_archived) return;
      (h.active_santri || h.santri || []).forEach((x) => {
        if (!halaqahSantri.has(Number(x.id))) halaqahSantri.set(Number(x.id), h.id);
      });
    });

    const studentStats = new Map<
      number,
      {
        hadir: number;
        izin: number;
        sakit: number;
        terlambat: number;
        alpa: number;
        total: number;
        lastAlpaDate?: string;
      }
    >();

    // Gunakan catatan dalam rentang terpilih; bila rentang terpilih kosong tapi ada data keseluruhan, pakai keseluruhan
    const dalamRentang = absensiSantri.filter((a) => a.date >= rangeStartStr && a.date <= todayStr);
    const sumberAbsensi = dalamRentang.length > 0 ? dalamRentang : absensiSantri;

    sumberAbsensi.forEach((a) => {
      if (a.peran === 'Santri' && a.personId) {
        const existing = studentStats.get(a.personId) || {
          hadir: 0,
          izin: 0,
          sakit: 0,
          terlambat: 0,
          alpa: 0,
          total: 0
        };

        const sLower = (a.status || '').toLowerCase();
        if (sLower === 'hadir') existing.hadir++;
        else if (sLower === 'terlambat') existing.terlambat++;
        else if (sLower === 'izin') existing.izin++;
        else if (sLower === 'sakit') existing.sakit++;
        else if (sLower === 'alpa' || sLower === 'alpha') {
          existing.alpa++;
          if (!existing.lastAlpaDate || a.date > existing.lastAlpaDate) {
            existing.lastAlpaDate = a.date;
          }
        } else if (hadirKah(a.status)) {
          existing.hadir++;
        }
        existing.total++;
        studentStats.set(a.personId, existing);
      }
    });

    const candidates = (santri || [])
      .filter((s) => s.status !== 'Keluar' && s.status !== 'Lulus')
      .map((s) => {
        const stats = studentStats.get(s.id) || {
          hadir: 0,
          izin: 0,
          sakit: 0,
          terlambat: 0,
          alpa: 0,
          total: 0
        };

        const halaqahIdSantri = halaqahSantri.get(Number(s.id)) ?? s.halaqah_id;
        const hInfo = halaqahIdSantri ? halaqahMap.get(halaqahIdSantri) : null;
        const attRate =
          stats.total > 0
            ? Math.round(((stats.hadir + stats.terlambat) / stats.total) * 100)
            : 100;

        return {
          id: s.id,
          nama: s.nama,
          nis: s.nis || '-',
          kelas: s.kelas || '-',
          marhalah: s.marhalah || '-',
          halaqahNama: hInfo?.nama || 'Tanpa halaqah',
          musammiNama: hInfo?.musammiNama || '-',
          alpa: stats.alpa,
          sakit: stats.sakit,
          izin: stats.izin,
          terlambat: stats.terlambat,
          hadir: stats.hadir,
          total: stats.total,
          attRate,
          lastAlpaDate: stats.lastAlpaDate
        };
      });

    const attentionList = candidates.filter(
      (c) => c.alpa > 0 || c.terlambat > 0 || c.sakit + c.izin >= 2 || (c.total > 0 && c.attRate < 80)
    );

    attentionList.sort((a, b) => {
      if (b.alpa !== a.alpa) return b.alpa - a.alpa;
      if (b.terlambat !== a.terlambat) return b.terlambat - a.terlambat;
      const bAbsen = b.sakit + b.izin;
      const aAbsen = a.sakit + a.izin;
      if (bAbsen !== aAbsen) return bAbsen - aAbsen;
      return a.attRate - b.attRate;
    });

    return {
      items: showAllAttention ? attentionList : attentionList.slice(0, 10),
      allItems: attentionList,
      totalNeedingAttention: attentionList.length,
      totalAlpaCount: attentionList.reduce((acc, c) => acc + c.alpa, 0),
      totalTerlambatCount: attentionList.reduce((acc, c) => acc + c.terlambat, 0)
    };
  }, [santri, halaqah, absensiSantri, rangeStartStr, todayStr, statusHadir, showAllAttention]);

  // --------------------------------------------------------------------------
  // ROW 2 KANAN: PERLU TINDAKAN (SATU BARIS PER ITEM + PENANDA WARNA + TAUTAN)
  // --------------------------------------------------------------------------
  const actionItems = useMemo(() => {
    const list: Array<{
      id: string;
      level: 'mendesak' | 'hari_ini' | 'rutin';
      title: string;
      subtitle: string;
      actionLabel: string;
      onAction: () => void;
    }> = [];

    // 1. Santri sering alpa
    const alpaStudents = santriPerluPerhatian.allItems.filter((c) => c.alpa >= 1);
    if (alpaStudents.length > 0) {
      const topAlpa = alpaStudents[0];
      list.push({
        id: 'critical_alpa_santri',
        level: 'mendesak',
        title: `${alpaStudents.length} santri sering alpa`,
        subtitle: `Tertinggi: ${topAlpa.nama} (${topAlpa.alpa} alpa)`,
        actionLabel: 'Lihat',
        onAction: () => {
          const el = document.getElementById('santri-perlu-perhatian');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
          else navigate('/app/attendance-book');
        }
      });
    }

    // 2. Halaqah aktif yang belum absen hari ini
    const activeHalaqahs = (halaqah || []).filter((h) => h.is_active !== false && !h.is_archived);
    const unrecordedHalaqah = activeHalaqahs.find(
      (h) => !(attendance || []).some((a) => a.date === todayStr && a.halaqahId === h.id)
    );

    if (unrecordedHalaqah && sessionKpi.unrecordedCount > 0) {
      list.push({
        id: 'unrecorded_session',
        level: 'mendesak',
        title: `${sessionKpi.unrecordedCount} halaqah belum absen hari ini`,
        subtitle: `Mulai dari ${unrecordedHalaqah.nama} · ${unrecordedHalaqah.musammi?.nama || 'Musammi'}`,
        actionLabel: 'Buka',
        onAction: () =>
          navigate(
            `/app/sessions?halaqahId=${unrecordedHalaqah.id}&date=${todayStr}&slot=${
              unrecordedHalaqah.waktu?.[0] || daftarWaktu(sessionSlots)[0] || ''
            }`
          )
      });
    }

    // 3. Form evaluasi periode terakhir yang sudah berakhir tetapi belum dikirim
    const periodeSelesai = (periodeEvaluasi || []).filter((p) => !p.needs_review && p.endDate < todayStr).slice(-1)[0];
    if (periodeSelesai) {
      const aktif = (halaqah || []).filter((h) => h.is_active !== false && !h.is_archived && (h.santri?.length || 0) > 0);
      const terkirim = new Set(
        (periodForms || [])
          .filter((f) => f.period_id === periodeSelesai.id && f.status === 'submitted')
          .map((f) => Number(f.halaqah_id))
      );
      const belum = aktif.filter((h) => !terkirim.has(Number(h.id)));
      if (belum.length > 0) {
        list.push({
          id: 'period_forms_pending',
          level: 'hari_ini',
          title: `${belum.length} halaqah belum mengirim rekap`,
          subtitle: `Periode ${periodeSelesai.name}`,
          actionLabel: 'Pantau',
          onAction: () => navigate(`/app/evaluations-master?period=${periodeSelesai.id}`)
        });
      }
    }

    // 4. Setoran Rasib (diulang) 7 hari terakhir
    const sepekanLalu = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    const ulangPekanIni = (setoranHarian || []).filter((s) => s.is_repeat && s.tanggal >= sepekanLalu);
    if (ulangPekanIni.length > 0) {
      list.push({
        id: 'repeat_recitations',
        level: 'hari_ini',
        title: `${ulangPekanIni.length} setoran perlu diulang (Rasib)`,
        subtitle: 'Setoran Rasib 7 hari terakhir',
        actionLabel: 'Lihat',
        onAction: () => navigate('/app/recitations')
      });
    }

    return list;
  }, [halaqah, attendance, setoranHarian, todayStr, navigate, sessionKpi, santriPerluPerhatian, periodeEvaluasi, periodForms, sessionSlots]);

  // --------------------------------------------------------------------------
  // ROW 3 KARTU 1: HARI INI PER MARHALAH (MENGGANTIKAN STATISTIK KEHADIRAN PANJANG)
  // --------------------------------------------------------------------------
  const marhalahStats = useMemo(() => {
    const list =
      masterMarhalahs && masterMarhalahs.length > 0
        ? masterMarhalahs.map((m) => m.nama)
        : ['Marhalah Ula', 'Marhalah Wustha', 'Marhalah Ulya'];

    const todayRecords = absensiSantri.filter((a) => a.date === todayStr);
    // Bila hari ini belum ada catatan absensi sama sekali, tampilkan tanggal absensi terakhir yang ada
    const latestDate =
      todayRecords.length > 0
        ? todayStr
        : absensiSantri.reduce((max, a) => (a.date > max ? a.date : max), '') || todayStr;

    const sourceRecords = absensiSantri.filter((a) => a.date === latestDate);

    return list.map((mName: string) => {
      const shortName = mName.replace(/^Marhalah\s+/i, '');
      const filteredAtt = sourceRecords.filter(
        (a) =>
          a.marhalah?.toLowerCase() === mName.toLowerCase() ||
          a.marhalah?.toLowerCase() === shortName.toLowerCase()
      );

      let hadir = 0;
      let izin = 0;
      let sakit = 0;
      let alpa = 0;

      filteredAtt.forEach((item) => {
        const sLower = (item.status || '').toLowerCase();
        if (hadirKah(item.status)) hadir++;
        else if (sLower === 'izin') izin++;
        else if (sLower === 'sakit') sakit++;
        else if (sLower === 'alpa' || sLower === 'alpha') alpa++;
      });

      const total = hadir + izin + sakit + alpa;
      const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;

      return {
        marhalah: mName,
        shortName,
        percentage: pct,
        hadir,
        izin,
        sakit,
        alpa,
        total,
        dateUsed: latestDate
      };
    });
  }, [masterMarhalahs, absensiSantri, statusHadir, todayStr]);

  const todaySummary = useMemo(() => {
    const dateUsed = marhalahStats[0]?.dateUsed || todayStr;
    const records = absensiSantri.filter((a) => a.date === dateUsed);
    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;
    records.forEach((item) => {
      const sLower = (item.status || '').toLowerCase();
      if (hadirKah(item.status)) hadir++;
      else if (sLower === 'izin') izin++;
      else if (sLower === 'sakit') sakit++;
      else if (sLower === 'alpa' || sLower === 'alpha') alpa++;
    });
    const total = hadir + izin + sakit + alpa;
    const percentage = total > 0 ? Math.round((hadir / total) * 100) : 0;
    return { hadir, izin, sakit, alpa, total, percentage, dateUsed };
  }, [marhalahStats, absensiSantri, statusHadir, todayStr]);

  // --------------------------------------------------------------------------
  // ROW 3 KARTU 2: 7 HARI TERAKHIR (SATU WARNA, PERSENTASE HADIR PER HARI)
  // Hari tanpa data memiliki hasData = false dan ditandai "—"
  // --------------------------------------------------------------------------
  const weeklyBarData = useMemo(() => {
    const days: Array<{
      date: string;
      name: string;
      percentage: number;
      hasData: boolean;
      hadir: number;
      total: number;
    }> = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = subDays(now, i);
      const strDate = format(d, 'yyyy-MM-dd');
      const dayLabel = format(d, 'eee', { locale: localeId });

      const dayRecords = absensiSantri.filter((a) => a.date === strDate);
      const total = dayRecords.length;
      const hadir = dayRecords.filter((r) => hadirKah(r.status)).length;
      const percentage = total > 0 ? Math.round((hadir / total) * 100) : 0;

      days.push({
        date: strDate,
        name: dayLabel,
        percentage,
        hasData: total > 0,
        hadir,
        total
      });
    }

    return days;
  }, [absensiSantri, statusHadir]);

  // --------------------------------------------------------------------------
  // ROW 3 KARTU 3: RATA-RATA HAFALAN (SATU GARIS, SUMBU MENDEKATI NILAI DATA)
  // --------------------------------------------------------------------------
  const hafalanTrendData = useMemo(() => {
    const hariIniStr = new Date().toISOString().slice(0, 10);
    const periods: Array<{ id: string; name: string }> = (periodeEvaluasi || [])
      .filter((p) => !p.needs_review && p.startDate <= hariIniStr)
      .slice(-6)
      .map((p) => ({ id: p.id, name: p.name }));

    return periods.map((period) => {
      let avg = 0;
      let total = 0;
      let count = 0;

      if (studentProgress && studentProgress.length > 0) {
        const matches = studentProgress.filter((sp) => {
          const matchPeriod = sp.month_key === period.id || sp.month_key === period.name;
          const matchType =
            progressScheme === 'Total Hafalan'
              ? sp.progress_type === 'Total Hafalan' || sp.progress_type === 'Hafalan'
              : sp.progress_type?.toLowerCase() === progressScheme.toLowerCase();
          return matchPeriod && matchType;
        });

        if (matches.length > 0) {
          matches.forEach((m) => {
            const val = parseFloat(m.value) || 0;
            if (!isNaN(val)) {
              total += val;
              count++;
            }
          });
          avg = count > 0 ? parseFloat((total / count).toFixed(1)) : 0;
        }
      }

      const shortLabel = period.name.length > 8 ? period.name.slice(0, 3) : period.name;

      return {
        name: shortLabel,
        fullName: period.name,
        value: avg
      };
    });
  }, [periodeEvaluasi, studentProgress, progressScheme]);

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
      ticks: [low, mid, high]
    };
  }, [hafalanTrendData]);

  const opsiWaktuDasbor = opsiWaktuReferensi(sessionSlots, halaqah.flatMap((h) => h.waktu || []));

  return {
    opsiWaktuDasbor,
    onNavigate,
    userRole,
    navigate,
    santri,
    musammi,
    halaqah,
    attendance,
    setoranHarian,
    studentProgress,
    studentEvaluations,
    appSettings,
    periodeEvaluasi,
    periodForms,
    loading,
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
    attendanceKpi,
    sessionKpi,
    lineTrendData,
    santriPerluPerhatian,
    actionItems,
    weeklyBarData,
    hafalanTrendData,
    hafalanYAxis,
    marhalahStats,
    todaySummary
  };
}

export type DashboardLogika = ReturnType<typeof useDashboardLogika>;


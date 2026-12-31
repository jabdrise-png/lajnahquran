import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  ComposedChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Line,
  BarChart,
  Bar,
  Cell,
  LabelList
} from 'recharts';

/** Paket 29 (B1): label sumbu periode yang pendek — '30-11-2026' → 'Nov 26'; nama lain dipotong. */
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const labelPeriodePendek = (v: unknown) => {
  const t = String(v ?? '');
  const m = t.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/) || t.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (m) {
    const [bln, thn] = m[3] && m[1].length <= 2 ? [Number(m[2]), m[3]] : [Number(m[2]), m[1]];
    if (bln >= 1 && bln <= 12) return `${BULAN_PENDEK[bln - 1]} ${String(thn).slice(2)}`;
  }
  return t.length > 9 ? `${t.slice(0, 8)}…` : t;
};
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { namaRapi } from '../lib/tampilan';
import { normalizeRole } from '../lib/permissions';
import { ActiveRoleStore } from '../lib/activeRole';
import MusammiBeranda from '../components/musammi/MusammiBeranda';
import LangkahAwal from '../components/LangkahAwal';
import { SkeletonDasbor } from '../components/ui/IndikatorMuat';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { useDashboardLogika, type DashboardProps } from './Dashboard.logika';
import TabelUrut from '../components/ui/TabelUrut';

export * from './Dashboard.logika';

export const Dashboard: React.FC<DashboardProps> = (props) => {
  const { userProfile, loading } = useSupabaseData();
  const peran = normalizeRole(props.userRole || userProfile?.role || ActiveRoleStore.get());
  if (peran === 'musammi') {
    return <MusammiBeranda />;
  }
  if (peran === 'unknown' && loading) {
    return <SkeletonDasbor label="Menyiapkan beranda…" />;
  }
  return <DashboardAdmin {...props} />;
};

const DashboardAdmin: React.FC<DashboardProps> = (props) => {
  const s = useDashboardLogika(props);
  const {
    navigate,
    loading,
    error,
    userProfile,
    currentAcademicYear,
    trendRange,
    setTrendRange,
    progressScheme,
    setProgressScheme,
    showAllAttention,
    setShowAllAttention,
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
    memuatKpi,
    memuatKehadiran,
    memuatAkademik,
    kpiTersedia,
  } = s;

  if (loading) {
    return <SkeletonDasbor label="Memuat ringkasan beranda…" />;
  }

  if (error) {
    return (
      <div className="p-8 text-center bg-red-50 rounded-xl border border-red-200 text-red-700 text-xs font-semibold">
        Terjadi kendala saat memuat data: {error}
      </div>
    );
  }

  const tanggalHariIni = format(new Date(), 'EEEE, d MMMM yyyy', { locale: localeId });
  const tanggalPendek = format(new Date(), 'EEEE, d MMM yyyy', { locale: localeId });
  const satuanHafalan = progressScheme === 'Total Hafalan' ? 'juz' : 'hlm';

  return (
    <div className="space-y-4 sm:space-y-5 pb-16 font-sans max-w-[1400px] mx-auto">
      {/* =====================================================================
          KEPALA & PEMILIH RENTANG (7 / 30 / 90 HARI BERLAKU UNTUK SELURUH DASBOR)
      ===================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="judul-halaman">
            Assalamualaikum, {namaRapi(userProfile?.name) || 'Ustadz'}
          </h1>
          <p className="deskripsi-halaman">
            {tanggalHariIni}
            {currentAcademicYear?.name
              ? ` · Semester ${currentAcademicYear.active_semester || 'Ganjil'} ${currentAcademicYear.name}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="tabs">
            {(['7', '30', '90'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTrendRange(r)}
                className={`tab whitespace-nowrap shrink-0 ${trendRange === r ? 'tab-aktif' : ''}`}
              >
                {r} hari
              </button>
            ))}
          </div>
        </div>
      </div>

      <LangkahAwal />

      {/* =====================================================================
          BARIS 1: EMPAT KARTU ANGKA DENGAN KETERANGAN BERGUNA
      ===================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Kartu 1: Santri aktif */}
        <div className="card p-4 sm:p-5 flex flex-col">
          <span className="text-sm text-slate-500">Santri aktif</span>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiTersedia ? totalSantriAktif : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {santriDiHalaqah !== null ? `${santriDiHalaqah} di ${totalHalaqahAktif} halaqah` : `di ${totalHalaqahAktif} halaqah`}
          </div>
        </div>

        {/* Kartu 2: Musammi' aktif */}
        <div className="card p-4 sm:p-5 flex flex-col">
          <span className="text-sm text-slate-500">Musammi' aktif</span>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiTersedia ? totalMusammi : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            pengampu halaqah
          </div>
        </div>

        {/* Kartu 3: Kehadiran N hari */}
        <div className="card p-4 sm:p-5 flex flex-col">
          <span className="text-sm text-slate-500">Kehadiran {trendRange} hari</span>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {attendanceKpi.hasData ? `${attendanceKpi.currentPct}%` : '—'}
          </div>
          <div
            className={`mt-1 text-xs ${
              !attendanceKpi.hasData || !attendanceKpi.hasPrevData || attendanceKpi.diff === 0
                ? 'text-slate-500'
                : attendanceKpi.diff > 0
                ? 'text-slate-600'
                : 'text-slate-600'
            }`}
          >
            {!attendanceKpi.hasData
              ? 'belum ada data absensi'
              : !attendanceKpi.hasPrevData
              ? `${attendanceKpi.curHadir} dari ${attendanceKpi.curTotal} catatan hadir`
              : attendanceKpi.diff > 0
              ? `naik ${attendanceKpi.diff}% dari ${trendRange} hari sebelumnya`
              : attendanceKpi.diff < 0
              ? `turun ${Math.abs(attendanceKpi.diff)}% dari ${trendRange} hari sebelumnya`
              : `sama dengan ${trendRange} hari sebelumnya`}
          </div>
        </div>

        {/* Kartu 4: Sesi hari ini */}
        <div className="card p-4 sm:p-5 flex flex-col">
          <span className="text-sm text-slate-500">Sesi hari ini</span>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {kpiTersedia ? `${sessionKpi.completed} / ${sessionKpi.total}` : '—'}
          </div>
          <div
            className={`mt-1 text-xs ${
              sessionKpi.total === 0
                ? 'text-slate-500'
                : sessionKpi.unrecordedCount > 0
                ? 'text-slate-600'
                : 'text-slate-600'
            }`}
          >
            {sessionKpi.note}
          </div>
        </div>
      </div>

      {/* =====================================================================
          BARIS 2: KEHADIRAN SANTRI (8 KOLOM) & PERLU TINDAKAN (4 KOLOM)
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Kiri: Kehadiran santri */}
        <div className="card lg:col-span-8 p-4 sm:p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 pb-3">
            <div>
              <h2 className="judul-bagian">Kehadiran santri</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Persentase hadir per hari, {trendRange} hari terakhir
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-semibold text-slate-900 tabular-nums leading-tight">
                {attendanceKpi.hasData ? `${attendanceKpi.currentPct}%` : '—'}
              </div>
              <div className="text-xs text-slate-500">rata-rata</div>
            </div>
          </div>

          <div className="h-56 sm:h-64 lg:h-auto lg:flex-1 lg:min-h-[256px] w-full pt-1">
            {lineTrendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada catatan absensi pada {trendRange} hari terakhir
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <ComposedChart
                  data={lineTrendData}
                  margin={{ top: 20, right: 24, left: -16, bottom: 4 }}
                >
                  <defs><linearGradient id="gaDasbor" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6E9BF0" stopOpacity={0.22} /><stop offset="100%" stopColor="#6E9BF0" stopOpacity={0.02} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#f5f5f5" />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                    padding={{ right: 8 }}
                    interval="preserveStartEnd"
                    tick={{ fontSize: 11, fill: '#737373' }}
                  />
                  <YAxis
                    domain={[
                      (dataMin: number) => Math.min(60, Math.floor((dataMin || 60) / 10) * 10),
                      100
                    ]}
                    ticks={[60, 70, 80, 90, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#737373' }}
                    tickFormatter={(val) => `${val}%`}
                  />
                  <Tooltip
                    wrapperStyle={{ zIndex: 1000 }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E1E7EF',
                      boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.05)'
                    }}
                    formatter={(val, _name, item) => {
                      const p = (item as { payload?: { hadir?: number; total?: number } })?.payload;
                      return [`${val}% (${p?.hadir ?? 0}/${p?.total ?? 0})`, 'Kehadiran'];
                    }}
                  />
                  <Area type="monotone" dataKey={"percentage"} stroke="none" fill="url(#gaDasbor)" isAnimationActive={false} tooltipType="none" activeDot={false} />
                  <Line
                    type="monotone"
                    dataKey="percentage"
                    stroke="#5085EA"
                    strokeWidth={2}
                    isAnimationActive={false}
                    activeDot={{ r: 4, fill: '#2F6FE4' }}
                    dot={(dotProps: { cx?: number; cy?: number; index?: number; value?: number }) => {
                      const { cx, cy, index, value } = dotProps;
                      if (index !== lineTrendData.length - 1 || cx == null || cy == null) {
                        return <svg key={`dot-${index}`} />;
                      }
                      return (
                        <g key={`dot-last-${index}`}>
                          <circle cx={cx} cy={cy} r={3.5} fill="#5085EA" />
                          <text
                            x={cx - 4}
                            y={cy - 16}
                            textAnchor="end"
                            fill="#0f172a"
                            fontSize={12}
                            fontWeight={600}
                          >
                            {`${value}%`}
                          </text>
                        </g>
                      );
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Kanan: Perlu tindakan */}
        <div className="card lg:col-span-4 p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="judul-bagian">Perlu tindakan</h2>
              <span
                className="badge badge-netral"
              >
                {actionItems.length}
              </span>
            </div>

            {actionItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Semua sesi dan rekap sudah tertib.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {actionItems.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full mt-[7px] shrink-0 ${
                          item.level === 'mendesak'
                            ? 'bg-red-400'
                            : item.level === 'hari_ini'
                            ? 'bg-amber-400'
                            : 'bg-blue-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={item.onAction}
                      className="btn-tautan -my-2 shrink-0 px-1 text-sm font-medium text-blue-600 hover:text-blue-700"
                    >
                      {item.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* =====================================================================
          BARIS 3: TIGA KARTU SAMA BESAR (HARI INI PER MARHALAH, 7 HARI, HAFALAN)
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Kartu 3A: Hari ini per marhalah */}
        <div className="card p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="pb-3 border-b border-slate-100">
              <h2 className="judul-bagian">Hari ini per marhalah</h2>
              <p className="text-xs text-slate-500 mt-0.5">{tanggalPendek}</p>
            </div>

            <div className="flex items-center justify-between py-3.5">
              <div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums leading-tight">
                  {todaySummary.total > 0 ? `${todaySummary.percentage}%` : '—'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {todaySummary.total > 0
                    ? `${todaySummary.hadir} dari ${todaySummary.total} catatan hadir`
                    : 'Belum ada absensi hari ini'}
                </div>
              </div>
              <span className="text-xs text-slate-500">Semua waktu</span>
            </div>

            <div className="space-y-3.5 pb-4">
              {marhalahStats.map((item) => (
                <div key={item.marhalah}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{item.shortName}</span>
                    <span className="tabular-nums text-xs">
                      <span className="font-semibold text-slate-900">
                        {item.total > 0 ? `${item.percentage}%` : '—'}
                      </span>
                      <span className="text-slate-400">
                        {' '}· {item.hadir}/{item.total}
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 mt-1.5 overflow-hidden">
                    <div
                      className="bg-blue-400 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Izin {todaySummary.izin} · Sakit {todaySummary.sakit} · Alpa {todaySummary.alpa}
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/attendance-book')}
              className="btn-tautan -my-2 px-1 font-medium text-blue-600 hover:text-blue-700"
            >
              Buku absensi
            </button>
          </div>
        </div>

        {/* Kartu 3B: 7 hari terakhir (Satu warna, hari tanpa data ditandai "—") */}
        <div className="card p-4 sm:p-5 flex flex-col justify-between">
          <div className="pb-3">
            <h2 className="judul-bagian">7 hari terakhir</h2>
            <p className="text-xs text-slate-500 mt-0.5">Persentase hadir per hari · – = tidak ada absensi</p>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart
                data={weeklyBarData}
                margin={{ top: 20, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#f5f5f5" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#737373' }}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 50, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#737373' }}
                  tickFormatter={(val) => `${val}%`}
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E1E7EF',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.05)'
                  }}
                  formatter={(val, _name, item) => {
                    const p = (item as { payload?: { hasData?: boolean; hadir?: number; total?: number } })?.payload;
                    return p?.hasData
                      ? [`${val}% (${p.hadir}/${p.total})`, 'Hadir']
                      : ['Tidak ada data', 'Hadir'];
                  }}
                />
                <Bar
                  dataKey="percentage"
                  fill="#93B7FB"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                >
                  {weeklyBarData.map((row, i) => <Cell key={`hari-${i}`} fill={row.hasData ? '#93B7FB' : 'transparent'} />)}
                  <LabelList
                    dataKey="percentage"
                    position="top"
                    content={(labelProps: { x?: number | string; y?: number | string; width?: number | string; index?: number }) => {
                      const x = Number(labelProps.x);
                      const y = Number(labelProps.y);
                      const width = Number(labelProps.width);
                      const index = labelProps.index ?? -1;
                      const row = weeklyBarData[index];
                      if (!row || Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(width)) return null;
                      return (
                        <text
                          x={x + width / 2}
                          y={row.hasData ? y - 6 : y - 4}
                          textAnchor="middle"
                          fill={row.hasData ? '#0f172a' : '#a1a1a1'}
                          fontSize={11}
                          fontWeight={row.hasData ? 600 : 400}
                        >
                          {row.hasData ? `${row.percentage}%` : '—'}
                        </text>
                      );
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Kartu 3C: Rata-rata hafalan (Satu garis, sumbu mendekati nilai data) */}
        <div className="card p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 pb-3">
            <div>
              <h2 className="judul-bagian">Rata-rata hafalan</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {progressScheme === 'Total Hafalan'
                  ? 'Juz per santri per periode'
                  : 'Halaman per santri per periode'}
              </p>
            </div>
            <select
              value={progressScheme}
              onChange={(e) => setProgressScheme(e.target.value)}
              className="kontrol w-auto"
              aria-label="Pilih jenis capaian"
            >
              <option value="Total Hafalan">Total</option>
              <option value="Ziyadah">Ziyadah</option>
              <option value="Murojaah">Murojaah</option>
            </select>
          </div>

          <div className="h-56 w-full">
            {hafalanTrendData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada periode evaluasi
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <ComposedChart
                  data={hafalanTrendData}
                  margin={{ top: 20, right: 24, left: -18, bottom: 4 }}
                >
                  <defs><linearGradient id="gaDasbor" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6E9BF0" stopOpacity={0.22} /><stop offset="100%" stopColor="#6E9BF0" stopOpacity={0.02} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#f5f5f5" />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tickMargin={6}
                    minTickGap={12}
                    interval="preserveStartEnd"
                    padding={{ left: 8, right: 8 }}
                    tickFormatter={labelPeriodePendek}
                    tick={{ fontSize: 11, fill: '#737373' }}
                  />
                  <YAxis
                    domain={hafalanYAxis.domain}
                    ticks={hafalanYAxis.ticks}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#737373' }}
                  />
                  <Tooltip
                    wrapperStyle={{ zIndex: 1000 }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E1E7EF',
                      boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.05)'
                    }}
                    formatter={(val) => [
                      `${String(val ?? 0).replace('.', ',')} ${satuanHafalan}`,
                      progressScheme
                    ]}
                  />
                  <Area type="monotone" dataKey={"value"} stroke="none" fill="url(#gaDasbor)" isAnimationActive={false} tooltipType="none" activeDot={false} />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#5085EA"
                    strokeWidth={2}
                    isAnimationActive={false}
                    activeDot={{ r: 4, fill: '#2F6FE4' }}
                    dot={(dotProps: { cx?: number; cy?: number; index?: number; value?: number }) => {
                      const { cx, cy, index, value } = dotProps;
                      if (index !== hafalanTrendData.length - 1 || cx == null || cy == null) {
                        return <svg key={`hafalan-dot-${index}`} />;
                      }
                      const formattedVal = `${String(value ?? 0).replace('.', ',')} ${satuanHafalan}`;
                      return (
                        <g key={`hafalan-last-${index}`}>
                          <circle cx={cx} cy={cy} r={3.5} fill="#5085EA" />
                          <text
                            x={cx - 4}
                            y={cy - 16}
                            textAnchor="end"
                            fill="#0f172a"
                            fontSize={12}
                            fontWeight={600}
                          >
                            {formattedVal}
                          </text>
                        </g>
                      );
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          BARIS 4: SANTRI PERLU PERHATIAN (TABEL SELEBAR HALAMAN, 10 TERATAS)
      ===================================================================== */}
      <div id="santri-perlu-perhatian" className="card overflow-hidden">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-3 border-b border-slate-200">
          <div>
            <h2 className="judul-bagian">Santri perlu perhatian</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {santriPerluPerhatian.totalNeedingAttention} santri dengan alpa terbanyak
              {santriPerluPerhatian.totalNeedingAttention > 10 && !showAllAttention ? ' · 10 teratas' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (santriPerluPerhatian.totalNeedingAttention > 10) {
                setShowAllAttention(!showAllAttention);
              } else {
                navigate('/app/attendance-book');
              }
            }}
            className="btn btn-secondary btn-sm"
          >
            {santriPerluPerhatian.totalNeedingAttention > 10 && showAllAttention
              ? '10 teratas'
              : 'Lihat semua'}
          </button>
        </div>

        {santriPerluPerhatian.items.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="judul-bagian">
              Tidak ada santri dengan catatan alpa atau terlambat
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Seluruh santri aktif memiliki catatan kehadiran tertib pada periode ini.
            </p>
          </div>
        ) : (
          <>
          <ul className="divide-y divide-slate-100 md:hidden">
            {santriPerluPerhatian.items.map((item) => (
              <li key={item.id}>
                <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                  onClick={() => navigate(`/app/attendance-book?search=${encodeURIComponent(item.nama)}`)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{namaRapi(item.nama)}</span>
                    <span className="block truncate text-xs text-slate-500">{item.kelas} · {item.halaqahNama}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block text-sm font-medium text-slate-900">{item.alpa} alpa</span>
                    <span className="block text-xs text-slate-500">hadir {item.attRate}%</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="wadah-tabel hidden md:block">
            <TabelUrut className="tabel tabel-kartu">
              <thead>
                <tr>
                  <th>Santri</th>
                  <th>Halaqah</th>
                  <th className="text-right">Alpa</th>
                  <th className="text-right">Terlambat</th>
                  <th className="text-right">Izin / sakit</th>
                  <th>Kehadiran</th>
                </tr>
              </thead>
              <tbody>
                {santriPerluPerhatian.items.map((item) => {
                  const labelKelas =
                    item.kelas && item.kelas !== '-'
                      ? String(item.kelas).toLowerCase().startsWith('kelas')
                        ? item.kelas
                        : `Kelas ${item.kelas}`
                      : item.marhalah;
                  return (
                    <tr
                      key={item.id}
                      onClick={() =>
                        navigate(`/app/attendance-book?search=${encodeURIComponent(item.nama)}`)
                      }
                      className="cursor-pointer"
                    >
                      <td data-label="Santri">
                        <div>
                          <div className="font-medium text-slate-900">
                            {namaRapi(item.nama)}
                          </div>
                          <div className="text-xs text-slate-500">{labelKelas}</div>
                        </div>
                      </td>
                      <td data-label="Halaqah">
                        <div>
                          <div className="text-slate-700">{item.halaqahNama}</div>
                          <div className="text-xs text-slate-500">
                            {namaRapi(item.musammiNama)}
                          </div>
                        </div>
                      </td>
                      <td data-label="Alpa" className="text-right tabular-nums">
                        {item.alpa > 0 ? (
                          <span className="font-semibold text-slate-900">{item.alpa}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td data-label="Terlambat" className="text-right tabular-nums">
                        {item.terlambat > 0 ? (
                          <span className="text-slate-700">{item.terlambat}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td data-label="Izin / sakit" className="text-right tabular-nums">
                        {item.izin + item.sakit > 0 ? (
                          <span className="text-slate-700">
                            {item.izin} / {item.sakit}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td data-label="Kehadiran">
                        <div className="flex items-center justify-end sm:justify-start gap-3">
                          <div className="w-24 sm:w-32 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-slate-400 h-1.5 rounded-full"
                              style={{ width: `${item.attRate}%` }}
                            />
                          </div>
                          <span className="text-sm font-medium text-slate-800 tabular-nums w-10 text-right">
                            {item.attRate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TabelUrut>
          </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Dashboard;


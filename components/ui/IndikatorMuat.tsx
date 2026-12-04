import React from 'react';

export interface SpinnerRingProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const UKURAN_SPINNER: Record<NonNullable<SpinnerRingProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-7 h-7',
};

/**
 * Cincin putar vektor yang halus dengan trek samar dan ujung membulat.
 * Menggunakan warna currentColor / brand biru agar seragam di tombol, kartu, dan bilah status.
 */
export const SpinnerRing: React.FC<SpinnerRingProps> = ({
  size = 'sm',
  className = 'text-blue-600',
}) => (
  <svg
    className={`animate-spin shrink-0 ${UKURAN_SPINNER[size]} ${className}`}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="12"
      r="9.5"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeOpacity="0.16"
    />
    <path
      d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Garis progres tipis (2.5px) di tepi paling atas layar saat data sedang dimuat/disegarkan.
 * Ringan, tidak mengganggu tampilan, dan tidak menggeser tata letak halaman.
 */
export const BilahProgresAtas: React.FC<{ aktif: boolean }> = ({ aktif }) => {
  if (!aktif) return null;
  return (
    <div
      className="fixed top-0 inset-x-0 z-[70] h-[2.5px] bg-blue-600/10 overflow-hidden pointer-events-none print:hidden"
      aria-hidden="true"
    >
      <div className="h-full w-2/5 rounded-r-full bg-gradient-to-r from-blue-500 via-blue-600 to-blue-500 bilah-muat-gerak" />
    </div>
  );
};

/**
 * Indikator melayang ringkas di sudut bawah saat data latar belakang sedang disiapkan
 * (mis. riwayat semester penuh, rekap evaluasi/ujian, atau penyegaran SWR).
 */
export const IndikatorSinkronisasi: React.FC<{
  aktif: boolean;
  label: string;
}> = ({ aktif, label }) => {
  if (!aktif) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-1/2 md:left-auto md:right-5 -translate-x-1/2 md:translate-x-0 z-50 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white/95 backdrop-blur-sm px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm animate-in fade-in duration-200 print:hidden"
    >
      <SpinnerRing size="xs" className="text-blue-600" />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
};

/**
 * Kartu muat data terstruktur untuk menggantikan konten tabel/daftar selagi data pertama dimuat.
 * Menampilkan garis progres tipis di tepi atas kartu, label tenang, dan kerangka baris proporsional.
 */
export const KartuMuatData: React.FC<{
  label?: string;
  rows?: number;
}> = ({ label = 'Memuat data…', rows = 4 }) => {
  const jumlahBaris = Math.max(1, Math.min(rows, 10));
  const lebarUtama = ['w-44', 'w-52', 'w-36', 'w-48', 'w-40'];
  const lebarSub = ['w-28', 'w-24', 'w-32', 'w-20', 'w-28'];

  return (
    <div
      role="status"
      aria-live="polite"
      className="card overflow-hidden animate-in fade-in duration-200"
    >
      {/* Garis progres halus di sisi atas kartu */}
      <div className="h-[2px] w-full bg-slate-100 overflow-hidden" aria-hidden="true">
        <div className="h-full w-2/5 bg-blue-600/80 rounded-r-full bilah-muat-gerak" />
      </div>

      {/* Kepala status muat yang tenang dan rapi */}
      <div className="flex items-center gap-2.5 px-4 py-3 sm:px-5 border-b border-slate-100">
        <SpinnerRing size="sm" className="text-blue-600" />
        <span className="text-sm font-medium text-slate-600">{label}</span>
      </div>

      {/* Kerangka baris tabel proporsional */}
      <div className="divide-y divide-slate-100">
        {Array.from({ length: jumlahBaris }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div
                className={`h-3.5 rounded-md kerangka-muat max-w-full ${lebarUtama[idx % lebarUtama.length]}`}
              />
              <div
                className={`h-2.5 rounded-md kerangka-muat max-w-full opacity-75 ${lebarSub[idx % lebarSub.length]}`}
              />
            </div>
            <div className="hidden sm:block h-3.5 w-20 rounded-md kerangka-muat shrink-0" />
            <div className="h-7 w-16 rounded-lg kerangka-muat shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Kerangka Dasbor utama yang selaras dengan tata letak 4 kartu KPI + grafik 2 kolom,
 * sehingga perpindahan dari loading ke data terasa mulus tanpa lompatan tata letak.
 */
export const SkeletonDasbor: React.FC<{ label?: string }> = ({
  label = 'Menyiapkan beranda…',
}) => (
  <div
    role="status"
    aria-live="polite"
    className="space-y-5 pb-12 max-w-[1400px] mx-auto animate-in fade-in duration-200"
  >
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-6 w-56 rounded-lg kerangka-muat" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <SpinnerRing size="xs" className="text-blue-600" />
          <span>{label}</span>
        </div>
      </div>
      <div className="hidden sm:block h-9 w-40 rounded-lg kerangka-muat" />
    </div>

    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card p-4 sm:p-5 space-y-3">
          <div className="h-3 w-24 rounded-md kerangka-muat" />
          <div className="h-7 w-20 rounded-md kerangka-muat" />
          <div className="h-2.5 w-32 rounded-md kerangka-muat opacity-75" />
        </div>
      ))}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      <div className="lg:col-span-8 card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-4 w-44 rounded-md kerangka-muat" />
          <div className="h-7 w-28 rounded-lg kerangka-muat" />
        </div>
        <div className="h-52 w-full rounded-lg kerangka-muat" />
      </div>
      <div className="lg:col-span-4 card p-5 space-y-3.5">
        <div className="h-4 w-36 rounded-md kerangka-muat" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-1">
            <div className="space-y-1.5 flex-1">
              <div className="h-3.5 w-3/4 rounded-md kerangka-muat" />
              <div className="h-2.5 w-1/2 rounded-md kerangka-muat opacity-75" />
            </div>
            <div className="h-6 w-12 rounded-md kerangka-muat shrink-0" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

/**
 * Layar muat awal aplikasi yang bersih, simpel, dan rapi saat memeriksa sesi pengguna.
 */
export const LayarMuatAwal: React.FC<{ label?: string }> = ({
  label = 'Menyiapkan ruang kerja…',
}) => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-screen w-full items-center justify-center bg-slate-50 px-6"
  >
    <div className="w-full max-w-[260px] text-center space-y-4">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
        <SpinnerRing size="md" className="text-blue-600" />
      </div>
      <div className="space-y-2.5">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        <div className="mx-auto h-1 w-40 overflow-hidden rounded-full bg-slate-200/80" aria-hidden="true">
          <div className="h-full w-2/5 rounded-full bg-blue-600 bilah-muat-gerak" />
        </div>
      </div>
    </div>
  </div>
);

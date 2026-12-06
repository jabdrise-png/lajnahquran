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
      <div className="h-full w-2/5 rounded-r-full bg-blue-600 bilah-muat-gerak" />
    </div>
  );
};

/**
 * Status penyegaran data latar (hanya untuk pembaca layar; tampilan memakai BilahProgresAtas)
 * (mis. riwayat semester penuh, rekap evaluasi/ujian, atau penyegaran SWR).
 */
export const IndikatorSinkronisasi: React.FC<{
  aktif: boolean;
  label: string;
}> = ({ aktif, label }) => {
  // Tampilan cukup garis tipis di atas layar (BilahProgresAtas); isi halaman tidak ditutupi.
  // Keterangan tetap diumumkan ke pembaca layar.
  if (!aktif) return null;
  return <span role="status" aria-live="polite" className="sr-only">{label}</span>;
};

/**
 * Kartu muat data terstruktur untuk menggantikan konten tabel/daftar selagi data pertama dimuat.
 * Menampilkan garis progres tipis di tepi atas kartu, label tenang, dan kerangka baris proporsional.
 */
export const KartuMuatData: React.FC<{
  label?: string;
  rows?: number;
}> = ({ label = 'Memuat data…', rows = 4 }) => (
  <div role="status" aria-live="polite" className="card overflow-hidden animate-in fade-in duration-200">
    <span className="sr-only">{label}</span>
    <div className="divide-y divide-slate-100" aria-hidden="true">
      {Array.from({ length: Math.max(1, rows) }, (_, idx) => (
        <div key={idx} className="flex items-center gap-4 px-4 py-4 sm:px-5">
          <div className="h-9 w-9 shrink-0 rounded-full kerangka-muat" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className={`h-3.5 max-w-full rounded-lg kerangka-muat ${['w-48', 'w-60', 'w-40', 'w-56'][idx % 4]}`} />
            <div className={`h-2.5 max-w-full rounded-lg kerangka-muat ${['w-28', 'w-20', 'w-32', 'w-24'][idx % 4]}`} />
          </div>
          <div className="hidden h-7 w-16 shrink-0 rounded-lg kerangka-muat sm:block" />
        </div>
      ))}
    </div>
  </div>
);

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
        <span className="sr-only">{label}</span>
        <div className="h-3 w-72 max-w-full rounded-lg kerangka-muat" aria-hidden="true" />
      </div>
      <div className="hidden sm:block h-9 w-40 rounded-lg kerangka-muat" />
    </div>

    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card p-4 sm:p-5 space-y-3">
          <div className="h-3 w-24 rounded-lg kerangka-muat" />
          <div className="h-7 w-20 rounded-lg kerangka-muat" />
          <div className="h-2.5 w-32 rounded-lg kerangka-muat opacity-75" />
        </div>
      ))}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      <div className="lg:col-span-8 card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-4 w-44 rounded-lg kerangka-muat" />
          <div className="h-7 w-28 rounded-lg kerangka-muat" />
        </div>
        <div className="h-52 w-full rounded-lg kerangka-muat" />
      </div>
      <div className="lg:col-span-4 card p-5 space-y-3.5">
        <div className="h-4 w-36 rounded-lg kerangka-muat" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-1">
            <div className="space-y-1.5 flex-1">
              <div className="h-3.5 w-3/4 rounded-lg kerangka-muat" />
              <div className="h-2.5 w-1/2 rounded-lg kerangka-muat opacity-75" />
            </div>
            <div className="h-6 w-12 rounded-lg kerangka-muat shrink-0" />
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
  label = 'Memuat aplikasi…',
}) => (
  <div role="status" aria-live="polite" className="flex min-h-screen w-full items-center justify-center bg-white px-6">
    <span className="sr-only">{label}</span>
    <div className="flex flex-col items-center gap-4">
      <img src="/icons/icon-192.png" alt="" width={64} height={64} className="h-16 w-16 rounded-xl" />
      <p className="text-base font-medium text-slate-900">Lajnah Quran</p>
      <div className="h-[3px] w-28 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full w-2/5 rounded-full bg-blue-600 bilah-muat-gerak" />
      </div>
    </div>
  </div>
);

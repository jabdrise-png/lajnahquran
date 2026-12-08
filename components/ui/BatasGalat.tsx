// Paket 11 · bila sebuah halaman gagal ditampilkan, tampilkan pesan ramah (bukan layar putih) dan laporkan galatnya.
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { laporGalat } from '../../lib/laporGalat';

interface Status { galat: Error | null }

export default class BatasGalat extends React.Component<{ children: React.ReactNode }, Status> {
  declare readonly props: Readonly<{ children: React.ReactNode }>;
  state: Status = { galat: null };

  static getDerivedStateFromError(galat: Error): Status { return { galat }; }

  componentDidCatch(galat: Error, info: React.ErrorInfo) {
    void laporGalat(galat, info.componentStack ? `Komponen:${info.componentStack.slice(0, 1500)}` : undefined);
  }

  render() {
    if (!this.state.galat) return this.props.children;
    // Berkas aplikasi lama setelah pembaruan (chunk tidak ditemukan) cukup dimuat ulang.
    const versiLama = /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(this.state.galat.message);
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="card max-w-md p-6 text-center">
          <AlertTriangle size={28} className="mx-auto text-amber-500" />
          <h1 className="mt-3 text-base font-semibold text-slate-900">{versiLama ? 'Aplikasi baru saja diperbarui' : 'Halaman ini gagal ditampilkan'}</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {versiLama ? 'Muat ulang untuk memakai versi terbaru.' : 'Kendala ini sudah tercatat otomatis untuk diperbaiki. Silakan muat ulang halaman.'}
          </p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => window.location.reload()}><RotateCcw size={15} /> Muat ulang</button>
        </div>
      </div>
    );
  }
}

/**
 * Paket 33 (UI/UX) · Pola "menu daftar → halaman bagian" (list-detail, Material Design 3).
 * Dipakai halaman pengaturan yang terdiri dari beberapa bagian berbeda dan jarang dibuka
 * (Pengaturan, Referensi, Target & Periode, Pengaturan Nilai, Notifikasi Telegram).
 *  - HP (< 1024 px): daftar dulu; ketuk → halaman bagian dengan tombol kembali. Nama bagian
 *    tampil di bilah atas (lib/judulLayar), tidak diulang di isi.
 *  - Laptop: daftar di kiri, isi bagian di kanan. Bagian aktif ditandai di daftar; tanpa judul ganda.
 * Tab tetap dipakai untuk 2–5 cara melihat data yang sama (bukan komponen ini).
 */
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHeader } from './SaaSPrimitives';
import { aturJudulLayar } from '../../lib/judulLayar';

export interface BagianMenu {
  k: string;
  t: string;
  ket: string;
  isi: () => React.ReactNode;
  grup?: string;
}

const MEDIA_LEBAR = '(min-width: 1024px)';

/** true bila layar selebar laptop (≥ 1024 px). */
export function useLayarLebar(): boolean {
  const cek = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(MEDIA_LEBAR).matches : true);
  const [lebar, setLebar] = useState<boolean>(cek);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MEDIA_LEBAR);
    const ubah = () => setLebar(mq.matches);
    ubah();
    mq.addEventListener?.('change', ubah);
    return () => mq.removeEventListener?.('change', ubah);
  }, []);
  return lebar;
}

export const MenuDaftar: React.FC<{ items: BagianMenu[]; aktif?: string; onPilih: (k: string) => void }> = ({ items, aktif, onPilih }) => {
  const grup = Array.from(new Set(items.map((i) => i.grup || '')));
  return (
    <div className="space-y-4">
      {grup.map((g) => (
        <div key={g || 'utama'}>
          {g && <p className="mb-2 px-1 text-xs font-medium text-slate-500">{g}</p>}
          <nav className="card overflow-hidden lg:rounded-none lg:border-0" aria-label={g || 'Bagian'}>
            <ul className="divide-y divide-slate-100 lg:space-y-1 lg:divide-y-0">
              {items.filter((i) => (i.grup || '') === g).map((it) => {
                const on = aktif === it.k;
                return (
                  <li key={it.k}>
                    <button type="button" onClick={() => onPilih(it.k)} aria-current={on ? 'page' : undefined}
                      className={`relative flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition-colors lg:min-h-0 lg:rounded-lg lg:px-3 lg:py-2 ${on ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-medium ${on ? 'text-slate-900' : 'text-slate-700'}`}>{it.t}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{it.ket}</span>
                      </span>
                      <ChevronRight size={18} className="shrink-0 text-slate-400 lg:hidden" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      ))}
    </div>
  );
};

export const HalamanBermenu: React.FC<{
  /** Jalur dasar halaman, mis. "/app/settings". Bagian dibuka di `${dasar}/${k}`. */
  dasar: string;
  judul: string;
  ket: string;
  items: BagianMenu[];
  aksi?: React.ReactNode;
  /** Bagian terpilih; bila tidak diisi diambil dari parameter rute `:bagian`. */
  bagian?: string;
}> = ({ dasar, judul, ket, items, aksi, bagian: bagianProp }) => {
  const params = useParams();
  const navigate = useNavigate();
  const lebar = useLayarLebar();
  const kunci = bagianProp ?? params.bagian;
  const it = items.find((x) => x.k === kunci);
  const pilih = (k: string) => navigate(`${dasar}/${k}`);

  useEffect(() => {
    aturJudulLayar(!lebar && it ? it.t : null);
    return () => aturJudulLayar(null);
  }, [lebar, it?.t]);

  if (lebar) {
    const aktif = it || items[0];
    return (
      <div className="space-y-5 pb-12">
        <PageHeader title={judul} description={ket} actions={aksi} />
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
          <div className="lg:sticky lg:top-4"><MenuDaftar items={items} aktif={aktif?.k} onPilih={pilih} /></div>
          <div className="min-w-0 space-y-4">{aktif?.isi()}</div>
        </div>
      </div>
    );
  }
  if (!it) {
    return (
      <div className="space-y-5 pb-12">
        <PageHeader title={judul} description={ket} actions={aksi} />
        <MenuDaftar items={items} onPilih={pilih} />
      </div>
    );
  }
  return (
    <div className="space-y-3 pb-12">
      <button type="button" className="btn btn-ghost -ml-3 px-3" onClick={() => navigate(dasar)}><ChevronLeft size={18} />{judul}</button>
      <div className="space-y-4">{it.isi()}</div>
    </div>
  );
};

/**
 * Tab untuk 2–5 cara melihat data yang sama. Di HP (< 640 px) tampil sebagai pilihan tarik-turun
 * agar tidak terpotong; di layar lebih lebar tetap baris tab.
 */
export const TabResponsif: React.FC<{
  label: string;
  pilihan: { k: string; t: React.ReactNode; teks?: string }[];
  aktif: string;
  onPilih: (k: string) => void;
  className?: string;
}> = ({ label, pilihan, aktif, onPilih, className = '' }) => (
  <div className={className}>
    <label className="block sm:hidden">
      <span className="field-label">{label}</span>
      <select className="field" value={aktif} onChange={(e) => onPilih(e.target.value)}>
        {pilihan.map((p) => <option key={p.k} value={p.k}>{p.teks ?? (typeof p.t === 'string' ? p.t : p.k)}</option>)}
      </select>
    </label>
    <div className="tabs hidden sm:inline-flex" role="tablist" aria-label={label}>
      {pilihan.map((p) => (
        <button key={p.k} type="button" role="tab" aria-selected={p.k === aktif} className={`tab ${p.k === aktif ? 'tab-aktif' : ''}`} onClick={() => onPilih(p.k)}>{p.t}</button>
      ))}
    </div>
  </div>
);

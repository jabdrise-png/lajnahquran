// Pemberitahuan di layar (toast) untuk semua pesan NotificationStore.
// Riwayat tetap tersimpan di lonceng header; komponen ini hanya menampilkan pesan baru.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { NotificationStore, type AppNotification } from '../../lib/NotificationStore';

type Jenis = AppNotification['type'];

const GAYA: Record<Jenis, { ikon: typeof Info; warna: string; garis: string; judul: string }> = {
  success: { ikon: CheckCircle2, warna: 'text-emerald-600', garis: 'bg-emerald-500', judul: 'Berhasil' },
  error: { ikon: AlertCircle, warna: 'text-red-600', garis: 'bg-red-500', judul: 'Gagal' },
  info: { ikon: Info, warna: 'text-blue-600', garis: 'bg-blue-500', judul: 'Info' },
};

/** Lama tampil (ms): pesan galat lebih lama agar sempat dibaca. */
export const lamaTampil = (jenis: Jenis) => (jenis === 'error' ? 8000 : 4000);
const MAKS_TAMPIL = 3;

const ItemPemberitahuan: React.FC<{ n: AppNotification; tutup: (id: string) => void }> = ({ n, tutup }) => {
  const g = GAYA[n.type] || GAYA.info;
  const Ikon = g.ikon;
  const lama = lamaTampil(n.type);
  const [jeda, setJeda] = useState(false);
  const sisa = useRef(lama);
  const mulai = useRef(Date.now());

  useEffect(() => {
    if (jeda) return undefined;
    mulai.current = Date.now();
    const t = window.setTimeout(() => tutup(n.id), sisa.current);
    return () => {
      window.clearTimeout(t);
      sisa.current = Math.max(500, sisa.current - (Date.now() - mulai.current));
    };
  }, [jeda, n.id, tutup]);

  return (
    <div
      role={n.type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setJeda(true)}
      onMouseLeave={() => setJeda(false)}
      className="pointer-events-auto relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
    >
      <div className="flex items-start gap-3 p-3.5 pr-10">
        <Ikon size={20} className={`mt-0.5 shrink-0 ${g.warna}`} />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-800">{g.judul}</div>
          <div className="mt-0.5 break-words text-sm text-slate-600">{n.message}</div>
        </div>
      </div>
      <button
        type="button"
        aria-label="Tutup pemberitahuan"
        onClick={() => tutup(n.id)}
        className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        <X size={16} />
      </button>
      <div className="h-1 bg-slate-100">
        <div
          className={`h-1 ${g.garis} lq-toast-garis`}
          style={{ animationDuration: `${lama}ms`, animationPlayState: jeda ? 'paused' : 'running' }}
        />
      </div>
    </div>
  );
};

const PemberitahuanLayar: React.FC = () => {
  const [daftar, setDaftar] = useState<AppNotification[]>([]);
  const terakhir = useRef<{ pesan: string; waktu: number }>({ pesan: '', waktu: 0 });

  const tutup = useCallback((id: string) => {
    setDaftar((d) => d.filter((x) => x.id !== id));
    NotificationStore.markAsRead(id);
  }, []);

  useEffect(() => NotificationStore.subscribeBaru((n) => {
    // Lewati pesan kembar yang datang beruntun (mis. dua handler melaporkan galat yang sama).
    const kini = Date.now();
    const kunci = `${n.type}|${n.message}`;
    if (terakhir.current.pesan === kunci && kini - terakhir.current.waktu < 2000) return;
    terakhir.current = { pesan: kunci, waktu: kini };
    setDaftar((d) => [n, ...d].slice(0, MAKS_TAMPIL));
  }), []);

  if (daftar.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed left-3 right-3 top-3 z-[70] flex flex-col gap-2 sm:left-auto sm:right-5 sm:top-20 sm:w-96 print:hidden"
    >
      <style>{`@keyframes lqToastGaris{from{width:100%}to{width:0%}}.lq-toast-garis{width:100%;animation-name:lqToastGaris;animation-timing-function:linear;animation-fill-mode:forwards}`}</style>
      {daftar.map((n) => <ItemPemberitahuan key={n.id} n={n} tutup={tutup} />)}
    </div>
  );
};

export default PemberitahuanLayar;

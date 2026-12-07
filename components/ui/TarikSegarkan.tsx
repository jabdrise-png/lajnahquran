/**
 * Tarik ke bawah untuk menyegarkan (HP/tablet layar sentuh), juga di aplikasi terpasang (PWA) yang tidak
 * punya fitur bawaan ini. Dipasang di dalam wadah gulir halaman (Admin: <main>, musammi': dokumen).
 * Hanya aktif bila halaman berada di paling atas, tidak ada jendela (modal) terbuka, dan tarikan dimulai
 * bukan dari daftar yang bisa digulir sendiri. Memuat ulang data halaman (fetchData), bukan seluruh aplikasi.
 */
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { SpinnerRing } from './IndikatorMuat';

const AMBANG = 72;
const MAKS = 110;

function wadahGulir(el: HTMLElement | null): HTMLElement | null {
  const main = el?.closest('main') as HTMLElement | null;
  if (main) {
    const oy = getComputedStyle(main).overflowY;
    if (oy === 'auto' || oy === 'scroll') return main;
  }
  return null; // dokumen
}

const posisiAtas = (w: HTMLElement | null) => (w ? w.scrollTop : (document.scrollingElement?.scrollTop ?? window.scrollY));

/** Ada elemen di antara titik sentuh dan wadah yang sedang tergulir ke bawah (daftar dalam, tabel, dsb.) */
function dalamGulirLain(target: EventTarget | null, wadah: HTMLElement | null): boolean {
  let el = target as HTMLElement | null;
  while (el && el !== wadah && el !== document.body) {
    if (el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return false;
}

const TarikSegarkan: React.FC = () => {
  const { fetchData } = useSupabaseData();
  const jangkar = useRef<HTMLSpanElement>(null);
  const [tarik, setTarik] = useState(0);
  const [sibuk, setSibuk] = useState(false);
  const mulaiY = useRef<number | null>(null);
  const tarikRef = useRef(0);
  const sibukRef = useRef(false);

  useEffect(() => {
    const wadah = wadahGulir(jangkar.current);
    const sasaran: HTMLElement | Window = wadah || window;
    const mulai = (e: TouchEvent) => {
      mulaiY.current = null;
      if (sibukRef.current || e.touches.length !== 1) return;
      if (posisiAtas(wadah) > 0 || document.querySelector('[role="dialog"]')) return;
      if (dalamGulirLain(e.target, wadah)) return;
      mulaiY.current = e.touches[0].clientY;
    };
    const gerak = (e: TouchEvent) => {
      if (mulaiY.current === null) return;
      const dy = e.touches[0].clientY - mulaiY.current;
      if (dy <= 0 || posisiAtas(wadah) > 0) { tarikRef.current = 0; setTarik(0); return; }
      // Tarikan diperlambat agar terasa seperti karet
      const t = Math.min(MAKS, dy * 0.5);
      tarikRef.current = t;
      setTarik(t);
    };
    const selesai = async () => {
      const t = tarikRef.current;
      mulaiY.current = null;
      tarikRef.current = 0;
      if (t < AMBANG) { setTarik(0); return; }
      sibukRef.current = true;
      setSibuk(true);
      setTarik(AMBANG * 0.75);
      try { await fetchData(); } catch { /* galat sudah ditampilkan oleh fetchData */ }
      finally {
        sibukRef.current = false;
        setSibuk(false);
        setTarik(0);
      }
    };
    sasaran.addEventListener('touchstart', mulai as EventListener, { passive: true });
    sasaran.addEventListener('touchmove', gerak as EventListener, { passive: true });
    sasaran.addEventListener('touchend', selesai as EventListener);
    sasaran.addEventListener('touchcancel', selesai as EventListener);
    return () => {
      sasaran.removeEventListener('touchstart', mulai as EventListener);
      sasaran.removeEventListener('touchmove', gerak as EventListener);
      sasaran.removeEventListener('touchend', selesai as EventListener);
      sasaran.removeEventListener('touchcancel', selesai as EventListener);
    };
  }, [fetchData]);

  const siap = tarik >= AMBANG;
  return (
    <>
      <span ref={jangkar} aria-hidden="true" className="hidden" />
      {(tarik > 0 || sibuk) && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center print:hidden"
          style={{ transform: `translateY(${Math.max(8, tarik - 20)}px)`, transition: mulaiY.current === null ? 'transform 180ms ease' : 'none' }}>
          <div role="status" aria-live="polite"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-600">
            {sibuk ? <SpinnerRing size="sm" className="text-blue-600" />
              : <RefreshCw size={18} style={{ transform: `rotate(${tarik * 3}deg)`, opacity: siap ? 1 : 0.6 }} />}
            <span className="sr-only">{sibuk ? 'Menyegarkan data…' : siap ? 'Lepas untuk menyegarkan' : 'Tarik untuk menyegarkan'}</span>
          </div>
        </div>
      )}
    </>
  );
};

export default TarikSegarkan;

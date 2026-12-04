/**
 * Fase 7 · Halaman dimuat saat dibuka (code-splitting per rute).
 * Bila file halaman versi lama sudah tidak ada setelah deploy baru (galat "Failed to fetch
 * dynamically imported module"), aplikasi dimuat ulang SEKALI agar mengambil versi terbaru.
 */
import React from 'react';
import { SpinnerRing } from '../components/ui/IndikatorMuat';

const KUNCI = 'lq:muat-ulang-chunk';

export function lazyHalaman<T extends React.ComponentType<any>>(impor: () => Promise<{ default: T }>) {
  return React.lazy(async () => {
    try {
      const m = await impor();
      try { sessionStorage.removeItem(KUNCI); } catch { /* abaikan */ }
      return m;
    } catch (e: any) {
      const pesan = String(e?.message || e);
      const chunkHilang = /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|Loading chunk|MIME type|text\/html|module script/i.test(pesan);
      let sudah = false;
      try { sudah = sessionStorage.getItem(KUNCI) === '1'; } catch { /* abaikan */ }
      if (chunkHilang && !sudah) {
        try { sessionStorage.setItem(KUNCI, '1'); } catch { /* abaikan */ }
        try {
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
        } catch { /* abaikan */ }
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined);
      }
      throw e;
    }
  });
}

/** Tampilan ringan & rapi selagi halaman dimuat. */
export const MemuatHalaman: React.FC = () => (
  <div className="flex min-h-[42vh] items-center justify-center px-4" role="status" aria-live="polite">
    <div className="flex flex-col items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
        <SpinnerRing size="sm" className="text-blue-600" />
      </div>
      <span className="text-xs font-medium text-slate-500">Memuat halaman…</span>
    </div>
  </div>
);

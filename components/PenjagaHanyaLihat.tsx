import { useEffect } from 'react';
import { sembunyikanAksiTulis, tampilkanKembaliAksiTulis } from '../lib/hanyaLihat';

/**
 * Paket 35: selama sesi bantuan "Hanya lihat", tombol yang mengubah data disembunyikan
 * di seluruh halaman lembaga (termasuk dialog). Database tetap menjadi penjaga utamanya.
 */
export default function PenjagaHanyaLihat({ aktif }: { aktif: boolean }) {
  useEffect(() => {
    if (!aktif || typeof document === 'undefined') return;
    const akar = document.body;
    let antre = 0;
    const pindai = () => {
      antre = 0;
      sembunyikanAksiTulis(akar);
    };
    pindai();
    const pengamat = new MutationObserver(() => {
      if (!antre) antre = window.requestAnimationFrame(pindai);
    });
    pengamat.observe(akar, { childList: true, subtree: true, characterData: true });
    return () => {
      pengamat.disconnect();
      if (antre) window.cancelAnimationFrame(antre);
      tampilkanKembaliAksiTulis(akar);
    };
  }, [aktif]);
  return null;
}

/** Paket 29: di tablet (768–1023 px) menu samping otomatis ringkas (ikon saja) agar konten tidak sempit.
 *  Pengguna tetap bisa membuka/menutupnya; pilihan itu berlaku sampai lebar layar berpindah kelompok. */
import { useEffect, useState } from 'react';

const diTablet = () => typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;

export function useSidebarRingkas(): [boolean, (v: boolean) => void] {
  const [ringkas, setRingkas] = useState<boolean>(diTablet);
  useEffect(() => {
    let tablet = diTablet();
    const ubah = () => {
      const kini = diTablet();
      if (kini !== tablet) { tablet = kini; setRingkas(kini); }
    };
    window.addEventListener('resize', ubah);
    return () => window.removeEventListener('resize', ubah);
  }, []);
  return [ringkas, setRingkas];
}

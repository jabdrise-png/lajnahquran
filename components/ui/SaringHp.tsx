/** Filter tambahan: di laptop tampil biasa, di HP dilipat di balik satu tombol "Filter". */
import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
const SaringHp: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [buka, setBuka] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary w-full max-sm:col-span-full sm:hidden" aria-expanded={buka} onClick={() => setBuka(!buka)}>
        <SlidersHorizontal size={16} /> {buka ? 'Tutup filter' : 'Filter'}
      </button>
      <div className={buka ? 'contents' : 'hidden sm:contents'}>{children}</div>
    </>
  );
};
export default SaringHp;

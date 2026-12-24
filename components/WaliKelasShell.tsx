/**
 * Paket 16 · tampilan untuk peran Wali Kelas: satu halaman utama (Kelas Saya), tanpa menu lembaga.
 * Hak akses tetap dijaga server (rpc_kelas_saya); kerangka ini hanya menyederhanakan tampilan.
 */
import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, MoreVertical, Repeat, User } from 'lucide-react';
import { labelPeran } from '../lib/activeRole';
import { logoAplikasi } from '../types/landingPage';
import { useAcademicYear } from '../lib/AcademicYearContext';
import { LOGO_PRODUK, NAMA_PRODUK, judulTab } from '../lib/merek';
import { useNamaSingkatLembaga, useTampilkanMerek } from '../lib/merekMuat';

const WaliKelasShell: React.FC<{
  userName?: string; orgName?: string; orgLogo?: string; onLogout: () => void;
  availableRoles?: string[]; onSwitchRole?: (role: string) => void; children: React.ReactNode;
}> = ({ userName, orgName, orgLogo, onLogout, availableRoles = [], onSwitchRole, children }) => {
  // Paket 26: judul tab & merek kecil (bisa dimatikan per lembaga)
  const { selectedAcademicYear } = useAcademicYear();
  const tampilkanMerek = useTampilkanMerek(selectedAcademicYear?.organization_id || null);
  const namaSingkat = useNamaSingkatLembaga(selectedAcademicYear?.organization_id || null);
  useEffect(() => { document.title = judulTab('Kelas Saya', namaSingkat || orgName, tampilkanMerek); }, [orgName, namaSingkat, tampilkanMerek]);
  return (
  <div className="min-h-screen bg-slate-100 text-slate-900 print:bg-white">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <img src={orgLogo || logoAplikasi} alt="" className="h-8 w-8 rounded-lg object-contain" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
        <Link to="/app/kelas-saya" className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{orgName || 'Lembaga'}</div>
          <div className="truncate text-xs text-slate-500">Wali Kelas · {userName || '-'}</div>
        </Link>
        {/* layar lebar: tombol terlihat; HP: satu menu */}
        <div className="hidden items-center gap-2 sm:flex">
          {availableRoles.length > 1 && onSwitchRole && (
            <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Ganti peran" value="wali_kelas" onChange={(e) => onSwitchRole(e.target.value)}>
              {availableRoles.map((r) => <option key={r} value={r}>{labelPeran(r)}</option>)}
            </select>
          )}
          <Link to="/app/profile" className="btn btn-secondary btn-sm"><User size={15} /> Profil</Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}><LogOut size={15} /> Keluar</button>
        </div>
        <details className="relative sm:hidden">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Menu"><MoreVertical size={20} /></summary>
          <div className="absolute right-0 mt-1 w-52 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
            <Link to="/app/profile" className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50"><User size={16} /> Profil saya</Link>
            {availableRoles.length > 1 && onSwitchRole && availableRoles.filter((r) => r !== 'wali_kelas').map((r) => (
              <button key={r} type="button" className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={() => onSwitchRole(r)}><Repeat size={16} /> Masuk sebagai {labelPeran(r)}</button>
            ))}
            <button type="button" className="flex w-full items-center gap-2.5 border-t border-slate-100 px-3.5 py-2.5 text-left text-sm text-red-700 hover:bg-red-50" onClick={onLogout}><LogOut size={16} /> Keluar</button>
          </div>
        </details>
      </div>
    </header>
    <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
    {tampilkanMerek && (
      <footer className="mx-auto flex max-w-6xl items-center justify-center gap-1.5 px-4 pb-6 text-xs text-slate-400 print:hidden">
        <img src={LOGO_PRODUK} alt="" className="h-4 w-4" />
        <a href="/" target="_blank" rel="noreferrer" className="font-medium text-slate-500 hover:text-slate-700">{NAMA_PRODUK}</a>
        <span>·</span>
        <a href="/#faq" target="_blank" rel="noreferrer" className="hover:text-slate-600">Bantuan</a>
      </footer>
    )}
  </div>
  );
};

export default WaliKelasShell;

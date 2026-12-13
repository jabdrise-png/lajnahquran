/**
 * Paket 16 · tampilan untuk peran Wali Kelas: satu halaman utama (Kelas Saya), tanpa menu lembaga.
 * Hak akses tetap dijaga server (rpc_kelas_saya); kerangka ini hanya menyederhanakan tampilan.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, User } from 'lucide-react';
import { labelPeran } from '../lib/activeRole';
import { logoAplikasi } from '../types/landingPage';

const WaliKelasShell: React.FC<{
  userName?: string; orgName?: string; orgLogo?: string; onLogout: () => void;
  availableRoles?: string[]; onSwitchRole?: (role: string) => void; children: React.ReactNode;
}> = ({ userName, orgName, orgLogo, onLogout, availableRoles = [], onSwitchRole, children }) => (
  <div className="min-h-screen bg-slate-100 text-slate-900 print:bg-white">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <img src={orgLogo || logoAplikasi} alt="" className="h-8 w-8 rounded-lg object-contain" />
        <Link to="/app/kelas-saya" className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{orgName || 'Lembaga'}</div>
          <div className="truncate text-xs text-slate-500">Wali Kelas · {userName || '-'}</div>
        </Link>
        {availableRoles.length > 1 && onSwitchRole && (
          <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Ganti peran" value="wali_kelas" onChange={(e) => onSwitchRole(e.target.value)}>
            {availableRoles.map((r) => <option key={r} value={r}>{labelPeran(r)}</option>)}
          </select>
        )}
        <Link to="/app/profile" className="btn btn-secondary btn-sm" title="Profil saya"><User size={15} /><span className="hidden sm:inline">Profil</span></Link>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout} title="Keluar"><LogOut size={15} /><span className="hidden sm:inline">Keluar</span></button>
      </div>
    </header>
    <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
  </div>
);

export default WaliKelasShell;

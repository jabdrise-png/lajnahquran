/**
 * Paket 16 · akun Wali Kelas: admin membuat undangan dari halaman Wali Kelas.
 * Undangan berupa tautan sekali pakai (sama seperti undangan Musammi'); admin menyalin & mengirimkannya.
 * Wali kelas yang masuk hanya melihat "Kelas Saya" (santri kelasnya, hanya lihat).
 */
import { createPortal } from 'react-dom';
import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

export const UndangWaliKelasDialog: React.FC<{ waliKelasId: number; nama: string; kelas: string; onTutup: (terkirim: boolean) => void }> = ({ waliKelasId, nama, kelas, onTutup }) => {
  const [email, setEmail] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<{ tautan: string; sandi: string | null } | null>(null);
  const sah = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const kirim = async () => {
    setSibuk(true); setGalat(null);
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const resp = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email: email.trim(), fullName: nama, role: 'wali_kelas', waliKelasId }),
      });
      const r = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(r?.error || `Gagal membuat undangan (status ${resp.status}).`);
      setHasil({ tautan: `${window.location.origin}${r?.inviteAcceptPath || '/invite'}`, sandi: r?.temporaryPassword || null });
    } catch (e) { setGalat(e instanceof Error ? e.message : String(e)); } finally { setSibuk(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-slate-900">Buat akun wali kelas</h2>
        <p className="mt-1 text-sm text-slate-600">{nama} · Kelas {kelas}</p>
        {hasil ? (
          <div className="mt-4 space-y-3 text-sm">
            <p className="text-slate-700">Undangan dibuat. Kirimkan tautan ini ke {nama} (mis. lewat WhatsApp). Tautan berlaku 7 hari.</p>
            <div className="flex gap-2">
              <input readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs" value={hasil.tautan} aria-label="Tautan undangan" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigator.clipboard?.writeText(hasil.tautan)}><Copy size={14} /> Salin</button>
            </div>
            <p className="text-xs text-slate-600">Kirim tautan ini ke wali kelas. Akun baru membuat kata sandinya sendiri; akun yang sudah ada cukup masuk dengan kata sandinya.</p>
            {hasil.sandi && <p className="text-xs text-slate-600">Kata sandi sementara: <span className="font-mono">{hasil.sandi}</span></p>}
            <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={() => onTutup(true)}>Selesai</button></div>
          </div>
        ) : (<>
          <label className="field-label mt-4 block">Email
            <input type="email" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@contoh.com" />
          </label>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Wali kelas membuat kata sandi sendiri lewat tautan undangan (atau masuk dengan Google).</li>
            <li>Hanya bisa melihat santri kelas {kelas}. Tidak bisa mengubah data.</li>
            <li>Akses bisa ditangguhkan kapan saja dari halaman Pengguna.</li>
          </ul>
          {galat && <p className="mt-3 text-sm text-red-700">{galat}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => onTutup(false)}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={!sah || sibuk} onClick={kirim}>{sibuk ? 'Membuat…' : 'Buat undangan'}</button>
          </div>
        </>)}
      </div>
    </div>,
    document.body
  );
};

export default UndangWaliKelasDialog;

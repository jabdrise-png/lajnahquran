/**
 * Paket 16 · akun Wali Kelas: admin membuat undangan dari halaman Wali Kelas.
 * Undangan berupa tautan sekali pakai (sama seperti undangan Musammi'); admin menyalin & mengirimkannya.
 * Wali kelas yang masuk hanya melihat "Kelas Saya" (santri kelasnya, hanya lihat).
 */
import Modal from './Modal';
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

  return (
    <Modal isOpen onClose={() => onTutup(Boolean(hasil))} title="Buat akun wali kelas" maxWidth="md">
      <div className="space-y-4 text-sm">
        <p className="text-slate-500">{nama} · Kelas {kelas}</p>
        {hasil ? (<>
          <p className="text-slate-700">Undangan dibuat. Kirim tautan ini ke {nama}, misalnya lewat WhatsApp. Berlaku 7 hari.</p>
          <div className="flex gap-2">
            <input readOnly className="field" value={hasil.tautan} aria-label="Tautan undangan" />
            <button type="button" className="btn btn-secondary shrink-0" onClick={() => navigator.clipboard?.writeText(hasil.tautan)}><Copy size={16} /> Salin</button>
          </div>
          <p className="field-bantuan">Akun baru membuat kata sandinya sendiri. Akun yang sudah ada cukup masuk dengan kata sandinya.</p>
          {hasil.sandi && <p className="field-bantuan">Kata sandi sementara: <span className="font-mono">{hasil.sandi}</span></p>}
          <div className="kaki-dialog"><button type="button" className="btn btn-primary" onClick={() => onTutup(true)}>Selesai</button></div>
        </>) : (<>
          <label className="block"><span className="field-label">Email</span>
            <input type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@contoh.com" />
          </label>
          <p className="field-bantuan">Wali kelas membuat kata sandinya sendiri, dan hanya bisa melihat santri kelas {kelas}.</p>
          {galat && <p className="text-red-700" role="alert">{galat}</p>}
          <div className="kaki-dialog">
            <button type="button" className="btn btn-secondary" onClick={() => onTutup(false)}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={!sah || sibuk} onClick={kirim}>{sibuk ? 'Membuat…' : 'Buat undangan'}</button>
          </div>
        </>)}
      </div>
    </Modal>
  );
};

export default UndangWaliKelasDialog;

/**
 * Sambungkan Telegram wali kelas: kode acak WK… dari server, tautan bot t.me/…?start=KODE.
 * Wali kelas cukup membuka tautan sekali (atau mengirim kodenya ke bot), tanpa membuat akun.
 */
import React, { useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import Modal from '../Modal';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';

const tampilKode = (k: string) => (k.length === 8 ? `${k.slice(0, 2)}-${k.slice(2)}` : k);

async function salin(teks: string, pesan: string) {
  try {
    await navigator.clipboard.writeText(teks);
    NotificationStore.addNotification(pesan, 'success');
  } catch {
    NotificationStore.addNotification('Gagal menyalin. Salin manual dari kotak teks.', 'error');
  }
}

const SambungTelegramWali: React.FC<{ wali: { id: number; nama: string; kelas?: string } | null; onTutup: () => void }> = ({ wali, onTutup }) => {
  const { appSettings, orgName } = useSupabaseData() as unknown as { appSettings?: { key: string; value: string }[]; orgName?: string };
  const bot = ((appSettings || []).find((s) => s.key === 'TELEGRAM_BOT_USERNAME')?.value || '').trim().replace(/^@/, '');
  const [kode, setKode] = useState('');
  const [memuat, setMemuat] = useState(false);

  const muat = async (baru = false) => {
    if (!wali) return;
    setMemuat(true);
    try {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: string; error: unknown }> })
        .rpc('rpc_wali_kelas_kode', { p_id: wali.id, p_baru: baru });
      if (error) throw error;
      setKode(data);
    } catch (e) {
      tampilkanError(e, 'Gagal membuat kode sambung');
    } finally {
      setMemuat(false);
    }
  };
  useEffect(() => { setKode(''); if (wali) muat(false); }, [wali?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const tautan = bot && kode ? `https://t.me/${bot}?start=${kode}` : '';
  const undangan = `Assalamu'alaikum, ${wali?.nama || ''}.\nAgar menerima laporan kehadiran kelas ${wali?.kelas || ''} dari ${orgName || 'lembaga'} lewat Telegram, buka tautan ini lalu tekan Mulai:\n${tautan || `(kirim kode ${tampilKode(kode)} ke bot lembaga)`}`;

  return (
    <Modal isOpen={!!wali} onClose={onTutup} title={`Sambungkan Telegram · ${wali?.nama || ''}`} maxWidth="lg">
      <div className="space-y-4">
        <p className="keterangan">Kirim tautan ini ke {wali?.nama}. Cukup sekali, tanpa membuat akun. Statusnya berubah menjadi tersambung setelah ia menekan Mulai.</p>
        {!bot && (
          <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            Username bot belum diatur. Isi di Pengaturan › Integrasi Telegram agar tautan bisa dibuat; sementara itu kode tetap bisa dikirim ke bot.
          </div>
        )}
        {tautan && (
          <div>
            <label className="field-label" htmlFor="tautan-wk">Tautan bot</label>
            <div className="flex gap-2">
              <input id="tautan-wk" className="field font-mono text-sm" readOnly value={tautan} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-secondary" aria-label="Salin tautan" onClick={() => salin(tautan, 'Tautan disalin.')}><Copy /></button>
            </div>
          </div>
        )}
        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          {memuat ? 'Membuat kode…' : <>Cara lain: buka {bot ? <b>@{bot}</b> : 'bot Telegram lembaga'}, lalu kirim kode <b className="font-mono text-slate-900">{tampilKode(kode)}</b>.</>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
          <button type="button" className="btn btn-ghost" disabled={memuat} onClick={() => muat(true)}><RefreshCw /> Buat kode baru</button>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" disabled={!kode} onClick={() => salin(undangan, 'Pesan undangan disalin.')}>Salin pesan undangan</button>
            <button type="button" className="btn btn-primary" onClick={onTutup}>Selesai</button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default SambungTelegramWali;

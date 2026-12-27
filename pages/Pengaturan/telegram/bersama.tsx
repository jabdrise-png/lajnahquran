/**
 * Notifikasi Telegram · bagian bersama semua tab (komponen aplikasi yang sudah ada + kelas resmi).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Checkbox, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { supabase } from '../../../lib/supabaseClient';
import { tampilkanError } from '../../../lib/pesanError';
import { terjemahGalat } from '../../../lib/telegramPesan';

export interface PengaturanTelegram {
  setoran_aktif: boolean; setoran_template: string;
  mingguan_aktif: boolean; mingguan_otomatis?: boolean; mingguan_hari: number; mingguan_jam: number; mingguan_template: string;
  periode_aktif: boolean; periode_otomatis: boolean; periode_template: string;
  harian_aktif: boolean; harian_chat_id: string | null; harian_per: 'marhalah' | 'gabung';
  harian_opsi: { statistik?: boolean; tidak_hadir?: boolean; terlambat?: boolean; musammi?: boolean; kelas?: boolean };
}

export interface KonteksTab {
  set: PengaturanTelegram | null;
  simpanSet: (patch: Partial<PengaturanTelegram>, pesanOk?: string) => Promise<boolean>;
  siap: boolean | null;
  muatStatus: () => void;
}

export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase as any).rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Tanggal lokal YYYY-MM-DD (tanpa geser zona waktu). */
export const tglLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const tambahHari = (tgl: string, n: number) => {
  const d = new Date(`${tgl}T12:00:00`);
  d.setDate(d.getDate() + n);
  return tglLokal(d);
};
export const tglPendek = (v?: string | null) =>
  v ? new Date(v.length <= 10 ? `${v}T12:00:00` : v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '';
export const jamPendek = (v?: string | null) =>
  v ? new Date(v).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';

export const JENIS_LABEL: Record<string, string> = {
  setoran: 'Setoran', kehadiran_mingguan: 'Kehadiran mingguan', progres_periode: 'Progres periode',
  ringkasan_harian: 'Ringkasan harian', pesan_bebas: 'Pesan bebas', uji: 'Pesan uji',
  wali_kelas_harian: 'Wali kelas · harian', wali_kelas_periode: 'Wali kelas · periode',
};

export const Toolbar: React.FC<{ kiri: React.ReactNode; children?: React.ReactNode }> = ({ kiri, children }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
    <div className="text-sm text-slate-600">{kiri}</div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

export const SelSantri: React.FC<{ nama: string; ket?: string | null }> = ({ nama, ket }) => (
  <div className="min-w-0">
    <div className="font-medium text-slate-900 truncate">{nama}</div>
    {ket && <div className="keterangan">{ket}</div>}
  </div>
);

export const SelWali: React.FC<{ tertaut: boolean }> = ({ tertaut }) =>
  tertaut ? <span className="text-slate-600">Tertaut</span> : <StatusBadge label="Belum tertaut" tone="neutral" />;

/** Status kiriman satu pesan (atau belum ada). */
export const SelStatus: React.FC<{ status?: string | null; waktu?: string | null; galat?: string | null }> = ({ status, waktu, galat }) => {
  if (!status) return <span className="text-slate-400">Belum dikirim</span>;
  if (status === 'terkirim') return <StatusBadge label={`Terkirim ${tglPendek(waktu)}`.trim()} tone="info" />;
  if (status === 'antri' || status === 'proses') return <StatusBadge label="Menunggu" tone="warning" />;
  if (status === 'gagal') return <StatusBadge label={galat ? `Gagal: ${terjemahGalat(galat)}` : 'Gagal'} tone="danger" />;
  return <StatusBadge label="Dibatalkan" tone="neutral" />;
};

/** Pilihan baris tabel (checkbox). */
export function usePilihan(dapatDipilih: (string | number)[], awal?: (string | number)[]) {
  const [pilih, setPilih] = useState<Set<string>>(new Set((awal || []).map(String)));
  const boleh = useMemo(() => new Set(dapatDipilih.map(String)), [dapatDipilih]);
  const terpilih = useMemo(() => [...pilih].filter((k) => boleh.has(k)), [pilih, boleh]);
  const semua = boleh.size > 0 && terpilih.length === boleh.size;
  return {
    terpilih,
    ada: (k: string | number) => pilih.has(String(k)),
    ubah: (k: string | number, v: boolean) => setPilih((p) => { const n = new Set(p); if (v) n.add(String(k)); else n.delete(String(k)); return n; }),
    semua,
    ubahSemua: (v: boolean) => setPilih(v ? new Set(boleh) : new Set()),
    setel: (ks: (string | number)[]) => setPilih(new Set(ks.map(String))),
  };
}

export const CekSemua: React.FC<{ p: ReturnType<typeof usePilihan>; kosong?: boolean }> = ({ p, kosong }) => (
  <Checkbox checked={p.semua} disabled={kosong} onChange={(v) => p.ubahSemua(v)} />
);

/**
 * Pratinjau pesan per santri, bisa diedit. Perubahan disimpan di `ubahan` (hanya untuk pesan santri itu)
 * dan ikut dikirim. "Kembalikan ke templat" membuang perubahan.
 */
export const ModalPratinjau: React.FC<{
  buka: boolean; onTutup: () => void;
  daftar: { id: string; nama: string }[];
  mulai?: number;
  muat: (id: string) => Promise<string | null>;
  ubahan: Record<string, string>;
  setUbahan: (u: Record<string, string>) => void;
  keterangan?: string;
  bantuan?: string;
  bisaDiubah?: boolean;
}> = ({ buka, onTutup, daftar, mulai = 0, muat, ubahan, setUbahan, keterangan, bantuan, bisaDiubah = true }) => {
  const [i, setI] = useState(mulai);
  const [teks, setTeks] = useState('');
  const [asli, setAsli] = useState('');
  const [memuat, setMemuat] = useState(false);
  const item = daftar[i];
  useEffect(() => { if (buka) setI(Math.min(mulai, Math.max(0, daftar.length - 1))); }, [buka, mulai, daftar.length]);
  useEffect(() => {
    if (!buka || !item) return;
    let batal = false;
    setMemuat(true);
    muat(item.id)
      .then((t) => { if (batal) return; setAsli(t || ''); setTeks(ubahan[item.id] ?? t ?? ''); })
      .catch((e) => { if (!batal) tampilkanError(e, 'Gagal memuat pratinjau pesan'); })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka, item?.id]);
  const simpanKe = () => {
    if (!item) return ubahan;
    const n = { ...ubahan };
    if (teks.trim() && teks !== asli) n[item.id] = teks; else delete n[item.id];
    return n;
  };
  const pindah = (d: number) => { setUbahan(simpanKe()); setI((x) => Math.min(daftar.length - 1, Math.max(0, x + d))); };
  if (!buka) return null;
  return (
    <Modal isOpen={buka} onClose={onTutup} title={`Pratinjau pesan · ${item?.nama || ''}`} maxWidth="xl">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="keterangan">{ubahan[item?.id || ''] ? 'Pesan sudah diubah' : keterangan || 'Dikirim ke Telegram wali'}</span>
          {daftar.length > 1 && (
            <div className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Sebelumnya" disabled={i === 0} onClick={() => pindah(-1)}><ChevronLeft /></button>
              <span className="text-sm text-slate-600">{i + 1} dari {daftar.length}</span>
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Berikutnya" disabled={i >= daftar.length - 1} onClick={() => pindah(1)}><ChevronRight /></button>
            </div>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor="isi-pesan-tg">Isi pesan</label>
          <textarea id="isi-pesan-tg" className="field leading-relaxed" rows={18} value={memuat ? 'Memuat…' : teks} maxLength={4000}
            readOnly={!bisaDiubah || memuat} onChange={(e) => setTeks(e.target.value)} />
          {bisaDiubah && <p className="field-bantuan">{bantuan || 'Perubahan hanya berlaku untuk pesan santri ini. Untuk mengubah semua pesan, ubah templat di tab Pengaturan.'}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
          {bisaDiubah ? (
            <button type="button" className="btn btn-ghost" disabled={memuat || teks === asli} onClick={() => setTeks(asli)}><RotateCcw /> Kembalikan ke templat</button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={onTutup}>{bisaDiubah ? 'Batal' : 'Tutup'}</button>
            {bisaDiubah && <button type="button" className="btn btn-primary" disabled={memuat} onClick={() => { setUbahan(simpanKe()); onTutup(); }}>Simpan pesan</button>}
          </div>
        </div>
      </div>
    </Modal>
  );
};

/** Kelas & halaqah unik untuk filter. */
export const unik = (xs: (string | null | undefined)[]) =>
  [...new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));

/**
 * Fase 8 + Paket 35 · kartu "Langganan" untuk Admin lembaga (Pengaturan), info kuota santri (Data Santri),
 * dan penjelasan saat kuota penuh. Data dari rpc_langganan_saya; pembayaran dicatat Superadmin (transfer manual).
 */
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Copy, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { NotificationStore } from '../lib/NotificationStore';
import { LABEL_STATUS_LANGGANAN, rupiah, tanggalId, hargaPerBulan, nomorWa, type LanggananSaya } from '../lib/bisnis';
import { StatusBadge, type BadgeTone } from './ui/SaaSPrimitives';
import { Modal } from './ui/Dialog';

const NADA: Record<string, BadgeTone> = { aktif: 'success', segera_habis: 'warning', lewat: 'danger', belum_bayar: 'neutral' };

export function useLanggananSaya() {
  const { getOrgId } = useSupabaseData();
  const [data, setData] = useState<LanggananSaya | null>(null);
  useEffect(() => {
    let aktif = true;
    (async () => {
      const org = await getOrgId();
      if (!org) return;
      const { data: r, error } = await (supabase as any).rpc('rpc_langganan_saya', { p_org: org });
      if (aktif && !error) setData(r as LanggananSaya);
    })();
    return () => { aktif = false; };
  }, [getOrgId]);
  return data;
}

const salin = async (teks: string, label: string) => {
  try {
    await navigator.clipboard.writeText(teks);
    NotificationStore.addNotification(`${label} disalin.`, 'success');
  } catch {
    NotificationStore.addNotification(`Gagal menyalin ${label.toLowerCase()}.`, 'error');
  }
};

const Baris: React.FC<{ l: string; children: React.ReactNode }> = ({ l, children }) => (
  <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
    <dt className="text-sm text-slate-500">{l}</dt>
    <dd className="text-sm font-medium text-slate-900 sm:text-right">{children}</dd>
  </div>
);

/** Rekening & kontak pembayaran (diatur Superadmin di Pengaturan platform; bisa lebih dari satu rekening). */
export const InfoPembayaran: React.FC<{ l: LanggananSaya }> = ({ l }) => {
  const b = l.info_pembayaran || {};
  const rekening = (b.rekening || []).filter((r) => r && r.no_rekening);
  if (!rekening.length && !b.whatsapp && !b.email) {
    return <p className="text-sm text-slate-500">Hubungi pengelola aplikasi untuk cara pembayaran.</p>;
  }
  const pesanWa = `Assalamu'alaikum, saya Admin ${l.nama_lembaga || 'lembaga'} ingin konfirmasi pembayaran langganan Lajnah Quran.`;
  return (
    <div className="space-y-3">
      {rekening.map((r, i) => (
        <div key={`${r.no_rekening}-${i}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="min-w-0">
            <div className="text-xs text-slate-500">{r.bank || 'Rekening'}</div>
            <div className="text-base font-semibold tabular-nums text-slate-900">{r.no_rekening}</div>
            {r.atas_nama && <div className="text-sm text-slate-600">a.n. {r.atas_nama}</div>}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => salin(r.no_rekening, 'Nomor rekening')}>
            <Copy size={14} /> Salin
          </button>
        </div>
      ))}
      {(b.whatsapp || b.email) && (
        <div className="flex flex-wrap gap-2">
          {b.whatsapp && (
            <a className="btn btn-primary btn-sm" target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/${nomorWa(b.whatsapp)}?text=${encodeURIComponent(pesanWa)}`}>
              <MessageCircle size={14} /> Konfirmasi via WhatsApp
            </a>
          )}
          {b.email && <a className="btn btn-secondary btn-sm" href={`mailto:${b.email}`}>Email {b.email}</a>}
        </div>
      )}
    </div>
  );
};

export const KartuLangganan: React.FC<{ tanpaJudul?: boolean }> = () => {
  const l = useLanggananSaya();
  if (!l) return <div className="card card-body text-sm text-slate-500">Data langganan belum tersedia.</div>;
  const perBulan = hargaPerBulan(l);
  const harga = perBulan ? `${rupiah(perBulan)} per bulan` : null;
  return (
    <div className="space-y-4">
      <section className="card">
        <div className="card-header">
          <h2 className="judul-bagian">Paket {l.nama_paket || l.plan_id}</h2>
          <StatusBadge label={LABEL_STATUS_LANGGANAN[l.status_langganan]} tone={NADA[l.status_langganan]} />
        </div>
        <dl className="divide-y divide-slate-100 px-4 sm:px-5">
          <Baris l="Masa berlaku">
            {l.periode_aktif ? `${tanggalId(l.periode_aktif.mulai)} – ${tanggalId(l.periode_aktif.selesai)}` : l.langganan_sampai ? `sampai ${tanggalId(l.langganan_sampai)}` : 'Belum ada pembayaran'}
          </Baris>
          {l.periode_berikutnya && (
            <Baris l="Perpanjangan berikutnya">{tanggalId(l.periode_berikutnya.mulai)} – {tanggalId(l.periode_berikutnya.selesai)}</Baris>
          )}
          <Baris l="Santri aktif">
            <span className={l.melebihi_kuota || l.kuota_penuh ? 'text-red-700' : ''}>
              {l.batas_santri != null ? `${l.santri_aktif} dari ${l.batas_santri}` : `${l.santri_aktif} (tanpa batas)`}
            </span>
          </Baris>
          {harga && <Baris l="Harga">{harga}</Baris>}
        </dl>
      </section>
      <section className="card">
        <div className="card-header"><h2 className="judul-bagian">Pembayaran</h2></div>
        <div className="card-body space-y-3">
          <p className="text-sm text-slate-600">Transfer ke rekening berikut, lalu kirim bukti transfer agar masa langganan diperpanjang.</p>
          <InfoPembayaran l={l} />
        </div>
      </section>
    </div>
  );
};

/** Keterangan kuota di Data Santri + penjelasan saat kuota penuh (dibuka dari tombol Tambah Santri). */
export const PeringatanLangganan: React.FC = () => {
  const l = useLanggananSaya();
  if (!l) return null;
  const pesan: string[] = [];
  if (l.melebihi_kuota || l.kuota_penuh) pesan.push(`Kuota paket ${l.nama_paket || ''} penuh: ${l.santri_aktif} dari ${l.batas_santri} santri aktif. Santri baru belum bisa ditambahkan.`);
  if (l.status_langganan === 'lewat') pesan.push(`Masa langganan berakhir ${tanggalId(l.langganan_sampai)}.`);
  if (l.status_langganan === 'segera_habis') pesan.push(`Masa langganan berakhir ${tanggalId(l.langganan_sampai)}.`);
  if (!pesan.length) return null;
  return (
    <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span>{pesan.join(' ')}</span>
    </div>
  );
};

export const DialogKuotaPenuh: React.FC<{ l: LanggananSaya; isOpen: boolean; onClose: () => void }> = ({ l, isOpen, onClose }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Kuota santri penuh"
    footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Tutup</button>}>
    <div className="space-y-4 text-sm text-slate-700">
      <p>Paket <b>{l.nama_paket}</b> berisi paling banyak <b>{l.batas_santri} santri aktif</b>, dan sekarang sudah terisi <b>{l.santri_aktif}</b>.</p>
      <div>
        <p className="font-medium text-slate-900">Agar bisa menambah santri:</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>Nonaktifkan santri yang sudah lulus atau keluar (santri nonaktif tidak dihitung), atau</li>
          <li>Naik ke paket yang lebih besar — hubungi pengelola aplikasi.</li>
        </ul>
      </div>
      {l.info_pembayaran?.whatsapp && (
        <a className="btn btn-primary btn-sm" target="_blank" rel="noopener noreferrer"
          href={`https://wa.me/${nomorWa(l.info_pembayaran.whatsapp || '')}?text=${encodeURIComponent(`Assalamu'alaikum, saya Admin ${l.nama_lembaga || 'lembaga'} ingin naik paket Lajnah Quran.`)}`}>
          <MessageCircle size={14} /> Hubungi pengelola via WhatsApp
        </a>
      )}
    </div>
  </Modal>
);

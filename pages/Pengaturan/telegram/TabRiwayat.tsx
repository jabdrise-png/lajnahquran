/** Tab Riwayat: semua pesan (wali & grup), status, isi pesan, ulangi / batalkan. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw } from 'lucide-react';
import Modal from '../../../components/Modal';
import { EmptyState, LoadingState } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { supabase } from '../../../lib/supabaseClient';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { terjemahGalat } from '../../../lib/telegramPesan';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import { JENIS_LABEL, SelStatus, Toolbar, rpc, type KonteksTab } from './bersama';

interface Baris {
  id: string; santri_id: number | null; jenis: string; status: string; attempts: number; last_error: string | null;
  created_at: string; sent_at: string | null; meta: any; pesan?: string;
}
const waktu = (v: string) => new Date(v).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const TabRiwayat: React.FC<KonteksTab> = () => {
  const { allSantri, getOrgId } = useSupabaseData();
  const [jenis, setJenis] = useState('');
  const [hari, setHari] = useState('7');
  const [status, setStatus] = useState('');
  const [cari, setCari] = useState('');
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [lihat, setLihat] = useState<Baris | null>(null);

  const muat = useCallback(async () => {
    setBaris(null);
    try {
      const orgId = await getOrgId();
      let q = (supabase as any).from('notification_queue')
        .select('id, santri_id, jenis, status, attempts, last_error, created_at, sent_at, meta')
        .eq('organization_id', orgId)
        .gte('created_at', new Date(Date.now() - Number(hari) * 86400000).toISOString())
        .order('created_at', { ascending: false }).limit(500);
      if (jenis) q = q.eq('jenis', jenis);
      if (status) q = status === 'menunggu' ? q.in('status', ['antri', 'proses']) : q.eq('status', status);
      const { data, error } = await q;
      if (error) throw error;
      setBaris(data || []);
    } catch (e) { tampilkanError(e, 'Gagal memuat riwayat'); setBaris([]); }
  }, [getOrgId, jenis, hari, status]);
  useEffect(() => { muat(); }, [muat]);

  const nama = useMemo(() => new Map((allSantri as any[]).map((s) => [Number(s.id), s.nama as string])), [allSantri]);
  const tujuan = (b: Baris) => (b.santri_id ? nama.get(Number(b.santri_id)) || '-' : 'Grup');
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (baris || []).filter((b) => !q || tujuan(b).toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris, cari, nama]);

  const buka = async (b: Baris) => {
    try {
      const { data, error } = await (supabase as any).from('notification_queue').select('pesan').eq('id', b.id).maybeSingle();
      if (error) throw error;
      setLihat({ ...b, pesan: data?.pesan || '' });
    } catch (e) { tampilkanError(e, 'Gagal memuat isi pesan'); }
  };
  const aksi = async (fn: 'rpc_antrian_ulangi' | 'rpc_antrian_batal', b: Baris) => {
    if (fn === 'rpc_antrian_batal' && !(await konfirmasi({ title: 'Batalkan pesan ini?', description: `Pesan ${JENIS_LABEL[b.jenis] || b.jenis} untuk ${tujuan(b)} tidak akan dikirim.`, confirmLabel: 'Batalkan pesan' }))) return;
    try {
      await rpc(fn, { p_id: b.id });
      if (fn === 'rpc_antrian_ulangi') kirimAntrianSekarang();
      NotificationStore.addNotification(fn === 'rpc_antrian_ulangi' ? 'Pesan dikirim ulang.' : 'Pesan dibatalkan.', 'success');
      setLihat(null);
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal'); }
  };
  const kirimSekarang = async () => {
    const r = await kirimAntrianSekarang({ tunggu: true });
    if (r.ok) NotificationStore.addNotification(`Antrian diproses: ${r.data?.terkirim ?? 0} terkirim${r.data?.gagal ? `, ${r.data.gagal} gagal` : ''}.`, 'success');
    else NotificationStore.addNotification(r.error || 'Gagal memproses antrian.', 'error');
    muat();
  };
  const menunggu = (baris || []).filter((b) => ['antri', 'proses'].includes(b.status)).length;

  return (
    <>
      <div className="panel-filter"><div className="grid-filter">
        <select className="kontrol" value={jenis} onChange={(e) => setJenis(e.target.value)} aria-label="Jenis">
          <option value="">Semua jenis</option>{Object.entries(JENIS_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <select className="kontrol" value={hari} onChange={(e) => setHari(e.target.value)} aria-label="Rentang">
          <option value="1">24 jam terakhir</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option>
        </select>
        <select className="kontrol" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Semua status</option><option value="terkirim">Terkirim</option><option value="menunggu">Menunggu</option>
          <option value="gagal">Gagal</option><option value="batal">Dibatalkan</option>
        </select>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {baris === null ? <LoadingState rows={5} label="Memuat riwayat…" /> : tampil.length === 0
        ? <EmptyState title="Belum ada pesan" description="Pesan yang dikirim ke wali dan grup tampil di sini." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={<>{tampil.length} pesan{menunggu > 0 && <> · {menunggu} menunggu</>}</>}>
              {menunggu > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={kirimSekarang}><RefreshCw /> Kirim antrian sekarang</button>}
            </Toolbar>
            <div><table className="tabel tabel-kartu">
              <thead><tr><th>Waktu</th><th>Tujuan</th><th>Jenis</th><th>Status</th><th className="w-24"></th></tr></thead>
              <tbody>
                {tampil.map((b) => (
                  <tr key={b.id}>
                    <td data-label="Waktu">{waktu(b.created_at)}</td>
                    <td data-label="Tujuan"><span className="font-medium text-slate-900">{tujuan(b)}</span></td>
                    <td data-label="Jenis">{JENIS_LABEL[b.jenis] || b.jenis}</td>
                    <td data-label="Status"><SelStatus status={b.status} waktu={b.sent_at} galat={b.last_error} /></td>
                    <td data-label=""><button type="button" className="btn btn-ghost btn-sm" onClick={() => buka(b)}><Eye /> Lihat</button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        )}
      {lihat && (
        <Modal isOpen onClose={() => setLihat(null)} title={`${JENIS_LABEL[lihat.jenis] || lihat.jenis} · ${tujuan(lihat)}`} maxWidth="xl">
          <div className="space-y-4">
            <p className="keterangan">{waktu(lihat.created_at)}{lihat.last_error ? ` · ${terjemahGalat(lihat.last_error)}` : ''}</p>
            <textarea readOnly rows={16} className="field leading-relaxed" value={lihat.pesan} />
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
              {['antri', 'proses', 'gagal'].includes(lihat.status) && <button type="button" className="btn btn-ghost" onClick={() => aksi('rpc_antrian_batal', lihat)}>Batalkan pesan</button>}
              <button type="button" className="btn btn-secondary" onClick={() => setLihat(null)}>Tutup</button>
              {['gagal', 'batal'].includes(lihat.status) && <button type="button" className="btn btn-primary" onClick={() => aksi('rpc_antrian_ulangi', lihat)}><RefreshCw /> Kirim ulang</button>}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default TabRiwayat;

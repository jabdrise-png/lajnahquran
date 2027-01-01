/** Tab Riwayat: semua pesan (wali & grup), status, isi pesan, ulangi / batalkan. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw, Trash2, XCircle } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Checkbox, EmptyState, LoadingState } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { supabase } from '../../../lib/supabaseClient';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { terjemahGalat } from '../../../lib/telegramPesan';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import { CekSemua, JENIS_LABEL, SelStatus, Toolbar, rpc, usePilihan, type KonteksTab } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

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
  // Semua baris bisa dipilih: yang menunggu bisa dibatalkan, yang sudah selesai bisa dihapus
  const MENUNGGU = ['antri', 'proses'];
  const p = usePilihan(useMemo(() => tampil.map((b) => b.id), [tampil]));
  const dipilih = tampil.filter((b) => p.ada(b.id));
  const pilihMenunggu = dipilih.filter((b) => MENUNGGU.includes(b.status)).map((b) => b.id);
  const pilihSelesai = dipilih.filter((b) => !MENUNGGU.includes(b.status)).map((b) => b.id);
  const [sibuk, setSibuk] = useState(false);
  const jalankan = async (fn: 'rpc_antrian_batal_banyak' | 'rpc_antrian_hapus_banyak', ids: string[]) => {
    const batal = fn === 'rpc_antrian_batal_banyak';
    if (!ids.length) return;
    if (!(await konfirmasi(batal
      ? { title: `Batalkan ${ids.length} pesan yang menunggu?`, description: 'Pesan yang dibatalkan tidak akan dikirim. Bisa dikirim ulang nanti dari riwayat ini.', confirmLabel: `Batalkan ${ids.length} pesan` }
      : { title: `Hapus ${ids.length} riwayat pesan?`, description: 'Riwayat dihapus permanen untuk menghemat penyimpanan dan tidak bisa dikembalikan. Pesan yang sudah terkirim tetap ada di Telegram wali.', confirmLabel: `Hapus ${ids.length} riwayat` }))) return;
    setSibuk(true);
    try {
      const n = await rpc<number>(fn, { p_ids: ids });
      NotificationStore.addNotification(batal ? `${n} pesan dibatalkan.` : `${n} riwayat dihapus.`, 'success');
      p.ubahSemua(false);
      await muat();
    } catch (e) { tampilkanError(e, batal ? 'Gagal membatalkan pesan' : 'Gagal menghapus riwayat'); }
    finally { setSibuk(false); }
  };

  return (
    <>
      <div className="panel-filter"><div className="grid-filter">
        <SaringHp><select className="kontrol" value={jenis} onChange={(e) => setJenis(e.target.value)} aria-label="Jenis">
          <option value="">Semua jenis</option>{Object.entries(JENIS_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <select className="kontrol" value={hari} onChange={(e) => setHari(e.target.value)} aria-label="Rentang">
          <option value="1">24 jam terakhir</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option><option value="365">1 tahun terakhir</option>
        </select>
        <select className="kontrol" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Semua status</option><option value="terkirim">Terkirim</option><option value="menunggu">Menunggu</option>
          <option value="gagal">Gagal</option><option value="batal">Dibatalkan</option>
        </select></SaringHp>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {baris === null ? <LoadingState rows={5} label="Memuat riwayat…" /> : tampil.length === 0
        ? <EmptyState title="Belum ada pesan" description="Pesan yang dikirim ke wali dan grup tampil di sini." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={dipilih.length > 0
              ? <><span className="font-medium text-slate-900">{dipilih.length} dipilih</span> dari {tampil.length} pesan</>
              : <>{tampil.length} pesan{menunggu > 0 && <> · {menunggu} menunggu</>}</>}>
              {dipilih.length === 0 && menunggu > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={kirimSekarang}><RefreshCw /> Kirim antrian sekarang</button>}
              {pilihMenunggu.length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={sibuk} onClick={() => jalankan('rpc_antrian_batal_banyak', pilihMenunggu)}>
                  <XCircle /> Batalkan {pilihMenunggu.length} menunggu
                </button>
              )}
              {pilihSelesai.length > 0 && (
                <button type="button" className="btn btn-danger-soft btn-sm" disabled={sibuk} onClick={() => jalankan('rpc_antrian_hapus_banyak', pilihSelesai)}>
                  <Trash2 /> Hapus {pilihSelesai.length} riwayat
                </button>
              )}
            </Toolbar>
            <div><TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10"><CekSemua p={p} kosong={!tampil.length} /></th><th>Waktu</th><th>Tujuan</th><th>Jenis</th><th>Status</th><th className="w-24"></th></tr></thead>
              <tbody>
                {tampil.map((b) => (
                  <tr key={b.id}>
                    <td data-label=""><Checkbox checked={p.ada(b.id)} onChange={(v) => p.ubah(b.id, v)} /></td>
                    <td data-label="Waktu" className="whitespace-nowrap">{waktu(b.created_at)}</td>
                    <td data-label="Tujuan"><span className="font-medium text-slate-900">{tujuan(b)}</span></td>
                    <td data-label="Jenis">{JENIS_LABEL[b.jenis] || b.jenis}</td>
                    <td data-label="Status"><SelStatus status={b.status} waktu={b.sent_at} galat={b.last_error} /></td>
                    <td data-label=""><button type="button" className="btn btn-ghost btn-sm" onClick={() => buka(b)}><Eye /> Lihat</button></td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut></div>
          </div>
        )}
      {lihat && (
        <Modal isOpen onClose={() => setLihat(null)} title={`${JENIS_LABEL[lihat.jenis] || lihat.jenis} · ${tujuan(lihat)}`} maxWidth="xl">
          <div className="space-y-4">
            <p className="keterangan">{waktu(lihat.created_at)}{lihat.last_error ? ` · ${terjemahGalat(lihat.last_error)}` : ''}</p>
            <textarea readOnly rows={16} className="field leading-relaxed" value={lihat.pesan} />
            <div className="kaki-dialog flex-wrap">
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

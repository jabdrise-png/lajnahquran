/** Tab Setoran: pesan otomatis per setoran (Mode Harian), status kirim per hari, kirim ulang yang gagal. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Checkbox, EmptyState, LoadingState, Switch } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { supabase } from '../../../lib/supabaseClient';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { CekSemua, SelSantri, SelStatus, Toolbar, jamPendek, rpc, tambahHari, tglLokal, unik, usePilihan, type KonteksTab } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

interface Baris { id: string; santri_id: number; status: string; last_error: string | null; created_at: string; sent_at: string | null; meta: any }

const TabSetoran: React.FC<KonteksTab> = ({ set, simpanSet }) => {
  const { allSantri, halaqah: daftarHalaqah, getOrgId } = useSupabaseData();
  const [tanggal, setTanggal] = useState(tglLokal());
  const [halaqah, setHalaqah] = useState('');
  const [status, setStatus] = useState('');
  const [cari, setCari] = useState('');
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [mengirim, setMengirim] = useState(false);

  const muat = useCallback(async () => {
    setBaris(null);
    try {
      const orgId = await getOrgId();
      const { data, error } = await (supabase as any).from('notification_queue')
        .select('id, santri_id, status, last_error, created_at, sent_at, meta')
        .eq('organization_id', orgId).eq('jenis', 'setoran')
        .gte('created_at', new Date(`${tanggal}T00:00:00`).toISOString())
        .lt('created_at', new Date(`${tambahHari(tanggal, 1)}T00:00:00`).toISOString())
        .order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      setBaris(data || []);
    } catch (e) { tampilkanError(e, 'Gagal memuat pesan setoran'); setBaris([]); }
  }, [tanggal, getOrgId]);
  useEffect(() => { muat(); }, [muat]);

  const santri = useMemo(() => new Map((allSantri as any[]).map((s) => [Number(s.id), s])), [allSantri]);
  const namaHalaqah = useMemo(() => new Map((daftarHalaqah as any[]).map((h) => [Number(h.id), h.nama as string])), [daftarHalaqah]);
  const hNama = (b: Baris) => namaHalaqah.get(Number(b.meta?.halaqah_id)) || '';
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (baris || []).filter((b) => (!halaqah || hNama(b) === halaqah)
      && (!status || (status === 'menunggu' ? ['antri', 'proses'].includes(b.status) : b.status === status))
      && (!q || String(santri.get(Number(b.santri_id))?.nama || '').toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris, halaqah, status, cari, santri, namaHalaqah]);
  const bolehIds = useMemo(() => tampil.filter((b) => b.status === 'gagal').map((b) => b.id), [tampil]);
  const p = usePilihan(bolehIds);
  useEffect(() => { if (baris) p.setel(baris.filter((b) => b.status === 'gagal').map((b) => b.id)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [baris]);

  const hitung = (s: string[]) => (baris || []).filter((b) => s.includes(b.status)).length;
  const ulangi = async () => {
    setMengirim(true);
    try {
      for (const id of p.terpilih) await rpc('rpc_antrian_ulangi', { p_id: id });
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${p.terpilih.length} pesan dikirim ulang.`, 'success');
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal mengirim ulang'); }
    finally { setMengirim(false); }
  };

  return (
    <>
      <div className="card card-body">
        <Switch checked={Boolean(set?.setoran_aktif)} disabled={!set} onChange={(v) => simpanSet({ setoran_aktif: v })}
          label="Kirim otomatis setiap setoran" description="Pesan terkirim beberapa detik setelah musammi' menyimpan setoran (halaqah Mode Harian)." />
      </div>
      <div className="panel-filter"><div className="grid-filter">
        <label className="kontrol-label"><span>Tanggal</span>
          <input type="date" className="kontrol-dalam" value={tanggal} max={tglLokal()} onChange={(e) => e.target.value && setTanggal(e.target.value)} />
        </label>
        <SaringHp><select className="kontrol" value={halaqah} onChange={(e) => setHalaqah(e.target.value)} aria-label="Halaqah">
          <option value="">Semua halaqah</option>{unik((baris || []).map(hNama)).map((h) => <option key={h}>{h}</option>)}
        </select>
        <select className="kontrol" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Semua status</option><option value="terkirim">Terkirim</option><option value="menunggu">Menunggu</option><option value="gagal">Gagal</option>
        </select></SaringHp>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {baris === null ? <LoadingState rows={4} label="Memuat pesan setoran…" /> : tampil.length === 0
        ? <EmptyState title="Belum ada pesan setoran" description="Pesan muncul setelah setoran disimpan untuk santri yang walinya sudah tertaut." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={<>{hitung(['terkirim'])} terkirim · {hitung(['antri', 'proses'])} menunggu
              {hitung(['gagal']) > 0 && <> · <span className="text-red-700">{hitung(['gagal'])} gagal</span></>}</>}>
              {bolehIds.length > 0 && (
                <button type="button" className="btn btn-primary btn-sm" disabled={!p.terpilih.length || mengirim} onClick={ulangi}>
                  <RefreshCw /> {mengirim ? 'Mengirim…' : `Kirim ulang ${p.terpilih.length} yang dipilih`}
                </button>
              )}
            </Toolbar>
            <div><TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10"><CekSemua p={p} kosong={!bolehIds.length} /></th><th>Santri</th><th>Setoran</th><th>Waktu</th><th>Status</th></tr></thead>
              <tbody>
                {tampil.map((b) => {
                  const s = santri.get(Number(b.santri_id));
                  return (
                    <tr key={b.id}>
                      <td data-label=""><Checkbox checked={p.ada(b.id)} disabled={b.status !== 'gagal'} onChange={(v) => p.ubah(b.id, v)} /></td>
                      <td data-label="Santri"><SelSantri nama={s?.nama || '-'} ket={[s?.kelas, hNama(b)].filter(Boolean).join(' · ')} /></td>
                      <td data-label="Setoran">{b.meta?.ringkas || '–'}</td>
                      <td data-label="Waktu">{jamPendek(b.created_at)}</td>
                      <td data-label="Status"><SelStatus status={b.status} waktu={b.sent_at} galat={b.last_error} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </TabelUrut></div>
          </div>
        )}
    </>
  );
};

export default TabSetoran;

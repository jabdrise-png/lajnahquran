/** Tab Progres periode: laporan rinci sesuai form musammi', dikirim manual ke wali terpilih. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Send } from 'lucide-react';
import { Checkbox, EmptyState, LoadingState, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import { CekSemua, ModalPratinjau, SelSantri, SelStatus, SelWali, Toolbar, rpc, unik, usePilihan, type KonteksTab } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

interface Baris {
  santri_id: number; nama: string; kelas: string | null; halaqah: string | null; tertaut: boolean;
  ziyadah: number | null; murojaah: number | null; posisi: string | null; kelancaran: string | null;
  form_status: string; kirim_status: string | null; kirim_waktu: string | null;
}
const angka = (v: number | null) => (v === null || v === undefined ? '–' : `${String(Math.round(Number(v) * 100) / 100).replace('.', ',')} hlm`);

const TabPeriode: React.FC<KonteksTab> = ({ set }) => {
  const { evaluationPeriods } = useSupabaseData();
  const periode = useMemo(() => [...(evaluationPeriods as any[])].filter((x) => !x.needs_review)
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date))), [evaluationPeriods]);
  const [per, setPer] = useState('');
  useEffect(() => { if (!per && periode[0]) setPer(String(periode[0].id)); }, [periode, per]);
  const [halaqah, setHalaqah] = useState('');
  const [rekap, setRekap] = useState('');
  const [cari, setCari] = useState('');
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [ubahan, setUbahan] = useState<Record<string, string>>({});
  const [pratinjau, setPratinjau] = useState<number | null>(null);
  const [mengirim, setMengirim] = useState(false);

  const muat = useCallback(async () => {
    if (!per) { setBaris([]); return; }
    setBaris(null);
    try {
      setBaris((await rpc<Baris[]>('rpc_periode_daftar', { p_period: per })) || []);
      setUbahan({});
    } catch (e) { tampilkanError(e, 'Gagal memuat rekap periode'); setBaris([]); }
  }, [per]);
  useEffect(() => { muat(); }, [muat]);

  const lengkap = (b: Baris) => b.form_status === 'submitted';
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (baris || []).filter((b) => (!halaqah || b.halaqah === halaqah)
      && (!rekap || (rekap === 'lengkap') === lengkap(b)) && (!q || b.nama.toLowerCase().includes(q)));
  }, [baris, halaqah, rekap, cari]);
  const bolehIds = useMemo(() => tampil.filter((b) => b.tertaut && lengkap(b)).map((b) => b.santri_id), [tampil]);
  const p = usePilihan(bolehIds);
  useEffect(() => {
    if (baris) p.setel(baris.filter((b) => b.tertaut && lengkap(b) && b.kirim_status !== 'terkirim').map((b) => b.santri_id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris]);
  const belumDiisi = (baris || []).filter((b) => !lengkap(b)).length;

  const daftarPratinjau = useMemo(() => tampil.filter((b) => p.ada(b.santri_id)).map((b) => ({ id: String(b.santri_id), nama: b.nama })), [tampil, p.terpilih]);
  const kirim = async () => {
    const ids = p.terpilih.map(Number);
    if (!ids.length) return;
    if (!(await konfirmasi({ title: `Kirim laporan periode ke ${ids.length} wali?`, description: 'Pesan masuk antrian dan terkirim dalam beberapa detik.', confirmLabel: 'Kirim', tone: 'primary' }))) return;
    setMengirim(true);
    try {
      const r = await rpc<{ antri: number }>('rpc_kirim_periode_pilih', { p_period: per, p_santri: ids, p_ubahan: ubahan });
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${r.antri} laporan periode masuk antrian.`, 'success');
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal mengirim'); }
    finally { setMengirim(false); }
  };

  return (
    <>
      {set && !set.periode_aktif && (
        <div className="card card-body text-sm text-slate-600">Pesan progres periode dimatikan di tab Pengaturan.</div>
      )}
      <div className="panel-filter"><div className="grid-filter">
        <label className="kontrol-label"><span>Periode</span>
          <select className="kontrol-dalam" value={per} onChange={(e) => setPer(e.target.value)}>
            {!periode.length && <option value="">Belum ada periode</option>}
            {periode.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <SaringHp><select className="kontrol" value={halaqah} onChange={(e) => setHalaqah(e.target.value)} aria-label="Halaqah">
          <option value="">Semua halaqah</option>{unik((baris || []).map((b) => b.halaqah)).map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="kontrol" value={rekap} onChange={(e) => setRekap(e.target.value)} aria-label="Status rekap">
          <option value="">Semua status rekap</option><option value="lengkap">Lengkap</option><option value="belum">Belum diisi</option>
        </select></SaringHp>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {baris === null ? <LoadingState rows={5} label="Memuat rekap periode…" /> : tampil.length === 0
        ? <EmptyState title="Belum ada rekap" description="Rekap periode muncul setelah musammi' membuka form periode halaqahnya." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={<><span className="font-medium text-slate-900">{p.terpilih.length} dipilih</span> dari {tampil.length} santri
              {belumDiisi > 0 && <> · {belumDiisi} rekap belum diisi musammi'</>}
              {Object.keys(ubahan).length > 0 && <> · {Object.keys(ubahan).length} pesan diubah</>}</>}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!p.terpilih.length} onClick={() => setPratinjau(0)}><Eye /> Pratinjau</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!p.terpilih.length || mengirim || (set ? !set.periode_aktif : false)} onClick={kirim}>
                <Send /> {mengirim ? 'Mengirim…' : `Kirim ke ${p.terpilih.length} wali`}
              </button>
            </Toolbar>
            <div><TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10"><CekSemua p={p} kosong={!bolehIds.length} /></th><th>Santri</th><th>Capaian</th><th>Kelancaran</th><th>Rekap</th><th>Wali</th><th>Status</th></tr></thead>
              <tbody>
                {tampil.map((b) => (
                  <tr key={b.santri_id}>
                    <td data-label=""><Checkbox checked={p.ada(b.santri_id)} disabled={!b.tertaut || !lengkap(b)} onChange={(v) => p.ubah(b.santri_id, v)} /></td>
                    <td data-label="Santri"><SelSantri nama={b.nama} ket={[b.kelas, b.halaqah].filter(Boolean).join(' · ')} /></td>
                    <td data-label="Capaian">{lengkap(b)
                      ? <>Ziyadah {angka(b.ziyadah)} · Murojaah {angka(b.murojaah)}<div className="keterangan">Posisi {b.posisi || '–'}</div></>
                      : <span className="text-slate-400">–</span>}</td>
                    <td data-label="Kelancaran">{lengkap(b) ? b.kelancaran || '–' : '–'}</td>
                    <td data-label="Rekap">{lengkap(b) ? <span className="text-slate-600">Lengkap</span> : <StatusBadge label={b.form_status === 'draft' ? 'Draf' : 'Belum diisi'} tone="warning" />}</td>
                    <td data-label="Wali"><SelWali tertaut={b.tertaut} /></td>
                    <td data-label="Status"><SelStatus status={b.kirim_status} waktu={b.kirim_waktu} /></td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut></div>
          </div>
        )}
      <ModalPratinjau buka={pratinjau !== null} onTutup={() => setPratinjau(null)} daftar={daftarPratinjau} mulai={pratinjau ?? 0}
        muat={(id) => rpc<string>('rpc_pratinjau_periode', { p_period: per, p_santri: Number(id) })}
        ubahan={ubahan} setUbahan={setUbahan} />
    </>
  );
};

export default TabPeriode;

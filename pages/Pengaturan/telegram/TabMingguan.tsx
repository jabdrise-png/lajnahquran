/** Tab Kehadiran mingguan: kirim manual ke wali terpilih, isi pesan bisa diubah per santri. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Send } from 'lucide-react';
import { Checkbox, EmptyState, LoadingState } from '../../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import {
  CekSemua, ModalPratinjau, SelSantri, SelStatus, SelWali, Toolbar, rpc, tambahHari, tglLokal, unik, usePilihan, type KonteksTab,
} from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

interface Baris {
  santri_id: number; nama: string; kelas: string | null; halaqah: string | null; tertaut: boolean;
  hadir: number; total: number; rincian: { nama: string; n: number; hadir: boolean }[];
  kirim_status: string | null; kirim_waktu: string | null;
}

/** 8 minggu terakhir, berakhir pada hari kirim lembaga (bawaan Jumat). */
function daftarMinggu(hariAkhir: number) {
  const hariIni = new Date();
  const mundur = (hariIni.getDay() - hariAkhir + 7) % 7;
  let akhir = tambahHari(tglLokal(hariIni), -mundur);
  const out: { nilai: string; label: string }[] = [];
  for (let i = 0; i < 8; i++) {
    const mulai = tambahHari(akhir, -6);
    const fm = (t: string, opsi: Intl.DateTimeFormatOptions) => new Date(`${t}T12:00:00`).toLocaleDateString('id-ID', opsi);
    out.push({ nilai: akhir, label: `${fm(mulai, { day: 'numeric', month: 'short' })} – ${fm(akhir, { day: 'numeric', month: 'short', year: 'numeric' })}` });
    akhir = tambahHari(akhir, -7);
  }
  return out;
}

const TabMingguan: React.FC<KonteksTab> = ({ set }) => {
  const minggu = useMemo(() => daftarMinggu(set?.mingguan_hari ?? 5), [set?.mingguan_hari]);
  const [selesai, setSelesai] = useState(minggu[0].nilai);
  const [kelas, setKelas] = useState('');
  const [halaqah, setHalaqah] = useState('');
  const [cari, setCari] = useState('');
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [ubahan, setUbahan] = useState<Record<string, string>>({});
  const [pratinjau, setPratinjau] = useState<number | null>(null);
  const [mengirim, setMengirim] = useState(false);

  const muat = useCallback(async () => {
    setBaris(null);
    try {
      const d = await rpc<Baris[]>('rpc_mingguan_daftar', { p_selesai: selesai });
      setBaris(d || []);
      setUbahan({});
    } catch (e) { tampilkanError(e, 'Gagal memuat rekap kehadiran'); setBaris([]); }
  }, [selesai]);
  useEffect(() => { muat(); }, [muat]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (baris || []).filter((b) => (!kelas || b.kelas === kelas) && (!halaqah || b.halaqah === halaqah)
      && (!q || b.nama.toLowerCase().includes(q)));
  }, [baris, kelas, halaqah, cari]);
  const bolehIds = useMemo(() => tampil.filter((b) => b.tertaut && b.total > 0).map((b) => b.santri_id), [tampil]);
  const p = usePilihan(bolehIds);
  // Bawaan: yang tertaut, ada absensi, dan belum terkirim minggu ini
  useEffect(() => {
    if (baris) p.setel(baris.filter((b) => b.tertaut && b.total > 0 && b.kirim_status !== 'terkirim').map((b) => b.santri_id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris]);

  const daftarPratinjau = useMemo(() => tampil.filter((b) => p.ada(b.santri_id)).map((b) => ({ id: String(b.santri_id), nama: b.nama })), [tampil, p.terpilih]);
  const kirim = async () => {
    const ids = p.terpilih.map(Number);
    if (!ids.length) return;
    if (!(await konfirmasi({ title: `Kirim rekap kehadiran ke ${ids.length} wali?`, description: 'Pesan masuk antrian dan terkirim dalam beberapa detik.', confirmLabel: 'Kirim', tone: 'primary' }))) return;
    setMengirim(true);
    try {
      const r = await rpc<{ antri: number }>('rpc_kirim_mingguan_pilih', { p_selesai: selesai, p_santri: ids, p_ubahan: ubahan });
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${r.antri} pesan kehadiran mingguan masuk antrian.`, 'success');
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal mengirim'); }
    finally { setMengirim(false); }
  };

  const halaqahOpsi = useMemo(() => unik((baris || []).map((b) => b.halaqah)), [baris]);
  const kelasOpsi = useMemo(() => unik((baris || []).map((b) => b.kelas)), [baris]);

  return (
    <>
      {set && !set.mingguan_aktif && (
        <div className="card card-body text-sm text-slate-600">Pesan kehadiran mingguan dimatikan di tab Pengaturan.</div>
      )}
      <div className="panel-filter"><div className="grid-filter">
        <label className="kontrol-label"><span>Minggu</span>
          <select className="kontrol-dalam" value={selesai} onChange={(e) => setSelesai(e.target.value)}>
            {minggu.map((m) => <option key={m.nilai} value={m.nilai}>{m.label}</option>)}
          </select>
        </label>
        <SaringHp><select className="kontrol" value={kelas} onChange={(e) => setKelas(e.target.value)} aria-label="Kelas">
          <option value="">Semua kelas</option>{kelasOpsi.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="kontrol" value={halaqah} onChange={(e) => setHalaqah(e.target.value)} aria-label="Halaqah">
          <option value="">Semua halaqah</option>{halaqahOpsi.map((k) => <option key={k}>{k}</option>)}
        </select></SaringHp>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {baris === null ? <LoadingState rows={5} label="Memuat rekap kehadiran…" /> : tampil.length === 0
        ? <EmptyState title="Tidak ada santri" description="Tidak ada santri aktif yang cocok dengan filter." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={<><span className="font-medium text-slate-900">{p.terpilih.length} dipilih</span> dari {tampil.length} santri
              {Object.keys(ubahan).length > 0 && <> · {Object.keys(ubahan).length} pesan diubah</>}</>}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!p.terpilih.length} onClick={() => setPratinjau(0)}><Eye /> Pratinjau</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!p.terpilih.length || mengirim || (set ? !set.mingguan_aktif : false)} onClick={kirim}>
                <Send /> {mengirim ? 'Mengirim…' : `Kirim ke ${p.terpilih.length} wali`}
              </button>
            </Toolbar>
            <div><TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10"><CekSemua p={p} kosong={!bolehIds.length} /></th><th>Santri</th><th>Kehadiran</th><th>Wali</th><th>Status</th></tr></thead>
              <tbody>
                {tampil.map((b) => (
                  <tr key={b.santri_id}>
                    <td data-label=""><Checkbox checked={p.ada(b.santri_id)} disabled={!b.tertaut || b.total === 0} onChange={(v) => p.ubah(b.santri_id, v)} /></td>
                    <td data-label="Santri"><SelSantri nama={b.nama} ket={[b.kelas, b.halaqah].filter(Boolean).join(' · ')} /></td>
                    <td data-label="Kehadiran">
                      {b.total === 0 ? <span className="text-slate-400">Belum ada absensi</span> : b.rincian.map((r, i) => (
                        <span key={r.nama}>{i > 0 && ' · '}<span className={!r.hadir && /alpa|alpha|absen/i.test(r.nama) ? 'text-red-700 font-medium' : ''}>{r.nama} {r.n}</span></span>
                      ))}
                    </td>
                    <td data-label="Wali"><SelWali tertaut={b.tertaut} /></td>
                    <td data-label="Status"><SelStatus status={b.kirim_status} waktu={b.kirim_waktu} /></td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut></div>
          </div>
        )}
      <ModalPratinjau buka={pratinjau !== null} onTutup={() => setPratinjau(null)} daftar={daftarPratinjau} mulai={pratinjau ?? 0}
        muat={(id) => rpc<string>('rpc_pratinjau_mingguan', { p_santri: Number(id), p_selesai: selesai })}
        ubahan={ubahan} setUbahan={setUbahan} />
    </>
  );
};

export default TabMingguan;

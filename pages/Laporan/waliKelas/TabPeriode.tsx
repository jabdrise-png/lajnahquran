/**
 * Laporan Wali Kelas · Laporan periode: rentang tanggal bebas, pilih kelas, pratinjau & ubah pesan,
 * kirim ke Telegram wali kelas lewat antrian (tercatat di Notifikasi Telegram › Riwayat).
 */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Link2, Send } from 'lucide-react';
import { Checkbox, EmptyState, LoadingState, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { ModalPratinjau } from '../../Pengaturan/telegram/bersama';
import { fPersen, fSelisih, geserHari, rpc, tglLokal } from '../analitik/bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

interface Baris { id: number; nama: string; marhalah: string; kelas: string; tertaut: boolean; santri: number; persen: number | null; selisih: number | null; total: number }
type Cepat = 'bulan_lalu' | 'bulan_ini' | 'pekan_lalu' | '30' | 'pilih';

function rentangCepat(c: Cepat): [string, string] | null {
  const d = new Date();
  const hariIni = tglLokal();
  if (c === 'bulan_lalu') return [tglLokal(new Date(d.getFullYear(), d.getMonth() - 1, 1)), tglLokal(new Date(d.getFullYear(), d.getMonth(), 0))];
  if (c === 'bulan_ini') return [tglLokal(new Date(d.getFullYear(), d.getMonth(), 1)), hariIni];
  if (c === '30') return [geserHari(hariIni, -29), hariIni];
  if (c === 'pekan_lalu') {
    const senin = geserHari(hariIni, -(((d.getDay() + 6) % 7) + 7));
    return [senin, geserHari(senin, 6)];
  }
  return null;
}

const TabPeriode: React.FC<{ siap: boolean | null; sambungkan: (w: { id: number; nama: string; kelas: string }) => void; segar: number }> = ({ siap, sambungkan, segar }) => {
  const [cepat, setCepat] = useState<Cepat>('bulan_ini');
  const [mulai, setMulai] = useState(rentangCepat('bulan_ini')![0]);
  const [selesai, setSelesai] = useState(rentangCepat('bulan_ini')![1]);
  const [marhalah, setMarhalah] = useState('');
  const [daftar, setDaftar] = useState<Baris[] | null>(null);
  const [pilih, setPilih] = useState<number[]>([]);
  const [ubahan, setUbahan] = useState<Record<string, string>>({});
  const [pratinjau, setPratinjau] = useState<number | null>(null);
  const [mengirim, setMengirim] = useState(false);

  const gantiCepat = (c: Cepat) => {
    setCepat(c);
    const r = rentangCepat(c);
    if (r) { setMulai(r[0]); setSelesai(r[1]); }
  };

  const muat = useCallback(async () => {
    if (!mulai || !selesai || selesai < mulai) return;
    setDaftar(null);
    try {
      const d = await rpc<Baris[]>('rpc_wk_periode_daftar', { p_mulai: mulai, p_selesai: selesai });
      setDaftar(d || []);
      setPilih((p) => p.filter((id) => (d || []).some((x) => x.id === id && x.tertaut)));
      setUbahan({});
    } catch (e) {
      setDaftar([]);
      tampilkanError(e, 'Gagal memuat daftar wali kelas');
    }
  }, [mulai, selesai]);
  useEffect(() => { muat(); }, [muat, segar]);

  const daftarMarhalah = useMemo(() => [...new Set((daftar || []).map((x) => x.marhalah))].sort(), [daftar]);
  const tampil = (daftar || []).filter((x) => !marhalah || x.marhalah === marhalah);
  const bisaDipilih = tampil.filter((x) => x.tertaut).map((x) => x.id);
  const semua = bisaDipilih.length > 0 && bisaDipilih.every((id) => pilih.includes(id));
  const belum = tampil.filter((x) => !x.tertaut).length;

  const kirim = async () => {
    setMengirim(true);
    try {
      const r = await rpc<{ antri: number; dipilih: number }>('rpc_wk_kirim_periode', {
        p_mulai: mulai, p_selesai: selesai, p_wali_kelas: pilih, p_ubahan: ubahan,
      });
      NotificationStore.addNotification(`${r.antri} laporan masuk antrian dan sedang dikirim.`, 'success');
      setPilih([]);
      setUbahan({});
      kirimAntrianSekarang();
    } catch (e) {
      tampilkanError(e, 'Gagal mengirim laporan');
    } finally {
      setMengirim(false);
    }
  };

  const terpilih = (daftar || []).filter((x) => pilih.includes(x.id));
  const urutPratinjau = pratinjau === null ? [] : (terpilih.length ? terpilih : tampil).map((x) => ({ id: String(x.id), nama: `Kelas ${x.kelas} · ${x.nama}` }));

  return (
    <div className="space-y-4">
      <div className="panel-filter">
        <div className="grid-filter">
          <label className="kontrol-label"><span>Dari</span>
            <input type="date" className="kontrol-dalam" value={mulai} max={selesai} onChange={(e) => { setMulai(e.target.value); setCepat('pilih'); }} />
          </label>
          <label className="kontrol-label"><span>Sampai</span>
            <input type="date" className="kontrol-dalam" value={selesai} min={mulai} max={tglLokal()} onChange={(e) => { setSelesai(e.target.value); setCepat('pilih'); }} />
          </label>
          <label className="kontrol-label"><span>Cepat</span>
            <select className="kontrol-dalam" value={cepat} onChange={(e) => gantiCepat(e.target.value as Cepat)}>
              <option value="bulan_ini">Bulan ini</option>
              <option value="bulan_lalu">Bulan lalu</option>
              <option value="pekan_lalu">Pekan lalu</option>
              <option value="30">30 hari terakhir</option>
              <option value="pilih">Tanggal pilihan</option>
            </select>
          </label>
          <SaringHp><label className="kontrol-label"><span>Marhalah</span>
            <select className="kontrol-dalam" value={marhalah} onChange={(e) => setMarhalah(e.target.value)}>
              <option value="">Semua marhalah</option>
              {daftarMarhalah.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label></SaringHp>
        </div>
      </div>

      {daftar === null ? <LoadingState label="Menghitung laporan per kelas…" rows={5} /> : tampil.length === 0 ? (
        <EmptyState title="Belum ada wali kelas" description="Tambahkan wali kelas di Data Master › Wali Kelas untuk tahun ajaran aktif." />
      ) : (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-3">
              <Checkbox checked={semua} disabled={!bisaDipilih.length} label=""
                onChange={(on) => setPilih(on ? [...new Set([...pilih, ...bisaDipilih])] : pilih.filter((id) => !bisaDipilih.includes(id)))} />
              <span className="text-sm text-slate-600">{pilih.length} dipilih{belum ? ` · ${belum} wali kelas belum tersambung` : ''}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm" disabled={!tampil.length} onClick={() => setPratinjau(0)}><Eye /> Pratinjau{Object.keys(ubahan).length ? ` (${Object.keys(ubahan).length} diubah)` : ''}</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!pilih.length || mengirim || siap === false} onClick={kirim}>
                <Send /> {mengirim ? 'Mengirim…' : `Kirim ke ${pilih.length} wali kelas`}
              </button>
            </div>
          </div>
          {siap === false && <p className="px-4 py-2.5 text-sm text-amber-800 bg-amber-50 border-b border-amber-100">Token bot Telegram belum diatur. Atur di Pengaturan › Integrasi Telegram.</p>}
          <div className="wadah-tabel">
            <TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10" /><th>Kelas</th><th>Wali kelas</th><th className="text-right">Santri</th><th className="text-right">Kehadiran</th><th>Perubahan</th><th>Telegram</th></tr></thead>
              <tbody>
                {tampil.map((x) => (
                  <tr key={x.id}>
                    <td><Checkbox checked={pilih.includes(x.id)} disabled={!x.tertaut} label=""
                      onChange={(on) => setPilih(on ? [...pilih, x.id] : pilih.filter((id) => id !== x.id))} /></td>
                    <td data-label="Kelas" className="font-semibold text-slate-900">{x.kelas} <span className="font-normal text-slate-500">· {x.marhalah}</span></td>
                    <td data-label="Wali kelas">{x.nama}</td>
                    <td data-label="Santri" className="text-right tabular-nums">{x.santri}</td>
                    <td data-label="Kehadiran" className="text-right tabular-nums font-semibold">{x.persen === null ? <span className="text-slate-400 font-normal">Belum ada absensi</span> : fPersen(Number(x.persen))}</td>
                    <td data-label="Perubahan">{x.selisih === null ? <span className="text-slate-400">–</span>
                      : <StatusBadge label={fSelisih(Number(x.selisih))} tone={Number(x.selisih) > 0 ? 'success' : Number(x.selisih) < 0 ? 'danger' : 'neutral'} />}</td>
                    <td data-label="Telegram">{x.tertaut ? <StatusBadge label="Tersambung" tone="success" dot />
                      : <button type="button" className="btn btn-ghost btn-sm px-0" onClick={() => sambungkan(x)}><Link2 /> Sambungkan</button>}</td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut>
          </div>
        </section>
      )}

      <ModalPratinjau buka={pratinjau !== null} onTutup={() => setPratinjau(null)} daftar={urutPratinjau}
        muat={(id) => rpc<string>('rpc_wk_pratinjau_periode', { p_wali_kelas: Number(id), p_mulai: mulai, p_selesai: selesai })}
        ubahan={ubahan} setUbahan={setUbahan} keterangan="Dikirim ke Telegram wali kelas"
        bantuan="Perubahan hanya berlaku untuk pesan kelas ini, pada pengiriman berikutnya." />
    </div>
  );
};

export default TabPeriode;

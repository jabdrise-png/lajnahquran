/**
 * Laporan Wali Kelas · Laporan harian otomatis: pesan dibuat di database saat absensi disimpan
 * (tanpa cron). Mode per sesi atau sekali sehari; semua jenis halaqah dihitung.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link2, RefreshCw, Send } from 'lucide-react';
import { Checkbox, LoadingState, StatusBadge, Switch } from '../../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { geserHari, rpc, tglLokal, tglPanjang } from '../analitik/bersama';

export interface SetelanWK {
  wk_harian_aktif: boolean;
  wk_harian_mode: 'sesi' | 'harian';
  wk_harian_sesi: string[] | null;
  wk_harian_penutup: string | null;
  wk_harian_opsi: { statistik?: boolean; tidak_hadir?: boolean; terlambat?: boolean; alpa_beruntun?: boolean; semua_hadir?: boolean };
}
interface Kiriman { status: string; sent_at: string | null; created_at?: string; berubah?: boolean }
interface BarisStatus {
  id: number; nama: string; marhalah: string; kelas: string; tertaut: boolean;
  sesi: { slot: string; nama: string; target: number; sisa: number; kiriman: Kiriman | null }[];
  harian: Kiriman | null;
}

const OPSI: { k: keyof SetelanWK['wk_harian_opsi']; t: string; bawaan: boolean }[] = [
  { k: 'statistik', t: 'Jumlah & persentase hadir', bawaan: true },
  { k: 'tidak_hadir', t: 'Daftar santri tidak hadir + status', bawaan: true },
  { k: 'terlambat', t: 'Santri terlambat', bawaan: true },
  { k: 'alpa_beruntun', t: 'Tandai alpa berturut-turut', bawaan: true },
  { k: 'semua_hadir', t: 'Tetap kirim bila semua hadir', bawaan: false },
];
const jam = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '');

const SelKiriman: React.FC<{ k: Kiriman | null; target?: number; sisa?: number; tertaut: boolean }> = ({ k, target, sisa, tertaut }) => {
  if (!tertaut) return <span className="text-slate-400">–</span>;
  if (k?.status === 'terkirim') return <StatusBadge label={`${k.berubah ? 'Berubah setelah terkirim' : 'Terkirim'} ${jam(k.sent_at)}`} tone={k.berubah ? 'warning' : 'success'} />;
  if (k?.status === 'gagal') return <StatusBadge label="Gagal" tone="danger" />;
  if (k && (k.status === 'antri' || k.status === 'proses')) return <StatusBadge label="Menunggu kirim" tone="warning" />;
  if (target === 0) return <span className="text-slate-400">Tidak ada jadwal</span>;
  if (sisa && sisa > 0) return <StatusBadge label={`Menunggu ${sisa} santri diabsen`} tone="neutral" />;
  if (target !== undefined) return <span className="keterangan">Tidak dikirim (semua hadir)</span>;
  return <span className="text-slate-400">–</span>;
};

const TabHarian: React.FC<{
  set: SetelanWK | null; simpan: (p: Partial<SetelanWK>, ok?: string) => Promise<boolean>;
  sesi: { code: string; name: string }[]; siap: boolean | null;
  sambungkan: (w: { id: number; nama: string; kelas: string }) => void; segar: number;
}> = ({ set, simpan, sesi, siap, sambungkan, segar }) => {
  const [tanggal, setTanggal] = useState(tglLokal());
  const [status, setStatus] = useState<BarisStatus[] | null>(null);
  const [mengirim, setMengirim] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setStatus(null);
    try { setStatus(await rpc<BarisStatus[]>('rpc_wk_harian_status', { p_tanggal: tanggal })); }
    catch (e) { setStatus([]); tampilkanError(e, 'Gagal memuat status hari ini'); }
  }, [tanggal]);
  useEffect(() => { muat(); }, [muat, segar]);

  if (!set) return <LoadingState label="Memuat pengaturan…" rows={4} />;
  const opsi = (k: keyof SetelanWK['wk_harian_opsi'], bawaan: boolean) => set.wk_harian_opsi?.[k] ?? bawaan;
  const tersambung = (status || []).filter((x) => x.tertaut).length;

  const kirimManual = async (w: BarisStatus, slot: string | null) => {
    setMengirim(`${w.id}:${slot || 'hari'}`);
    try {
      await rpc('rpc_wk_kirim_harian', { p_wali_kelas: w.id, p_tanggal: tanggal, p_slot: slot });
      NotificationStore.addNotification(`Laporan kelas ${w.kelas} masuk antrian.`, 'success');
      kirimAntrianSekarang();
      muat();
    } catch (e) {
      tampilkanError(e, 'Gagal mengirim laporan');
    } finally {
      setMengirim(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="judul-bagian">Pengaturan kirim otomatis</h2>
            <p className="keterangan mt-0.5">Pesan dibuat saat absensi disimpan, tanpa jadwal terpisah. Berlaku untuk semua jenis halaqah.</p>
          </div>
        </div>
        <div className="p-4 sm:p-5 space-y-5">
          <Switch checked={set.wk_harian_aktif} onChange={(v) => simpan({ wk_harian_aktif: v }, v ? 'Laporan harian wali kelas aktif.' : 'Laporan harian wali kelas dimatikan.')}
            label="Kirim laporan harian ke wali kelas" disabled={siap === false}
            description={siap === false ? 'Atur token bot Telegram dulu di Pengaturan › Integrasi.' : `Hanya ke wali kelas yang sudah tersambung ke Telegram (${tersambung} dari ${(status || []).length}).`} />

          <div>
            <p className="field-label">Kapan dikirim</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([['sesi', 'Setiap sesi selesai diabsen', 'Satu pesan per sesi, setelah semua santri kelas itu pada sesi tersebut diabsen'],
                ['harian', 'Sekali sehari', 'Satu ringkasan setelah sesi penutup hari itu lengkap diabsen']] as const).map(([k, judul, ket]) => (
                <label key={k} className={`cursor-pointer rounded-lg border p-3 ${set.wk_harian_mode === k ? 'border-blue-600 ring-2 ring-blue-600/15' : 'border-slate-200'}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <input type="radio" name="wk-mode" checked={set.wk_harian_mode === k} onChange={() => simpan({ wk_harian_mode: k }, 'Pengaturan disimpan.')} />{judul}
                  </span>
                  <span className="keterangan block mt-1 pl-5">{ket}</span>
                </label>
              ))}
            </div>
          </div>

          {set.wk_harian_mode === 'sesi' ? (
            <div>
              <p className="field-label">Sesi yang dikirim</p>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {sesi.map((s) => {
                  const semua = !set.wk_harian_sesi || set.wk_harian_sesi.length === 0;
                  const on = semua || set.wk_harian_sesi!.includes(s.code);
                  return (
                    <Checkbox key={s.code} checked={on} label={s.name} onChange={(v) => {
                      const sekarang = semua ? sesi.map((x) => x.code) : [...(set.wk_harian_sesi || [])];
                      const baru = v ? [...new Set([...sekarang, s.code])] : sekarang.filter((c) => c !== s.code);
                      if (!baru.length) { NotificationStore.addNotification('Pilih minimal satu sesi.', 'error'); return; }
                      simpan({ wk_harian_sesi: baru.length === sesi.length ? null : baru }, 'Pengaturan disimpan.');
                    }} />
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="max-w-sm">
              <label className="field-label" htmlFor="wk-penutup">Sesi penutup</label>
              <select id="wk-penutup" className="field" value={set.wk_harian_penutup || ''} onChange={(e) => simpan({ wk_harian_penutup: e.target.value || null }, 'Pengaturan disimpan.')}>
                <option value="">Otomatis: sesi terakhir kelas itu</option>
                {sesi.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
              <p className="field-bantuan">Hari tanpa sesi penutup (mis. libur sore) bisa dikirim manual dari tabel di bawah.</p>
            </div>
          )}

          <div>
            <p className="field-label">Isi pesan</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {OPSI.map((o) => (
                <Checkbox key={o.k} checked={opsi(o.k, o.bawaan)} label={o.t}
                  onChange={(v) => simpan({ wk_harian_opsi: { ...set.wk_harian_opsi, [o.k]: v } }, 'Pengaturan disimpan.')} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="judul-bagian">Status {tanggal === tglLokal() ? 'hari ini' : 'tanggal ini'}</h2>
            <p className="keterangan mt-0.5">{tglPanjang(tanggal)}</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="kontrol-label w-56"><span>Tanggal</span>
              <input type="date" className="kontrol-dalam" value={tanggal} max={tglLokal()} min={geserHari(tglLokal(), -60)} onChange={(e) => setTanggal(e.target.value)} />
            </label>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Muat ulang" onClick={muat}><RefreshCw /></button>
          </div>
        </div>
        {status === null ? <div className="p-4"><LoadingState rows={4} /></div> : status.length === 0 ? (
          <p className="keterangan p-5">Belum ada wali kelas untuk tahun ajaran aktif.</p>
        ) : (
          <div className="wadah-tabel">
            <table className="tabel tabel-kartu">
              <thead>
                <tr>
                  <th>Kelas</th><th>Wali kelas</th><th>Telegram</th>
                  {set.wk_harian_mode === 'sesi' ? status[0].sesi.map((s) => <th key={s.slot}>{s.nama}</th>) : <th>Ringkasan harian</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {status.map((w) => (
                  <tr key={w.id}>
                    <td data-label="Kelas" className="font-semibold text-slate-900">{w.kelas} <span className="font-normal text-slate-500">· {w.marhalah}</span></td>
                    <td data-label="Wali kelas">{w.nama}</td>
                    <td data-label="Telegram">{w.tertaut ? <StatusBadge label="Tersambung" tone="success" dot />
                      : <button type="button" className="btn btn-ghost btn-sm px-0" onClick={() => sambungkan(w)}><Link2 /> Sambungkan</button>}</td>
                    {set.wk_harian_mode === 'sesi'
                      ? w.sesi.map((s) => <td key={s.slot} data-label={s.nama}><SelKiriman k={s.kiriman} target={s.target} sisa={s.sisa} tertaut={w.tertaut} /></td>)
                      : <td data-label="Ringkasan harian"><SelKiriman k={w.harian} tertaut={w.tertaut} /></td>}
                    <td className="text-right">
                      {w.tertaut && (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={mengirim !== null || siap === false} onClick={() => kirimManual(w, null)}>
                          <Send /> {mengirim === `${w.id}:hari` ? 'Mengirim…' : 'Kirim sekarang'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default TabHarian;

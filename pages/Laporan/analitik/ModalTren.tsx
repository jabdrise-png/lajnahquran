/**
 * Tren status kehadiran (tampilan diperbesar): rentang panjang dihitung di server (rpc_tren_absensi),
 * satuan Harian/Pekanan/Bulanan, garis tiap status bisa ditampilkan/disembunyikan, penggeser rentang.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Brush, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Modal from '../../../components/Modal';
import { Checkbox, LoadingState } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { tampilkanError } from '../../../lib/pesanError';
import { AXIS, fPersen, geserHari, rpc, tglLokal, tglPanjang, tglPendek, warnaStatus, type FilterAnalitik } from './bersama';

type Rentang = '30' | '90' | '180' | 'ta' | 'pilih';
type Satuan = 'hari' | 'pekan' | 'bulan';
const RENTANG: { k: Rentang; l: string }[] = [
  { k: '30', l: '30 hari' }, { k: '90', l: '3 bulan' }, { k: '180', l: '6 bulan' }, { k: 'ta', l: 'Tahun ajaran' }, { k: 'pilih', l: 'Pilih tanggal' },
];
const SATUAN: { k: Satuan; l: string }[] = [{ k: 'hari', l: 'Harian' }, { k: 'pekan', l: 'Pekanan' }, { k: 'bulan', l: 'Bulanan' }];

interface Baris { periode: string; status: string; n: number }

const ModalTren: React.FC<{ buka: boolean; onTutup: () => void; f: FilterAnalitik }> = ({ buka, onTutup, f }) => {
  const { attendanceStatuses, evaluationPeriods } = useSupabaseData() as unknown as {
    attendanceStatuses?: { code: string; name: string; counts_as_present?: boolean; sort_order?: number }[];
    evaluationPeriods?: { start_date?: string | null }[];
  };
  const hariIni = tglLokal();
  const [rentang, setRentang] = useState<Rentang>('180');
  const [satuan, setSatuan] = useState<Satuan>('pekan');
  const [dari, setDari] = useState(geserHari(hariIni, -179));
  const [sampai, setSampai] = useState(hariIni);
  const [tampil, setTampil] = useState<string[]>(['sakit', 'izin', 'alpa']);
  const [baris, setBaris] = useState<Baris[] | null>(null);

  // Awal tahun ajaran = periode evaluasi paling awal; bila belum ada, 1 Juli terakhir
  const awalTA = (evaluationPeriods || []).map((p) => p.start_date || '').filter(Boolean).sort()[0]
    || `${new Date().getMonth() >= 6 ? new Date().getFullYear() : new Date().getFullYear() - 1}-07-01`;
  const [mulai, selesai] = rentang === 'pilih' ? [dari, sampai]
    : rentang === 'ta' ? [awalTA.slice(0, 10), hariIni]
    : [geserHari(hariIni, 1 - Number(rentang)), hariIni];

  const pilihRentang = (r: Rentang) => {
    setRentang(r);
    setSatuan(r === '30' ? 'hari' : r === 'ta' ? 'bulan' : 'pekan');
  };

  useEffect(() => {
    if (!buka || !mulai || !selesai || selesai < mulai) return;
    let batal = false;
    setBaris(null);
    rpc<Baris[]>('rpc_tren_absensi', {
      p_mulai: mulai, p_selesai: selesai, p_satuan: satuan,
      p_marhalah: f.marhalah || null, p_kelas: f.kelas || null, p_slot: f.slot || null, p_jenis: f.jenis || null,
    })
      .then((r) => { if (!batal) setBaris(r || []); })
      .catch((e) => { if (!batal) { setBaris([]); tampilkanError(e, 'Gagal memuat tren'); } });
    return () => { batal = true; };
  }, [buka, mulai, selesai, satuan, f.marhalah, f.kelas, f.slot, f.jenis]);

  const status = useMemo(() => {
    const ada = new Set<string>((baris || []).map((b) => b.status));
    const ref = (attendanceStatuses || []).map((s) => ({ kode: s.code.toLowerCase(), nama: s.name, urut: s.sort_order ?? 100 }));
    ada.forEach((k) => { if (!ref.some((r) => r.kode === k)) ref.push({ kode: k, nama: k, urut: 100 }); });
    return ref.filter((r) => ada.has(r.kode)).sort((a, b) => a.urut - b.urut);
  }, [baris, attendanceStatuses]);

  const data = useMemo(() => {
    const per = new Map<string, Record<string, number>>();
    (baris || []).forEach((b) => {
      const m = per.get(b.periode) || {};
      m[b.status] = (m[b.status] || 0) + Number(b.n);
      per.set(b.periode, m);
    });
    return [...per.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([p, m]) => {
      const tot = Object.values(m).reduce((a, b) => a + b, 0) || 1;
      const o: Record<string, number | string> = {
        t: satuan === 'bulan' ? new Date(`${p}T12:00:00`).toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }) : tglPendek(p),
      };
      status.forEach((s) => { o[s.kode] = Math.round((1000 * (m[s.kode] || 0)) / tot) / 10; });
      return o;
    });
  }, [baris, status, satuan]);

  const ringkas = (kode: string) => {
    if (!data.length) return { rata: 0, d: 0 };
    const nilai = data.map((x) => Number(x[kode] || 0));
    return { rata: nilai.reduce((a, b) => a + b, 0) / nilai.length, d: Math.round(10 * (nilai[nilai.length - 1] - nilai[0])) / 10 };
  };
  const ubah = (kode: string, on: boolean) => setTampil((t) => (on ? [...t, kode] : t.filter((x) => x !== kode)));

  return (
    <Modal isOpen={buka} onClose={onTutup} title="Tren status kehadiran" maxWidth="4xl">
      <p className="keterangan -mt-1 mb-4">{tglPanjang(mulai)} – {tglPanjang(selesai)}</p>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="tabs">
          {RENTANG.map((r) => <button key={r.k} type="button" className={`tab ${rentang === r.k ? 'tab-aktif' : ''}`} onClick={() => pilihRentang(r.k)}>{r.l}</button>)}
        </div>
        <div className="tabs">
          {SATUAN.map((s) => <button key={s.k} type="button" className={`tab ${satuan === s.k ? 'tab-aktif' : ''}`} onClick={() => setSatuan(s.k)}>{s.l}</button>)}
        </div>
      </div>
      {rentang === 'pilih' && (
        <div className="grid grid-cols-2 gap-3 mb-4 max-w-md">
          <label className="kontrol-label"><span>Dari</span><input type="date" className="kontrol-dalam" value={dari} max={sampai} onChange={(e) => setDari(e.target.value)} /></label>
          <label className="kontrol-label"><span>Sampai</span><input type="date" className="kontrol-dalam" value={sampai} min={dari} max={hariIni} onChange={(e) => setSampai(e.target.value)} /></label>
        </div>
      )}
      {baris === null ? <LoadingState label="Menghitung tren…" rows={4} /> : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5">
          <div className="min-w-0">
            {data.length === 0 ? <p className="keterangan py-16 text-center">Belum ada absensi pada rentang ini.</p> : (
              <div className="h-[400px]">
                <ResponsiveContainer>
                  <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} minTickGap={28} />
                    <YAxis domain={[0, 'auto']} tick={AXIS} tickLine={false} axisLine={false} unit="%" />
                    <Tooltip formatter={(v: number, k: string) => [fPersen(v), status.find((s) => s.kode === k)?.nama || k]} />
                    {status.filter((s) => tampil.includes(s.kode)).map((s) => (
                      <Line key={s.kode} dataKey={s.kode} stroke={warnaStatus(s.kode)} strokeWidth={2} dot={data.length < 3} isAnimationActive={false} />
                    ))}
                    {data.length > 8 && <Brush dataKey="t" height={28} stroke="#cbd5e1" travellerWidth={8} />}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {data.length > 8 && <p className="keterangan mt-2">Geser kedua ujung bilah di bawah grafik untuk melihat rentang tertentu lebih dekat.</p>}
          </div>
          <div className="lg:border-l lg:border-slate-200 lg:pl-5">
            <p className="text-xs font-semibold text-slate-700 mb-1">Tampilkan garis</p>
            <ul className="divide-y divide-slate-100">
              {status.map((s) => {
                const r = ringkas(s.kode);
                const membaik = s.kode === 'hadir' || s.kode === 'terlambat' ? (s.kode === 'hadir' ? r.d > 0 : r.d < 0) : r.d < 0;
                return (
                  <li key={s.kode} className="flex items-center gap-3 py-2.5">
                    <Checkbox checked={tampil.includes(s.kode)} onChange={(on) => ubah(s.kode, on)} label="" />
                    <i className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: warnaStatus(s.kode) }} />
                    <span className={`flex-1 text-sm ${tampil.includes(s.kode) ? 'text-slate-900 font-medium' : 'text-slate-500'}`}>{s.nama}</span>
                    <span className="text-right">
                      <span className="block text-sm font-semibold tabular-nums text-slate-900">{fPersen(Math.round(r.rata * 10) / 10)}</span>
                      <span className={`block text-xs tabular-nums ${r.d === 0 ? 'text-slate-400' : membaik ? 'text-emerald-700' : 'text-red-700'}`}>
                        {r.d > 0 ? '▲' : r.d < 0 ? '▼' : '='} {Math.abs(r.d).toLocaleString('id-ID')} poin
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="keterangan mt-3">Angka = rata-rata rentang ini. Panah = perubahan dari titik pertama ke titik terakhir.</p>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default ModalTren;

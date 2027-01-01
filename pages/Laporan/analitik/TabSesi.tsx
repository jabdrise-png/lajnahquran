/**
 * Analitik · Per sesi: angka per sesi, tren per pekan, jenis ketidakhadiran per sesi, rincian,
 * lalu riwayat absensi per sesi (tanggal × waktu → per kelas → per santri) paling bawah.
 */
import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, StatCard } from '../../../components/ui/SaaSPrimitives';
import { AXIS, Kartu, Legenda, WARNA_SESI, fAngka, fPersen, fSelisih, persen, tglPendek, warnaStatus, type DataAnalitik, type FilterAnalitik } from './bersama';
import RiwayatSesi from './RiwayatSesi';
import TabelUrut from '../../../components/ui/TabelUrut';

const TabSesi: React.FC<{ d: DataAnalitik; f: FilterAnalitik; keBuku?: (nama?: string) => void }> = ({ d, f, keBuku }) => {
  const sesi = d.sesi;
  const warna = (slot: string) => WARNA_SESI[Math.max(0, sesi.findIndex((s) => s.slot === slot)) % WARNA_SESI.length];
  const tidakHadir = d.status.filter((s) => s.kode !== 'hadir');
  const nilai = sesi.map((s) => persen(s.hadir, s.total));
  const maks = Math.max(...nilai);
  const min = Math.min(...nilai);

  const pekan = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    d.sesi_pekan.forEach((x) => {
      const o = m.get(x.pekan) || { t: `Pekan ${tglPendek(x.pekan)}` };
      o[x.slot] = persen(x.hadir, x.total);
      m.set(x.pekan, o);
    });
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, o]) => o);
  }, [d.sesi_pekan]);

  const komposisi = sesi.map((s) => {
    const o: Record<string, number | string> = { s: s.nama };
    tidakHadir.forEach((st) => { o[st.kode] = persen(s.status?.[st.kode] || 0, s.total); });
    return o;
  });

  if (!sesi.length) return <EmptyState title="Belum ada absensi" description="Belum ada catatan absensi santri pada rentang dan filter ini." />;

  return (
    <div className="space-y-4">
      <div className={`grid gap-3 ${sesi.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} ${['', 'sm:grid-cols-1', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4'][Math.min(4, sesi.length)]}`}>
        {sesi.map((s, i) => {
          const sel = s.total_lalu > 0 ? Math.round(10 * (nilai[i] - persen(s.hadir_lalu, s.total_lalu))) / 10 : null;
          const tanda = sesi.length > 1 && nilai[i] === min ? 'Terendah' : sesi.length > 1 && nilai[i] === maks ? 'Tertinggi' : '';
          return (
            <StatCard key={s.slot} label={s.nama} value={fPersen(nilai[i])}
              tone={tanda === 'Terendah' ? 'warning' : tanda === 'Tertinggi' ? 'success' : 'neutral'}
              meta={[tanda, sel !== null ? `${fSelisih(sel)} dari periode lalu` : ''].filter(Boolean).join(' · ') || `${fAngka(s.total)} catatan`} />
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Kartu judul="Tren kehadiran per sesi" ket="Persentase hadir (termasuk terlambat) per pekan"
          aksi={<Legenda item={sesi.map((s) => ({ k: s.nama, c: warna(s.slot) }))} />}>
          <div className="h-[240px]">
            <ResponsiveContainer>
              <LineChart data={pekan} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis domain={[(m: number) => Math.max(0, Math.floor((m - 5) / 5) * 5), 100]} unit="%" tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number, k: string) => [fPersen(v), sesi.find((s) => s.slot === k)?.nama || k]} />
                {sesi.map((s) => (
                  <Line key={s.slot} dataKey={s.slot} stroke={warna(s.slot)} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Kartu>
        <Kartu judul="Ketidakhadiran per sesi" ket="Persentase dari seluruh catatan sesi itu"
          aksi={<Legenda item={tidakHadir.map((s) => ({ k: s.nama, c: warnaStatus(s.kode) }))} />}>
          <div className="h-[240px]">
            <ResponsiveContainer>
              <BarChart data={komposisi} margin={{ top: 8, right: 12, left: -18, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="s" tick={{ ...AXIS, fontWeight: 600 }} tickLine={false} axisLine={false} />
                <YAxis unit="%" tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number, k: string) => [fPersen(v), tidakHadir.find((s) => s.kode === k)?.nama || k]} />
                {tidakHadir.map((s) => <Bar key={s.kode} dataKey={s.kode} fill={warnaStatus(s.kode)} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Kartu>
      </div>

      <Kartu judul="Rincian per sesi" tanpaPadding>
        <div className="wadah-tabel">
          <TabelUrut className="tabel tabel-kartu">
            <thead><tr><th>Sesi</th><th className="text-right">Catatan</th>{d.status.map((s) => <th key={s.kode} className="text-right">{s.nama}</th>)}</tr></thead>
            <tbody>
              {sesi.map((s) => (
                <tr key={s.slot}>
                  <td data-label="Sesi" className="font-semibold text-slate-900">{s.nama}</td>
                  <td data-label="Catatan" className="text-right tabular-nums">{fAngka(s.total)}</td>
                  {d.status.map((st) => (
                    <td key={st.kode} data-label={st.nama} className="text-right tabular-nums">{fPersen(persen(s.status?.[st.kode] || 0, s.total))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </Kartu>

      <RiwayatSesi f={f} status={d.status} keBuku={keBuku} />
    </div>
  );
};

export default TabSesi;

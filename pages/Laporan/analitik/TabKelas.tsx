/**
 * Analitik · Per kelas: komposisi status per kelas (urut dari kehadiran tertinggi) dan peringkat kelas
 * dibanding periode lalu.
 */
import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ProgressBar, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { AXIS, Kartu, Legenda, fAngka, fPersen, fSelisih, persen, warnaStatus, type DataAnalitik } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

const TabKelas: React.FC<{ d: DataAnalitik; satuMarhalah: boolean }> = ({ d, satuMarhalah }) => {
  const kodeStatus = d.status.map((s) => s.kode);
  const namaStatus = (k: string) => d.status.find((s) => s.kode === k)?.nama || k;
  const baris = useMemo(() => d.kelas.map((k) => {
    const label = satuMarhalah ? k.kelas : `${k.kelas} · ${k.marhalah}`;
    const o: Record<string, number | string> = { label };
    kodeStatus.forEach((s) => { o[s] = persen(k.status?.[s] || 0, k.total); });
    return {
      ...k, label, grafik: o, p: persen(k.hadir, k.total),
      selisih: k.total_lalu > 0 ? Math.round(10 * (persen(k.hadir, k.total) - persen(k.hadir_lalu, k.total_lalu))) / 10 : null,
    };
  }).sort((a, b) => b.p - a.p), [d.kelas, satuMarhalah]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!baris.length) return <EmptyState title="Belum ada absensi" description="Belum ada catatan absensi santri pada rentang dan filter ini." />;

  return (
    <div className="space-y-4">
      <Kartu judul="Komposisi kehadiran per kelas" ket="Diurutkan dari kehadiran tertinggi"
        aksi={<Legenda item={d.status.map((s) => ({ k: s.nama, c: warnaStatus(s.kode) }))} />}>
        <div style={{ height: Math.max(160, baris.length * 42 + 40) }}>
          <ResponsiveContainer>
            <BarChart data={baris.map((b) => b.grafik)} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap={8}>
              <CartesianGrid horizontal={false} stroke="#eef2f7" />
              <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} allowDataOverflow unit="%" tick={AXIS} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="label" tick={{ ...AXIS, fontWeight: 600 }} tickLine={false} axisLine={false} width={satuMarhalah ? 56 : 130} />
              <Tooltip formatter={(v: number, k: string) => [fPersen(v), namaStatus(k)]} />
              {kodeStatus.map((s, i) => (
                <Bar key={s} dataKey={s} stackId="a" fill={warnaStatus(s)} stroke="#fff" strokeWidth={2} isAnimationActive={false}
                  radius={i === kodeStatus.length - 1 ? [0, 4, 4, 0] : i === 0 ? [4, 0, 0, 4] : 0} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Kartu>

      <Kartu judul="Peringkat kelas" ket="Kehadiran = hadir + terlambat, dibanding periode lalu dengan panjang yang sama" tanpaPadding>
        <div className="wadah-tabel">
          <TabelUrut className="tabel tabel-kartu">
            <thead><tr><th>#</th><th>Kelas</th><th>Wali kelas</th><th className="text-right">Santri</th><th className="w-56">Kehadiran</th><th>Perubahan</th><th className="text-right">Alpa</th></tr></thead>
            <tbody>
              {baris.map((x, i) => (
                <tr key={x.label}>
                  <td data-label="#" className="text-slate-400 tabular-nums">{i + 1}</td>
                  <td data-label="Kelas" className="font-semibold text-slate-900">{x.label}</td>
                  <td data-label="Wali kelas">{x.wali || <span className="text-slate-400">–</span>}</td>
                  <td data-label="Santri" className="text-right tabular-nums">{fAngka(x.santri)}</td>
                  <td data-label="Kehadiran">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={x.p} tone={x.p >= 90 ? 'success' : x.p >= 80 ? 'warning' : 'danger'} className="max-w-[120px]" />
                      <span className="tabular-nums font-semibold">{fPersen(x.p)}</span>
                    </div>
                  </td>
                  <td data-label="Perubahan">{x.selisih === null ? <span className="text-slate-400">–</span>
                    : <StatusBadge label={fSelisih(x.selisih)} tone={x.selisih > 0 ? 'success' : x.selisih < 0 ? 'danger' : 'neutral'} />}</td>
                  <td data-label="Alpa" className="text-right tabular-nums">{fPersen(persen(x.status?.alpa || 0, x.total))}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </Kartu>
    </div>
  );
};

export default TabKelas;

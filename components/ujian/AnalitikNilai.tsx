/**
 * Paket 30 · Tab "Analitik nilai" di Nilai & Raport: ringkasan, tren ujian bulanan per marhalah,
 * rata-rata per halaqah, sebaran predikat raport, dan santri dengan perubahan terbesar.
 * Warna dari lib/warnaMudir (palet yang sudah diperiksa). Setiap grafik punya tooltip; angka tetap tertulis.
 */
import React from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RAMP_KELANCARAN, WARNA } from '../../lib/warnaMudir';
import { angkaId } from '../../lib/tampilanMusammi';
import type { HasilAnalitik } from '../../lib/analitikNilai';

const SERI = [WARNA.ziyadah, WARNA.murojaah, WARNA.hadir, '#7a5bd1', '#b8487e'];
const a1 = (v: number | null | undefined) => angkaId(v, 1);

const Ubin: React.FC<{ l: string; v: React.ReactNode; k?: React.ReactNode }> = ({ l, v, k }) => (
  <div className="card p-4 min-w-0">
    <div className="text-xs text-slate-500">{l}</div>
    <div className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{v}</div>
    {k && <div className="text-xs text-slate-500 mt-1">{k}</div>}
  </div>
);

const Kosong: React.FC<{ teks: string }> = ({ teks }) => <div className="py-8 text-center text-sm text-slate-500">{teks}</div>;

const AnalitikNilai: React.FC<{ h: HasilAnalitik; kkm: number }> = ({ h, kkm }) => {
  const persenLulus = h.diuji ? Math.round((h.lulus / h.diuji) * 100) : null;
  const dataTren = h.tren.map((t) => ({ label: t.label, ...t.nilai }));
  const nilaiTren = h.tren.flatMap((t) => Object.values(t.nilai).filter((v): v is number => v !== null));
  const bawah = Math.max(0, Math.floor((Math.min(kkm, ...nilaiTren) - 5) / 10) * 10);
  const langkahY = 100 - bawah > 30 ? 10 : 5;
  const ticksY = Array.from({ length: Math.floor((100 - bawah) / langkahY) + 1 }, (_, i) => bawah + i * langkahY);
  const maksH = 100;
  const minH = Math.max(0, Math.floor((Math.min(kkm, ...h.perHalaqah.map((x) => x.rata)) - 10) / 10) * 10);
  const urutPred = h.predikat;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Ubin l="Rata-rata ujian bulanan" v={a1(h.rataTerakhir)}
          k={h.periodeTerakhir ? <>{h.periodeTerakhir}{h.selisih !== null && <> · {h.selisih === 0 ? 'sama dengan bulan lalu' : `${h.selisih > 0 ? 'naik' : 'turun'} ${a1(Math.abs(h.selisih))}`}</>}</> : 'Belum ada nilai'} />
        <Ubin l="Lulus KKM" v={persenLulus === null ? '-' : `${persenLulus}%`} k={h.diuji ? `${h.lulus} dari ${h.diuji} santri diuji` : `KKM ${kkm}`} />
        <Ubin l="Remedial" v={h.belumLulusAwal} k={h.belumLulusAwal ? `${h.sudahRemedial} sudah diulang` : 'Tidak ada'} />
        <Ubin l="Raport terbit" v={`${h.terbit} / ${h.totalSantri}`} k={h.totalSantri - h.terbit > 0 ? `${h.totalSantri - h.terbit} belum diterbitkan` : 'Semua terbit'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4 min-w-0">
          <div className="text-sm font-semibold text-slate-900">Rata-rata ujian bulanan per marhalah</div>
          <div className="text-xs text-slate-500 mb-2">Perkembangan dari bulan ke bulan · garis putus = KKM {kkm}</div>
          {dataTren.length === 0 ? <Kosong teks="Belum ada nilai ujian bulanan pada semester ini." /> : (
            <>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dataTren} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={WARNA.grid} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: WARNA.teksLemah }} tickLine={false} axisLine={false} interval={0} />
                    <YAxis domain={[bawah, 100]} ticks={ticksY} tick={{ fontSize: 11, fill: WARNA.teksLemah }} tickLine={false} axisLine={false} />
                    <ReferenceLine y={kkm} stroke={WARNA.rujukan} strokeDasharray="4 4" />
                    <Tooltip formatter={(v: number) => a1(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                    {h.marhalah.map((mh, i) => (
                      <Line key={mh} type="linear" dataKey={mh} name={mh} stroke={SERI[i % SERI.length]} strokeWidth={2}
                        dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: SERI[i % SERI.length] }} connectNulls isAnimationActive={false} />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {h.marhalah.length > 1 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                  {h.marhalah.map((mh, i) => (
                    <span key={mh} className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span className="w-3 h-0.5 rounded" style={{ background: SERI[i % SERI.length] }} />{mh}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="card p-4 min-w-0">
          <div className="text-sm font-semibold text-slate-900">Rata-rata per halaqah{h.periodeTerakhir ? ` · ${h.periodeTerakhir}` : ''}</div>
          <div className="text-xs text-slate-500 mb-3">Jingga = di bawah KKM</div>
          {h.perHalaqah.length === 0 ? <Kosong teks="Belum ada nilai." /> : (
            <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
              {h.perHalaqah.map((x) => (
                <div key={x.nama} className="flex items-center gap-2 text-xs py-0.5" title={`${x.nama}: ${a1(x.rata)} (${x.jumlah} santri)`}>
                  <div className="w-32 sm:w-40 truncate text-slate-600">{x.nama}</div>
                  <div className="flex-1 h-3 bg-slate-100 rounded">
                    <div className="h-3 rounded" style={{ width: `${Math.max(2, ((x.rata - minH) / (maksH - minH)) * 100)}%`, background: x.rata < kkm ? WARNA.murojaah : WARNA.ziyadah }} />
                  </div>
                  <div className="w-10 text-right tabular-nums font-semibold text-slate-800">{a1(x.rata)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4 min-w-0">
          <div className="text-sm font-semibold text-slate-900">Sebaran predikat raport</div>
          <div className="text-xs text-slate-500 mb-3">{h.jumlahRaport} santri dengan nilai akhir semester ini</div>
          {h.jumlahRaport === 0 ? <Kosong teks="Belum ada nilai akhir." /> : (
            <>
              <div className="flex h-6 rounded overflow-hidden gap-0.5">
                {urutPred.map((p, i) => (
                  <div key={p.nama} title={`${p.nama}: ${p.jumlah}`} style={{ width: `${(p.jumlah / h.jumlahRaport) * 100}%`, background: p.nama === 'Belum lulus' ? WARNA.serius : RAMP_KELANCARAN[Math.min(i, RAMP_KELANCARAN.length - 1)] }} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
                {urutPred.map((p, i) => (
                  <span key={p.nama} className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.nama === 'Belum lulus' ? WARNA.serius : RAMP_KELANCARAN[Math.min(i, RAMP_KELANCARAN.length - 1)] }} />
                    {p.nama} <b className="text-slate-800">{Math.round((p.jumlah / h.jumlahRaport) * 100)}%</b> <span className="text-slate-400">({p.jumlah})</span>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="card p-4 min-w-0">
          <div className="text-sm font-semibold text-slate-900">Perubahan terbesar</div>
          <div className="text-xs text-slate-500 mb-2">Ujian bulanan pertama → terakhir semester ini</div>
          {h.naik.length + h.turun.length === 0 ? <Kosong teks="Perlu minimal dua ujian bulanan per santri." /> : (
            <div className="text-sm">
              {([['Naik', h.naik, '#15803d'], ['Turun', h.turun, '#b45309']] as const).map(([judul, rows, warna]) => rows.length > 0 && (
                <div key={judul}>
                  <div className="text-xs font-medium text-slate-500 pt-2 pb-1">{judul}</div>
                  {rows.map((x) => (
                    <div key={`${judul}-${x.nama}`} className="flex items-center gap-2 border-t border-slate-100 py-1.5">
                      <span className="flex-1 min-w-0 truncate">{x.nama}</span>
                      <span className="w-10 text-slate-500">{x.kelas}</span>
                      <span className="w-20 tabular-nums text-slate-600 whitespace-nowrap">{a1(x.awal)} → {a1(x.akhir)}</span>
                      <span className="w-12 text-right font-semibold tabular-nums" style={{ color: warna }}>{x.beda > 0 ? '+' : '−'}{a1(Math.abs(x.beda))}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AnalitikNilai;

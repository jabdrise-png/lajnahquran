/**
 * Paket 13 · Grafik Laporan Mudir: tren, perbandingan halaqah (pilih metrik), peta halaqah
 * (kehadiran × ziyadah), capaian target per kelas, sebaran hafalan, ujian, kelancaran.
 * Warna dari lib/warnaMudir (sama dengan PDF). Halaqah dalam daftar perhatian diberi tanda ⚠ pada namanya.
 */
import React, { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart,
  Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';
import { Kartu, Legenda } from '../analitik/bersama';
import { fmtA, METRIK_HALAQAH, type AnalisisMudir, type BarisHalaqahMudir } from '../../../lib/analisisMudir';
import { WARNA, warnaKelancaran } from '../../../lib/warnaMudir';
import { labelSumbu } from '../../../lib/cakupanLaporan';

const SUMBU = { fontSize: 11, fill: WARNA.teksLemah };
const KOSONG = (t: string) => <div className="flex h-full min-h-[120px] items-center justify-center text-sm text-slate-500">{t}</div>;

const KotakTooltip: React.FC<{ judul: string; baris: [string, string][] }> = ({ judul, baris }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow">
    <div className="mb-1 font-semibold text-slate-900">{judul}</div>
    {baris.map(([k, v]) => (
      <div key={k} className="flex justify-between gap-4 text-slate-600"><span>{k}</span><span className="tabular-nums font-medium text-slate-900">{v}</span></div>
    ))}
  </div>
);

type TipProps = { active?: boolean; payload?: { payload: Record<string, unknown> }[] };

// ------------------------------------------------------------------ tren
/** Label sumbu periode untuk grafik kecil: judul periode dipendekkan, maks. 2 baris, tidak bertumpuk. */
const TickPeriode: React.FC<{ x?: number; y?: number; payload?: { value: string } }> = ({ x = 0, y = 0, payload }) => {
  const baris = labelSumbu(String(payload?.value ?? ''));
  return (
    <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={WARNA.teksLemah}>
      {baris.map((b, i) => <tspan key={i} x={x} dy={i ? 12 : 0}>{b}</tspan>)}
    </text>
  );
};
/** Selang label: semua bila ≤ 6 periode; selebihnya dijarangkan (judul lengkap tetap di tooltip). */
const selangLabel = (n: number) => (n <= 6 ? 0 : Math.ceil(n / 6) - 1);
export type SeriTren = { judul: string; ket: string; kunci: 'ziyadah_per_santri' | 'murojaah_juz_per_santri' | 'kehadiran' | 'rata_total_juz'; warna: string; satuan: string; maks?: number; rujukan?: { nilai: number; label: string } | null; /** sumbu tidak dari nol (perubahan kecil pada angka besar, mis. total juz) */ rapat?: boolean };
export const SERI_TREN = {
  hafalan: { judul: 'Rata-rata hafalan', ket: 'total juz rata-rata santri', kunci: 'rata_total_juz', warna: WARNA.ziyadah, satuan: ' juz', rapat: true },
  ziyadah: { judul: 'Ziyadah per santri', ket: 'halaman per bulan (26 hari halaqah)', kunci: 'ziyadah_per_santri', warna: WARNA.ziyadah, satuan: ' hal' },
  murojaah: { judul: 'Murojaah per santri', ket: 'juz per bulan (26 hari halaqah)', kunci: 'murojaah_juz_per_santri', warna: WARNA.murojaah, satuan: ' juz' },
  hadir: { judul: 'Kehadiran santri', ket: '% hadir', kunci: 'kehadiran', warna: WARNA.hadir, satuan: '%', maks: 100 },
} satisfies Record<string, SeriTren>;

/** Grafik tren kecil berdampingan (satu ukuran per grafik — tanpa sumbu ganda). */
export const TrenKecil: React.FC<{ tren: AnalisisMudir['tren']; seri: SeriTren[]; kolom?: string; tinggi?: number; judulKartu?: (judul: string) => string }> = ({ tren, seri, kolom = 'lg:grid-cols-3', tinggi = 196, judulKartu = (x) => x }) => (
  <div className={`grid gap-4 ${kolom}`}>
    {seri.map((s) => {
      const ada = tren.some((t) => t[s.kunci] !== null);
      const akhir = [...tren].reverse().find((t) => t[s.kunci] !== null);
      return (
        <Kartu key={s.kunci} judul={judulKartu(s.judul)} ket={s.ket}
          aksi={akhir ? <span className="text-sm font-semibold tabular-nums text-slate-900">{fmtA(akhir[s.kunci])}{s.satuan}</span> : undefined}>
          <div style={{ height: tinggi }}>
            {!ada ? KOSONG('Belum ada data') : (
              <ResponsiveContainer>
                <LineChart data={tren} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={WARNA.grid} />
                  <XAxis dataKey="label" tick={<TickPeriode />} tickLine={false} axisLine={false} interval={selangLabel(tren.length)} height={34} padding={{ left: 18, right: 18 }} />
                  <YAxis tick={SUMBU} tickLine={false} axisLine={false} width={44} allowDecimals={false}
                    domain={s.rapat ? [(m: number) => Math.max(0, Math.floor(m - 2)), (m: number) => Math.ceil(m + 1)] : [0, s.maks ?? ((m: number) => Math.ceil(Math.max(m, s.rujukan?.nilai ?? 0) * 1.1))]} />
                  {s.rujukan && <ReferenceLine y={s.rujukan.nilai} stroke={WARNA.rujukan} strokeDasharray="4 4"
                    label={{ value: s.rujukan.label, position: 'insideTopRight', fontSize: 11, fill: WARNA.teksLemah }} />}
                  <Tooltip cursor={{ stroke: WARNA.grid }} content={({ active, payload }: TipProps) => active && payload?.length
                    ? <KotakTooltip judul={String(payload[0].payload.label)} baris={[[s.judul, `${fmtA(payload[0].payload[s.kunci] as number | null)}${s.satuan}`], ...(s.rujukan ? [[s.rujukan.label, `${fmtA(s.rujukan.nilai)}${s.satuan}`] as [string, string]] : []), ['Santri terekap', String(payload[0].payload.santri_terekap)]]} />
                    : null} />
                  <Line type="linear" dataKey={s.kunci} stroke={s.warna} strokeWidth={2} dot={{ r: 4, fill: s.warna }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Kartu>
      );
    })}
  </div>
);

export const TrenMudir: React.FC<{ a: AnalisisMudir }> = ({ a }) => (
  <TrenKecil tren={a.tren} judulKartu={(x) => `Tren ${x.toLowerCase()}`} seri={[SERI_TREN.ziyadah, SERI_TREN.murojaah, SERI_TREN.hadir]} />
);

// ------------------------------------------------------------------ perbandingan halaqah
export const PerbandinganHalaqah: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const [mi, setMi] = useState(0);
  const m = METRIK_HALAQAH[mi];
  const tandai = useMemo(() => new Set(a.perhatian.halaqah.map((h) => h.halaqah)), [a]);
  const data = useMemo(() => [...a.perHalaqah]
    .filter((h) => h[m.kunci] !== null)
    .sort((x, y) => Number(y[m.kunci]) - Number(x[m.kunci]))
    .map((h) => ({ ...h, nilai: Number(h[m.kunci]) })), [a, m]);
  const kosong = a.perHalaqah.length - data.length;
  const rujukan = m.rujukan(a);
  const warna = WARNA[m.warna];
  const tinggi = Math.max(200, data.length * 28 + 40);
  return (
    <Kartu judul="Perbandingan halaqah" ket={`${m.label}${rujukan !== null ? ` · garis putus-putus = ${m.labelRujukan} ${fmtA(rujukan)}${m.satuan}` : ''}`}
      aksi={
        <label className="kontrol-label h-9 w-auto sm:hidden">
          <select className="kontrol-dalam" value={mi} onChange={(e) => setMi(Number(e.target.value))} aria-label="Metrik">
            {METRIK_HALAQAH.map((x, i) => <option key={x.kunci} value={i}>{x.pendek}</option>)}
          </select>
        </label>
      }>
      <div className="tabs mb-3 hidden flex-wrap sm:flex">
        {METRIK_HALAQAH.map((x, i) => (
          <button key={x.kunci} type="button" className={`tab ${i === mi ? 'tab-aktif' : ''}`} onClick={() => setMi(i)}>{x.pendek}</button>
        ))}
      </div>
      {!data.length ? KOSONG('Belum ada data untuk metrik ini.') : (
        <div style={{ height: tinggi }}>
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 4, bottom: 4 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke={WARNA.grid} />
              <XAxis type="number" tick={SUMBU} tickLine={false} axisLine={false} domain={[0, m.maks ?? 'auto']} />
              <YAxis type="category" dataKey="halaqah" tick={SUMBU} tickLine={false} axisLine={false} width={86} interval={0}
                tickFormatter={(v: string) => (tandai.has(v) ? `⚠ ${v}` : v)} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }: TipProps) => {
                if (!active || !payload?.length) return null;
                const h = payload[0].payload as unknown as BarisHalaqahMudir & { nilai: number };
                return <KotakTooltip judul={h.halaqah} baris={[
                  ["Musammi'", h.musammi], [m.pendek, `${fmtA(h.nilai)}${m.satuan}`], ['Santri (terekap)', `${h.santri_aktif} (${h.santri_terekap})`],
                  ...(h.alasan.length ? [['Perhatian', h.alasan.join('; ')] as [string, string]] : []),
                ]} />;
              }} />
              {rujukan !== null && <ReferenceLine x={rujukan} stroke={WARNA.rujukan} strokeDasharray="4 3" ifOverflow="extendDomain" />}
              <Bar dataKey="nilai" fill={warna} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                <LabelList dataKey="nilai" position="right" formatter={(v: unknown) => `${fmtA(Number(v))}${m.satuan}`} style={{ fontSize: 11, fill: WARNA.teks }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="keterangan mt-2">⚠ = halaqah dalam Daftar perhatian.{kosong ? ` ${kosong} halaqah tanpa data${m.kunci === 'ziyadah_per_santri' ? ' (belum diisi atau santrinya sudah khatam)' : ''} tidak ditampilkan.` : ''}</p>
    </Kartu>
  );
};

// ------------------------------------------------------------------ peta halaqah
export const PetaHalaqah: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const tandai = new Set(a.perhatian.halaqah.map((h) => h.halaqah_id));
  const titik = a.perHalaqah.filter((h) => h.kehadiran !== null && h.ziyadah_per_santri !== null)
    .map((h) => ({ x: h.kehadiran!, y: h.ziyadah_per_santri!, nama: h.halaqah, musammi: h.musammi, santri: h.santri_terekap }));
  const biasa = titik.filter((t) => !tandai.has(a.perHalaqah.find((h) => h.halaqah === t.nama)!.halaqah_id));
  const perhatian = titik.filter((t) => tandai.has(a.perHalaqah.find((h) => h.halaqah === t.nama)!.halaqah_id));
  const minX = Math.max(0, Math.floor((Math.min(...titik.map((t) => t.x), 100) - 5) / 10) * 10);
  return (
    <Kartu judul="Peta halaqah" ket="Kehadiran (mendatar) × ziyadah per santri (tegak). Garis = rata-rata lembaga; kiri-bawah = paling perlu perhatian."
      aksi={<Legenda item={[{ k: 'Halaqah', c: WARNA.ziyadah }, { k: '⚠ Perlu perhatian', c: WARNA.kritis }]} />}>
      <div className="h-[300px]">
        {titik.length < 2 ? KOSONG('Butuh data kehadiran & ziyadah minimal 2 halaqah.') : (
          <ResponsiveContainer>
            <ScatterChart margin={{ top: 12, right: 24, left: -8, bottom: 8 }}>
              <CartesianGrid stroke={WARNA.grid} />
              <XAxis type="number" dataKey="x" name="Kehadiran" unit="%" domain={[minX, 100]} tick={SUMBU} tickLine={false} />
              <YAxis type="number" dataKey="y" name="Ziyadah" tick={SUMBU} tickLine={false} width={44} />
              <ZAxis range={[70, 70]} />
              {a.kpi.kehadiran !== null && <ReferenceLine x={a.kpi.kehadiran} stroke={WARNA.rujukan} strokeDasharray="4 3" />}
              {a.kpi.ziyadah_per_santri !== null && <ReferenceLine y={a.kpi.ziyadah_per_santri} stroke={WARNA.rujukan} strokeDasharray="4 3" />}
              <Tooltip content={({ active, payload }: TipProps) => {
                if (!active || !payload?.length) return null;
                const t = payload[0].payload as { x: number; y: number; nama: string; musammi: string; santri: number };
                return <KotakTooltip judul={t.nama} baris={[["Musammi'", t.musammi], ['Kehadiran', `${fmtA(t.x)}%`], ['Ziyadah / santri', `${fmtA(t.y)} hal`], ['Santri terekap', String(t.santri)]]} />;
              }} />
              <Scatter data={biasa} fill={WARNA.ziyadah} stroke="#fff" strokeWidth={1.5} isAnimationActive={false} />
              <Scatter data={perhatian} fill={WARNA.kritis} stroke="#fff" strokeWidth={1.5} shape="triangle" isAnimationActive={false}>
                <LabelList dataKey="nama" content={(p: { x?: number | string; y?: number | string; value?: unknown; index?: number }) => (
                  <text x={Number(p.x)} y={Number(p.y) + ((p.index ?? 0) % 2 ? 16 : -7)} textAnchor="middle" fontSize={10} fill={WARNA.teks}>{String(p.value)}</text>
                )} />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
    </Kartu>
  );
};

// ------------------------------------------------------------------ capaian target per kelas
export const CapaianKelas: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const data = a.perKelas.filter((k) => k.capaian_hafalan !== null).map((k) => ({ ...k, nama: `${k.marhalah} ${k.kelas}`.trim() }));
  return (
    <Kartu judul="Capaian target hafalan per kelas" ket="Rata-rata total hafalan dibanding target kelas semester ini (maks. 100%)">
      {!data.length ? KOSONG('Target hafalan kelas belum diatur untuk semester ini.') : (
        <div style={{ height: Math.max(160, data.length * 30 + 30) }}>
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 96, left: 4, bottom: 4 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke={WARNA.grid} />
              <XAxis type="number" domain={[0, 100]} tick={SUMBU} tickLine={false} axisLine={false} unit="%" />
              <YAxis type="category" dataKey="nama" tick={SUMBU} tickLine={false} axisLine={false} width={80} interval={0} />
              <ReferenceLine x={100} stroke={WARNA.rujukan} strokeDasharray="4 3" />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }: TipProps) => {
                if (!active || !payload?.length) return null;
                const k = payload[0].payload as unknown as (typeof data)[number];
                return <KotakTooltip judul={k.nama} baris={[['Target', `${fmtA(k.target_hafalan)} juz`], ['Rata-rata hafalan', `${fmtA(k.rata_total_juz)} juz`], ['Capaian', `${fmtA(k.capaian_hafalan)}%`], ['Tercapai', `${k.tercapai} dari ${k.dinilai} santri`]]} />;
              }} />
              <Bar dataKey="capaian_hafalan" fill={WARNA.ziyadah} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                <LabelList dataKey="capaian_hafalan" position="right" content={(p: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }) => {
                  const k = data[p.index ?? 0];
                  return <text x={Number(p.x) + Number(p.width) + 6} y={Number(p.y) + Number(p.height) / 2 + 4} fontSize={11} fill={WARNA.teks}>{`${fmtA(k.capaian_hafalan)}% · ${k.tercapai}/${k.dinilai}`}</text>;
                }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Kartu>
  );
};

// ------------------------------------------------------------------ sebaran total hafalan
export const SebaranHafalan: React.FC<{ a: AnalisisMudir }> = ({ a }) => (
  <Kartu judul="Sebaran total hafalan" ket="Jumlah santri per kelompok juz (santri terekap)">
    <div className="h-[220px]">
      {!a.sebaranJuz.some((b) => b.n) ? KOSONG('Belum ada data total hafalan.') : (
        <ResponsiveContainer>
          <BarChart data={a.sebaranJuz} margin={{ top: 18, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={WARNA.grid} />
            <XAxis dataKey="label" tick={SUMBU} tickLine={false} axisLine={false} />
            <YAxis tick={SUMBU} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }: TipProps) => active && payload?.length
              ? <KotakTooltip judul={`${payload[0].payload.label} juz`} baris={[['Santri', String(payload[0].payload.n)]]} /> : null} />
            <Bar dataKey="n" fill={WARNA.ziyadah} radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false}>
              <LabelList dataKey="n" position="top" style={{ fontSize: 11, fill: WARNA.teks }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  </Kartu>
);

// ------------------------------------------------------------------ ujian bulanan per ujian
export const UjianPeriode: React.FC<{ a: AnalisisMudir; semester: string }> = ({ a, semester }) => {
  const u = a.ujian;
  const data = (u?.perPeriode || []).filter((p) => p.n);
  return (
    <Kartu judul={`Ujian bulanan semester ${semester}`} ket={u ? `Rata-rata nilai per ujian · garis = KKM ${u.kkm}` : undefined}>
      {!u || !data.length ? KOSONG('Belum ada nilai ujian bulanan.') : (
        <div style={{ height: Math.max(140, data.length * 34 + 40) }}>
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 110, left: 4, bottom: 4 }} barCategoryGap={8}>
              <CartesianGrid horizontal={false} stroke={WARNA.grid} />
              <XAxis type="number" domain={[0, 100]} tick={SUMBU} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="label" tick={SUMBU} tickLine={false} axisLine={false} width={80} interval={0} />
              <ReferenceLine x={u.kkm} stroke={WARNA.rujukan} strokeDasharray="4 3" />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }: TipProps) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as unknown as (typeof data)[number];
                return <KotakTooltip judul={p.label} baris={[['Santri diuji', String(p.n)], ['Rata-rata', fmtA(p.rata)], ['Lulus KKM', `${fmtA(p.lulus_persen)}%`]]} />;
              }} />
              <Bar dataKey="rata" fill={WARNA.ziyadah} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
                <LabelList dataKey="rata" position="right" content={(p: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }) => {
                  const d = data[p.index ?? 0];
                  return <text x={Number(p.x) + Number(p.width) + 6} y={Number(p.y) + Number(p.height) / 2 + 4} fontSize={11} fill={WARNA.teks}>{`${fmtA(d.rata)} · ${fmtA(d.lulus_persen)}% lulus`}</text>;
                }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Kartu>
  );
};

// ------------------------------------------------------------------ kelancaran per halaqah (komposisi 100%)
export const KelancaranHalaqah: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const label = a.kelancaran.map((k) => k.label);
  const adaNilai = a.kelancaran.some((k) => k.label !== 'Belum dinilai' && k.n > 0);
  const data = a.perHalaqah.filter((h) => h.santri_terekap).map((h) => ({ halaqah: h.halaqah, ...h.kelancaran }));
  return (
    <Kartu judul="Sebaran predikat kelancaran" ket="Per halaqah, dari rekap periode terakhir (santri terekap)"
      aksi={adaNilai ? <Legenda item={label.map((l) => ({ k: l, c: warnaKelancaran(l, a.urutanKelancaran) }))} /> : undefined}>
      {!adaNilai ? KOSONG('Predikat kelancaran belum diisi di Rekap Periode.') : (
        <div style={{ height: Math.max(180, data.length * 26 + 30) }}>
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" stackOffset="expand" margin={{ top: 4, right: 12, left: 4, bottom: 4 }} barCategoryGap={5}>
              <XAxis type="number" tick={SUMBU} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
              <YAxis type="category" dataKey="halaqah" tick={SUMBU} tickLine={false} axisLine={false} width={86} interval={0} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }: TipProps) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload;
                return <KotakTooltip judul={String(r.halaqah)} baris={label.filter((l) => r[l]).map((l) => [l, `${r[l]} santri`] as [string, string])} />;
              }} />
              {label.map((l) => (
                <Bar key={l} dataKey={l} stackId="k" fill={warnaKelancaran(l, a.urutanKelancaran)} stroke="#fff" strokeWidth={1} maxBarSize={18} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Kartu>
  );
};

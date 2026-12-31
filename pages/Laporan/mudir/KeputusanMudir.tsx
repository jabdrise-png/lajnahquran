/**
 * Paket 14 · Bagian pendukung keputusan Laporan Lembaga:
 *  - Rekomendasi tindakan (saran dari temuan; keputusan di pimpinan),
 *  - Tindak lanjut daftar perhatian periode lalu,
 *  - Target & proyeksi akhir semester,
 *  - Kinerja per musammi'.
 * Tanpa ambang batas: hanya angka, urutan, dan target milik lembaga.
 */
import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { StatCard, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { Kartu, Legenda } from '../analitik/bersama';
import { fmtA, LABEL_PROYEKSI, type AnalisisMudir, type BarisMusammi, type Rekomendasi, type StatusProyeksi } from '../../../lib/analisisMudir';
import { WARNA } from '../../../lib/warnaMudir';
import TabelUrut from '../../../components/ui/TabelUrut';

const SUMBU = { fontSize: 11, fill: WARNA.teksLemah };
type TipProps = { active?: boolean; payload?: { payload: Record<string, unknown> }[] };
const Tip: React.FC<{ judul: string; baris: [string, string][] }> = ({ judul, baris }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow">
    <div className="mb-1 font-semibold text-slate-900">{judul}</div>
    {baris.map(([k, v]) => <div key={k} className="flex justify-between gap-4 text-slate-600"><span>{k}</span><span className="tabular-nums font-medium text-slate-900">{v}</span></div>)}
  </div>
);

// ------------------------------------------------------------------ rekomendasi
const NADA_BIDANG: Record<string, 'info' | 'warning' | 'neutral' | 'success'> = { Santri: 'warning', 'Tindak lanjut': 'warning', Target: 'info', Halaqah: 'info', "Musammi'": 'info', Ujian: 'info', 'Isian santri': 'neutral', Data: 'neutral' };

const Sasaran: React.FC<{ xs: string[] }> = ({ xs }) => {
  const [buka, setBuka] = useState(false);
  if (!xs.length) return null;
  const tampil = buka ? xs : xs.slice(0, 4);
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {tampil.map((t) => <span key={t} className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{t}</span>)}
      {xs.length > 4 && <button type="button" className="btn-tautan rounded-lg px-1.5 text-xs font-semibold text-blue-700" onClick={() => setBuka(!buka)}>{buka ? 'ringkas' : `+${xs.length - 4} lainnya`}</button>}
    </div>
  );
};

export const DaftarRekomendasi: React.FC<{ r: Rekomendasi[]; batas?: number; onLihatSemua?: () => void }> = ({ r, batas, onLihatSemua }) => {
  const tampil = batas ? r.slice(0, batas) : r;
  return (
    <Kartu judul="Rekomendasi tindakan" ket="Saran dari temuan laporan, urut prioritas. Keputusan tetap di tangan pimpinan."
      aksi={batas && r.length > batas && onLihatSemua ? <button type="button" className="btn btn-secondary btn-sm" onClick={onLihatSemua}>Semua ({r.length}) <ArrowRight size={14} /></button> : undefined}>
      {!r.length ? <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={15} /> Tidak ada temuan yang perlu ditindaklanjuti.</p> : (
        <ol className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {tampil.map((x) => (
            <li key={x.urut} className="flex flex-col rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold tabular-nums text-white">{x.urut}</span>
                <StatusBadge tone={NADA_BIDANG[x.bidang] || 'neutral'} label={x.bidang} />
              </div>
              <p className="mt-2.5 text-sm font-medium leading-relaxed text-slate-900">{x.temuan}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{x.saran}</p>
              <Sasaran xs={x.sasaran} />
            </li>
          ))}
        </ol>
      )}
    </Kartu>
  );
};

// ------------------------------------------------------------------ tindak lanjut
export const PanelTindakLanjut: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const t = a.tindakLanjut;
  const [lihat, setLihat] = useState<'membaik' | 'tetap' | 'memburuk'>('tetap');
  if (!t) return <Kartu judul="Tindak lanjut periode lalu"><p className="text-sm text-slate-500">Tersedia untuk laporan bulanan yang punya periode sebelumnya.</p></Kartu>;
  const data = t[lihat];
  return (
    <Kartu judul={`Tindak lanjut daftar perhatian ${t.label}`} ket={`${t.total} santri masuk daftar perhatian ${t.label}. Bagaimana keadaan mereka sekarang?`} tanpaPadding>
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        <StatCard label="Membaik" value={String(t.membaik.length)} meta="tidak lagi di daftar" tone="success" />
        <StatCard label="Tetap" value={String(t.tetap.length)} meta="alasan sama/berkurang" tone="neutral" />
        <StatCard label="Memburuk" value={String(t.memburuk.length)} meta="alasan bertambah" tone="warning" />
        <StatCard label="Baru masuk daftar" value={String(t.baru)} meta="periode ini" tone="neutral" />
      </div>
      <div className="flex flex-wrap gap-1.5 px-4">
        {(['tetap', 'memburuk', 'membaik'] as const).map((k) => <button key={k} type="button" className={`tab ${lihat === k ? 'tab-aktif' : ''}`} onClick={() => setLihat(k)}>{k[0].toUpperCase() + k.slice(1)} ({t[k].length})</button>)}
      </div>
      <div className="wadah-tabel mt-3 overflow-x-auto border-0">
        <TabelUrut className="tabel tabel-kartu">
          <thead><tr><th className="text-left">Santri</th><th className="text-left">{t.label}</th><th className="text-left">Sekarang</th></tr></thead>
          <tbody>
            {!data.length ? <tr><td colSpan={3} className="text-center text-sm text-slate-500">Tidak ada.</td></tr> : data.map((s) => (
              <tr key={`${s.nama}-${s.halaqah}`}>
                <td data-label="Santri"><div className="font-semibold text-slate-800">{s.nama}</div><div className="text-xs text-slate-500">{s.halaqah}</div></td>
                <td data-label={t.label} className="text-sm text-slate-600">{s.dulu.join('; ') || '-'}</td>
                <td data-label="Sekarang" className="text-sm text-slate-800">{s.kini.join('; ') || <span className="text-emerald-700">tidak ada catatan</span>}</td>
              </tr>
            ))}
          </tbody>
        </TabelUrut>
      </div>
    </Kartu>
  );
};

// ------------------------------------------------------------------ target & proyeksi
export const WARNA_PROYEKSI: Record<StatusProyeksi, string> = { tercapai: WARNA.baik, diperkirakan_tercapai: WARNA.ziyadah, diperkirakan_belum: WARNA.serius, belum_bisa: WARNA.kosong };
const URUT_P: StatusProyeksi[] = ['tercapai', 'diperkirakan_tercapai', 'diperkirakan_belum', 'belum_bisa'];

const BatangProyeksi: React.FC<{ judul: string; ket: string; data: { nama: string; hitung: Record<StatusProyeksi, number> }[] }> = ({ judul, ket, data }) => (
  <Kartu judul={judul} ket={ket} aksi={<Legenda item={URUT_P.map((k) => ({ k: LABEL_PROYEKSI[k], c: WARNA_PROYEKSI[k] }))} />}>
    {!data.length ? <p className="text-sm text-slate-500">Belum ada data.</p> : (
      <div style={{ height: Math.max(160, data.length * 28 + 34) }}>
        <ResponsiveContainer>
          <BarChart data={data.map((d) => ({ nama: d.nama, ...d.hitung }))} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke={WARNA.grid} />
            <XAxis type="number" tick={SUMBU} tickLine={false} axisLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey="nama" tick={SUMBU} tickLine={false} axisLine={false} width={86} interval={0} />
            <Tooltip cursor={{ fill: '#f5f5f5' }} content={({ active, payload }: TipProps) => active && payload?.length
              ? <Tip judul={String(payload[0].payload.nama)} baris={URUT_P.map((k) => [LABEL_PROYEKSI[k], `${payload[0].payload[k]} santri`] as [string, string])} /> : null} />
            {URUT_P.map((k) => <Bar key={k} dataKey={k} stackId="p" fill={WARNA_PROYEKSI[k]} stroke="#fff" strokeWidth={1} maxBarSize={18} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    )}
  </Kartu>
);

export const PanelTarget: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const p = a.proyeksi;
  const [urut, setUrut] = useState<'kurang' | 'halaqah'>('kurang');
  const belum = useMemo(() => a.perSantri.filter((s) => s.proyeksi && (s.proyeksi.status === 'diperkirakan_belum' || s.proyeksi.status === 'belum_bisa'))
    .sort((x, y) => (urut === 'kurang' ? (y.proyeksi!.kurang_juz ?? 0) - (x.proyeksi!.kurang_juz ?? 0) : x.halaqah.localeCompare(y.halaqah, 'id', { numeric: true }) || x.nama.localeCompare(y.nama))), [a, urut]);
  const [semua, setSemua] = useState(false);
  if (!p.dinilai) return <Kartu judul="Target & proyeksi"><p className="text-sm text-slate-500">Target hafalan kelas untuk semester ini belum diatur, atau santri belum punya data total hafalan.</p></Kartu>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {URUT_P.map((k) => <StatCard key={k} label={LABEL_PROYEKSI[k]} value={String(p.hitung[k])} meta={`dari ${p.dinilai} santri bertarget`} tone="neutral" />)}
      </div>
      <p className="text-xs text-slate-500">Perkiraan = total hafalan sekarang + laju ziyadah (rata-rata 3 periode terakhir) x {p.sisa_bulan !== null ? `sisa ${fmtA(p.sisa_bulan)} bulan` : 'sisa bulan (tanggal akhir semester belum diatur)'} sampai akhir semester.</p>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BatangProyeksi judul="Proyeksi per kelas" ket="Jumlah santri per status" data={p.perKelas.map((x) => ({ nama: x.kelas, hitung: x.hitung }))} />
        <BatangProyeksi judul="Proyeksi per halaqah" ket="Jumlah santri per status" data={p.perHalaqah.map((x) => ({ nama: x.halaqah, hitung: x.hitung }))} />
      </div>
      <Kartu judul={`Santri diperkirakan belum mencapai target (${belum.length})`} ket="Kurang = sisa juz menuju target; perlu = halaman per bulan yang dibutuhkan sampai akhir semester" tanpaPadding
        aksi={<label className="kontrol-label h-9 w-auto"><span>Urut</span><select className="kontrol-dalam" value={urut} onChange={(e) => setUrut(e.target.value as 'kurang' | 'halaqah')} aria-label="Urutkan"><option value="kurang">Kekurangan terbanyak</option><option value="halaqah">Halaqah</option></select></label>}>
        <div className="wadah-tabel overflow-x-auto border-0">
          <TabelUrut className="tabel tabel-kartu">
            <thead><tr>
              <th className="text-left">Santri</th><th className="text-left">Halaqah</th><th className="text-right">Hafalan</th><th className="text-right">Target</th>
              <th className="text-right">Kurang</th><th className="text-right">Perkiraan akhir</th><th className="text-right">Laju (hal/bln)</th><th className="text-right">Perlu (hal/bln)</th>
            </tr></thead>
            <tbody>
              {(semua ? belum : belum.slice(0, 15)).map((s) => (
                <tr key={s.santri_id}>
                  <td data-label="Santri"><div className="font-semibold text-slate-800">{s.nama}</div><div className="text-xs text-slate-500">{`${s.marhalah} ${s.kelas}`.trim()}</div></td>
                  <td data-label="Halaqah" className="text-slate-600">{s.halaqah}</td>
                  <td data-label="Hafalan" className="text-right tabular-nums">{fmtA(s.total_juz)} juz</td>
                  <td data-label="Target" className="text-right tabular-nums">{fmtA(s.target_hafalan)} juz</td>
                  <td data-label="Kurang" className="text-right font-semibold tabular-nums text-slate-900">{fmtA(s.proyeksi!.kurang_juz)} juz</td>
                  <td data-label="Perkiraan akhir" className="text-right tabular-nums">{s.proyeksi!.perkiraan_juz === null ? <span className="text-slate-400">belum bisa</span> : `${fmtA(s.proyeksi!.perkiraan_juz)} juz`}</td>
                  <td data-label="Laju (hal/bln)" className="text-right tabular-nums">{fmtA(s.proyeksi!.laju_hal)}</td>
                  <td data-label="Perlu (hal/bln)" className="text-right tabular-nums">{fmtA(s.proyeksi!.perlu_hal)}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
        {belum.length > 15 && <div className="border-t border-slate-100 p-3 text-center"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua(!semua)}>{semua ? 'Ringkas' : `Tampilkan semua (${belum.length})`}</button></div>}
      </Kartu>
    </div>
  );
};

// ------------------------------------------------------------------ musammi'
const KOLOM_M: { k: keyof BarisMusammi; l: string; s: string; warna: string; maks?: number }[] = [
  { k: 'kehadiran', l: "Kehadiran musammi'", s: '%', warna: WARNA.hadir, maks: 100 },
  { k: 'ziyadah_per_santri', l: 'Ziyadah per santri per bulan', s: ' hal', warna: WARNA.ziyadah },
  { k: 'kehadiran_santri', l: 'Kehadiran santri', s: '%', warna: WARNA.hadir, maks: 100 },
  { k: 'ujian_rata', l: 'Nilai ujian bulanan', s: '', warna: WARNA.ziyadah, maks: 100 },
];

export const PanelMusammi: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const [mi, setMi] = useState(0);
  const m = KOLOM_M[mi];
  const data = a.musammi.filter((x) => x[m.k] !== null).map((x) => ({ ...x, nilai: Number(x[m.k]) })).sort((x, y) => y.nilai - x.nilai);
  const rataM = data.length ? data.reduce((s, x) => s + x.nilai, 0) / data.length : null;
  return (
    <div className="space-y-4">
      <Kartu judul="Perbandingan musammi'" ket={`${m.l}${rataM !== null ? ` · rata-rata ${fmtA(rataM)}${m.s}` : ''}`}>
        <div className="tabs mb-4">
          {KOLOM_M.map((x, i) => <button key={String(x.k)} type="button" className={`tab ${i === mi ? 'tab-aktif' : ''}`} onClick={() => setMi(i)}>{x.l}</button>)}
        </div>
        {!data.length ? <p className="text-sm text-slate-500">Belum ada data.</p> : (
          <div style={{ height: Math.max(200, data.length * 24 + 30) }}>
            <ResponsiveContainer>
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 4, bottom: 4 }} barCategoryGap={5}>
                <CartesianGrid horizontal={false} stroke={WARNA.grid} />
                <XAxis type="number" tick={SUMBU} tickLine={false} axisLine={false} domain={[0, m.maks ?? 'auto']} />
                <YAxis type="category" dataKey="musammi" tick={SUMBU} tickLine={false} axisLine={false} width={110} interval={0} />
                <Tooltip cursor={{ fill: '#f5f5f5' }} content={({ active, payload }: TipProps) => {
                  if (!active || !payload?.length) return null;
                  const x = payload[0].payload as unknown as BarisMusammi & { nilai: number };
                  return <Tip judul={x.musammi} baris={[['Halaqah', x.halaqah.join(', ')], [m.l, `${fmtA(x.nilai)}${m.s}`], ['Santri', String(x.santri)], ['Badal', String(x.badal)]]} />;
                }} />
                <Bar dataKey="nilai" fill={m.warna} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false}>
                  <LabelList dataKey="nilai" position="right" formatter={(v: unknown) => `${fmtA(Number(v))}${m.s}`} style={{ fontSize: 11, fill: WARNA.teks }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Kartu>
      <Kartu judul={`Kinerja per musammi' (${a.musammi.length})`} ket="Gabungan semua halaqah yang diampu; ▲▼ ziyadah dibanding periode lalu" tanpaPadding>
        <div className="wadah-tabel overflow-x-auto border-0">
          <TabelUrut className="tabel tabel-kartu">
            <thead><tr>
              <th className="text-left">Musammi&apos;</th><th className="text-right">Santri</th><th className="text-right">Hadir</th><th className="text-right">Badal</th>
              <th className="text-center">Form</th><th className="text-right">Ziyadah/santri</th><th className="text-right">Kehadiran santri</th>
              <th className="text-right">Ujian (lulus)</th><th className="text-right">Ziyadah 0</th><th className="text-right">Proyeksi belum</th>
            </tr></thead>
            <tbody>
              {a.musammi.map((x) => (
                <tr key={x.musammi}>
                  <td data-label="Musammi'"><div className="font-semibold text-slate-800">{x.musammi}</div><div className="text-xs text-slate-500">{x.halaqah.join(', ')}</div></td>
                  <td data-label="Santri" className="text-right tabular-nums">{x.santri}</td>
                  <td data-label="Hadir" className="text-right tabular-nums">{fmtA(x.kehadiran, '%')}<span className="ml-1 text-xs text-slate-400">({x.total_sesi} sesi)</span></td>
                  <td data-label="Badal" className="text-right tabular-nums">{x.badal}</td>
                  <td data-label="Form" className="text-center tabular-nums">{x.form_terkirim}/{x.form_diharapkan}</td>
                  <td data-label="Ziyadah/santri" className="text-right tabular-nums">{fmtA(x.ziyadah_per_santri)}
                    {x.selisih_ziyadah !== null && Math.abs(x.selisih_ziyadah) >= 0.05 && <span className={`ml-1 text-xs ${x.selisih_ziyadah > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{x.selisih_ziyadah > 0 ? '▲' : '▼'}{fmtA(Math.abs(x.selisih_ziyadah))}</span>}</td>
                  <td data-label="Kehadiran santri" className="text-right tabular-nums">{fmtA(x.kehadiran_santri, '%')}</td>
                  <td data-label="Ujian (lulus)" className="text-right tabular-nums">{x.ujian_rata !== null ? <>{fmtA(x.ujian_rata)} <span className="text-xs text-slate-500">({fmtA(x.ujian_lulus_persen, '%')})</span></> : '-'}</td>
                  <td data-label="Ziyadah 0" className="text-right tabular-nums">{x.ziyadah_nol}</td>
                  <td data-label="Proyeksi belum" className="text-right tabular-nums">{x.diperkirakan_belum}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </Kartu>
    </div>
  );
};

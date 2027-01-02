/**
 * Paket 33 · Laporan Lembaga satu halaman: bagian-bagian di bawah Ringkasan.
 * Urutan: Hafalan · Murojaah · Kelancaran · Kehadiran santri · Musammi' · Ujian · Isian santri · Santri perlu perhatian.
 */
import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import TabelUrut from '../../../components/ui/TabelUrut';
import { Garis, KartuGrafik, Legenda, fmt, ORANYE, type Seri } from '../../Evaluasi/statistik/TabStatistik';
import { GarisKelas, KomposisiIsian, type DataLaporan } from './RingkasanLaporan';
import { RENTANG_JUZ, alasanKelancaran, type TitikLaporan } from '../../../lib/laporanLembaga';
import { teksAsliPeriode } from '../../../lib/bulanPeriode';
import { teksKelancaran } from '../../../lib/penilaianSetoran';
import { BlokKelancaran } from '../../../components/penilaian/BlokKelancaran';

const KISI = '#f0f0f0'; const TINTA2 = '#737373';
const WARNA_STATUS: Record<string, string> = { hadir: '#5fae8b', terlambat: '#e0a63a', izin: '#6a95dc', sakit: '#8a78e0', alpa: '#d9534f', skors: '#737373' };
const warnaStatus = (k: string, i: number) => WARNA_STATUS[k] || ['#2a9d8a', '#e48aae', '#a16207'][i % 3];

export const Bagian: React.FC<{ id: string; judul: string; sub?: string; children: React.ReactNode }> = ({ id, judul, sub, children }) => (
  <section id={`laporan-${id}`} className="scroll-mt-20 space-y-4">
    <div className="pt-2">
      <h2 className="text-xl font-semibold text-slate-900">{judul}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
    </div>
    {children}
  </section>
);

const Kosong: React.FC<{ teks: string }> = ({ teks }) => <p className="py-8 text-center text-sm text-slate-500">{teks}</p>;
const sumbuY = { tick: { fontSize: 11, fill: '#a1a1a1' }, axisLine: false, tickLine: false, width: 44 } as const;
const sumbuX = { tick: { fontSize: 11, fill: TINTA2 }, axisLine: { stroke: '#d4d4d4' }, tickLine: false } as const;

// ------------------------------------------------------------------ Hafalan
export const BagianHafalan: React.FC<{ d: DataLaporan }> = ({ d }) => {
  const t = d.titik; const akhir = t[t.length - 1];
  const dataS = RENTANG_JUZ.map((r, i) => ({ label: r.label, awal: d.sebaran.awal?.[i] ?? null, akhir: d.sebaran.akhir[i] }));
  const khatam = d.tumbuh.filter((x) => x.khatam).sort((a, b) => a.nama.localeCompare(b.nama));
  const terbaik = d.tumbuh.filter((x) => x.awal < 30 && x.naik > 0).sort((a, b) => b.naik - a.naik).slice(0, 10);
  return (
    <Bagian id="hafalan" judul="Hafalan" sub="Perkembangan total hafalan santri dari awal sampai akhir rentang laporan">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <KartuGrafik judul="Perkembangan hafalan per kelas" sub={`Rata-rata total hafalan (juz) per bulan · ${akhir.n} santri terekap bulan ${akhir.label}`}>
            <GarisKelas titik={t} ukuran="hafalan" maks={30} satuan="juz" tinggi={260} />
          </KartuGrafik>
        </div>
        <KartuGrafik judul="Sebaran hafalan" sub={d.sebaran.labelAwal ? `Jumlah santri per rentang hafalan · ${d.sebaran.labelAwal} dibanding ${d.sebaran.labelAkhir}` : `Jumlah santri per rentang hafalan · ${d.sebaran.labelAkhir}`}>
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dataS} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={KISI} />
                <XAxis dataKey="label" {...sumbuX} interval={0} tickFormatter={(v: string) => String(v).replace(/ juz$/, '')} />
                <YAxis {...sumbuY} allowDecimals={false} label={{ value: 'santri', position: 'top', offset: 8, fontSize: 10, fill: '#a1a1a1' }} />
                <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(v: number, n: string) => [`${v} santri`, n === 'awal' ? d.sebaran.labelAwal : d.sebaran.labelAkhir]} />
                {d.sebaran.awal && <Bar dataKey="awal" fill="#bfd4f5" radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false} />}
                <Bar dataKey="akhir" fill="#3f6fc0" radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                  <LabelList dataKey="akhir" position="top" fontSize={10} fill={TINTA2} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex justify-center gap-5 text-xs text-slate-600">
            {d.sebaran.awal && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#bfd4f5" }} />{d.sebaran.labelAwal}</span>}
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#3f6fc0" }} />{d.sebaran.labelAkhir}</span>
          </div>
        </KartuGrafik>
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="min-w-0 [&>section]:h-full xl:col-span-2">
        <section className="card overflow-hidden">
          <div className="p-4 pb-3 sm:px-5">
            <h3 className="judul-bagian">Pertumbuhan hafalan terbaik</h3>
            <p className="text-xs text-slate-500">10 santri dengan pertambahan hafalan terbesar di rentang ini</p>
          </div>
          <ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
            {terbaik.map((x) => (
              <li key={x.santri_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-900">{x.nama}</p><p className="truncate text-xs text-slate-500">{x.kelas} · {x.halaqah}</p></div>
                <div className="shrink-0 text-right tabular-nums"><p className="text-sm font-medium text-slate-900">+{fmt(x.naik)} juz</p><p className="text-xs text-slate-500">{fmt(x.awal)} → {fmt(x.akhir)}</p></div>
              </li>
            ))}
          </ul>
          <div className="wadah-tabel hidden md:block">
            <TabelUrut className="tabel">
              <thead><tr><th>Santri</th><th>Halaqah</th><th className="text-right">Awal</th><th className="text-right">Akhir</th><th className="text-right">Naik</th></tr></thead>
              <tbody>
                {terbaik.map((x) => (
                  <tr key={x.santri_id}>
                    <td><div className="font-medium text-slate-900">{x.nama}</div><div className="text-xs text-slate-500">{x.kelas}</div></td>
                    <td>{x.halaqah}</td><td className="text-right tabular-nums">{fmt(x.awal)}</td><td className="text-right tabular-nums">{fmt(x.akhir)}</td>
                    <td className="text-right font-medium tabular-nums text-slate-900">+{fmt(x.naik)} juz</td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut>
          </div>
        </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
        <section className="card p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="judul-bagian">Santri khatam</h3>
            <span className="text-xl font-semibold tabular-nums text-slate-900">{khatam.length}</span>
          </div>
          <p className="text-xs text-slate-500">Mencapai 30 juz di rentang ini</p>
          {khatam.length ? (
            <ul className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto text-sm">
              {khatam.map((x) => <li key={x.santri_id} className="flex justify-between gap-3 py-1.5"><span className="text-slate-900">{x.nama}</span><span className="text-xs text-slate-500">{x.kelas} · {x.halaqah}</span></li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-slate-500">Belum ada santri yang khatam di rentang ini.</p>}
        </section>
          <div className="flex-1">
        <KartuGrafik judul="Ziyadah" sub={`Tidak wajib · rata-rata halaman di antara santri yang ziyadah · disetarakan per bulan · ${akhir.ziyadah_santri} santri ziyadah periode ${akhir.label}`}>
          <div style={{ height: 330 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={t} margin={{ top: 22, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={KISI} />
                <XAxis dataKey="label" {...sumbuX} />
                <YAxis {...sumbuY} label={{ value: 'hal', position: 'top', offset: 12, fontSize: 10, fill: '#a1a1a1' }} />
                <Tooltip cursor={{ fill: '#f5f5f5' }} formatter={(v: number, _n: string, p: { payload?: TitikLaporan }) => {
                  const x = p.payload; const asli = x ? teksAsliPeriode(x.ziyadah_rata, null, 'hal', x.hari, x.bulan) : undefined;
                  return [`${fmt(v)} hal/bulan · ${x?.ziyadah_santri ?? 0} santri${asli ? ` · ${asli.toLowerCase()}` : ''}`, 'Ziyadah per santri'];
                }} />
                <Bar dataKey="ziyadah_bln" fill="#6a95dc" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  <LabelList dataKey="ziyadah_bln" position="top" fontSize={11} fill={TINTA2} formatter={(v: number) => fmt(v)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </KartuGrafik>
          </div>
        </div>
      </div>
    </Bagian>
  );
};

// ------------------------------------------------------------------ Murojaah
export const BagianMurojaah: React.FC<{ d: DataLaporan }> = ({ d }) => {
  const t = d.titik; const akhir = t[t.length - 1];
  const seriM: Seri[] = [
    { kunci: 'murojaah_bln', nama: 'Murojaah per santri', warna: ORANYE, satuan: ' juz' },
    { kunci: 'target_bln', nama: 'Target murojaah', warna: ORANYE, putus: true, satuan: ' juz' },
  ];
  const maksM = Math.max(20, Math.ceil(Math.max(...t.map((x) => Math.max(x.murojaah_bln || 0, x.target_bln || 0))) / 5) * 5);
  return (
    <Bagian id="murojaah" judul="Murojaah" sub="Wajib bagi semua santri · target mengikuti aturan murojaah lembaga">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <KartuGrafik judul="Murojaah dibanding target" sub="Rata-rata juz per santri, disetarakan per bulan · garis putus = target">
          <Garis data={t.map((x) => ({ label: x.label, murojaah_bln: x.murojaah_bln, target_bln: x.target_bln }))} seri={seriM} maks={maksM} satuan="juz"
            titik={t.map((x) => ({ ...x, asli: teksAsliPeriode(x.murojaah_juz, x.target_murojaah, 'juz', x.hari, x.bulan) }))} tinggi={240} />
          <Legenda seri={seriM} />
        </KartuGrafik>
        <KartuGrafik judul="Santri memenuhi target murojaah" sub={`Persen santri · ${akhir.n_murojaah_dinilai} santri dinilai periode ${akhir.label}`}>
          <Garis data={t.map((x) => ({ label: x.label, murojaah_memenuhi: x.murojaah_memenuhi }))} seri={[{ kunci: 'murojaah_memenuhi', nama: 'Memenuhi target', warna: ORANYE, satuan: '%' }]} maks={100} satuan="%" titik={t} tinggi={240} />
        </KartuGrafik>
      </div>
    </Bagian>
  );
};

// ------------------------------------------------------------------ Kelancaran
export const BagianKelancaran: React.FC<{ d: DataLaporan; urutanPredikat: string[] }> = ({ d, urutanPredikat }) => {
  const t = d.titik; const akhir = t[t.length - 1];
  if (d.lama) {
    return (
      <Bagian id="kelancaran" judul="Kelancaran hafalan" sub={`Dari isian "${d.lama.label}". Admin bisa menghubungkannya ke predikat di Referensi › Penilaian setoran`}>
        <KomposisiIsian g={d.lama} titik={t} judul={d.lama.label} />
      </Bagian>
    );
  }
  if (!t.some((x) => x.kelancaran.jumlah)) return null;
  return (
    <Bagian id="kelancaran" judul="Kelancaran hafalan" sub={akhir.labelPanjang}>
      <BlokKelancaran urutanPredikat={urutanPredikat} ringkasan={akhir.kelancaran}
        perPeriode={t.map((x) => ({ label: x.label, labelPanjang: x.labelPanjang, n: x.kelancaran.jumlah, nilai: x.kelancaran.nilaiRata }))} />
    </Bagian>
  );
};

// ------------------------------------------------------------------ Kehadiran santri
export const BagianKehadiran: React.FC<{ d: DataLaporan }> = ({ d }) => {
  const { titik, status } = d.hadir; const total: Record<string, number> = d.hadir.total;
  const [sembunyi, setSembunyi] = useState<Set<string>>(new Set());
  const seri: Seri[] = status.map((s, i) => ({ kunci: s.code, nama: s.name, warna: warnaStatus(s.code, i), satuan: '%' }));
  const tampil = seri.filter((s) => !sembunyi.has(s.kunci));
  const maks = Math.max(10, Math.ceil(Math.max(0, ...titik.flatMap((x) => tampil.map((s) => Number(x[s.kunci]) || 0))) / 10) * 10);
  const n: number = Object.values(total).reduce((a: number, b: number) => a + b, 0);
  const donat = status.map((s, i) => ({ nama: s.name, kode: s.code, nilai: total[s.code] || 0, warna: warnaStatus(s.code, i) })).filter((x) => x.nilai > 0);
  const hadirPct = n ? (100 * ((total.hadir || 0) + (total.terlambat || 0))) / n : null;
  return (
    <Bagian id="kehadiran" judul="Kehadiran santri" sub="Dari absensi harian · persen dari seluruh catatan absensi">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*:first-child]:xl:col-span-2">
        <KartuGrafik judul="Kehadiran per bulan" sub="Persen tiap status · ketuk legenda untuk menyembunyikan (mis. Hadir, agar status lain terlihat jelas)">
          {titik.length ? (<>
            <Garis data={titik} seri={seri} sembunyi={sembunyi} maks={maks} satuan="%" titik={titik} tinggi={280} />
            <Legenda seri={seri} sembunyi={sembunyi} ketuk={(k) => setSembunyi((x) => { const y = new Set(x); if (y.has(k)) y.delete(k); else y.add(k); return y; })} />
          </>) : <Kosong teks="Belum ada absensi di rentang ini." />}
        </KartuGrafik>
        <KartuGrafik judul="Komposisi kehadiran" sub={`Seluruh rentang · ${n.toLocaleString('id-ID')} catatan absensi`}>
          {n ? (<>
            <div className="relative" style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donat} dataKey="nilai" nameKey="nama" innerRadius={62} outerRadius={90} paddingAngle={1} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
                    {donat.map((x) => <Cell key={x.kode} fill={x.warna} />)}
                  </Pie>
                  <Tooltip formatter={(v: number, nm: string) => [`${fmt((100 * v) / n)}% · ${v.toLocaleString('id-ID')}`, nm]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-semibold tabular-nums text-slate-900">{fmt(hadirPct)}%</span>
                <span className="text-xs text-slate-500">hadir + terlambat</span>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {donat.map((x) => (
                <li key={x.kode} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.warna }} />
                  <span className="flex-1 text-slate-700">{x.nama}</span>
                  <span className="tabular-nums text-slate-900">{fmt((100 * x.nilai) / n)}%</span>
                </li>
              ))}
            </ul>
          </>) : <Kosong teks="Belum ada absensi." />}
        </KartuGrafik>
      </div>
      <KartuGrafik judul="Kehadiran per kelas" sub="Persen hadir per bulan (Σ hadir ÷ Σ sesi rekap)">
        <GarisKelas titik={d.titik} ukuran="kehadiran" maks={100} satuan="%" lantai={60} tinggi={240} />
      </KartuGrafik>
    </Bagian>
  );
};

// ------------------------------------------------------------------ Musammi'
export const BagianMusammi: React.FC<{ d: DataLaporan; labelLancar: string | null }> = ({ d, labelLancar }) => {
  const pct = (v: number | null) => (v === null ? '-' : `${fmt(v)}%`);
  const tm = d.hadirMusammi;
  const adaKel = d.baris.some((b) => b.kelancaran.jumlah > 0);
  return (
    <Bagian id="musammi" judul="Musammi' & halaqah" sub="Kehadiran musammi' dan perkembangan santri yang dipegangnya · tanpa skor atau peringkat">
      <KartuGrafik judul="Kehadiran musammi' per bulan" sub="Persen hadir (sesi yang digantikan badal tidak dihitung hadir)">
        {tm.length ? <Garis data={tm} seri={[{ kunci: 'hadir', nama: "Hadir", warna: '#4a7fd6', satuan: '%' }]} maks={100} satuan="%" titik={tm} tinggi={220} /> : <Kosong teks="Belum ada absensi musammi' di rentang ini." />}
      </KartuGrafik>
      <section className="card overflow-hidden">
        <div className="p-4 pb-3 sm:px-5">
          <h3 className="judul-bagian">Performa per halaqah</h3>
          <p className="text-xs text-slate-500">Seluruh rentang laporan untuk santri yang dipegang di periode terakhir · Tambah hafalan = rata-rata pertambahan juz per santri · {labelLancar ? 'Lancar = isian kualitas hafalan' : 'Kelancaran = rata-rata semua setoran'}</p>
        </div>
        <ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
          {d.baris.map((b) => (
            <li key={b.halaqah_id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-medium text-slate-900">{b.nama}</p>
                <p className="shrink-0 text-sm font-medium tabular-nums text-slate-900">{b.pertumbuhan === null ? '-' : `${b.pertumbuhan > 0 ? '+' : ''}${fmt(b.pertumbuhan)} juz`}</p>
              </div>
              <p className="truncate text-xs text-slate-500">{b.musammi} · {b.n}/{b.diharapkan} santri{b.badal ? ` · ${b.badal} badal` : ''}</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {([
                  ["Hadir musammi'", pct(b.kehadiran_musammi)], ['Hadir santri', pct(b.kehadiran_rentang)],
                  ['Murojaah/bulan', b.murojaah_rata === null ? '-' : `${fmt(b.murojaah_rata)} juz`], ['Penuhi target', pct(b.murojaah_memenuhi)],
                  ...(labelLancar ? [['Lancar', pct(b.lancar)]] : b.kelancaran.jumlah ? [['Kelancaran', teksKelancaran(b.kelancaran.predikat, b.kelancaran.nilaiRata)]] : []), ['Form', `${b.form_terkirim}/${b.form_total}`],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2"><dt className="text-slate-500">{k}</dt><dd className={`tabular-nums ${k === 'Form' && b.form_terkirim < b.form_total ? 'text-amber-700' : 'text-slate-900'}`}>{v}</dd></div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <div className="wadah-tabel hidden md:block">
          <TabelUrut className="tabel [&_th]:!whitespace-normal [&_th]:!px-2 [&_td]:!px-2 [&_th:first-child]:!pl-5 [&_td:first-child]:!pl-5 [&_th:last-child]:!pr-5 [&_td:last-child]:!pr-5 [&_th]:align-bottom [&_td]:!whitespace-nowrap min-w-[760px]">
            <thead>
              <tr>
                <th>Halaqah · musammi'</th><th className="text-right">Santri</th><th className="text-right">Hadir musammi'</th>
                <th className="text-right">Tambah hafalan</th><th className="text-right">Murojaah/bulan</th><th className="text-right">Penuhi target</th>
                <th className="text-right">Hadir santri</th>{labelLancar ? <th className="text-right">Lancar</th> : adaKel && <th>Kelancaran</th>}<th className="text-right">Form</th>
              </tr>
            </thead>
            <tbody>
              {d.baris.map((b) => (
                <tr key={b.halaqah_id}>
                  <td><div className="font-medium text-slate-900">{b.nama}</div><div className="text-xs text-slate-500">{b.musammi}</div></td>
                  <td className="text-right tabular-nums">{b.n}/{b.diharapkan}</td>
                  <td className="text-right tabular-nums">{pct(b.kehadiran_musammi)}{b.badal ? <div className="text-xs text-slate-500">{b.badal} badal</div> : null}</td>
                  <td className="text-right tabular-nums">{b.pertumbuhan === null ? '-' : `${b.pertumbuhan > 0 ? '+' : ''}${fmt(b.pertumbuhan)} juz`}</td>
                  <td className="text-right tabular-nums">{b.murojaah_rata === null ? '-' : `${fmt(b.murojaah_rata)} juz`}</td>
                  <td className="text-right tabular-nums">{pct(b.murojaah_memenuhi)}</td>
                  <td className="text-right tabular-nums">{pct(b.kehadiran_rentang)}</td>
                  {labelLancar ? <td className="text-right tabular-nums">{pct(b.lancar)}</td> : adaKel && <td>{teksKelancaran(b.kelancaran.predikat, b.kelancaran.nilaiRata)}</td>}
                  <td className={`text-right tabular-nums ${b.form_terkirim < b.form_total ? 'text-amber-700' : ''}`}>{b.form_terkirim}/{b.form_total}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </section>
    </Bagian>
  );
};

// ------------------------------------------------------------------ Ujian
export const BagianUjian: React.FC<{ d: DataLaporan; kkm: number }> = ({ d, kkm }) => {
  const seri: Seri[] = [
    { kunci: 'rata', nama: 'Rata-rata nilai', warna: '#6a95dc', satuan: '' },
    { kunci: 'lulus', nama: 'Lulus', warna: '#4a7fd6', satuan: '%' },
  ];
  const t = d.ujian.bulanan.map((x) => ({ ...x, labelPanjang: x.label }));
  return (
    <Bagian id="ujian" judul="Ujian" sub={`Nilai terbaik tiap santri per ujian · lulus bila nilai ≥ ${kkm}`}>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*:first-child]:xl:col-span-2">
        <KartuGrafik judul="Ujian bulanan" sub="Rata-rata nilai dan persen lulus per ujian">
          {t.length ? (<><Garis data={t} seri={seri} maks={100} satuan="" titik={t} tinggi={240} /><Legenda seri={seri} /></>) : <Kosong teks="Belum ada nilai ujian bulanan di rentang ini." />}
        </KartuGrafik>
        <section className="card p-4 sm:p-5">
          <h3 className="judul-bagian">Ujian semester</h3>
          {d.ujian.semester.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {d.ujian.semester.map((x) => (
                <div key={x.label} className="space-y-3 py-3 first:pt-0">
                  <p className="text-sm text-slate-500">{x.label} · {x.n} santri</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="text-2xl font-semibold tabular-nums text-slate-900">{fmt(x.rata)}</p><p className="text-xs text-slate-500">rata-rata nilai</p></div>
                    <div><p className="text-2xl font-semibold tabular-nums text-slate-900">{fmt(x.lulus)}%</p><p className="text-xs text-slate-500">lulus</p></div>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-slate-500">Belum ada nilai ujian semester.</p>}
        </section>
      </div>
    </Bagian>
  );
};

// ------------------------------------------------------------------ Isian santri (berdiri sendiri: semua isian pilihan lembaga)
export const BagianIsian: React.FC<{ d: DataLaporan }> = ({ d }) => {
  const kel = d.lama;
  const isian = d.isian.filter((g) => g.kunci !== kel?.kunci && g.kunci !== d.isianDipindah);
  if (!isian.length && (kel || d.isianDipindah)) return null;
  return (
    <Bagian id="isian" judul="Isian santri" sub={`Isian pilihan dari form periode${kel ? ` · ${kel.label} ada di bagian Kelancaran` : ''}`}>
      {isian.length ? (
        <div className={`grid grid-cols-1 gap-5 ${isian.length > 1 ? 'xl:grid-cols-2' : ''}`}>{isian.map((g) => <KomposisiIsian key={g.kunci} g={g} titik={d.titik} />)}</div>
      ) : <section className="card"><Kosong teks="Belum ada isian pilihan." /></section>}
    </Bagian>
  );
};

// ------------------------------------------------------------------ Santri perlu perhatian
export const BagianPerhatian: React.FC<{ d: DataLaporan }> = ({ d }) => {
  const rendah = alasanKelancaran(d);
  const [saring, setSaring] = useState('semua');
  const [semua, setSemua] = useState(false);
  const kelompok = useMemo(() => [
    { id: 'murojaah', label: 'Murojaah', cocok: (a: string) => a.startsWith('Murojaah') || a === 'Tidak murojaah' },
    { id: 'rekap', label: 'Belum direkap', cocok: (a: string) => a === 'Belum direkap' },
    { id: 'hadir', label: 'Kehadiran turun', cocok: (a: string) => a.startsWith('Kehadiran turun') },
    { id: 'ujian', label: 'Belum lulus ujian', cocok: (a: string) => a === 'Belum lulus ujian' },
    ...(rendah ? [{ id: 'lancar', label: rendah, cocok: (a: string) => a === rendah }] : []),
  ].map((x) => ({ ...x, n: d.perhatian.filter((s) => s.alasan.some(x.cocok)).length })).filter((x) => x.n > 0), [d.perhatian, rendah]);
  const tampil = saring === 'semua' ? d.perhatian : d.perhatian.filter((s) => s.alasan.some(kelompok.find((k) => k.id === saring)!.cocok));
  const batas = semua ? tampil : tampil.slice(0, 12);
  return (
    <Bagian id="perhatian" judul={`Santri perlu perhatian (${d.perhatian.length})`} sub={`${d.titik[d.titik.length - 1].labelPanjang} · murojaah wajib; santri yang belum ziyadah tidak dimasukkan`}>
      <section className="card overflow-hidden">
        <div className="p-3 sm:px-5">
          <div className="tabs" role="group" aria-label="Saring alasan">
            <button type="button" className={`tab ${saring === 'semua' ? 'tab-aktif' : ''}`} onClick={() => setSaring('semua')}>Semua</button>
            {kelompok.map((k) => <button key={k.id} type="button" className={`tab ${saring === k.id ? 'tab-aktif' : ''}`} onClick={() => setSaring(k.id)}>{k.label} ({k.n})</button>)}
          </div>
        </div>
        <ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
          {batas.map((s) => (
            <li key={s.santri_id} className="px-4 py-2.5">
              <p className="truncate text-sm font-medium text-slate-900">{s.nama}</p>
              <p className="truncate text-xs text-slate-500">{s.kelas} · {s.halaqah}</p>
              <p className="mt-0.5 text-xs text-slate-700">{s.alasan.join(' · ')}</p>
            </li>
          ))}
        </ul>
        <div className="wadah-tabel hidden md:block">
          <TabelUrut className="tabel">
            <thead><tr><th>Santri</th><th>Halaqah</th><th>Alasan</th></tr></thead>
            <tbody>
              {batas.map((s) => (
                <tr key={s.santri_id}>
                  <td><div className="font-medium text-slate-900">{s.nama}</div><div className="text-xs text-slate-500">{s.kelas}</div></td>
                  <td>{s.halaqah}</td>
                  <td><div className="flex flex-wrap gap-1.5">{s.alasan.map((a) => <span key={a} className="badge badge-netral">{a}</span>)}</div></td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
        {tampil.length > 12 && (
          <div className="border-t border-slate-100 p-3 text-center">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua((v) => !v)}>{semua ? 'Ringkas' : `Tampilkan semua (${tampil.length})`}</button>
          </div>
        )}
      </section>
    </Bagian>
  );
};

/**
 * Paket 14 · Bagian "Isian santri" Laporan Lembaga: rekap pertanyaan tambahan di Rekap Periode,
 * dengan perbandingan lengkap terhadap periode pembanding (bulanan: periode lalu; semester: awal semester):
 *  - sebaran tiap pilihan lalu → sekarang (batang & tabel selisih),
 *  - nilai lembaga (skor / % Ya / rata-rata) dan per halaqah dengan ▲▼,
 *  - perubahan per santri: naik / turun / tetap, daftar santri yang turun & naik,
 *  - jawaban teks berdampingan dengan jawaban periode lalu.
 */
import React, { useState } from 'react';
import { Kartu } from '../analitik/bersama';
import { fmtA } from '../../../lib/analisisMudir';
import type { PerubahanSantri, RekapPertanyaan } from '../../../lib/isianBebas';
import { RAMP_KELANCARAN } from '../../../lib/warnaMudir';
import TabelUrut from '../../../components/ui/TabelUrut';

export const warnaOpsi = (i: number, n: number) => (n <= 1 ? RAMP_KELANCARAN[0] : RAMP_KELANCARAN[Math.round((i * (RAMP_KELANCARAN.length - 1)) / (n - 1))]);
const pct = (a: number, b: number) => (b ? (100 * a) / b : null);

/** netral = arah saja (tanpa warna baik/buruk), mis. naik-turunnya porsi satu pilihan. */
const Selisih: React.FC<{ v: number | null; satuan?: string; kecil?: boolean; netral?: boolean }> = ({ v, satuan = '', kecil, netral }) => {
  if (v === null) return null;
  if (Math.abs(v) < 0.05) return <span className={`${kecil ? 'text-xs' : 'text-sm'} text-slate-400`}>tetap</span>;
  return <span className={`${kecil ? 'text-xs' : 'text-sm'} font-semibold tabular-nums ${netral ? 'text-slate-600' : v > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{v > 0 ? '▲' : '▼'} {fmtA(Math.abs(v))}{satuan}</span>;
};

const Batang: React.FC<{ q: RekapPertanyaan; kunci: 'n' | 'nLalu'; label: string }> = ({ q, kunci, label }) => {
  const total = q.opsi.reduce((a, o) => a + o[kunci], 0);
  return (
    <div className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-xs text-slate-500">{label}</span>
      <div className="flex h-3.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${label}: ${q.opsi.map((o) => `${o.label} ${o[kunci]}`).join(', ')}`}>
        {total ? q.opsi.map((o, i) => o[kunci] ? (
          <div key={o.label} style={{ width: `${(100 * o[kunci]) / total}%`, background: warnaOpsi(i, q.opsi.length) }} className="h-full border-r-2 border-white last:border-r-0" title={`${o.label}: ${o[kunci]}`} />
        ) : null) : null}
      </div>
      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-500">{total}</span>
    </div>
  );
};

const DaftarPerubahan: React.FC<{ judul: string; data: PerubahanSantri[]; nada: 'turun' | 'naik' }> = ({ judul, data, nada }) => (
  <div>
    <div className={`mb-1 text-xs font-semibold ${nada === 'turun' ? 'text-red-700' : 'text-emerald-700'}`}>{judul}</div>
    <ul className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100 text-sm">
      {data.map((t) => (
        <li key={t.santri.santri_id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-2.5 py-1.5">
          <span className="text-slate-800">{t.santri.nama} <span className="text-xs text-slate-400">· {t.santri.halaqah}</span></span>
          <span className="text-xs text-slate-600">{t.dari} → <span className="font-semibold text-slate-900">{t.ke}</span></span>
        </li>
      ))}
    </ul>
  </div>
);

const KartuPertanyaan: React.FC<{ q: RekapPertanyaan; labelLalu: string | null; labelIni: string }> = ({ q, labelLalu, labelIni }) => {
  const [buka, setBuka] = useState<'' | 'turun' | 'naik' | 'terendah'>('');
  const ada = !!labelLalu;
  const satuanNilai = q.jenis === 'boolean' ? '% Ya' : '';
  const judulNilai = q.jenis === 'number' ? 'rata-rata' : q.jenis === 'boolean' ? '' : 'skor';
  const totalIni = q.opsi.reduce((a, o) => a + o.n, 0);
  const totalLalu = q.opsi.reduce((a, o) => a + o.nLalu, 0);
  const p = q.perubahan;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold text-slate-900">{q.label}</div>
          <div className="text-xs text-slate-500">{q.terisi} dari {q.total} santri menjawab{ada ? ` · ${labelLalu}: ${q.terisiLalu}` : ''}</div>
        </div>
        {q.nilai !== null && (
          <div className="text-right">
            <div className="text-sm font-semibold tabular-nums text-slate-900">{judulNilai} {fmtA(q.nilai)}{satuanNilai}</div>
            {ada && q.nilaiLalu !== null && <div className="flex items-center justify-end gap-1.5 text-xs text-slate-500"><span>{labelLalu} {fmtA(q.nilaiLalu)}</span><Selisih kecil v={q.nilai - q.nilaiLalu} /></div>}
          </div>
        )}
      </div>

      {q.jenis !== 'number' ? (
        <>
          <div className="space-y-1.5">
            {ada && <Batang q={q} kunci="nLalu" label={labelLalu!} />}
            <Batang q={q} kunci="n" label={labelIni} />
          </div>
          <TabelUrut className="tabel mt-3 w-full text-sm">
            <thead><tr className="text-xs text-slate-500">
              <th className="py-1 text-left font-medium">Jawaban</th>
              {ada && <th className="py-1 text-right font-medium">{labelLalu}</th>}
              <th className="py-1 text-right font-medium">{labelIni}</th>
              {ada && <th className="py-1 text-right font-medium">Selisih</th>}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {q.opsi.map((o, i) => {
                const a = pct(o.n, totalIni); const b = pct(o.nLalu, totalLalu);
                return (
                  <tr key={o.label}>
                    <td className="py-1.5"><span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: warnaOpsi(i, q.opsi.length) }} />{o.label}</span></td>
                    {ada && <td className="py-1.5 text-right tabular-nums text-slate-500">{o.nLalu} <span className="text-xs">({fmtA(b, '%', 0)})</span></td>}
                    <td className="py-1.5 text-right tabular-nums text-slate-900">{o.n} <span className="text-xs text-slate-500">({fmtA(a, '%', 0)})</span></td>
                    {ada && <td className="py-1.5 text-right"><Selisih kecil netral v={a !== null && b !== null ? a - b : null} satuan=" poin" /></td>}
                  </tr>
                );
              })}
            </tbody>
          </TabelUrut>
        </>
      ) : (
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          {[['Rata-rata', q.angka.rata], ['Terendah', q.angka.min], ['Tertinggi', q.angka.maks]].map(([l, v]) => (
            <div key={String(l)} className="rounded-lg bg-slate-50 px-2 py-2"><div className="text-xs text-slate-500">{l}</div><div className="font-semibold tabular-nums">{fmtA(v as number | null)}</div></div>
          ))}
        </div>
      )}

      {ada && p.dibandingkan > 0 && (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-xs text-slate-500">Perubahan jawaban {p.dibandingkan} santri yang menjawab di kedua periode</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <button type="button" disabled={!p.naik} onClick={() => setBuka(buka === 'naik' ? '' : 'naik')} className="btn-tautan font-semibold text-emerald-700 disabled:opacity-60">▲ {p.naik} membaik</button>
            <button type="button" disabled={!p.turun} onClick={() => setBuka(buka === 'turun' ? '' : 'turun')} className="btn-tautan font-semibold text-red-700 disabled:opacity-60">▼ {p.turun} menurun</button>
            <span className="text-slate-600">{p.tetap} tetap</span>
          </div>
        </div>
      )}
      {!!q.terendah.length && (
        <button type="button" className="btn-tautan mt-2.5 text-xs font-semibold text-blue-700" onClick={() => setBuka(buka === 'terendah' ? '' : 'terendah')}>
          {buka === 'terendah' ? 'Sembunyikan' : 'Lihat'} {q.terendah.length} santri yang menjawab &quot;{q.terendah[0].jawaban}&quot;
        </button>
      )}
      {buka === 'turun' && <div className="mt-2"><DaftarPerubahan judul={`Menurun dibanding ${labelLalu}`} data={q.turun} nada="turun" /></div>}
      {buka === 'naik' && <div className="mt-2"><DaftarPerubahan judul={`Membaik dibanding ${labelLalu}`} data={q.naik} nada="naik" /></div>}
      {buka === 'terendah' && (
        <ul className="mt-2 max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100 text-sm">
          {q.terendah.map((t) => <li key={t.santri.santri_id} className="flex justify-between gap-3 px-2.5 py-1.5"><span className="text-slate-800">{t.santri.nama}</span><span className="text-xs text-slate-500">{t.santri.halaqah}</span></li>)}
        </ul>
      )}
    </div>
  );
};

/** Matriks nilai per halaqah × pertanyaan, dengan selisih dari periode pembanding. */
const MatriksHalaqah: React.FC<{ qs: RekapPertanyaan[]; labelLalu: string | null }> = ({ qs, labelLalu }) => {
  const kolom = qs.filter((q) => q.nilai !== null || q.perHalaqah.some((h) => h.skor !== null));
  if (!kolom.length) return null;
  const halaqah = kolom[0].perHalaqah.map((h) => h.halaqah);
  return (
    <Kartu judul="Nilai per halaqah" tanpaPadding
      ket={`Skor rata-rata (Ya/Tidak = % Ya; angka = rata-rata)${labelLalu ? `, dengan selisih dari ${labelLalu}` : ''}.`}>
      <div className="wadah-tabel overflow-x-auto border-0">
        <TabelUrut className="tabel">
          <thead><tr>
            <th className="kolom-beku sticky left-0 z-10 bg-slate-50 text-left">Halaqah</th>
            {kolom.map((q) => <th key={q.id} className="min-w-[130px] text-right">{q.label}</th>)}
          </tr></thead>
          <tbody>
            {halaqah.map((h) => (
              <tr key={h}>
                <td className="kolom-beku sticky left-0 z-10 bg-white font-semibold text-slate-800">{h}</td>
                {kolom.map((q) => {
                  const s = q.perHalaqah.find((x) => x.halaqah === h);
                  return (
                    <td key={q.id} className="text-right tabular-nums">
                      <div>{fmtA(s?.skor ?? null)}</div>
                      {labelLalu && s && s.selisih !== null && <div className="leading-tight"><Selisih kecil v={s.selisih} /></div>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold">
              <td className="kolom-beku sticky left-0 z-10 bg-slate-50">Lembaga</td>
              {kolom.map((q) => (
                <td key={q.id} className="text-right tabular-nums">
                  <div>{fmtA(q.nilai)}</div>
                  {labelLalu && q.nilai !== null && q.nilaiLalu !== null && <Selisih kecil v={q.nilai - q.nilaiLalu} />}
                </td>
              ))}
            </tr>
          </tbody>
        </TabelUrut>
      </div>
    </Kartu>
  );
};

const JawabanTeks: React.FC<{ q: RekapPertanyaan; labelLalu: string | null }> = ({ q, labelLalu }) => {
  const [cari, setCari] = useState('');
  const [semua, setSemua] = useState(false);
  const c = cari.trim().toLowerCase();
  const baris = q.teks.filter((t) => !c || t.jawaban.toLowerCase().includes(c) || t.santri.nama.toLowerCase().includes(c) || t.santri.halaqah.toLowerCase().includes(c));
  const tampil = semua ? baris : baris.slice(0, 8);
  return (
    <Kartu judul={q.label} ket={`${q.terisi} dari ${q.total} santri diisi${labelLalu ? ` · ${labelLalu}: ${q.terisiLalu}` : ''}`} tanpaPadding
      aksi={<label className="kontrol-label h-9 w-36 sm:w-48"><input className="kontrol-dalam" placeholder="Cari" value={cari} onChange={(e) => setCari(e.target.value)} /></label>}>
      <ul className="divide-y divide-slate-100">
        {tampil.map((t) => (
          <li key={t.santri.santri_id} className="px-4 py-2.5">
            <div className="flex flex-wrap justify-between gap-x-3 text-xs text-slate-500"><span className="font-semibold text-slate-800">{t.santri.nama}</span><span>{t.santri.halaqah}</span></div>
            <p className="mt-0.5 text-sm leading-relaxed text-slate-700">{t.jawaban}</p>
            {labelLalu && t.jawabanLalu && t.jawabanLalu !== t.jawaban && <p className="mt-0.5 text-xs text-slate-400">{labelLalu}: {t.jawabanLalu}</p>}
          </li>
        ))}
      </ul>
      {baris.length > 8 && (
        <div className="border-t border-slate-100 p-3 text-center">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua(!semua)}>{semua ? 'Ringkas' : `Tampilkan semua (${baris.length})`}</button>
        </div>
      )}
    </Kartu>
  );
};

export const IsianSantri: React.FC<{ qs: RekapPertanyaan[]; labelLalu: string | null; labelIni: string }> = ({ qs, labelLalu, labelIni }) => {
  if (!qs.length) {
    return <Kartu judul="Isian santri"><p className="text-sm text-slate-500">Belum ada pertanyaan tambahan untuk santri. Tambahkan di pengaturan Rekap Periode.</p></Kartu>;
  }
  const ringkas = qs.filter((q) => q.jenis !== 'text');
  const teks = qs.filter((q) => q.jenis === 'text' && q.terisi);
  const teksKosong = qs.filter((q) => q.jenis === 'text' && !q.terisi);
  const membaik = ringkas.filter((q) => q.nilai !== null && q.nilaiLalu !== null && q.nilai - q.nilaiLalu >= 0.05);
  const menurun = ringkas.filter((q) => q.nilai !== null && q.nilaiLalu !== null && q.nilai - q.nilaiLalu <= -0.05);
  return (
    <div className="space-y-4">
      {labelLalu ? (
        <p className="text-sm text-slate-700">
          Dibanding <span className="font-semibold">{labelLalu}</span>: {membaik.length ? <><span className="font-semibold text-emerald-700">membaik</span> pada {membaik.map((q) => q.label).join(', ')}</> : 'tidak ada yang membaik'}
          {menurun.length ? <>; <span className="font-semibold text-red-700">menurun</span> pada {menurun.map((q) => q.label).join(', ')}</> : ''}.
        </p>
      ) : <p className="text-sm text-slate-500">Tidak ada periode pembanding.</p>}
      {!!ringkas.length && <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{ringkas.map((q) => <KartuPertanyaan key={q.id} q={q} labelLalu={labelLalu} labelIni={labelIni} />)}</div>}
      <MatriksHalaqah qs={ringkas} labelLalu={labelLalu} />
      {!!teks.length && <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{teks.map((q) => <JawabanTeks key={q.id} q={q} labelLalu={labelLalu} />)}</div>}
      {!!teksKosong.length && <p className="text-xs text-slate-500">Belum ada jawaban pada periode ini: {teksKosong.map((q) => q.label).join(', ')}.</p>}
    </div>
  );
};

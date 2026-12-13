/**
 * Paket 13 · Bagian non-grafik Laporan Mudir: angka utama, kesimpulan, kelengkapan data,
 * daftar perhatian, tabel per halaqah, rincian per santri.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatCard, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { Kartu } from '../analitik/bersama';
import { fmtA, kartuAngka, type AnalisisMudir } from '../../../lib/analisisMudir';

export const AngkaUtama: React.FC<{ a: AnalisisMudir; ringkasRaport?: { santri: number; lengkap: number; terbit: number } | null }> = ({ a, ringkasRaport }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {kartuAngka(a, { panah: true, ringkasRaport }).map((k) => (
      <StatCard key={k.kunci} label={k.judul} value={k.nilai} meta={k.ket || undefined} tone={k.nada} />
    ))}
  </div>
);

export const Kesimpulan: React.FC<{ a: AnalisisMudir }> = ({ a }) => (
  <Kartu judul="Kesimpulan" ket="Ringkasan otomatis dari angka-angka di atas">
    <ol className="gap-x-10 lg:columns-2">
      {a.kesimpulan.map((k, i) => (
        <li key={k} className="mb-2.5 flex break-inside-avoid gap-3 text-sm leading-relaxed text-slate-700">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold tabular-nums text-slate-600">{i + 1}</span>
          <span>{k}</span>
        </li>
      ))}
    </ol>
  </Kartu>
);

export const LencanaKelengkapan: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const p = a.kelengkapan.persen;
  if (p === null) return null;
  return <StatusBadge tone={p >= 100 ? 'success' : 'info'} dot label={`Data terisi ${fmtA(p, '%')}`} />;
};

export const Kelengkapan: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const k = a.kelengkapan;
  const [buka, setBuka] = useState(false);
  if (k.persen === null) return null;
  const masalah = k.santri_tanpa_rekap || k.form_belum.length || k.periode_perlu_dicek || k.ziyadah_kosong;
  return (
    <Kartu judul="Kelengkapan data" ket="Seberapa jauh angka laporan ini mewakili seluruh santri">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Santri-periode terisi', `${k.santri_periode_terisi}/${k.santri_periode}`],
          ['Santri belum direkap', String(k.santri_tanpa_rekap)],
          ['Ziyadah belum diisi', String(k.ziyadah_kosong)],
          ['Form belum terkirim', String(k.form_belum.length)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-xs text-slate-500">{l}</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-800">{v}</div>
          </div>
        ))}
      </div>
      {!!k.periode_perlu_dicek && (
        <p className="mt-3 flex items-start gap-2 text-sm text-amber-800"><AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {k.periode_perlu_dicek} periode ditandai &quot;perlu dicek&quot; dan tidak dihitung. Periksa di Target &amp; Periode Evaluasi.</p>
      )}
      {!masalah && <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={15} /> Semua santri sudah direkap dan semua form terkirim.</p>}
      {!!k.form_belum.length && (
        <div className="mt-3">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBuka(!buka)}>{buka ? 'Sembunyikan' : 'Lihat'} form yang belum terkirim</button>
          {buka && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm">
              {k.form_belum.map((f) => (
                <li key={`${f.halaqah}-${f.periode}`} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span className="font-medium text-slate-800">{f.halaqah}</span>
                  <span className="text-slate-500">{f.musammi} · {f.periode}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Kartu>
  );
};

const nadaAlasan = (x: string) => (/Belum ada rekap|Ziyadah 0|Form belum|belum direkap/.test(x) ? 'danger' : /Diperkirakan|Murojaah/.test(x) ? 'neutral' : 'warning') as 'danger' | 'warning' | 'neutral';
/** Kelompok alasan untuk saringan (angka di dalam alasan diabaikan). */
const jenisAlasan = (x: string) => (x.startsWith('Ziyadah 0') ? 'Ziyadah 0' : x.startsWith('Kehadiran turun') ? 'Kehadiran turun berturut-turut' : x);

export const DaftarPerhatian: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const [semua, setSemua] = useState(false);
  const [saring, setSaring] = useState('');
  const jenis = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of a.perhatian.santri) for (const x of new Set<string>(s.alasan.map(jenisAlasan))) m.set(x, (m.get(x) || 0) + 1);
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  }, [a]);
  const hp = useHp();
  const batas = hp ? 6 : 15;
  const santri = a.perhatian.santri.filter((s) => !saring || s.alasan.some((x) => jenisAlasan(x) === saring));
  const tampil = semua ? santri : santri.slice(0, batas);
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Kartu className="xl:col-span-2" judul={`Halaqah perlu perhatian (${a.perhatian.halaqah.length})`} ket="Fakta periode ini: form, santri belum direkap/ziyadah 0/belum lulus, dan angka yang turun">
        {!a.perhatian.halaqah.length ? <p className="text-sm text-emerald-700">Tidak ada halaqah yang perlu perhatian khusus.</p> : (
          <ul className="divide-y divide-slate-100">
            {a.perhatian.halaqah.map((h) => (
              <li key={h.halaqah_id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold text-slate-900">{h.halaqah}</span>
                  <span className="text-xs text-slate-500">{h.musammi} · {h.santri_aktif} santri</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{h.alasan.map((x) => <StatusBadge key={x} tone={nadaAlasan(x)} label={x} />)}</div>
              </li>
            ))}
          </ul>
        )}
      </Kartu>
      <Kartu className="xl:col-span-3" judul={`Santri perlu perhatian (${a.perhatian.santri.length})`}
        ket="Belum direkap, ziyadah 0, kehadiran turun berturut-turut, atau belum lulus ujian" tanpaPadding>
        {!a.perhatian.santri.length ? <p className="p-4 text-sm text-emerald-700">Tidak ada santri yang perlu perhatian khusus.</p> : (
          <>
            <div className="flex flex-wrap gap-1.5 px-4 pt-3">
              <button type="button" className={`tab ${!saring ? 'tab-aktif' : ''}`} onClick={() => setSaring('')}>Semua</button>
              {jenis.map(([x, n]) => <button key={x} type="button" className={`tab ${saring === x ? 'tab-aktif' : ''}`} onClick={() => setSaring(x)}>{x} ({n})</button>)}
            </div>
            <div className="wadah-tabel mt-3 overflow-x-auto border-0">
              <table className="tabel tabel-kartu">
                <thead><tr>
                  <th className="text-left">Santri</th><th className="text-left">Halaqah</th><th className="text-right">Kehadiran</th>
                  <th className="text-right">Ziyadah/bln</th><th className="text-right">Total juz</th><th className="text-left">Alasan</th>
                </tr></thead>
                <tbody>
                  {tampil.map((s) => (
                    <tr key={s.santri_id}>
                      <td data-label="Santri"><Link to={`/app/capaian/${s.santri_id}`} className="font-semibold text-slate-800 hover:text-blue-700">{s.nama}</Link><div className="text-xs text-slate-500">{`${s.marhalah} ${s.kelas}`.trim()}</div></td>
                      <td data-label="Halaqah" className="text-slate-600">{s.halaqah}</td>
                      <td data-label="Kehadiran" className="text-right tabular-nums">{fmtA(s.kehadiran, '%')}</td>
                      <td data-label="Ziyadah/bln" className="text-right tabular-nums">{fmtA(s.ziyadah_per_bulan)}</td>
                      <td data-label="Total juz" className="text-right tabular-nums">{fmtA(s.total_juz)}</td>
                      <td data-label="Alasan"><div className="flex flex-wrap gap-1">{s.alasan.map((x) => <StatusBadge key={x} tone={nadaAlasan(x)} label={x} />)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {santri.length > batas && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua(!semua)}>{semua ? `Tampilkan ${batas} teratas` : `Tampilkan semua (${santri.length})`}</button>
              </div>
            )}
          </>
        )}
      </Kartu>
    </div>
  );
};

/** true di layar HP (< 640px). */
function useHp() {
  const q = '(max-width: 639px)';
  const [hp, setHp] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q); if (!m) return undefined;
    const f = () => setHp(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f);
  }, []);
  return hp;
}

const Selisih: React.FC<{ v: number | null; satuan?: string }> = ({ v, satuan = '' }) =>
  v === null || Math.abs(v) < 0.05 ? null : (
    <span className={`ml-1 text-xs ${v > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{v > 0 ? '▲' : '▼'}{fmtA(Math.abs(v))}{satuan}</span>
  );

export const TabelHalaqah: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const hp = useHp();
  const [semua, setSemua] = useState(false);
  const baris = hp && !semua ? a.perHalaqah.slice(0, 6) : a.perHalaqah;
  return (
  <Kartu judul="Rekap per halaqah" ket="Ziyadah & murojaah per santri per bulan; ▲▼ dibanding periode lalu" tanpaPadding>
    <div className="wadah-tabel overflow-x-auto border-0">
      <table className="tabel tabel-kartu">
        <thead><tr>
          <th className="text-left">Halaqah</th><th className="text-right">Santri</th><th className="text-right">Ziyadah</th>
          <th className="text-right">Murojaah (juz)</th><th className="text-right">Kehadiran</th><th className="text-right">Musammi&apos;</th>
          <th className="text-right">Total juz</th><th className="text-right">Capaian target</th><th className="text-right">Ujian (lulus)</th><th className="text-center">Form</th>
        </tr></thead>
        <tbody>
          {baris.map((h) => (
            <tr key={h.halaqah_id}>
              <td data-label="Halaqah"><div className="font-semibold text-slate-800">{h.alasan.length ? '⚠ ' : ''}{h.halaqah}</div><div className="text-xs text-slate-500">{h.musammi}{h.nonaktif ? ' · sudah nonaktif' : ''}{h.santri_pindah ? ` · ${h.santri_pindah} santri pindah` : ''}</div></td>
              <td data-label="Santri" className="text-right tabular-nums">{h.santri_terekap}/{h.santri_aktif}</td>
              <td data-label="Ziyadah" className="text-right tabular-nums">{fmtA(h.ziyadah_per_santri)}<Selisih v={h.selisih_ziyadah} /></td>
              <td data-label="Murojaah (juz)" className="text-right tabular-nums">{fmtA(h.murojaah_juz_per_santri)}</td>
              <td data-label="Kehadiran" className="text-right tabular-nums">{fmtA(h.kehadiran, '%')}<Selisih v={h.selisih_kehadiran} /></td>
              <td data-label="Musammi'" className="text-right tabular-nums">{fmtA(h.kehadiran_musammi, '%')}{h.badal ? <span className="ml-1 text-xs text-slate-500">({h.badal} badal)</span> : null}</td>
              <td data-label="Total juz" className="text-right tabular-nums">{fmtA(h.rata_total_juz)}</td>
              <td data-label="Capaian target" className="text-right tabular-nums">{fmtA(h.capaian_hafalan, '%')}{h.target_dinilai ? <span className="ml-1 text-xs text-slate-500">({h.target_tercapai}/{h.target_dinilai})</span> : null}</td>
              <td data-label="Ujian (lulus)" className="text-right tabular-nums">{h.ujian_n ? <>{fmtA(h.ujian_rata)} <span className="text-xs text-slate-500">({fmtA(h.ujian_lulus_persen, '%')})</span></> : '-'}</td>
              <td data-label="Form" className={`text-center tabular-nums font-semibold ${h.form_terkirim < h.form_diharapkan ? 'text-amber-700' : 'text-emerald-700'}`}>{h.form_terkirim}/{h.form_diharapkan}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {hp && a.perHalaqah.length > 6 && (
      <div className="border-t border-slate-100 p-3 text-center">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSemua(!semua)}>{semua ? 'Ringkas' : `Tampilkan semua halaqah (${a.perHalaqah.length})`}</button>
      </div>
    )}
  </Kartu>
  );
};

export const TabelSantri: React.FC<{ a: AnalisisMudir }> = ({ a }) => {
  const [cari, setCari] = useState('');
  const q = cari.trim().toLowerCase();
  const baris = a.perSantri.filter((s) => !q || s.nama.toLowerCase().includes(q) || s.halaqah.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q));
  return (
    <Kartu judul={`Rincian per santri (${a.perSantri.length})`} ket="Ziyadah total periode; murojaah per bulan" tanpaPadding
      aksi={<label className="kontrol-label h-9 w-44 sm:w-60"><input className="kontrol-dalam" placeholder="Cari santri / halaqah" value={cari} onChange={(e) => setCari(e.target.value)} /></label>}>
      <div className="wadah-tabel max-h-[560px] overflow-auto border-0">
        <table className="tabel tabel-kartu">
          <thead><tr>
            <th className="text-left">Santri</th><th className="text-left">Halaqah</th><th className="text-right">Ziyadah (hal)</th>
            <th className="text-right">Murojaah juz/bln</th><th className="text-right">Kehadiran</th><th className="text-right">Total juz</th>
            <th className="text-right">Target</th><th className="text-right">Ujian</th><th className="text-left">Kelancaran</th>
          </tr></thead>
          <tbody>
            {baris.map((s) => (
              <tr key={s.santri_id}>
                <td data-label="Santri"><Link to={`/app/capaian/${s.santri_id}`} className="font-semibold text-slate-800 hover:text-blue-700">{s.nama}</Link><div className="text-xs text-slate-500">{[s.nis, `${s.marhalah} ${s.kelas}`.trim()].filter(Boolean).join(' · ')}</div></td>
                <td data-label="Halaqah" className="text-slate-600">{s.halaqah}</td>
                <td data-label="Ziyadah (hal)" className="text-right tabular-nums">{s.terekap ? fmtA(s.ziyadah) : <span className="text-amber-700">belum direkap</span>}</td>
                <td data-label="Murojaah juz/bln" className="text-right tabular-nums">{fmtA(s.murojaah_juz_per_bulan)}{s.target_murojaah ? <span className="ml-1 text-xs text-slate-500">/ {fmtA(s.target_murojaah)}</span> : null}</td>
                <td data-label="Kehadiran" className="text-right tabular-nums">{fmtA(s.kehadiran, '%')}</td>
                <td data-label="Total juz" className="text-right tabular-nums">{fmtA(s.total_juz)}</td>
                <td data-label="Target" className="text-right tabular-nums">{fmtA(s.target_hafalan)}</td>
                <td data-label="Ujian" className="text-right tabular-nums">{fmtA(s.ujian_rata)}</td>
                <td data-label="Kelancaran" className="text-slate-600">{s.kelancaran || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Kartu>
  );
};

/** 15 santri dengan kehadiran terendah (urutan, bukan ambang). */
export const KehadiranTerendah: React.FC<{ a: AnalisisMudir }> = ({ a }) => (
  <Kartu judul="Kehadiran santri terendah" ket="15 santri dengan persentase kehadiran paling rendah pada rentang laporan" tanpaPadding>
    {!a.kehadiranTerendah.length ? <p className="p-4 text-sm text-slate-500">Belum ada data kehadiran.</p> : (
      <ol className="divide-y divide-slate-100">
        {a.kehadiranTerendah.map((s, i) => (
          <li key={s.santri_id} className="flex items-center gap-3 px-4 py-2">
            <span className="w-5 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-800">{s.nama}</div><div className="text-xs text-slate-500">{s.halaqah} · {`${s.marhalah} ${s.kelas}`.trim()}</div></div>
            <div className="text-right"><div className="text-sm font-semibold tabular-nums text-slate-900">{fmtA(s.kehadiran, '%')}</div>
              {s.pola.hadirTurun >= 2 && <div className="text-xs text-red-700">▼ {s.pola.hadirTurun} periode berturut-turut</div>}</div>
          </li>
        ))}
      </ol>
    )}
  </Kartu>
);

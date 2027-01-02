/**
 * Kelas Saya (Paket 16 · urutan 5, peran wali kelas): hanya lihat, santri kelas wali kelas ini saja.
 * Semua data dari rpc_kelas_saya (server memeriksa akun ↔ wali kelas ↔ riwayat kelas bertanggal),
 * bukan dari pemuat data aplikasi — wali kelas tidak mengunduh data lembaga.
 */
import { tanggalId } from '../../lib/bisnis';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download } from 'lucide-react';
import { useHp } from '../../hooks/useHp';
import { StatusBadge } from '../../components/ui/SaaSPrimitives';
import { supabase } from '../../lib/supabaseClient';
import { PageHeader, StatCard, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import { fmtA } from '../../lib/analisisMudir';
import { dataDariKelasSaya, keadaanKelas, murojaahKurang, perluPerhatian, rataTargetMurojaah, sebaranStatus, LABEL_RENTANG, type Analisis, type DataKelasSaya, type PilihanRentang, type StatusKelas } from '../../lib/kelasSaya';
import { teksKelancaran } from '../../lib/penilaianSetoran';
import { SERI_TREN, TrenKecil } from '../Laporan/mudir/GrafikMudir';
import { WARNA } from '../../lib/warnaMudir';
import { normalisasiKop } from '../../lib/kopLaporan';
import { tampilkanError } from '../../lib/pesanError';
import { LABEL_PROYEKSI } from '../../lib/analisisLanjut';
import { ProfilCapaianSantri } from '../Laporan/ProfilCapaianSantri';
import TabelUrut from '../../components/ui/TabelUrut';

type BarisSantri = Analisis['perSantri'][number];
export { dataDariKelasSaya };
/** Sebaran status kelas: warna status selalu bersama label & jumlah (tidak berdiri sendiri). */
const STATUS_TAMPIL: { k: StatusKelas; label: string; warna: string }[] = [
  { k: 'tercapai', label: 'Target tercapai', warna: WARNA.baik },
  { k: 'jalur', label: 'Sesuai jalur', warna: WARNA.ziyadah },
  { k: 'belum', label: 'Belum capai target', warna: WARNA.waspada },
  { k: 'direkap', label: 'Belum direkap', warna: WARNA.kosong },
  { k: 'tanpa_target', label: 'Target belum diatur', warna: '#eeeeee' },
];
const SebaranStatus: React.FC<{ n: Record<StatusKelas, number> }> = ({ n }) => {
  const total = (Object.values(n) as number[]).reduce((a, b) => a + b, 0) || 1;
  const ada = STATUS_TAMPIL.filter((s) => n[s.k] > 0);
  return (
    <section className="card p-4">
      <h2 className="font-semibold text-slate-800">Status target hafalan</h2>
      <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={ada.map((s) => `${s.label} ${n[s.k]}`).join(', ')}>
        {ada.map((s) => <div key={s.k} style={{ width: `${(n[s.k] / total) * 100}%`, background: s.warna }} title={`${s.label}: ${n[s.k]}`} />)}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {ada.map((s) => (
          <li key={s.k} className="flex items-center gap-1.5 text-slate-600">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.warna }} />
            {s.label} <span className="font-semibold tabular-nums text-slate-900">{n[s.k]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};
const LabelStatus: React.FC<{ x: BarisSantri }> = ({ x }) => {
  if (!x.terekap) return <StatusBadge label="Belum direkap" tone="neutral" />;
  const st = x.proyeksi?.status;
  if (st === 'diperkirakan_belum') return <StatusBadge label="Belum capai target" tone="warning" />;
  if (st === 'tercapai') return <StatusBadge label="Target tercapai" tone="success" />;
  if (st === 'diperkirakan_tercapai') return <StatusBadge label="Sesuai jalur" tone="info" />;
  return <span className="text-xs text-slate-400">-</span>;
};

export const KelasSaya: React.FC<{ d: DataKelasSaya; namaLembaga: string }> = ({ d, namaLembaga }) => {
  const [buka, setBuka] = useState<number | null>(null);
  const [cari, setCari] = useState('');
  const [saring, setSaring] = useState<'semua' | 'perhatian'>('semua');
  const [pilihan, setPilihan] = useState<PilihanRentang | null>(null);
  const hp = useHp();
  const data = useMemo(() => dataDariKelasSaya(d), [d]);
  const keadaan = useMemo(() => keadaanKelas(data, undefined, pilihan || undefined), [data, pilihan]);
  const { rentang, rekapTerakhir, analisis: a, alasan, tanpaHalaqah, kelancaran } = keadaan;
  const kel = (sid: number) => { const r = kelancaran.get(Number(sid)); return teksKelancaran(r?.predikat, r?.nilaiRata); };
  const targetMj = useMemo(() => (a ? rataTargetMurojaah(a.perSantri) : null), [a]);
  const [sibukPdf, setSibukPdf] = useState(false);
  const unduhPdf = async () => {
    if (!a) return;
    setSibukPdf(true);
    try {
      const { data: k } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc('rpc_kop_laporan');
      const { buatPdfKelas } = await import('../../lib/kelasSayaPdf');
      const kelas = [d.wali?.marhalah, d.wali?.kelas].filter(Boolean).join(' ');
      const doc = buatPdfKelas({ lembaga: namaLembaga, kelas, wali: d.wali?.nama || '-', tahun: data.tahunNama, rentang: LABEL_RENTANG[rentang], rekapTerakhir, kelancaran,
        a, tanpaHalaqah, kop: normalisasiKop(k, namaLembaga) });
      doc.save(`Ringkasan_Kelas_${kelas.replace(/[^\p{L}\p{N}]+/gu, '_')}_${LABEL_RENTANG[rentang].replace(/\s+/g, '_')}.pdf`);
    } catch (e) { tampilkanError(e, 'Gagal membuat PDF'); } finally { setSibukPdf(false); }
  };
  const pindahKeluar = useMemo(() => new Map((d.santri || []).filter((x) => x.sampai).map((x) => [Number(x.id), x.sampai!])), [d.santri]);

  if (buka !== null) {
    return <ProfilCapaianSantri santriId={buka} data={data} namaLembaga={namaLembaga}
      riwayatKelas={(d.riwayat_kelas || []).filter((r) => Number(r.student_id) === buka)} onKembali={() => setBuka(null)} />;
  }
  const q = cari.trim().toLowerCase();
  const semua = a ? [...a.perSantri].sort((x, y) => Number(perluPerhatian(y)) - Number(perluPerhatian(x)) || x.nama.localeCompare(y.nama)) : [];
  const perhatian = semua.filter(perluPerhatian);
  const tampil = (saring === 'perhatian' ? perhatian : semua).filter((x) => !q || x.nama.toLowerCase().includes(q));
  return (
    <div className="space-y-4 pb-12">
      <PageHeader title={`Kelas ${[d.wali?.marhalah, d.wali?.kelas].filter(Boolean).join(' ')}`}
        description={`Wali kelas: ${d.wali?.nama || '-'} · ${data.tahunNama}${rekapTerakhir ? ` · rekap terakhir: ${rekapTerakhir}` : ''}`}
        actions={a ? <button type="button" className="btn btn-secondary" onClick={unduhPdf} disabled={sibukPdf}><Download size={16} /> {sibukPdf ? 'Membuat PDF…' : 'PDF kelas'}</button> : undefined} />
      <div className="tabs" role="tablist" aria-label="Rentang">
        {(['Ganjil', 'Genap', 'Tahun'] as PilihanRentang[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={rentang === p} className={`tab shrink-0 ${rentang === p ? 'tab-aktif' : ''}`} onClick={() => setPilihan(p)}>{LABEL_RENTANG[p]}</button>
        ))}
      </div>
      {!a ? (
        <>
          <div className="card p-4 sm:p-5">
            <p className="font-medium text-slate-800">{alasan?.judul}</p>
            <p className="mt-1 text-sm text-slate-500">{alasan?.isi}</p>
          </div>
          {data.santri.length > 0 && (
            <section className="card">
              <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-800">Santri ({data.santri.length})</h2>
              <ul className="divide-y divide-slate-100">
                {[...data.santri].sort((x, y) => x.nama.localeCompare(y.nama)).map((x) => (
                  <li key={x.id}>
                    <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50" onClick={() => setBuka(Number(x.id))}>
                      <span className="min-w-0 flex-1 truncate text-slate-900">{x.nama}</span>
                      <ChevronRight size={16} className="shrink-0 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Santri" value={String(a.kpi.santri_aktif)} meta={`${a.kpi.santri_terekap} sudah direkap`} />
          <StatCard label="Rata-rata hafalan" value={a.kpi.rata_total_juz === null ? '-' : `${fmtA(a.kpi.rata_total_juz)} juz`} meta={a.kpi.target_hafalan_dinilai ? `${a.kpi.target_hafalan_tercapai} dari ${a.kpi.target_hafalan_dinilai} capai target` : undefined} />
          <StatCard label="Ziyadah per bulan" value={a.kpi.ziyadah_per_santri === null ? '-' : `${fmtA(a.kpi.ziyadah_per_santri)} hal`} meta="rata-rata per santri" />
          <StatCard label="Murojaah per bulan" value={a.kpi.murojaah_juz_per_santri === null ? '-' : `${fmtA(a.kpi.murojaah_juz_per_santri)} juz`}
            meta={a.kpi.murojaah_dinilai ? `${a.kpi.murojaah_memenuhi} dari ${a.kpi.murojaah_dinilai} memenuhi target` : 'rata-rata per santri'} />
          <StatCard label="Kehadiran" value={fmtA(a.kpi.kehadiran, '%')} meta={rentang === 'Tahun' ? 'setahun' : `semester ${rentang}`} />
        </div>
        <SebaranStatus n={sebaranStatus(a.perSantri)} />
        <TrenKecil tren={a.tren} kolom="sm:grid-cols-2" tinggi={hp ? 170 : 190}
          seri={[SERI_TREN.hafalan, SERI_TREN.ziyadah, { ...SERI_TREN.murojaah, rujukan: targetMj ? { nilai: targetMj, label: 'target' } : null }, SERI_TREN.hadir]} />
        <section className="card">
          <div className="sticky top-[57px] z-20 flex flex-col gap-2 rounded-t-xl border-b border-slate-100 bg-white/95 p-3 backdrop-blur sm:top-[61px] sm:flex-row-reverse sm:items-center sm:justify-between sm:p-4">
            <div className="sm:w-72">
              <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari santri" />
            </div>
            <div className="tabs self-start">
              <button type="button" className={`tab ${saring === 'semua' ? 'tab-aktif' : ''}`} onClick={() => setSaring('semua')}>Semua ({semua.length})</button>
              <button type="button" className={`tab ${saring === 'perhatian' ? 'tab-aktif' : ''}`} onClick={() => setSaring('perhatian')}>Perlu perhatian ({perhatian.length})</button>
            </div>
          </div>
          {!tampil.length ? <p className="p-6 text-center text-sm text-slate-500">{saring === 'perhatian' ? 'Tidak ada santri yang perlu perhatian. Alhamdulillah.' : 'Santri tidak ditemukan.'}</p> : hp ? (
            <ul className="divide-y divide-slate-100">
              {tampil.map((x) => (
                <li key={x.santri_id}>
                  <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50" onClick={() => setBuka(x.santri_id)}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-slate-900">{x.nama}</span>
                        <LabelStatus x={x} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {x.total_juz === null ? 'Belum ada rekap' : `${fmtA(x.total_juz)}${x.target_hafalan ? `/${fmtA(x.target_hafalan)}` : ''} juz`}
                        {x.ziyadah_per_bulan !== null && ` · ziyadah ${fmtA(x.ziyadah_per_bulan)} hal/bln`}
                        {x.murojaah_juz_per_bulan !== null && ` · murojaah ${fmtA(x.murojaah_juz_per_bulan)} juz/bln`}
                        {x.kehadiran !== null && ` · hadir ${fmtA(x.kehadiran, '%')}`}
                        {kelancaran.has(x.santri_id) && ` · ${kel(x.santri_id)}`}
                      </div>
                      {murojaahKurang(x) && <div className="text-xs text-amber-700">Murojaah di bawah target ({fmtA(x.target_murojaah)} juz/bln)</div>}
                      {pindahKeluar.has(x.santri_id) && <div className="text-xs text-slate-500">Pindah kelas sejak {tanggalId(pindahKeluar.get(x.santri_id))}</div>}
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto">
              <TabelUrut className="tabel">
                <thead><tr><th className="text-left">Santri</th><th className="text-right">Hafalan</th><th className="text-right">Ziyadah/bln</th><th className="text-right">Murojaah/bln</th><th className="text-right">Hadir</th>{kelancaran.size > 0 && <th className="text-left">Kelancaran</th>}<th className="text-left">Target semester</th><th /></tr></thead>
                <tbody>
                  {tampil.map((x) => (
                    <tr key={x.santri_id} className="cursor-pointer hover:bg-slate-50" onClick={() => setBuka(x.santri_id)}>
                      <td className="font-medium text-slate-900">
                        {x.nama}
                        <div className="text-xs font-normal text-slate-500">{x.halaqah}{pindahKeluar.has(x.santri_id) ? ` · pindah kelas sejak ${tanggalId(pindahKeluar.get(x.santri_id))}` : ''}</div>
                      </td>
                      <td className="text-right tabular-nums">{x.total_juz === null ? '-' : `${fmtA(x.total_juz)}${x.target_hafalan ? ` / ${fmtA(x.target_hafalan)}` : ''} juz`}</td>
                      <td className="text-right tabular-nums">{x.ziyadah_per_bulan === null ? '-' : `${fmtA(x.ziyadah_per_bulan)} hal`}</td>
                      <td className={`text-right tabular-nums ${murojaahKurang(x) ? 'text-amber-700' : ''}`} title={x.target_murojaah ? `target ${fmtA(x.target_murojaah)} juz/bln` : undefined}>
                        {x.murojaah_juz_per_bulan === null ? '-' : `${fmtA(x.murojaah_juz_per_bulan)}${x.target_murojaah ? ` / ${fmtA(x.target_murojaah)}` : ''} juz`}
                      </td>
                      <td className="text-right tabular-nums">{fmtA(x.kehadiran, '%')}</td>
                      {kelancaran.size > 0 && <td className="whitespace-nowrap">{kel(x.santri_id)}</td>}
                      <td><LabelStatus x={x} /></td>
                      <td className="text-right text-slate-400"><ChevronRight size={16} /></td>
                    </tr>
                  ))}
                </tbody>
              </TabelUrut>
            </div>
          )}
        </section>
        {tanpaHalaqah.length > 0 && (
          <section className="card">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-800">Belum masuk halaqah ({tanpaHalaqah.length})</h2>
              <p className="mt-0.5 text-xs text-slate-500">Santri kelas ini yang belum tercatat di halaqah mana pun, jadi belum ikut dihitung. Minta admin memasukkannya ke halaqah.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {tanpaHalaqah.map((x) => (
                <li key={x.id}>
                  <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50" onClick={() => setBuka(Number(x.id))}>
                    <span className="min-w-0 flex-1 truncate text-slate-900">{x.nama}</span>
                    <ChevronRight size={16} className="shrink-0 text-slate-400" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>)}
    </div>
  );
};

/** Halaman /app/kelas-saya. */
const KelasSayaPage: React.FC<{ namaLembaga?: string }> = ({ namaLembaga = '' }) => {
  const [d, setD] = useState<DataKelasSaya | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  useEffect(() => {
    let batal = false;
    (async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: object) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc('rpc_kelas_saya', { p_academic_year_id: null });
      if (batal) return;
      if (error) setGalat(error.message); else setD(data as DataKelasSaya);
    })();
    return () => { batal = true; };
  }, []);
  if (galat) return <EmptyState title="Data kelas belum bisa dimuat" description={galat} />;
  if (!d) return <LoadingState label="Memuat kelas Anda…" />;
  if (!d.wali) return <EmptyState title="Akun belum terhubung ke kelas" description="Minta admin lembaga menautkan akun Anda ke data wali kelas di halaman Wali Kelas." />;
  return <KelasSaya d={d} namaLembaga={namaLembaga} />;
};

export default KelasSayaPage;

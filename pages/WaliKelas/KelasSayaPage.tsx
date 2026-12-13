/**
 * Kelas Saya (Paket 16 · urutan 5, peran wali kelas): hanya lihat, santri kelas wali kelas ini saja.
 * Semua data dari rpc_kelas_saya (server memeriksa akun ↔ wali kelas ↔ riwayat kelas bertanggal),
 * bukan dari pemuat data aplikasi — wali kelas tidak mengunduh data lembaga.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { useHp } from '../../hooks/useHp';
import { StatusBadge } from '../../components/ui/SaaSPrimitives';
import { supabase } from '../../lib/supabaseClient';
import { PageHeader, StatCard, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import { analisisMudir, fmtA, bacaAturanMurojaah, type AnggotaMasuk, type HalaqahMasuk, type SantriMasuk, type TargetKelasMasuk } from '../../lib/analisisMudir';
import { LABEL_PROYEKSI } from '../../lib/analisisLanjut';
import { periodeDalam, periodeTahun, rentangSemester, rentangTahun, type SemesterBaris } from '../../lib/cakupanLaporan';
import { semesterBerjalan, type DataCapaian, type RiwayatKelas, type SantriCapaian } from '../../lib/profilSantri';
import type { EvaluationPeriod, PeriodRecap } from '../../lib/rekapAdapter';
import type { PercobaanUjian } from '../../lib/ujian';
import { ProfilCapaianSantri } from '../Laporan/ProfilCapaianSantri';

interface DataKelasSaya {
  wali: { id: number; nama: string; kelas: string; marhalah: string; kelas_id: string } | null;
  tahun?: { id: number; name: string };
  semesters?: SemesterBaris[];
  santri?: (SantriCapaian & { mulai: string | null; sampai: string | null })[];
  periode?: EvaluationPeriod[]; recaps?: PeriodRecap[];
  halaqah?: { id: number; nama: string; is_active?: boolean }[];
  anggota?: AnggotaMasuk[]; target?: TargetKelasMasuk[]; ujian?: PercobaanUjian[];
  riwayat_kelas?: (RiwayatKelas & { student_id: number })[];
  aturan_murojaah?: string | null;
}

/** Ubah jawaban rpc_kelas_saya menjadi DataCapaian (dipakai daftar kelas & profil santri). */
export function dataDariKelasSaya(d: DataKelasSaya): DataCapaian {
  const sem = d.semesters || [];
  const ganjil = rentangSemester(sem, [], d.tahun?.id, 'Ganjil'); const genap = rentangSemester(sem, [], d.tahun?.id, 'Genap');
  return {
    tahunId: d.tahun?.id ?? null, tahunNama: d.tahun?.name || '-',
    santri: d.santri || [], halaqah: d.halaqah || [], periode: d.periode || [], recaps: d.recaps || [],
    target: d.target || [], ujian: d.ujian || [], anggota: (d.anggota || []) as DataCapaian['anggota'],
    ganjil, genap, tahun: rentangTahun(ganjil, genap), aturanMurojaah: d.aturan_murojaah ?? null,
  };
}

type BarisSantri = ReturnType<typeof analisisMudir>['perSantri'][number];
/** Perlu perhatian = diperkirakan belum mencapai target semester, atau belum ada rekap sama sekali. */
const perluPerhatian = (x: BarisSantri) => x.proyeksi?.status === 'diperkirakan_belum' || !x.terekap;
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
  const hp = useHp();
  const data = useMemo(() => dataDariKelasSaya(d), [d]);
  const semester = semesterBerjalan(data);
  const pindahKeluar = useMemo(() => new Map((d.santri || []).filter((x) => x.sampai).map((x) => [Number(x.id), x.sampai!])), [d.santri]);
  const a = useMemo(() => {
    const ps = periodeDalam(periodeTahun(data.periode, data.tahunId, data.tahun), semester === 'Genap' ? data.genap : data.ganjil);
    if (!ps.length || !data.santri.length) return null;
    return analisisMudir({
      jenis: 'semester', periode: ps, semuaPeriode: data.periode, recaps: data.recaps, forms: [],
      halaqah: data.halaqah as unknown as HalaqahMasuk[], santri: data.santri as unknown as SantriMasuk[],
      anggota: data.anggota as unknown as AnggotaMasuk[], target: data.target, semester,
      aturanMurojaah: bacaAturanMurojaah(data.aturanMurojaah ?? undefined),
      akhirSemester: (semester === 'Genap' ? data.genap.selesai : data.ganjil.selesai) || null,
    });
  }, [data, semester]);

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
      <PageHeader title={`Kelas ${[d.wali?.marhalah, d.wali?.kelas].filter(Boolean).join(' ')}`} description={`Wali kelas: ${d.wali?.nama || '-'} · Semester ${semester} ${data.tahunNama}`} />
      {!a ? <div className="card p-6 text-sm text-slate-500">Belum ada rekap untuk kelas ini pada semester ini.</div> : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Santri" value={String(a.kpi.santri_aktif)} meta={`${a.kpi.santri_terekap} sudah direkap`} />
          <StatCard label="Rata-rata hafalan" value={a.kpi.rata_total_juz === null ? '-' : `${fmtA(a.kpi.rata_total_juz)} juz`} meta={a.kpi.target_hafalan_dinilai ? `${a.kpi.target_hafalan_tercapai} dari ${a.kpi.target_hafalan_dinilai} capai target` : undefined} />
          <StatCard label="Ziyadah per bulan" value={a.kpi.ziyadah_per_santri === null ? '-' : `${fmtA(a.kpi.ziyadah_per_santri)} hal`} meta="rata-rata per santri" />
          <StatCard label="Kehadiran" value={fmtA(a.kpi.kehadiran, '%')} meta="semester ini" />
        </div>
        <section className="card">
          <div className="sticky top-[57px] z-20 flex flex-col gap-2 rounded-t-xl border-b border-slate-100 bg-white/95 p-3 backdrop-blur sm:top-[61px] sm:flex-row-reverse sm:items-center sm:justify-between sm:p-4">
            <div className="flex items-center gap-2 sm:w-72">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari santri" />
            </div>
            <div className="flex gap-2">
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
                        {x.ziyadah_per_bulan !== null && ` · ${fmtA(x.ziyadah_per_bulan)} hal/bln`}
                        {x.kehadiran !== null && ` · hadir ${fmtA(x.kehadiran, '%')}`}
                      </div>
                      {pindahKeluar.has(x.santri_id) && <div className="text-xs text-slate-500">Pindah kelas sejak {pindahKeluar.get(x.santri_id)}</div>}
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabel">
                <thead><tr><th className="text-left">Santri</th><th className="text-right">Hafalan</th><th className="text-right">Ziyadah/bln</th><th className="text-right">Hadir</th><th className="text-left">Target semester</th><th /></tr></thead>
                <tbody>
                  {tampil.map((x) => (
                    <tr key={x.santri_id} className="cursor-pointer hover:bg-slate-50" onClick={() => setBuka(x.santri_id)}>
                      <td className="font-medium text-slate-900">
                        {x.nama}
                        <div className="text-xs font-normal text-slate-500">{x.halaqah}{pindahKeluar.has(x.santri_id) ? ` · pindah kelas sejak ${pindahKeluar.get(x.santri_id)}` : ''}</div>
                      </td>
                      <td className="text-right tabular-nums">{x.total_juz === null ? '-' : `${fmtA(x.total_juz)}${x.target_hafalan ? ` / ${fmtA(x.target_hafalan)}` : ''} juz`}</td>
                      <td className="text-right tabular-nums">{x.ziyadah_per_bulan === null ? '-' : `${fmtA(x.ziyadah_per_bulan)} hal`}</td>
                      <td className="text-right tabular-nums">{fmtA(x.kehadiran, '%')}</td>
                      <td><LabelStatus x={x} /></td>
                      <td className="text-right text-slate-400"><ChevronRight size={16} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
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

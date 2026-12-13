/**
 * Kelas Saya (Paket 16 · urutan 5, peran wali kelas): hanya lihat, santri kelas wali kelas ini saja.
 * Semua data dari rpc_kelas_saya (server memeriksa akun ↔ wali kelas ↔ riwayat kelas bertanggal),
 * bukan dari pemuat data aplikasi — wali kelas tidak mengunduh data lembaga.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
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

export const KelasSaya: React.FC<{ d: DataKelasSaya; namaLembaga: string }> = ({ d, namaLembaga }) => {
  const [buka, setBuka] = useState<number | null>(null);
  const [cari, setCari] = useState('');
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
          <div className="card-header flex-wrap gap-2">
            <div><h2 className="judul-bagian">Santri kelas ini</h2><p className="keterangan">Yang diperkirakan belum mencapai target di atas. Klik nama untuk melihat profil.</p></div>
            <input className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm sm:w-56" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari santri" />
          </div>
          <div className="overflow-x-auto">
            <table className="tabel tabel-kartu">
              <thead><tr><th className="text-left">Santri</th><th className="text-right">Hafalan</th><th className="text-right">Ziyadah/bln</th><th className="text-right">Hadir</th><th className="text-left">Target semester</th><th /></tr></thead>
              <tbody>
                {[...a.perSantri].filter((x) => !q || x.nama.toLowerCase().includes(q))
                  .sort((x, y) => Number(y.proyeksi?.status === 'diperkirakan_belum') - Number(x.proyeksi?.status === 'diperkirakan_belum') || x.nama.localeCompare(y.nama))
                  .map((x) => (
                    <tr key={x.santri_id} className="cursor-pointer hover:bg-slate-50" onClick={() => setBuka(x.santri_id)}>
                      <td className="font-medium text-slate-900">
                        {x.nama}
                        <div className="text-xs font-normal text-slate-500">{x.halaqah}{pindahKeluar.has(x.santri_id) ? ` · pindah kelas sejak ${pindahKeluar.get(x.santri_id)}` : ''}</div>
                      </td>
                      <td data-label="Hafalan" className="text-right tabular-nums">{x.total_juz === null ? '-' : `${fmtA(x.total_juz)}${x.target_hafalan ? ` / ${fmtA(x.target_hafalan)}` : ''} juz`}</td>
                      <td data-label="Ziyadah/bln" className="text-right tabular-nums">{x.ziyadah_per_bulan === null ? '-' : `${fmtA(x.ziyadah_per_bulan)} hal`}</td>
                      <td data-label="Hadir" className="text-right tabular-nums">{fmtA(x.kehadiran, '%')}</td>
                      <td data-label="Target semester">{x.proyeksi ? LABEL_PROYEKSI[x.proyeksi.status] : '-'}</td>
                      <td className="text-right text-slate-400"><ChevronRight size={16} /></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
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

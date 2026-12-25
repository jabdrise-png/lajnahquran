/**
 * Laporan Lembaga (Admin) — Paket 13–14: laporan untuk keputusan (dulu "Laporan Mudir").
 *  - Paket 14: isian bebas per santri, kop surat & blok tanda tangan, PDF mendatar/tegak, menu lompat bagian.
 *  - Bulanan (satu periode, dibanding periode sebelumnya) atau Semester (semua periode dalam tanggal semester).
 *  - Kesimpulan otomatis, angka utama + pembanding + target, grafik (tren, perbandingan halaqah, peta halaqah,
 *    capaian target per kelas, sebaran hafalan, ujian, kelancaran), daftar perhatian, kelengkapan data, tabel.
 *  - Penyebut = santri aktif di halaqah utama (bukan hanya yang punya rekap). Hitungan di lib/analisisMudir.ts.
 *  - PDF berisi hal yang sama, termasuk grafik (lib/laporanMudirPdf.ts, dimuat saat tombol ditekan).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Settings2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { PageHeader, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { useRentangSemester } from '../../hooks/useRentangSemester';
import { pertumbuhanTahun } from '../../lib/pertumbuhanTahun';
import { PertumbuhanTahun } from './mudir/PertumbuhanTahun';
import {
  LABEL_CAKUPAN, periodeDalam, periodeTahun,
  type Cakupan, type Rentang,
} from '../../lib/cakupanLaporan';
import {
  analisisMudir, bacaAturanMurojaah, catatanMetodologi, labelPeriode, susunRekomendasi,
  type AnggotaMasuk, type HalaqahMasuk, type KehadiranMusammiMasuk, type SantriMasuk, type TargetKelasMasuk,
} from '../../lib/analisisMudir';
import type { EvaluationPeriod, PeriodForm, PeriodRecap } from '../../lib/rekapAdapter';
import type { PercobaanUjian } from '../../lib/ujian';
import { useFilterAkademik } from '../../components/FilterAkademik';
import { AngkaUtama, DaftarPerhatian, KehadiranTerendah, Kelengkapan, Kesimpulan, TabelHalaqah, TabelSantri } from './mudir/BagianMudir';
import { CapaianKelas, KelancaranHalaqah, PerbandinganHalaqah, PetaHalaqah, SebaranHafalan, TrenMudir, UjianPeriode } from './mudir/GrafikMudir';
import { IsianSantri } from './mudir/IsianSantri';
import { DaftarRekomendasi, PanelMusammi, PanelTarget, PanelTindakLanjut } from './mudir/KeputusanMudir';
import { rekapIsianBebas } from '../../lib/isianBebas';
import { normalisasiKop, kopTerisi, type DataKopLaporan } from '../../lib/kopLaporan';
import type { PeriodFormField } from '../../lib/rekapAdapter';

const tgl = (d?: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-');

interface RingkasRaport { santri: number; lengkap: number; terbit: number }

/** Satu baris keterangan rentang yang dipakai; peringatan hanya bila tanggal semester belum diatur. */
const InfoRentang: React.FC<{ cakupan: Cakupan; rentang: Rentang; periode: EvaluationPeriod[]; tahun: string; arsip: boolean }> = ({ cakupan, rentang, periode, tahun, arsip }) => {
  const urut = [...periode].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const p = urut[0];
  if (cakupan !== 'periode' && !rentang.mulai) return (
    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      Tanggal semester {cakupan === 'tahun' ? '' : `${cakupan} `}tahun ajaran {tahun} belum diatur. Atur dulu di <Link to="/app/academic-years" className="underline">Tahun Ajaran</Link>.
    </p>
  );
  return (
    <p className="mt-3 text-xs text-slate-500">
      {cakupan === 'periode'
        ? (p ? `${tgl(p.start_date)} – ${tgl(p.end_date)}` : '')
        : `${tgl(rentang.mulai!)} – ${tgl(rentang.selesai!)} · ${urut.length} periode`}
      {arsip ? ' · tahun ajaran arsip' : ''}
    </p>
  );
};

const LaporanMudirPage: React.FC = () => {
  const {
    loading, evaluationPeriods, periodRecaps, periodForms, halaqah, santri, orgName, selectedAcademicYear,
    activeSemesterDates, komponenRaport, getOrgId, halaqahTypes, halaqahMemberships, classTargets, appSettings,
    examAttempts, periodeUjianBulanan, rubrikAktif, fluencyRules, periodFormFields, musammi,
  } = useSupabaseData();
  const { academicYears, activeAcademicYear, openArchivedYear, returnToActiveYear } = useAcademicYear();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const semesterAktif: 'Ganjil' | 'Genap' = selectedAcademicYear?.active_semester === 'Genap' ? 'Genap' : 'Ganjil';
  const [params, setParams] = useSearchParams();
  const cakupan: Cakupan = (['periode', 'Ganjil', 'Genap', 'tahun'] as Cakupan[]).find((c) => c === params.get('cakupan')) || 'periode';
  const setCakupan = (c: Cakupan) => { const p = new URLSearchParams(params); if (c === 'periode') p.delete('cakupan'); else p.set('cakupan', c); setParams(p, { replace: true }); };
  const jenis: 'bulanan' | 'semester' = cakupan === 'periode' ? 'bulanan' : 'semester';
  const [halaqahLain, setHalaqahLain] = useState<HalaqahMasuk[]>([]);
  const [rincian, setRincian] = useState(false);
  const [raport, setRaport] = useState<RingkasRaport | null>(null);
  const [kehadiranMusammi, setKehadiranMusammi] = useState<KehadiranMusammiMasuk[] | null>(null);
  const [membuatPdf, setMembuatPdf] = useState(false);
  const [orientasi, setOrientasi] = useState<'mendatar' | 'tegak'>('mendatar');
  const [jenisPdf, setJenisPdf] = useState<'ringkas' | 'lengkap'>('lengkap');
  const [kop, setKop] = useState<DataKopLaporan | null>(null);

  // Tanggal semester tahun ajaran yang dilihat: tabel semesters (cadangan: pengaturan lama)
  const { ganjil: rGanjil, genap: rGenap, tahun: rTahun } = useRentangSemester();

  const semuaPeriode = evaluationPeriods as unknown as EvaluationPeriod[];
  // Daftar periode = periode tahun ajaran yang dilihat saja (terbaru di atas)
  const daftarPeriode = useMemo(() => periodeTahun(semuaPeriode, selectedAcademicYear?.id, rTahun)
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date))), [semuaPeriode, selectedAcademicYear?.id, rTahun]);
  const periodeId = params.get('periode') && daftarPeriode.some((p) => p.id === params.get('periode')) ? params.get('periode')! : '';
  const pilihPeriode = (id: string) => { const p = new URLSearchParams(params); p.set('periode', id); p.delete('cakupan'); setParams(p, { replace: true }); };
  const periodeBawaan = useMemo(() => {
    const hariIni = new Date().toISOString().slice(0, 10);
    return (daftarPeriode.find((p) => p.end_date < hariIni) || daftarPeriode[0])?.id || '';
  }, [daftarPeriode]);
  const idPeriode = periodeId || periodeBawaan;

  const rentang: Rentang = cakupan === 'Ganjil' ? rGanjil : cakupan === 'Genap' ? rGenap : cakupan === 'tahun' ? rTahun : { mulai: null, selesai: null, sumber: null };
  const periodeDipakai = useMemo(() => {
    if (cakupan === 'periode') return daftarPeriode.filter((p) => p.id === idPeriode);
    return periodeDalam(daftarPeriode, rentang);
  }, [cakupan, idPeriode, daftarPeriode, rentang.mulai, rentang.selesai]); // eslint-disable-line react-hooks/exhaustive-deps
  // semester laporan: target hafalan & ujian mengikuti semester yang dipilih
  const semesterPeriode = (p?: EvaluationPeriod) => (p && rGenap.mulai && p.start_date >= rGenap.mulai ? 'Genap' : p && rGanjil.mulai && p.start_date >= rGanjil.mulai ? 'Ganjil' : semesterAktif);
  const semester: string = cakupan === 'Ganjil' || cakupan === 'Genap' ? cakupan : cakupan === 'tahun' ? 'Genap' : semesterPeriode(periodeDipakai[0]);
  const perluDicek = useMemo(() => (jenis === 'semester'
    ? semuaPeriode.filter((p) => p.needs_review && (!rentang.mulai || p.end_date >= rentang.mulai) && (!rentang.selesai || p.start_date <= rentang.selesai)).length
    : 0), [jenis, semuaPeriode, rentang.mulai, rentang.selesai]);
  const mulai = periodeDipakai.reduce((a, p) => (p.start_date < a ? p.start_date : a), '9999-12-31');
  const selesai = periodeDipakai.reduce((a, p) => (p.end_date > a ? p.end_date : a), '0000-01-01');

  // Halaqah yang tercatat di rekap tetapi tidak ada di daftar tahun ini (sudah dihapus/diganti/tahun lain): ambil namanya saja
  const idHalaqahHilang = useMemo(() => {
    const ada = new Set(halaqah.map((h) => Number(h.id))); const ids = new Set(periodeDipakai.map((p) => p.id)); const out = new Set<number>();
    for (const r of periodRecaps as unknown as PeriodRecap[]) if (ids.has(r.period_id) && r.halaqah_id && !ada.has(Number(r.halaqah_id))) out.add(Number(r.halaqah_id));
    return [...out].sort((a, b) => a - b);
  }, [halaqah, periodRecaps, periodeDipakai]);
  useEffect(() => {
    if (!idHalaqahHilang.length) { setHalaqahLain([]); return; }
    let batal = false;
    (async () => {
      const orgId = await getOrgId();
      const { data } = await (supabase as any).from('halaqah').select('id,nama,musammi_id,marhalah,jenis,halaqah_type_id,is_active')
        .eq('organization_id', orgId).in('id', idHalaqahHilang.slice(0, 500));
      const nm = new Map((musammi || []).map((m: { id: number | string; nama: string }) => [String(m.id), m.nama]));
      if (!batal) setHalaqahLain(((data || []) as { id: number; nama: string; musammi_id: number | null; marhalah: string | null; jenis: string | null; halaqah_type_id: string | null }[])
        .map((h) => ({ id: h.id, nama: h.nama, marhalah: h.marhalah, jenis: h.jenis, jenis_id: h.halaqah_type_id, is_active: false, musammi: { nama: nm.get(String(h.musammi_id)) || '-' }, santri: [] })));
    })();
    return () => { batal = true; };
  }, [idHalaqahHilang.join(','), getOrgId, musammi]); // eslint-disable-line react-hooks/exhaustive-deps

  const pilihTahun = (id: string) => {
    if (String(id) === String(activeAcademicYear?.id)) returnToActiveYear(); else openArchivedYear(Number(id));
    const p = new URLSearchParams(params); p.delete('periode'); setParams(p, { replace: true });
  };

  // Kehadiran musammi' per halaqah (dihitung server; satu baris per halaqah)
  useEffect(() => {
    if (!periodeDipakai.length) { setKehadiranMusammi(null); return; }
    let batal = false;
    (async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
        .rpc('rpc_kehadiran_musammi', { p_mulai: mulai, p_selesai: selesai });
      if (!batal) setKehadiranMusammi(error ? null : ((data as KehadiranMusammiMasuk[]) || []));
    })();
    return () => { batal = true; };
  }, [mulai, selesai, periodeDipakai.length]);

  // Kop surat & tanda tangan (tabel kop_laporan; dibaca hanya di halaman ini)
  useEffect(() => {
    let batal = false;
    (async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown; error: unknown }> }).rpc('rpc_kop_laporan');
      if (!batal) setKop(error ? null : normalisasiKop(data, orgName || ''));
    })();
    return () => { batal = true; };
  }, [orgName]);

  // Raport (semester): lengkap & terbit dari server
  useEffect(() => {
    if (cakupan !== 'Ganjil' && cakupan !== 'Genap') { setRaport(null); return; }
    let batal = false;
    (async () => {
      try {
        const orgId = await getOrgId();
        const [k, rc] = await Promise.all([
          komponenRaport(null),
          (supabase as any).from('report_cards').select('id', { count: 'exact', head: true })
            .eq('organization_id', orgId).eq('academic_year_id', selectedAcademicYear?.id).eq('semester_name', semester).eq('status', 'published'),
        ]);
        const ks = (k || []) as { lengkap: boolean }[];
        if (!batal) setRaport({ santri: ks.length, lengkap: ks.filter((x) => x.lengkap).length, terbit: rc?.count || 0 });
      } catch (e) {
        if (!batal) { setRaport(null); tampilkanError(e, 'Ringkasan raport tidak bisa dimuat'); }
      }
    })();
    return () => { batal = true; };
  }, [cakupan, komponenRaport, getOrgId, selectedAcademicYear?.id, semester]);

  // Hanya halaqah utama & santri aktif, disaring Marhalah / Kelas / Jenis halaqah
  const fa = useFilterAkademik('keduanya');
  // Penyusun analisis untuk sekumpulan periode (dipakai juga untuk perbandingan Ganjil–Genap di laporan tahunan)
  const susun = useMemo(() => (ps: EvaluationPeriod[], sem: string, ringan = false) => {
    if (!ps.length) return null;
    const utama = (h: { jenis_id?: string | null }) => !h.jenis_id || (halaqahTypes as { id?: string; is_utama?: boolean }[]).find((t) => t.id === h.jenis_id)?.is_utama !== false;
    const hs = [...halaqah, ...halaqahLain].filter((h) => fa.cocokHalaqah(h) && utama(h as { jenis_id?: string | null }));
    const ss = santri.filter((s) => fa.cocokSantri(s));
    const hIds = new Set(hs.map((h) => Number(h.id)));
    const sIds = new Set(ss.map((s) => Number(s.id)));
    const aturan = bacaAturanMurojaah((appSettings as { key: string; value: string }[]).find((x) => x.key === 'TARGET_MUROJAAH_GLOBAL')?.value);
    return analisisMudir({
      jenis, periode: ps, semuaPeriode, _ringan: ringan,
      recaps: (periodRecaps as unknown as PeriodRecap[]).filter((r) => sIds.has(Number(r.santri_id))),
      forms: (periodForms as unknown as PeriodForm[]).filter((f) => hIds.has(Number(f.halaqah_id))),
      halaqah: hs as unknown as HalaqahMasuk[], santri: ss as unknown as SantriMasuk[],
      anggota: (halaqahMemberships || []) as unknown as AnggotaMasuk[],
      target: classTargets as unknown as TargetKelasMasuk[], semester: sem, aturanMurojaah: aturan,
      urutanKelancaran: [...fluencyRules].filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order).map((f) => f.predicate),
      ujian: { percobaan: examAttempts as PercobaanUjian[], periodeUjian: periodeUjianBulanan, kkm: Number(rubrikAktif?.passing_score) || 70, semester: ringan ? sem : cakupan === 'tahun' ? '*' : sem },
      kehadiranMusammi, periodePerluDicek: perluDicek, akhirSemester: (sem === 'Genap' ? rGenap.selesai : rGanjil.selesai) || activeSemesterDates?.endDate || null,
    });
  }, [semuaPeriode, periodRecaps, periodForms, halaqah, santri, halaqahTypes, halaqahMemberships, classTargets,
    appSettings, fluencyRules, examAttempts, periodeUjianBulanan, rubrikAktif, kehadiranMusammi, perluDicek, jenis, semester, fa.filter, activeSemesterDates?.endDate, halaqahLain, cakupan, rGanjil.selesai, rGenap.selesai]);
  const analisis = useMemo(() => susun(periodeDipakai, semester), [susun, periodeDipakai, semester]);
  // Laporan tahunan: pertumbuhan awal → akhir tahun + Ganjil dibanding Genap
  const tahunan = useMemo(() => {
    if (cakupan !== 'tahun' || !analisis) return null;
    const ids = new Set(analisis.perSantri.map((x) => x.santri_id));
    return {
      p: pertumbuhanTahun({ periode: periodeDipakai, recaps: periodRecaps as unknown as PeriodRecap[], santri: (santri as { id: number; nama: string; marhalah?: string; kelas?: string }[]).filter((x) => ids.has(Number(x.id))), label: labelPeriode }),
      ganjil: susun(periodeDalam(daftarPeriode, rGanjil), 'Ganjil', true)?.kpi ?? null,
      genap: susun(periodeDalam(daftarPeriode, rGenap), 'Genap', true)?.kpi ?? null,
    };
  }, [cakupan, analisis, periodeDipakai, periodRecaps, santri, susun, daftarPeriode, rGanjil, rGenap]);

  const isian = useMemo(() => {
    if (!analisis) return [];
    // pembanding: bulanan = periode sebelumnya; semester = periode pertama semester (awal vs akhir)
    const urutNaik = [...periodeDipakai].sort((x, y) => x.start_date.localeCompare(y.start_date));
    const lalu = jenis === 'bulanan' ? (() => {
      const urut = [...daftarPeriode].reverse(); const i = urut.findIndex((p) => p.id === periodeDipakai[0]?.id);
      return i > 0 ? urut[i - 1] : null;
    })() : urutNaik.length > 1 ? urutNaik[0] : null;
    return rekapIsianBebas({
      fields: periodFormFields as unknown as PeriodFormField[], recaps: periodRecaps as unknown as PeriodRecap[], periode: periodeDipakai, periodeLalu: lalu,
      santri: analisis.perSantri.map((x) => ({ santri_id: x.santri_id, nama: x.nama, halaqah: x.halaqah, kelas: `${x.marhalah} ${x.kelas}`.trim() })),
    });
  }, [analisis, periodFormFields, periodRecaps, periodeDipakai, daftarPeriode, jenis]);

  const labelIsianLalu = jenis === 'bulanan' ? analisis?.labelLalu ?? null
    : periodeDipakai.length > 1 ? labelPeriode([...periodeDipakai].sort((x, y) => x.start_date.localeCompare(y.start_date))[0]) : null;
  const rekomendasi = useMemo(() => (analisis ? susunRekomendasi(analisis, isian.filter((q) => q.jenis !== 'text'), labelIsianLalu) : []), [analisis, isian, labelIsianLalu]);
  const judul = cakupan === 'periode' ? 'Laporan Periode' : cakupan === 'tahun' ? 'Laporan Tahunan' : `Laporan Semester ${semester}`;
  const subjudul = jenis === 'bulanan'
    ? (periodeDipakai[0] ? `${/^periode\b/i.test(periodeDipakai[0].name) ? '' : 'Periode '}${periodeDipakai[0].name} (${tgl(periodeDipakai[0].start_date)} – ${tgl(periodeDipakai[0].end_date)})` : '-')
    : `Tahun ajaran ${selectedAcademicYear?.name || '-'} · ${rentang.mulai ? `${tgl(rentang.mulai)} – ${tgl(rentang.selesai)}` : 'tanggal semester belum diatur'} · ${periodeDipakai.length} periode`;
  const hariIni = new Date().toISOString().slice(0, 10);
  const berjalan = periodeDipakai.filter((p) => p.end_date >= hariIni);
  const catatan = [
    ...(berjalan.length ? [`Periode ${berjalan.map((p) => p.name).join(', ')} masih berjalan; angkanya masih bisa berubah.`] : []),
    ...(kehadiranMusammi === null ? ["Kehadiran musammi' belum tersedia (jalankan migrasi 2026_12_10_01_laporan_mudir.sql)."] : []),
    ...catatanMetodologi(jenis),
  ];

  const unduh = async () => {
    if (!analisis) { NotificationStore.addNotification(jenis === 'bulanan' ? 'Pilih periode dulu.' : 'Tidak ada periode dalam rentang ini.', 'error'); return; }
    setMembuatPdf(true);
    try {
      const { buatPdfMudir } = await import('../../lib/laporanMudirPdf');
      const doc = buatPdfMudir({ lembaga: orgName || 'Lembaga', judul, subjudul, analisis, rincianSantri: rincian, catatan, semester, ringkasRaport: raport, isian, kop, orientasi, labelIsianLalu, rekomendasi, ringkas: jenisPdf === 'ringkas', tahunan });
      const nama = cakupan === 'periode' ? periodeDipakai[0].name : `${cakupan === 'tahun' ? 'Tahunan' : `Semester_${semester}`}_${selectedAcademicYear?.name || ''}`;
      doc.save(`Laporan_Lembaga${jenisPdf === 'ringkas' ? '_Ringkas' : ''}_${nama}`.replace(/[\s/\\]+/g, '_') + '.pdf');
    } catch (e) { tampilkanError(e, 'Gagal membuat PDF'); } finally { setMembuatPdf(false); }
  };

  if (loading && !semuaPeriode.length) return <LoadingState label="Memuat Laporan Lembaga…" />;

  const TAB = [
    { id: 'ringkasan', label: 'Ringkasan' }, { id: 'halaqah', label: 'Halaqah' }, { id: 'musammi', label: "Musammi'" },
    { id: 'santri', label: 'Santri' }, { id: 'target', label: 'Target' }, { id: 'isian', label: 'Isian santri' },
    { id: 'tindak', label: 'Tindak lanjut' }, { id: 'data', label: 'Data' },
  ] as const;
  type IdTab = (typeof TAB)[number]['id'];
  const tab: IdTab = (TAB.find((t) => t.id === params.get('tab'))?.id) || 'ringkasan';
  const keTab = (id: IdTab) => { const p = new URLSearchParams(params); if (id === 'ringkasan') p.delete('tab'); else p.set('tab', id); setParams(p, { replace: true }); };

  return (
    <div className="space-y-4 pb-12">
      <PageHeader
        title="Laporan Lembaga"
        description="Capaian tahfidz lembaga untuk keputusan: kondisi, perbandingan, proyeksi target, rekomendasi, dan tindak lanjut."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select className="kontrol-dalam w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm" aria-label="Format PDF"
              value={`${jenisPdf}|${orientasi}`} onChange={(e) => { const [j, o] = e.target.value.split('|'); setJenisPdf(j as 'ringkas' | 'lengkap'); setOrientasi(o as 'mendatar' | 'tegak'); }}>
              <option value="lengkap|mendatar">PDF lengkap · mendatar</option>
              <option value="lengkap|tegak">PDF lengkap · tegak</option>
              <option value="ringkas|mendatar">PDF ringkas (rapat) · mendatar</option>
              <option value="ringkas|tegak">PDF ringkas (rapat) · tegak</option>
            </select>
            <button type="button" onClick={unduh} disabled={!analisis || membuatPdf} className="btn btn-primary">
              <Download size={15} /> {membuatPdf ? 'Membuat PDF…' : 'Unduh PDF'}
            </button>
          </div>
        }
      />
      <div className="panel-filter">
        <div className="grid-filter lg:grid-cols-4">
          {academicYears.length > 1 && (
            <label className="kontrol-label">
              <span>Tahun ajaran</span>
              <select className="kontrol-dalam" value={String(selectedAcademicYear?.id ?? '')} onChange={(e) => pilihTahun(e.target.value)} aria-label="Tahun ajaran">
                {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}{y.id === activeAcademicYear?.id ? ' (aktif)' : ''}</option>)}
              </select>
            </label>
          )}
          <label className="kontrol-label lg:col-span-2">
            <span>Laporan</span>
            <select className="kontrol-dalam" aria-label="Laporan" value={cakupan === 'periode' ? `p:${idPeriode}` : cakupan}
              onChange={(e) => { const v = e.target.value; if (v.startsWith('p:')) pilihPeriode(v.slice(2)); else setCakupan(v as Cakupan); }}>
              <optgroup label="Semester & tahun">
                {(['Ganjil', 'Genap', 'tahun'] as Cakupan[]).map((c) => <option key={c} value={c}>{LABEL_CAKUPAN[c]}{c === semesterAktif && selectedAcademicYear?.id === activeAcademicYear?.id ? ' (berjalan)' : ''}</option>)}
              </optgroup>
              <optgroup label="Per periode">
                {daftarPeriode.map((p) => <option key={p.id} value={`p:${p.id}`}>{labelPeriode(p)}</option>)}
              </optgroup>
            </select>
          </label>
          {fa.kontrol}
          <label className="kontrol-label cursor-pointer select-none gap-2.5">
            <input type="checkbox" className="h-4 w-4" checked={rincian} onChange={(e) => setRincian(e.target.checked)} />
            <span className="truncate text-sm text-slate-900">PDF + rincian per santri</span>
          </label>
        </div>
        <InfoRentang cakupan={cakupan} rentang={rentang} periode={periodeDipakai} tahun={selectedAcademicYear?.name || '-'} arsip={selectedAcademicYear?.id !== activeAcademicYear?.id} />
      </div>

      {!analisis ? (
        <EmptyState title="Belum ada periode" description={cakupan === 'periode' ? 'Belum ada periode evaluasi pada tahun ajaran ini. Buat di Target & Periode Evaluasi.' : !rentang.mulai ? 'Tanggal semester belum diatur. Atur di Data Master › Tahun Ajaran.' : 'Tidak ada periode evaluasi dalam rentang tanggal ini.'} />
      ) : !analisis.kpi.santri_aktif ? (
        <EmptyState title="Belum ada santri dalam laporan" description="Tidak ada santri aktif di halaqah utama pada periode dan saringan ini." />
      ) : (
        <>
          {/* Tab bagian laporan: sama seperti halaman lain (tidak menempel/mengambang di atas isi) */}
          <div className="tabs" role="tablist" aria-label="Bagian laporan">
            {TAB.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'tab-aktif' : ''}`} onClick={() => keTab(t.id)}>
                {t.label}
                {t.id === 'tindak' && rekomendasi.length ? <span className="rounded-full bg-blue-50 px-1.5 text-xs tabular-nums text-blue-700">{rekomendasi.length}</span> : null}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="space-y-5">
            {tab === 'ringkasan' && (<>
              {tahunan && <PertumbuhanTahun p={tahunan.p} ganjil={tahunan.ganjil} genap={tahunan.genap} tahun={selectedAcademicYear?.name || '-'} />}
              <AngkaUtama a={analisis} ringkasRaport={raport} />
              <TrenMudir a={analisis} />
              <Kesimpulan a={analisis} />
              <DaftarRekomendasi r={rekomendasi} batas={6} onLihatSemua={() => keTab('tindak')} />
            </>)}
            {tab === 'halaqah' && (<>
              <PerbandinganHalaqah a={analisis} />
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <PetaHalaqah a={analisis} />
                <KelancaranHalaqah a={analisis} />
              </div>
              <TabelHalaqah a={analisis} />
            </>)}
            {tab === 'musammi' && <PanelMusammi a={analisis} />}
            {tab === 'santri' && (<>
              <DaftarPerhatian a={analisis} />
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <KehadiranTerendah a={analisis} />
                <div className="space-y-4">
                  <SebaranHafalan a={analisis} />
                  <UjianPeriode a={analisis} semester={semester} />
                </div>
              </div>
              {rincian ? <TabelSantri a={analisis} /> : <p className="text-xs text-slate-500">Centang &quot;Rincian per santri&quot; di atas untuk menampilkan tabel semua santri.</p>}
            </>)}
            {tab === 'target' && (<>
              <PanelTarget a={analisis} />
              <CapaianKelas a={analisis} />
            </>)}
            {tab === 'isian' && <IsianSantri qs={isian} labelLalu={labelIsianLalu} labelIni={jenis === 'bulanan' ? (periodeDipakai[0] ? labelPeriode(periodeDipakai[0]) : 'Periode ini') : cakupan === 'tahun' ? 'Akhir tahun' : 'Akhir semester'} />}
            {tab === 'tindak' && (<>
              <DaftarRekomendasi r={rekomendasi} />
              <PanelTindakLanjut a={analisis} />
            </>)}
            {tab === 'data' && (<>
              <Kelengkapan a={analisis} />
              <section className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="judul-bagian">Kop surat &amp; tanda tangan PDF</h3>
                  <Link to="/app/settings/organization#kop-laporan" className="btn btn-secondary btn-sm"><Settings2 size={14} /> Atur di Pengaturan › Lembaga</Link>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {kop && kopTerisi(kop.kop) ? `Kop ${kop.kop.mode === 'gambar' ? 'berupa gambar' : 'tersusun'} sudah diatur` : 'Kop belum diatur: PDF memakai judul sederhana'}
                  {kop?.ttd.aktif && kop.ttd.penanda.some((p) => p.nama || p.jabatan) ? ` · tanda tangan: ${kop.ttd.penanda.filter((p) => p.nama || p.jabatan).map((p) => p.jabatan.replace(/\n/g, ' ')).join(', ')}.` : ' · tanpa blok tanda tangan.'}
                </p>
              </section>
              <section className="card p-4 sm:p-5">
                <h3 className="judul-bagian mb-2">Catatan &amp; cara menghitung</h3>
                <ul className="space-y-1">{catatan.map((c) => <li key={c} className="text-xs leading-relaxed text-slate-500">• {c}</li>)}</ul>
              </section>
            </>)}
          </div>
        </>
      )}
    </div>
  );
};

export default LaporanMudirPage;

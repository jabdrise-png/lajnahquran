/**
 * Laporan Lembaga (Admin) — Paket 33: satu halaman tanpa tab, untuk mudir & tim tahfidz.
 *  - Rentang: satu periode (grafik dari awal tahun s/d periode itu), satu semester, atau satu tahun ajaran.
 *  - Bagian: Ringkasan · Hafalan · Murojaah · Kelancaran · Kehadiran santri · Musammi' & halaqah · Ujian · Isian santri · Santri perlu perhatian.
 *  - Ziyadah tidak wajib; murojaah wajib. Angka per bulan = angka Rekap Periode apa adanya (lib/laporanLembaga.ts).
 *  - Absensi per status & kehadiran musammi' per bulan dari server (rpc_kehadiran_bulanan).
 *  - PDF mengikuti susunan yang sama (lib/laporanLembagaPdf.ts, dimuat saat tombol ditekan).
 */
import SaringHp from '../../components/ui/SaringHp';
import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { PageHeader, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { useRentangSemester } from '../../hooks/useRentangSemester';
import {
  LABEL_CAKUPAN, periodeDalam, periodeTahun,
  type Cakupan, type Rentang,
} from '../../lib/cakupanLaporan';
import {
  bacaAturanMurojaah, labelPeriode,
  type AnggotaMasuk, type HalaqahMasuk, type SantriMasuk, type TargetKelasMasuk,
} from '../../lib/analisisMudir';
import type { EvaluationPeriod, PeriodForm, PeriodRecap } from '../../lib/rekapAdapter';
import type { PercobaanUjian } from '../../lib/ujian';
import { useFilterAkademik } from '../../components/FilterAkademik';
import { catatanLaporan, daftarBulan, halaqahDanSantri, isianGabung, isianKelancaran, kelancaranLama, kehadiranMusammiBulanan, kehadiranPerStatus, pertumbuhanSantri, sebaranHafalan, seriLaporan, type BarisHadirMusammi, type BarisHadirSantri, type KonteksLaporan } from '../../lib/laporanLembaga';
import { TabRingkasan, type DataLaporan } from './lembaga/RingkasanLaporan';
import { BagianHafalan, BagianIsian, BagianKehadiran, BagianKelancaran, BagianMurojaah, BagianMusammi, BagianPerhatian, BagianUjian } from './lembaga/BagianLaporan';
import { normalisasiKop, kopTerisi, type DataKopLaporan } from '../../lib/kopLaporan';
import type { PeriodFormField } from '../../lib/rekapAdapter';

const tgl = (d?: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-');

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
    getOrgId, halaqahTypes, halaqahMemberships, classTargets, appSettings,
    examAttempts, periodeUjianBulanan, rubrikAktif, predikatSetoran, periodFormFields, musammi, attendanceStatuses,
  } = useSupabaseData();
  const { academicYears, activeAcademicYear, openArchivedYear, returnToActiveYear } = useAcademicYear();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const semesterAktif: 'Ganjil' | 'Genap' = selectedAcademicYear?.active_semester === 'Genap' ? 'Genap' : 'Ganjil';
  const [params, setParams] = useSearchParams();
  const cakupan: Cakupan = (['periode', 'Ganjil', 'Genap', 'tahun'] as Cakupan[]).find((c) => c === params.get('cakupan')) || 'periode';
  const setCakupan = (c: Cakupan) => { const p = new URLSearchParams(params); if (c === 'periode') p.delete('cakupan'); else p.set('cakupan', c); setParams(p, { replace: true }); };
  const jenis: 'bulanan' | 'semester' = cakupan === 'periode' ? 'bulanan' : 'semester';
  const [halaqahLain, setHalaqahLain] = useState<HalaqahMasuk[]>([]);
  const [membuatPdf, setMembuatPdf] = useState(false);
  const [orientasi, setOrientasi] = useState<'mendatar' | 'tegak'>('mendatar');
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

  // Kop surat & tanda tangan (tabel kop_laporan; dibaca hanya di halaman ini)
  useEffect(() => {
    let batal = false;
    (async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown; error: unknown }> }).rpc('rpc_kop_laporan');
      if (!batal) setKop(error ? null : normalisasiKop(data, orgName || ''));
    })();
    return () => { batal = true; };
  }, [orgName]);

  // Hanya halaqah utama & santri aktif, disaring Marhalah / Kelas / Jenis halaqah
  const fa = useFilterAkademik('keduanya');
  // ---- Paket 33: laporan satu halaman (angka rekap asli per bulan; ziyadah tidak wajib, murojaah wajib)
  // Rentang grafik: per periode = awal tahun s/d periode itu; semester/tahun = periode di dalamnya.
  const rentangP = useMemo(() => {
    if (!periodeDipakai.length) return [];
    const urutTahun = [...daftarPeriode].sort((a, b) => a.end_date.localeCompare(b.end_date));
    const akhirP = [...periodeDipakai].sort((a, b) => a.end_date.localeCompare(b.end_date)).slice(-1)[0];
    return cakupan === 'periode' ? urutTahun.filter((p) => p.end_date <= akhirP.end_date) : [...periodeDipakai].sort((a, b) => a.end_date.localeCompare(b.end_date));
  }, [periodeDipakai, daftarPeriode, cakupan]);
  const rMulai = rentangP[0]?.start_date || null; const rSelesai = rentangP[rentangP.length - 1]?.end_date || null;
  // Absensi santri per status & musammi' per bulan (dihitung server: satu baris per bulan × halaqah × kelas × status)
  const [hadirBulanan, setHadirBulanan] = useState<{ santri: BarisHadirSantri[]; musammi: BarisHadirMusammi[] } | null>(null);
  useEffect(() => {
    if (!rMulai || !rSelesai) { setHadirBulanan(null); return; }
    let batal = false;
    (async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
        .rpc('rpc_kehadiran_bulanan', { p_mulai: rMulai, p_selesai: rSelesai });
      if (!batal) setHadirBulanan(error ? null : ((data as { santri: BarisHadirSantri[]; musammi: BarisHadirMusammi[] }) || null));
    })();
    return () => { batal = true; };
  }, [rMulai, rSelesai]);

  const kkm = Number(rubrikAktif?.passing_score) || 70;
  const dataLaporan: DataLaporan | null = useMemo(() => {
    if (!rentangP.length) return null;
    const utama = (h: { jenis_id?: string | null }) => !h.jenis_id || (halaqahTypes as { id?: string; is_utama?: boolean }[]).find((t) => t.id === h.jenis_id)?.is_utama !== false;
    const hs = [...halaqah, ...halaqahLain].filter((h) => fa.cocokHalaqah(h) && utama(h as { jenis_id?: string | null }));
    const ss = santri.filter((x) => fa.cocokSantri(x));
    const hIds = new Set<number>(hs.map((h) => Number(h.id))); const sIds = new Set<number>(ss.map((x) => Number(x.id)));
    const pIds = new Set(rentangP.map((p) => p.id));
    const recaps = (periodRecaps as unknown as PeriodRecap[]).filter((x) => pIds.has(x.period_id) && sIds.has(Number(x.santri_id)) && (x.halaqah_id === null || hIds.has(Number(x.halaqah_id))));
    const peta = new Map<number, SantriMasuk>(ss.map((x) => [Number(x.id), x as unknown as SantriMasuk] as const));
    const isianG = isianGabung(periodFormFields as unknown as PeriodFormField[], recaps);
    const k: KonteksLaporan = {
      recaps, santri: peta, target: classTargets as unknown as TargetKelasMasuk[], semester: (p) => semesterPeriode(p), isian: isianG, predikat: predikatSetoran,
      aturan: bacaAturanMurojaah((appSettings as { key: string; value: string }[]).find((x) => x.key === 'TARGET_MUROJAAH_GLOBAL')?.value),
    };
    const titik = seriLaporan(rentangP, k);
    if (!titik.length) return null;
    const pAkhir = rentangP.find((p) => p.id === titik[titik.length - 1].periode_id)!;
    const pAwal = titik.length > 1 ? rentangP.find((p) => p.id === titik[0].periode_id)! : null;
    const keUjian = new Map<string, number>((periodeUjianBulanan || []).map((u: { id: string; ke: number }) => [u.id, u.ke] as const));
    const terakhir = new Map<number, { ke: number; lulus: boolean }>();
    for (const a of (examAttempts || []) as PercobaanUjian[]) {
      if (a.status !== 'valid' || a.exam_type !== 'monthly' || !sIds.has(Number(a.santri_id)) || a.final_score === null) continue;
      const ke = keUjian.get(a.period_id || '') ?? 0; const lulus = a.passed ?? Number(a.final_score) >= kkm;
      const x = terakhir.get(Number(a.santri_id));
      if (!x || ke > x.ke || (ke === x.ke && lulus)) terakhir.set(Number(a.santri_id), { ke, lulus });
    }
    const hd = halaqahDanSantri({
      periode: pAkhir, awal: pAwal, k, halaqah: hs.filter((h) => !halaqahLain.some((x) => x.id === h.id)) as unknown as HalaqahMasuk[], anggota: (halaqahMemberships || []) as unknown as AnggotaMasuk[],
      santriIds: sIds, forms: periodForms as unknown as PeriodForm[], riwayat: rentangP,
      hadirMusammi: kehadiranMusammiBulanan(hadirBulanan?.musammi || [], daftarBulan(rentangP[0].start_date, rentangP[rentangP.length - 1].end_date), new Set<number>(hs.map((h) => Number(h.id)))).perHalaqah,
      ujianGagal: new Set<number>([...terakhir.entries()].filter(([, v]) => !v.lulus).map(([sid]) => Number(sid))),
    });
    // kehadiran per status & musammi'
    const bulan = daftarBulan(rentangP[0].start_date, rentangP[rentangP.length - 1].end_date);
    const hIdsKini = new Set<number>(hs.filter((h) => !halaqahLain.some((x) => x.id === h.id)).map((h) => Number(h.id)));
    const hs2 = kehadiranPerStatus(hadirBulanan?.santri || [], bulan, (x) => (x.halaqah_id === null || hIds.has(Number(x.halaqah_id))) && fa.cocokSantri(x), attendanceStatuses as { code: string; name: string; sort_order?: number }[]);
    const hm = kehadiranMusammiBulanan(hadirBulanan?.musammi || [], bulan, hIdsKini);
    // ujian (nilai terbaik per santri per ujian)
    const ringkasUjian = (grup: Map<string, Map<number, number>>, label: (k: string) => string) => [...grup.entries()].map(([kunci, m]) => {
      const v = [...m.values()];
      return { kunci, label: label(kunci), n: v.length, rata: v.length ? Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10 : null, lulus: v.length ? Math.round((1000 * v.filter((x) => x >= kkm).length) / v.length) / 10 : null };
    });
    const gB = new Map<string, Map<number, number>>(); const gS = new Map<string, Map<number, number>>();
    for (const a of (examAttempts || []) as PercobaanUjian[]) {
      if (a.status !== 'valid' || !sIds.has(Number(a.santri_id)) || a.final_score === null) continue;
      const g = a.exam_type === 'monthly' ? gB : gS; const kunci = a.exam_type === 'monthly' ? String(a.period_id || '') : String(a.semester_name || 'Semester');
      const m = g.get(kunci) || new Map<number, number>(); m.set(Number(a.santri_id), Math.max(m.get(Number(a.santri_id)) ?? 0, Number(a.final_score))); g.set(kunci, m);
    }
    const labelUjian = new Map<string, { label: string; ke: number }>((periodeUjianBulanan || []).map((u: { id: string; ke: number; label?: string; nama?: string; semester?: string }) => [u.id, { label: u.label || u.nama || `Ujian ${u.ke}`, ke: (u.semester === 'Genap' ? 100 : 0) + u.ke }] as const));
    const ujianB = ringkasUjian(gB, (k) => labelUjian.get(k)?.label || 'Ujian').sort((x, y) => (labelUjian.get(x.kunci)?.ke ?? 0) - (labelUjian.get(y.kunci)?.ke ?? 0));
    const idUrut = rentangP.map((p) => p.id);
    return {
      lama: kelancaranLama(isianG, recaps),
      isianDipindah: (() => { const g = isianKelancaran(isianG); return g && (periodFormFields as { id: string; peta_kelancaran?: unknown }[]).some((f) => g.ids.includes(f.id) && f.peta_kelancaran) ? g.kunci : null; })(),
      titik, isian: isianG, baris: hd.baris, perhatian: hd.perhatian, diharapkan: hd.diharapkan, terekap: hd.terekap,
      labelAwal: titik.length > 1 ? titik[0].labelPanjang : null, formBelum: hd.baris.filter((b) => b.form === 'belum').length,
      hadir: { titik: hs2.titik, total: hs2.total, status: (attendanceStatuses as { code: string; name: string; sort_order?: number }[]).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((x) => ({ code: x.code.toLowerCase(), name: x.name })) },
      hadirMusammi: hm.titik,
      sebaran: { awal: titik.length > 1 ? sebaranHafalan(recaps, titik[0].periode_id) : null, akhir: sebaranHafalan(recaps, titik[titik.length - 1].periode_id), labelAwal: titik.length > 1 ? titik[0].labelPanjang : null, labelAkhir: titik[titik.length - 1].labelPanjang },
      tumbuh: pertumbuhanSantri(recaps, idUrut, peta, (id) => (id === null ? '-' : hs.find((h) => Number(h.id) === id)?.nama || '-')),
      ujian: { bulanan: ujianB, semester: ringkasUjian(gS, (k) => `Semester ${k}`) },
    };
  }, [rentangP, hadirBulanan, attendanceStatuses, periodeDipakai, daftarPeriode, cakupan, halaqah, halaqahLain, halaqahTypes, santri, fa.filter, periodRecaps, periodFormFields, predikatSetoran, classTargets, appSettings, rubrikAktif, periodeUjianBulanan, examAttempts, halaqahMemberships, periodForms]); // eslint-disable-line react-hooks/exhaustive-deps
  const kelData = dataLaporan?.lama ?? null;

  const judul = cakupan === 'periode' ? 'Laporan Periode' : cakupan === 'tahun' ? 'Laporan Tahunan' : `Laporan Semester ${semester}`;
  const subjudul = jenis === 'bulanan'
    ? (periodeDipakai[0] ? `${/^periode\b/i.test(periodeDipakai[0].name) ? '' : 'Periode '}${periodeDipakai[0].name} (${tgl(periodeDipakai[0].start_date)} – ${tgl(periodeDipakai[0].end_date)})` : '-')
    : `Tahun ajaran ${selectedAcademicYear?.name || '-'} · ${rentang.mulai ? `${tgl(rentang.mulai)} – ${tgl(rentang.selesai)}` : 'tanggal semester belum diatur'} · ${periodeDipakai.length} periode`;
  const hariIni = new Date().toISOString().slice(0, 10);
  const berjalan = periodeDipakai.filter((p) => p.end_date >= hariIni);
  const catatan = [
    ...(berjalan.length ? [`Periode ${berjalan.map((p) => p.name).join(', ')} masih berjalan; angkanya masih bisa berubah.`] : []),
    ...(hadirBulanan === null ? ["Kehadiran per status dan kehadiran musammi' belum tersedia (jalankan migrasi 2026_12_30_01_paket33_laporan_lembaga.sql)."] : []),
    ...catatanLaporan(),
  ];

  const unduh = async () => {
    if (!dataLaporan) { NotificationStore.addNotification(jenis === 'bulanan' ? 'Pilih periode dulu.' : 'Tidak ada periode dalam rentang ini.', 'error'); return; }
    setMembuatPdf(true);
    try {
      const { buatPdfLembaga } = await import('../../lib/laporanLembagaPdf');
      const doc = buatPdfLembaga({ lembaga: orgName || 'Lembaga', judul, subjudul, d: dataLaporan, kkm, catatan, kop, orientasi });
      const nama = cakupan === 'periode' ? periodeDipakai[0].name : `${cakupan === 'tahun' ? 'Tahunan' : `Semester_${semester}`}_${selectedAcademicYear?.name || ''}`;
      doc.save(`Laporan_Lembaga_${nama}`.replace(/[\s/\\]+/g, '_') + '.pdf');
    } catch (e) { tampilkanError(e, 'Gagal membuat PDF'); } finally { setMembuatPdf(false); }
  };

  if (loading && !semuaPeriode.length) return <LoadingState label="Memuat Laporan Lembaga…" />;


  return (
    <div className="space-y-4 pb-12">
      <PageHeader
        title="Laporan Lembaga"
        description="Perkembangan program tahfidz untuk mudir dan tim tahfidz: hafalan, murojaah, isian santri, kehadiran, dan yang perlu ditindaklanjuti."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select className="kontrol-dalam w-auto rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm" aria-label="Format PDF"
              value={orientasi} onChange={(e) => setOrientasi(e.target.value as 'mendatar' | 'tegak')}>
              <option value="mendatar">PDF · mendatar</option>
              <option value="tegak">PDF · tegak</option>
            </select>
            <button type="button" onClick={unduh} disabled={!dataLaporan || membuatPdf} className="btn btn-primary">
              <Download size={15} /> {membuatPdf ? 'Membuat PDF…' : 'Unduh PDF'}
            </button>
          </div>
        }
      />
      <div className="panel-filter">
        <div className={`grid-filter ${academicYears.length > 1 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
          {academicYears.length > 1 && (
            <label className="kontrol-label">
              <span>Tahun ajaran</span>
              <select className="kontrol-dalam" value={String(selectedAcademicYear?.id ?? '')} onChange={(e) => pilihTahun(e.target.value)} aria-label="Tahun ajaran">
                {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}{y.id === activeAcademicYear?.id ? ' (aktif)' : ''}</option>)}
              </select>
            </label>
          )}
          <label className="kontrol-label">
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
          <SaringHp>{fa.kontrol}</SaringHp>
        </div>
        <InfoRentang cakupan={cakupan} rentang={rentang} periode={periodeDipakai} tahun={selectedAcademicYear?.name || '-'} arsip={selectedAcademicYear?.id !== activeAcademicYear?.id} />
      </div>

      {!periodeDipakai.length ? (
        <EmptyState title="Belum ada periode" description={cakupan === 'periode' ? 'Belum ada periode evaluasi pada tahun ajaran ini. Buat di Target & Periode Evaluasi.' : !rentang.mulai ? 'Tanggal semester belum diatur. Atur di Data Master › Tahun Ajaran.' : 'Tidak ada periode evaluasi dalam rentang tanggal ini.'} />
      ) : !dataLaporan ? (
        <EmptyState title="Belum ada rekap" description="Belum ada rekap periode santri di halaqah utama untuk rentang dan saringan ini." />
      ) : (
        <>
          {(
            <div className="space-y-10">
              <section id="laporan-ringkasan" className="scroll-mt-20"><TabRingkasan d={dataLaporan} keTab={(t) => document.getElementById(`laporan-${t}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} /></section>
              <BagianHafalan d={dataLaporan} />
              <BagianMurojaah d={dataLaporan} />
              <BagianKelancaran d={dataLaporan} urutanPredikat={predikatSetoran.map((x) => x.nama)} />
              <BagianKehadiran d={dataLaporan} />
              <BagianMusammi d={dataLaporan} labelLancar={kelData ? `${kelData.label}: ${kelData.opsi[0]}` : null} />
              <BagianUjian d={dataLaporan} kkm={kkm} />
              <BagianIsian d={dataLaporan} />
              <BagianPerhatian d={dataLaporan} />
            </div>
          )}

          <details className="card px-4 py-3 text-sm text-slate-600 sm:px-5">
            <summary className="cursor-pointer select-none font-medium text-slate-700">Cara menghitung &amp; kop PDF</summary>
            <ul className="mt-2 space-y-1">{catatan.map((c) => <li key={c} className="text-xs leading-relaxed text-slate-500">• {c}</li>)}</ul>
            <p className="mt-2 text-xs text-slate-500">
              {kop && kopTerisi(kop.kop) ? 'Kop surat sudah diatur' : 'Kop surat belum diatur'} · <Link to="/app/settings/kop" className="text-blue-700">Atur di Pengaturan › Kop & tanda tangan</Link>
            </p>
          </details>
        </>
      )}
    </div>
  );
};

export default LaporanMudirPage;

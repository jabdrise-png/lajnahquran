import SaringHp from '../../components/ui/SaringHp';
/**
 * Fase 4 · Form Evaluasi Periode (spesifikasi 6.2).
 * Diisi musammi' sekali per halaqah per periode: Simpan Draft / Kirim.
 *  - Mode Harian : isian sistem (ziyadah, murojaah, posisi, kelancaran, kehadiran) terisi otomatis
 *                  dari setoran & absensi harian dan terkunci; Admin boleh mengoreksi dengan alasan.
 *  - Mode Rekap  : isian sistem diisi manual; total hafalan dihitung dari posisi hafalan.
 * Isian bebas & evaluasi kegiatan (buatan Admin) diisi di kedua mode.
 * Semua simpan lewat rpc_simpan_form_periode (aturan dijaga server).
 */
import { kirimAntrianSekarang } from '../../lib/antrianPesan';
import { bacaSalinan, hapusSalinan, simpanSalinan, waktuSalinan } from '../../lib/salinanLokal';
import { arahSantri } from '../../lib/arahHafalan';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, Lock, RefreshCw, RotateCcw, Save, Send, Unlock, Upload } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { komponenDi, nilaiKelancaran, teksNilaiKomponen, type NilaiKomponen } from '../../lib/penilaianSetoran';
import { IsianRekapSantri } from '../../components/penilaian/IsianRekapSantri';
import { normalizeRole } from '../../lib/permissions';
import { PageHeader, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import Modal from '../../components/Modal';
import { useMintaAlasan } from '../../components/ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { hariIni, halaqahSaya } from '../../lib/sesiHalaqah';
import { useBilahAksi } from '../../lib/penjagaPerubahan';
import { unik } from '../../components/absensi/FilterSesi';
import { SURAHS_DATA } from '../../lib/quranPageMap';
import { KOLOM, kolomTemplat, pratinjauEvaluasi, KOLOM_PRATINJAU_EVALUASI, type DrafImpor } from '../../lib/imporEvaluasi';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import type { BarisImpor } from '../../lib/pratinjauImpor';
import { exportToExcel, parseSpreadsheet } from '../../lib/utils';
import { hitungTotalHafalan } from '../../lib/totalHafalan';
import { angkaId, rentangTanggal } from '../../lib/tampilanMusammi';
import { bacaHalaqahMusammi } from '../../lib/musammiWorkspace';
import {
  MODE_LABEL, STATUS_FORM_LABEL, labelIsianSistem, normalisasiRekap, periodeBawaan, periodeTahunAjaran,
  rekapBelumLengkap, teksPosisi, type EvaluationPeriod, type PeriodFormField, type PeriodRecap, type FormStatus, type RecordingMode,
} from '../../lib/rekapAdapter';

type RekapBaris = PeriodRecap & {
  nama: string;
  kode?: string | null;
  arah_hafalan: 'maju' | 'mundur' | 'dua_arah';
  sebelumnya?: { nama_periode: string; posisi_maju_surah: number | null; posisi_maju_ayah: number | null;
    posisi_mundur_surah: number | null; posisi_mundur_ayah: number | null; total_juz: number | null } | null;
};

interface Draf {
  ziyadah: string;
  murojaah: string;
  surah: string;
  ayah: string;
  /** Santri dua arah: posisi belakang (surah/ayah = posisi depan). */
  surah2: string;
  ayah2: string;
  totalJuz: string;
  kelancaran: string;
  /** Paket 40: komponen kualitas / ya-tidak (mode rekap) */
  nilaiKomponen: NilaiKomponen;
  bebas: Record<string, any>;
  catatan: string;
}

const teks = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const angkaAtauNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
type Pos = [number | null, number | null];
/** Posisi [depan, belakang] dari draf: sisi arah santri dari isian; dua arah: keduanya dari isian. */
/** Posisi setengah terisi (surat tanpa ayat, atau sebaliknya) disimpan kosong agar draf tidak ditolak server. */
const posisiUtuh = (p: Pos): Pos => (p[0] && p[1] ? p : [null, null]);

function posisiDraf(r: RekapBaris, d: Draf): [Pos, Pos] {
  const isi: Pos = [angkaAtauNull(d.surah), angkaAtauNull(d.ayah)];
  if (r.arah_hafalan === 'dua_arah') return [isi, [angkaAtauNull(d.surah2), angkaAtauNull(d.ayah2)]];
  return r.arah_hafalan === 'maju'
    ? [isi, [r.posisi_mundur_surah, r.posisi_mundur_ayah]]
    : [[r.posisi_maju_surah, r.posisi_maju_ayah], isi];
}

function drafDari(r: RekapBaris): Draf {
  const maju = r.arah_hafalan !== 'mundur';
  const dua = r.arah_hafalan === 'dua_arah';
  return {
    ziyadah: teks(r.ziyadah_pages),
    murojaah: teks(r.murojaah_pages),
    surah: teks(maju ? r.posisi_maju_surah : r.posisi_mundur_surah),
    ayah: teks(maju ? r.posisi_maju_ayah : r.posisi_mundur_ayah),
    surah2: dua ? teks(r.posisi_mundur_surah) : '',
    ayah2: dua ? teks(r.posisi_mundur_ayah) : '',
    totalJuz: teks(r.total_juz),
    kelancaran: r.kelancaran || '',
    nilaiKomponen: { ...(r.penilaian?.komponen || {}) },
    bebas: { ...(r.free_answers || {}) },
    catatan: r.notes || '',
  };
}

const cacheTotal = new Map<string, { halaman: number; juz: number }>();
function totalDari(maju: [number | null, number | null], mundur: [number | null, number | null]) {
  const key = `${maju.join(':')}|${mundur.join(':')}`;
  if (!cacheTotal.has(key)) {
    const t = hitungTotalHafalan(
      maju[0] ? { surah: maju[0], ayah: maju[1] || 1 } : null,
      mundur[0] ? { surah: mundur[0], ayah: mundur[1] || 1 } : null
    );
    cacheTotal.set(key, { halaman: t.halaman, juz: t.juz });
  }
  return cacheTotal.get(key)!;
}

const inputCls = 'field font-normal';

const badgeStatus: Record<FormStatus, string> = {
  belum_diisi: 'bg-slate-100 text-slate-600 border-slate-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  submitted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const IsianBebas: React.FC<{ f: PeriodFormField; value: any; disabled?: boolean; onChange: (v: any) => void }> = ({ f, value, disabled, onChange }) => {
  if (f.field_type === 'choice') {
    return (
      <select className={inputCls} value={teks(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {f.options.map((o) => <option key={o.label} value={o.label}>{o.label}</option>)}
        {value && !f.options.some((o) => o.label === value) && <option value={value}>{value} (lama)</option>}
      </select>
    );
  }
  if (f.field_type === 'boolean') {
    return (
      <select className={inputCls} value={value === true ? 'true' : value === false ? 'false' : ''} disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? '' : e.target.value === 'true')}>
        <option value="">—</option><option value="true">Ya</option><option value="false">Tidak</option>
      </select>
    );
  }
  if (f.field_type === 'number') {
    return <input type="number" step="any" className={inputCls} value={teks(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
  return <textarea rows={2} className={inputCls} value={teks(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
};

/** UI v2: item terakhir di baris yang belum penuh melebar mengisi sisa kolom (layar md ke atas). */
const SISA: Record<number, string> = { 2: 'md:col-span-2', 3: 'md:col-span-3', 4: 'md:col-span-4' };
const isiSisa = (i: number, total: number, kolom: number) => {
  const sisa = total % kolom;
  return i === total - 1 && sisa !== 0 ? SISA[kolom - sisa + 1] || '' : '';
};

const FormEvaluasiPeriodePage: React.FC = () => {
  const {
    halaqah, musammi, userProfile, loading, evaluationPeriods, periodFormFields, komponenSetoran, predikatSetoran, selectedAcademicYear,
    bukaFormPeriode, simpanFormPeriode, bukaKembaliFormPeriode, hitungRekapHarian, halaqahTypes,
  } = useSupabaseData();
  const [params, setParams] = useSearchParams();
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const isMusammi = role === 'musammi';
  const today = hariIni();

  const periods = useMemo(() => periodeTahunAjaran(evaluationPeriods, selectedAcademicYear?.id), [evaluationPeriods, selectedAcademicYear]);
  const myMusammiIds = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id).map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );
  const halaqahList = useMemo(
    () => halaqahSaya(halaqah, { role, userId: userProfile?.id, myMusammiIds })
      // Halaqah jenis bukan utama (mis. halaqah ujian) tidak memakai Lembar Evaluasi periode:
      // rekap periode santri ada di halaqah utamanya.
      .filter((h) => !h.jenis_id || (halaqahTypes as any[]).find((t) => t.id === h.jenis_id)?.is_utama !== false)
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama)),
    [halaqah, role, userProfile?.id, myMusammiIds, halaqahTypes]
  );

  const [periodId, setPeriodId] = useState(params.get('period') || '');
  const [filterMarhalah, setFilterMarhalah] = useState('');
  const [filterJenis, setFilterJenis] = useState('');
  const marhalahOpsi = useMemo(() => unik(halaqahList.map((h) => h.marhalah as string)), [halaqahList]);
  const jenisOpsi = useMemo(() => unik(halaqahList.map((h) => h.jenis as string)), [halaqahList]);
  const halaqahTampil = useMemo(
    () => halaqahList.filter((h) => (!filterMarhalah || String(h.marhalah) === filterMarhalah) && (!filterJenis || String(h.jenis) === filterJenis)),
    [halaqahList, filterMarhalah, filterJenis]
  );
  const [halaqahId, setHalaqahId] = useState<number>(Number(params.get('halaqah')) || 0);
  // Tunggu daftar terisi dulu agar pilihan dari URL tidak hilang saat data masih dimuat
  useEffect(() => {
    if (periods.length === 0) return;
    if (!periodId || !periods.some((p) => p.id === periodId)) setPeriodId(periodeBawaan<EvaluationPeriod>(periods, today)?.id || '');
  }, [periods, periodId, today]);
  useEffect(() => {
    if (halaqahTampil.length === 0) return;
    if (!halaqahId || !halaqahTampil.some((h) => h.id === halaqahId)) {
      // Musammi': buka halaqah yang sedang aktif di Beranda/Absensi/Setoran, bukan sekadar yang pertama
      const aktif = isMusammi ? bacaHalaqahMusammi() : null;
      setHalaqahId(halaqahTampil.find((h) => Number(h.id) === aktif)?.id || halaqahTampil[0]?.id || 0);
    }
  }, [halaqahTampil, halaqahId, isMusammi]);
  useEffect(() => {
    const p = new URLSearchParams(params);
    if (periodId) p.set('period', periodId); else p.delete('period');
    if (halaqahId) p.set('halaqah', String(halaqahId)); else p.delete('halaqah');
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodId, halaqahId]);

  const [data, setData] = useState<{ form: any; rows: RekapBaris[] } | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [draf, setDraf] = useState<Record<number, Draf>>({});
  const [kotor, setKotor] = useState<Set<number>>(new Set());
  const [koreksi, setKoreksi] = useState<Set<number>>(new Set());
  const [reset, setReset] = useState<Set<number>>(new Set());
  const [kegiatan, setKegiatan] = useState<Record<string, any>>({});
  const [kegiatanKotor, setKegiatanKotor] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [konfirmKirim, setKonfirmKirim] = useState(false);
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();
  // Salinan isian di perangkat ini (localStorage): pulih otomatis bila halaman tertutup sebelum disimpan
  const kunciSalinan = userProfile?.id && periodId && halaqahId ? `evaluasi:${userProfile.id}:${periodId}:${halaqahId}` : null;
  const stempelRef = useRef('');
  const salinanSiap = useRef(false);
  const [pulih, setPulih] = useState<number | null>(null);

  const muat = useCallback(async () => {
    if (!periodId || !halaqahId) { setData(null); return; }
    salinanSiap.current = false;
    setPulih(null);
    setMemuat(true);
    setGalat(null);
    try {
      const res: any = await bukaFormPeriode(periodId, halaqahId);
      const rows: RekapBaris[] = (res?.recaps || []).map((r) => ({
        ...normalisasiRekap(r), nama: r.nama, kode: r.kode, arah_hafalan: 'dua_arah' as const,
        sebelumnya: r.sebelumnya ? { ...r.sebelumnya, total_juz: r.sebelumnya.total_juz === null ? null : Number(r.sebelumnya.total_juz) } : null,
      }));
      setData({ form: res?.form, rows });
      const awal: Record<number, Draf> = Object.fromEntries(rows.map((r) => [r.santri_id, drafDari(r)]));
      let kegiatanAwal: Record<string, any> = { ...(res?.form?.activity_answers || {}) };
      let kotorAwal = new Set<number>();
      let kegiatanKotorAwal = false;
      // Penanda versi server: salinan hanya dipakai bila data server belum berubah sejak mulai diketik
      const stempel = [res?.form?.updated_at || '', res?.form?.status || '', ...rows.map((r: any) => r.updated_at || '')].sort().join('|');
      stempelRef.current = stempel;
      if (kunciSalinan) {
        const sal = bacaSalinan<{ draf: Record<number, Draf>; kegiatan: Record<string, any> | null }>(kunciSalinan);
        if (sal && sal.stempel === stempel && res?.form?.status !== 'submitted') {
          Object.entries(sal.isi.draf || {}).forEach(([sid, d]) => {
            if (awal[Number(sid)]) { awal[Number(sid)] = { ...awal[Number(sid)], ...d }; kotorAwal.add(Number(sid)); }
          });
          if (sal.isi.kegiatan) { kegiatanAwal = sal.isi.kegiatan; kegiatanKotorAwal = true; }
          if (kotorAwal.size || kegiatanKotorAwal) setPulih(sal.at);
        } else if (sal) {
          hapusSalinan(kunciSalinan);
          NotificationStore.addNotification('Salinan isian lama di perangkat ini tidak dipakai karena data di server sudah berubah.', 'info');
        }
      }
      setDraf(awal);
      setKegiatan(kegiatanAwal);
      setKotor(kotorAwal); setKoreksi(new Set()); setReset(new Set()); setKegiatanKotor(kegiatanKotorAwal);
      salinanSiap.current = true;
    } catch (e) {
      setData(null);
      setGalat(tampilkanError(e, 'Gagal membuka form periode'));
    } finally {
      setMemuat(false);
    }
  }, [periodId, halaqahId, bukaFormPeriode, kunciSalinan]);
  useEffect(() => { muat(); }, [muat]);

  // Simpan salinan ±1 detik setelah berhenti mengetik; hapus bila tidak ada perubahan
  useEffect(() => {
    if (!kunciSalinan || !salinanSiap.current) return;
    const t = setTimeout(() => {
      if (kotor.size === 0 && !kegiatanKotor) { hapusSalinan(kunciSalinan); return; }
      const ubahan: Record<number, Draf> = {};
      kotor.forEach((sid) => { if (draf[sid]) ubahan[sid] = draf[sid]; });
      simpanSalinan(kunciSalinan, stempelRef.current, { draf: ubahan, kegiatan: kegiatanKotor ? kegiatan : null });
    }, 800);
    return () => clearTimeout(t);
  }, [kunciSalinan, draf, kotor, kegiatan, kegiatanKotor]);
  const buangSalinan = () => { if (kunciSalinan) hapusSalinan(kunciSalinan); setPulih(null); muat(); };

  const periode = periods.find((p) => p.id === periodId);
  const form = data?.form;
  const mode: RecordingMode = form?.recording_mode === 'rekap' ? 'rekap' : 'harian';
  const status: FormStatus = form?.status || 'belum_diisi';
  const terkirim = status === 'submitted';
  const bolehUbah = !terkirim || isAdmin;
  useBilahAksi(Boolean(data) && bolehUbah && !loading, 64);
  const label = labelIsianSistem(periodFormFields);
  const isianBebas = periodFormFields.filter((f) => f.scope === 'santri' && !f.system_key && f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const isianSingkat = isianBebas.filter((f) => f.field_type !== 'text');
  const isianPanjang = isianBebas.filter((f) => f.field_type === 'text');
  const pertanyaan = periodFormFields.filter((f) => f.scope === 'kegiatan' && f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const predikat = predikatSetoran.map((x) => x.nama);
  const komponenRekap = [...komponenDi(komponenSetoran, 'ziyadah', 'rekap'), ...komponenDi(komponenSetoran, 'murojaah', 'rekap')];
  // Kolom komponen di templat & impor Excel (dibaca seperti isian pilihan / ya-tidak)
  const isianKomponen = komponenRekap.map((k) => {
    const kembar = komponenRekap.some((y) => y.id !== k.id && y.nama.toLowerCase() === k.nama.toLowerCase()) || isianBebas.some((f) => f.label.toLowerCase() === k.nama.toLowerCase());
    return { id: `komponen:${k.id}`, scope: 'santri', system_key: null, label: kembar ? `${k.nama} (${k.kelompok})` : k.nama, field_type: k.jenis === 'yatidak' ? 'boolean' : 'choice',
      options: (k.skala || []).map((o) => ({ label: o.label, score: o.nilai })), is_active: true, sort_order: k.urutan } as unknown as PeriodFormField;
  });

  const ubah = (sid: number, patch: Partial<Draf>) => {
    setDraf((d) => ({ ...d, [sid]: { ...d[sid], ...patch } }));
    setKotor((k) => new Set(k).add(sid));
  };

  const sistemBisaDiisi = (r: RekapBaris) => bolehUbah && (r.sumber !== 'harian' || koreksi.has(r.santri_id));

  // ---------- Impor / templat Excel (Tahap 4) ----------
  const fileImporRef = useRef<HTMLInputElement>(null);
  const unduhTemplat = () => {
    if (!data) return;
    const kolom = kolomTemplat([...isianKomponen, ...isianBebas]);
    exportToExcel(data.rows.map((r) => {
      const d = draf[r.santri_id];
      const baris: Record<string, unknown> = { [KOLOM.id]: r.santri_id, [KOLOM.nis]: r.kode || '', [KOLOM.nama]: r.nama };
      if (d) {
        baris[KOLOM.ziyadah] = d.ziyadah; baris[KOLOM.murojaah] = d.murojaah; baris[KOLOM.surah] = d.surah; baris[KOLOM.ayah] = d.ayah;
        baris[KOLOM.surah2] = d.surah2; baris[KOLOM.ayah2] = d.ayah2; baris[KOLOM.totalJuz] = d.totalJuz; baris[KOLOM.kelancaran] = d.kelancaran;
        isianKomponen.forEach((f) => { const k = komponenRekap.find((x) => `komponen:${x.id}` === f.id)!; const v = d.nilaiKomponen?.[k.id]; baris[f.label] = v === null || v === undefined ? '' : teksNilaiKomponen(k, v); });
        isianBebas.forEach((f) => { const v = d.bebas[f.id]; baris[f.label] = v === true ? 'Ya' : v === false ? 'Tidak' : v ?? ''; });
        baris[KOLOM.catatan] = d.catatan;
      }
      return Object.fromEntries(kolom.map((k) => [k, baris[k] ?? '']));
    }), `Evaluasi_${(periode?.name || 'periode').replace(/\s+/g, '_')}_${(halaqahTampil.find((h) => h.id === halaqahId)?.nama || 'halaqah').replace(/\s+/g, '_')}`);
  };
  // Paket 10 · pratinjau per baris; baris valid dimuat ke draf (belum tersimpan sampai klik Simpan).
  const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<{ santriId: number; draf: DrafImpor }>[] | null>(null);
  const [imporDilewati, setImporDilewati] = useState('');
  const imporFile = async (file: File) => {
    if (!data) return;
    try {
      const baris: Record<string, unknown>[] = await parseSpreadsheet(file);
      const hitung = { kosong: 0 };
      const hasil = pratinjauEvaluasi(baris, data.rows.map((r) => ({ santri_id: r.santri_id, nama: r.nama, kode: r.kode, bolehSistem: sistemBisaDiisi(r) && r.sumber !== 'migrasi' })),
        [...isianKomponen, ...isianBebas], predikat, hitung);
      setImporDilewati(hitung.kosong ? `${hitung.kosong} baris kosong dilewati` : '');
      setPratinjauImpor(hasil);
    } catch (e) { tampilkanError(e, 'Gagal membaca file'); }
    finally { if (fileImporRef.current) fileImporRef.current.value = ''; }
  };
  const muatImporKeDraf = async (baris: BarisImpor[]) => {
    const pilih = baris as BarisImpor<{ santriId: number; draf: DrafImpor }>[];
    setDraf((d) => {
      const next = { ...d };
      pilih.forEach((b) => {
        const { santriId: sid, draf: p } = b.data!;
        const isi = Object.entries(p.bebas || {});
        const komp = data?.rows.find((r) => r.santri_id === sid)?.sumber === 'rekap' ? isi.filter(([id]) => id.startsWith('komponen:')) : [];
        next[sid] = {
          ...next[sid], ...p, bebas: { ...next[sid].bebas, ...Object.fromEntries(isi.filter(([id]) => !id.startsWith('komponen:'))) },
          nilaiKomponen: { ...(next[sid].nilaiKomponen || {}), ...Object.fromEntries(komp.map(([id, v]) => {
            const k = komponenRekap.find((x) => `komponen:${x.id}` === id)!;
            return [k.id, k.jenis === 'yatidak' ? (v ? 1 : 0) : k.skala?.find((s) => s.label === v)?.nilai ?? null];
          })) },
        } as Draf;
      });
      return next;
    });
    setKotor((k) => { const n = new Set(k); pilih.forEach((b) => n.add(b.data!.santriId)); return n; });
    NotificationStore.addNotification(`${pilih.length} santri dimuat ke draf. Periksa lalu klik Simpan.`, 'info');
    return pilih.map((b) => ({ no: b.no, ok: true }));
  };

  const barisKirim = (r: RekapBaris) => {
    const d = draf[r.santri_id];
    const row: Record<string, any> = { santri_id: r.santri_id, free_answers: d.bebas, notes: d.catatan };
    if (reset.has(r.santri_id)) row.reset_overrides = true;
    if (sistemBisaDiisi(r) && r.sumber !== 'migrasi') {
      const [pm, pu] = posisiDraf(r, d).map(posisiUtuh) as [Pos, Pos];
      row.ziyadah_pages = angkaAtauNull(d.ziyadah);
      row.murojaah_pages = angkaAtauNull(d.murojaah);
      row.posisi_maju_surah = pm[0];
      row.posisi_maju_ayah = pm[1];
      row.posisi_mundur_surah = pu[0];
      row.posisi_mundur_ayah = pu[1];
      if (!row.posisi_maju_surah && !row.posisi_mundur_surah && d.totalJuz.trim() !== '' && angkaAtauNull(d.totalJuz) !== r.total_juz) {
        row.total_juz = angkaAtauNull(d.totalJuz);
      }
      row.kelancaran = d.kelancaran || null;
      if (r.sumber === 'rekap' && komponenRekap.length) row.penilaian = d.nilaiKomponen || {};
      // Kehadiran selalu dari absensi: tidak dikirim
    }
    return row;
  };

  const simpan = async (kirim: boolean) => {
    if (!data || !periodId) return;
    const rows = data.rows.filter((r) => kotor.has(r.santri_id) || reset.has(r.santri_id)).map(barisKirim);
    if (kirim) {
      const kurang = data.rows.filter((r) => {
        if (r.sumber !== 'rekap') return false;
        const d = draf[r.santri_id];
        return rekapBelumLengkap({
          sumber: r.sumber, ziyadah_pages: angkaAtauNull(d.ziyadah), murojaah_pages: angkaAtauNull(d.murojaah),
          kelancaran: d.kelancaran || null, posisi_maju_surah: posisiDraf(r, d)[0][0],
          posisi_mundur_surah: posisiDraf(r, d)[1][0],
          total_pages: angkaAtauNull(d.totalJuz),
        });
      });
      if (kurang.length > 0) {
        NotificationStore.addNotification(`Belum bisa dikirim: ${kurang.length} santri belum lengkap (${kurang.slice(0, 3).map((r) => r.nama).join(', ')}${kurang.length > 3 ? ', …' : ''}).`, 'error');
        setKonfirmKirim(false);
        return;
      }
    }
    let alasan: string | null = null;
    const perluAlasan = terkirim || reset.size > 0 || data.rows.some((r) => r.sumber === 'harian' && koreksi.has(r.santri_id) && kotor.has(r.santri_id));
    if (perluAlasan) {
      alasan = await mintaAlasan({ title: 'Alasan koreksi rekap', description: 'Koreksi Admin tercatat di Audit Log.' });
      if (alasan === null) { setKonfirmKirim(false); return; }
    }
    setMenyimpan(true);
    try {
      const res: any = await simpanFormPeriode({
        periodId, halaqahId, rows, activity: kegiatanKotor ? kegiatan : null, kirim, reason: alasan,
      });
      NotificationStore.addNotification(
        res?.status === 'submitted' && kirim ? 'Form periode terkirim.' : 'Perubahan tersimpan.', 'success'
      );
      setKonfirmKirim(false);
      if (kunciSalinan) hapusSalinan(kunciSalinan);
      setPulih(null);
      // Fase 6: form terkirim → pesan capaian ke wali diantrikan database; picu kirim sekarang
      if (res?.status === 'submitted' && kirim) kirimAntrianSekarang();
      await muat();
    } catch (e) {
      tampilkanError(e, 'Gagal menyimpan form periode');
    } finally {
      setMenyimpan(false);
    }
  };

  const bukaKembali = async () => {
    if (!form?.id) return;
    const alasan = await mintaAlasan({ title: 'Buka kembali form', description: 'Form kembali menjadi Draft sehingga musammi\' bisa memperbaikinya.', confirmLabel: 'Buka kembali' });
    if (alasan === null) return;
    try {
      await bukaKembaliFormPeriode(form.id, alasan);
      NotificationStore.addNotification('Form dibuka kembali (Draft).', 'success');
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal membuka kembali form'); }
  };

  const hitungUlang = async () => {
    try {
      await hitungRekapHarian(periodId, halaqahId);
      NotificationStore.addNotification('Rekap dihitung ulang dari setoran & absensi.', 'success');
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal menghitung ulang'); }
  };

  const adaPerubahan = kotor.size > 0 || reset.size > 0 || kegiatanKotor;

  if (loading) return <LoadingState label="Memuat form evaluasi…" />;

  return (
    <div className="space-y-5 pb-28" style={{ paddingBottom: 'calc(7rem + var(--tinggi-nav-bawah, 0px))' }}>
      {dialogAlasan}
      <PageHeader
        title="Form Evaluasi"
        description={isAdmin ? 'Rekap capaian santri per periode. Mode Harian terisi otomatis dari setoran harian; Mode Rekap diisi di akhir periode.' : 'Isi capaian santri halaqah Anda untuk periode ini.'}
        actions={data ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={unduhTemplat} className={`btn btn-secondary btn-sm ${isMusammi ? 'hidden sm:inline-flex' : ''}`}><Download size={13} /> Unduh templat</button>
            {bolehUbah && (
              <>
                <input ref={fileImporRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && imporFile(e.target.files[0])} />
                <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor evaluasi" kolom={KOLOM_PRATINJAU_EVALUASI} baris={pratinjauImpor || []}
                  labelAksi="Muat ke draf" satuan="santri" onImpor={muatImporKeDraf} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_evaluasi" dilewati={imporDilewati}
                  keterangan="Baris yang valid dimuat ke formulir sebagai draf. Data baru tersimpan setelah Anda klik Simpan." />
                <button type="button" onClick={() => fileImporRef.current?.click()} className={`btn btn-soft btn-sm ${isMusammi ? 'hidden sm:inline-flex' : ''}`}><Upload size={13} /> Impor Excel/CSV</button>
              </>
            )}
          </div>
        ) : undefined}
      />

      {pulih && (
        <div className="card card-body flex flex-wrap items-center justify-between gap-3 border-blue-200 bg-blue-50">
          <p className="text-sm text-blue-900">Isian yang belum disimpan dari {waktuSalinan(pulih)} dipulihkan dari perangkat ini. Periksa lalu simpan.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={buangSalinan}>Buang</button>
        </div>
      )}

      <div className="panel-filter">
        <div className={`grid-filter sm:grid-cols-2 ${isAdmin ? 'lg:grid-cols-4' : ''}`}>
          <label className="kontrol-label"><span>Periode</span>
            <select className="kontrol-dalam" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              {periods.length === 0 && <option value="">Belum ada periode</option>}
              {periods.map((p) => (
                <option key={p.id} value={p.id} disabled={p.needs_review}>
                  {p.name}{isMusammi ? '' : ` · ${rentangTanggal(p.start_date, p.end_date)}`}{p.needs_review ? ' — tanggal perlu dicek Admin' : ''}
                </option>
              ))}
            </select>
          </label>
          {isAdmin && (
            <div className="contents max-sm:order-last max-sm:block max-sm:space-y-3"><SaringHp>
              <label className="kontrol-label"><span>Marhalah</span>
                <select className="kontrol-dalam" value={filterMarhalah} onChange={(e) => setFilterMarhalah(e.target.value)}>
                  <option value="">Semua</option>
                  {marhalahOpsi.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="kontrol-label"><span>Jenis halaqah</span>
                <select className="kontrol-dalam" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)}>
                  <option value="">Semua</option>
                  {jenisOpsi.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </label>
            </SaringHp></div>
          )}
          <label className="kontrol-label"><span>Halaqah</span>
            <select className="kontrol-dalam" value={halaqahId || ''} onChange={(e) => setHalaqahId(Number(e.target.value))}>
              {halaqahTampil.length === 0 && <option value="">Tidak ada halaqah</option>}
              {halaqahTampil.map((h) => <option key={h.id} value={h.id}>{h.nama}{h.musammi?.nama ? ` · ${h.musammi.nama}` : ''}</option>)}
            </select>
          </label>
        </div>
      </div>

      {periods.length === 0 && (
        <EmptyState title="Belum ada periode evaluasi" description={isAdmin ? 'Buat periode di Pengaturan Evaluasi.' : 'Minta Admin membuat periode evaluasi.'} />
      )}
      {galat && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex gap-2"><AlertTriangle size={16} className="mt-1.5 shrink-0" />{galat}</div>
      )}
      {memuat && <LoadingState label="Membuka form…" rows={3} />}

      {data && !memuat && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm sm:text-xs">
            <span className="badge badge-biru">{MODE_LABEL[mode]}</span>
            <span className={`badge ${badgeStatus[status]}`}>{STATUS_FORM_LABEL[status]}</span>
            {periode && <span className="text-slate-500">{rentangTanggal(periode.start_date, periode.end_date)}</span>}
            {form?.source === 'migrasi' && <span className="text-slate-500">· data pindahan aplikasi lama</span>}
            <div className="ml-auto flex gap-2">
              {mode === 'harian' && bolehUbah && (
                <button type="button" onClick={hitungUlang} className="btn btn-secondary btn-sm">
                  <RefreshCw size={13} /> Hitung ulang
                </button>
              )}
              {isAdmin && terkirim && (
                <button type="button" onClick={bukaKembali} className="btn btn-secondary btn-sm text-amber-800 border-amber-200 bg-amber-50 hover:bg-amber-100">
                  <Unlock size={13} /> Buka kembali
                </button>
              )}
            </div>
          </div>
          <p className="text-sm sm:text-xs text-slate-500">
            {mode === 'harian'
              ? `${label.ziyadah}, ${label.murojaah}, ${label.posisi}, ${label.kelancaran}, dan ${label.kehadiran} dihitung otomatis dari setoran & absensi harian. Bila keliru, perbaiki setorannya${isAdmin ? ' atau gunakan Koreksi (wajib alasan)' : ''}.`
              : `Isi ${label.ziyadah.toLowerCase()}, ${label.murojaah.toLowerCase()}, ${label.posisi.toLowerCase()} (sampai surat … ayat …), dan ${label.kelancaran.toLowerCase()}. ${label.kehadiran} selalu dihitung dari absensi.`}
          </p>
          {terkirim && !isAdmin && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex gap-2">
              <Lock size={16} className="mt-1.5 shrink-0" /> Form sudah dikirim. Perbaikan dilakukan oleh Admin.
            </div>
          )}

          {data.rows.length === 0 && <EmptyState title="Tidak ada santri" description="Halaqah ini tidak punya santri pada periode tersebut." />}

          <div className="space-y-4">
            {data.rows.map((r, idx) => {
              const d = draf[r.santri_id];
              if (!d) return null;
              const edit = sistemBisaDiisi(r) && r.sumber !== 'migrasi';
              const maju = r.arah_hafalan !== 'mundur';
              const dua = r.arah_hafalan === 'dua_arah';
              const sNo = angkaAtauNull(d.surah);
              const sNo2 = angkaAtauNull(d.surah2);
              const [posMaju, posMundur] = posisiDraf(r, d);
              const total = edit && (posMaju[0] || posMundur[0]) ? totalDari(posMaju, posMundur) : null;
              const dikoreksi = Object.keys(r.overrides || {}).filter((k) => r.overrides[k]);
              const sebelum = r.sebelumnya;
              return (
                <div key={r.santri_id} className="card p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm sm:text-xs text-slate-400 w-6">{idx + 1}.</span>
                    <span className="font-semibold text-slate-800">{r.nama}</span>
                    {r.kode && <span className="text-sm sm:text-xs text-slate-400">{r.kode}</span>}
                    <span className="text-xs text-slate-500">{dua ? 'Dua arah' : maju ? 'Maju' : 'Mundur'}</span>
                    {r.sumber === 'migrasi' && <span className="text-sm sm:text-xs text-slate-500 px-2 py-0.5 rounded-full bg-slate-100">data lama</span>}
                    {dikoreksi.length > 0 && <span className="text-sm sm:text-xs text-amber-700 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200">dikoreksi Admin: {dikoreksi.join(', ')}</span>}
                    {kotor.has(r.santri_id) && <span className="text-sm sm:text-xs text-blue-700">• belum disimpan</span>}
                    {isAdmin && r.sumber === 'harian' && bolehUbah && (
                      <div className="ml-auto flex gap-2">
                        {!koreksi.has(r.santri_id) && (
                          <button type="button" className="btn-tautan text-sm sm:text-xs font-semibold text-blue-700" onClick={() => setKoreksi((k) => new Set(k).add(r.santri_id))}>Koreksi</button>
                        )}
                        {dikoreksi.length > 0 && (
                          <button type="button" className="btn-tautan text-sm sm:text-xs font-semibold text-slate-600 inline-flex items-center gap-1"
                            onClick={() => { setReset((s) => new Set(s).add(r.santri_id)); setKotor((k) => new Set(k).add(r.santri_id)); }}>
                            <RotateCcw size={12} /> Kembali ke otomatis{reset.has(r.santri_id) ? ' ✓' : ''}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Isian sistem */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-4">
                    <label className="text-sm font-medium text-slate-900">{label.ziyadah}
                      {edit ? <input type="number" min={0} step="any" className={`${inputCls} mt-1.5`} value={d.ziyadah} onChange={(e) => ubah(r.santri_id, { ziyadah: e.target.value })} />
                        : <div className="mt-1.5 text-sm font-semibold text-slate-800">{angkaId(r.ziyadah_pages)} <span className="text-sm sm:text-xs font-normal text-slate-400">hal</span></div>}
                    </label>
                    <label className="text-sm font-medium text-slate-900">{label.murojaah}
                      {edit ? <input type="number" min={0} step="any" className={`${inputCls} mt-1.5`} value={d.murojaah} onChange={(e) => ubah(r.santri_id, { murojaah: e.target.value })} />
                        : <div className="mt-1.5 text-sm font-semibold text-slate-800">{angkaId(r.murojaah_pages)} <span className="text-sm sm:text-xs font-normal text-slate-400">hal</span></div>}
                    </label>
                    <IsianRekapSantri label={label.kelancaran} rekap={r.sumber === 'rekap'} komponen={komponenSetoran} predikat={predikatSetoran} edit={edit}
                      nilai={d.nilaiKomponen || {}} kelancaran={d.kelancaran} onUbah={(p) => ubah(r.santri_id, p)}
                      hasil={{ nama: r.kelancaran, nilaiRata: nilaiKelancaran(r, predikatSetoran) }} />
                    <div className="order-last col-span-2 grid grid-cols-1 gap-x-3 gap-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-sm font-medium text-slate-900 md:col-span-4 md:grid-cols-2">
                      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 md:col-span-2">
                        <span>{label.posisi}</span>
                        {edit && !posMaju[0] && !posMundur[0] ? (
                          <label className="flex items-center gap-2 font-normal text-slate-500">Total hafalan
                            <input type="number" min={0} max={30} step="any" className={`${inputCls} !w-20`} placeholder="juz" value={d.totalJuz} onChange={(e) => ubah(r.santri_id, { totalJuz: e.target.value })} />
                          </label>
                        ) : (
                          <span className="font-normal text-slate-500">Total hafalan <span className="font-semibold tabular-nums text-slate-900">{angkaId(total?.juz ?? r.total_juz)} juz</span></span>
                        )}
                      </div>
                      {edit ? (
                        <div className={dua ? '' : 'md:col-span-2'}><span className="font-normal text-slate-500">{dua ? 'Dari depan (Al-Fatihah), sampai' : maju ? 'Dari Al-Fatihah, sampai' : 'Dari An-Nas, sampai'}</span><div className="mt-1.5 flex gap-2">
                          <select className={inputCls} value={d.surah} onChange={(e) => ubah(r.santri_id, { surah: e.target.value, ayah: e.target.value ? String(SURAHS_DATA[Number(e.target.value) - 1]?.totalAyah || 1) : '' })}>
                            <option value="">— surat —</option>
                            {(maju ? SURAHS_DATA : [...SURAHS_DATA].reverse()).map((s) => <option key={s.id} value={s.id}>{s.id}. {s.name}</option>)}
                          </select>
                          <input type="number" min={1} max={sNo ? SURAHS_DATA[sNo - 1]?.totalAyah : undefined} className={`${inputCls} !w-20 shrink-0`} placeholder="ayat"
                            value={d.ayah} disabled={!d.surah} onChange={(e) => ubah(r.santri_id, { ayah: e.target.value })} />
                        </div></div>
                      ) : null}
                      {edit && dua ? (
                        <div>
                          <span className="font-normal text-slate-500">Dari belakang (An-Nas), sampai</span>
                          <div className="mt-1.5 flex gap-2">
                            <select className={inputCls} value={d.surah2} onChange={(e) => ubah(r.santri_id, { surah2: e.target.value, ayah2: e.target.value ? String(SURAHS_DATA[Number(e.target.value) - 1]?.totalAyah || 1) : '' })}>
                              <option value="">— surat —</option>
                              {[...SURAHS_DATA].reverse().map((s) => <option key={s.id} value={s.id}>{s.id}. {s.name}</option>)}
                            </select>
                            <input type="number" min={1} max={sNo2 ? SURAHS_DATA[sNo2 - 1]?.totalAyah : undefined} className={`${inputCls} !w-20 shrink-0`} placeholder="ayat"
                              value={d.ayah2} disabled={!d.surah2} onChange={(e) => ubah(r.santri_id, { ayah2: e.target.value })} />
                          </div>
                        </div>
                      ) : null}
                      {!edit && <div className="text-sm font-normal text-slate-800 md:col-span-2">{teksPosisi(r) || '-'}</div>}
                      {edit && sebelum && (sebelum.posisi_maju_surah || sebelum.posisi_mundur_surah) && (
                        <div className="-mt-1 text-xs font-normal text-slate-500 md:col-span-2">Sebelumnya ({sebelum.nama_periode}): {teksPosisi(sebelum as any)}</div>
                      )}
                    </div>
                    <div className="text-sm font-medium text-slate-900" title="Dihitung otomatis dari absensi">{label.kehadiran}
                      <div className="mt-1.5 text-sm font-semibold text-slate-800">
                        {r.kehadiran_persen !== null ? `${r.kehadiran_persen}%` : '-'}
                        {r.kehadiran_total ? <span className="text-sm sm:text-xs font-normal text-slate-400"> ({r.hadir_count}/{r.kehadiran_total})</span> : null}
                      </div>
                      <div className="text-sm sm:text-xs font-normal text-slate-400">dari absensi</div>
                    </div>
                  </div>

                  {/* Isian bebas — UI v2: isian singkat 4 kolom, teks panjang + Catatan 3 kolom; item terakhir mengisi sisa baris */}
                  {isianSingkat.length > 0 && (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-4 border-t border-slate-200 pt-4 md:grid-cols-4">
                      {isianSingkat.map((f, i) => (
                        <label key={f.id} className={`text-sm font-medium text-slate-900 ${isiSisa(i, isianSingkat.length, 4)}`}>{f.label}
                          <div className="mt-1.5"><IsianBebas f={f} value={d.bebas[f.id]} disabled={!bolehUbah}
                            onChange={(v) => ubah(r.santri_id, { bebas: { ...d.bebas, [f.id]: v } })} /></div>
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {isianPanjang.map((f, i) => (
                      <label key={f.id} className={`text-sm font-medium text-slate-900 ${isiSisa(i, isianPanjang.length + 1, 3)}`}>{f.label}
                        <div className="mt-1.5"><IsianBebas f={f} value={d.bebas[f.id]} disabled={!bolehUbah}
                          onChange={(v) => ubah(r.santri_id, { bebas: { ...d.bebas, [f.id]: v } })} /></div>
                      </label>
                    ))}
                    <label className={`block text-sm font-medium text-slate-900 ${isiSisa(isianPanjang.length, isianPanjang.length + 1, 3)}`}>Catatan
                      <textarea rows={2} className={`${inputCls} mt-1.5`} value={d.catatan} disabled={!bolehUbah} onChange={(e) => ubah(r.santri_id, { catatan: e.target.value })} />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {pertanyaan.length > 0 && (
            <div className="card p-4 space-y-3">
              <h3 className="judul-bagian">Evaluasi Kegiatan Halaqah</h3>
              {pertanyaan.map((f) => (
                <label key={f.id} className="block text-sm sm:text-xs font-semibold text-slate-600">{f.label}
                  {f.description && <span className="block font-normal text-slate-400">{f.description}</span>}
                  <div className="mt-1"><IsianBebas f={f} value={kegiatan[f.id]} disabled={!bolehUbah}
                    onChange={(v) => { setKegiatan((k) => ({ ...k, [f.id]: v })); setKegiatanKotor(true); }} /></div>
                </label>
              ))}
            </div>
          )}

          {bolehUbah && (
            <div className={`fixed left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur px-4 py-3 flex items-center justify-end gap-2 ${isMusammi ? '' : 'lg:pl-72'}`}
              style={{ bottom: 'var(--tinggi-nav-bawah, 0px)' }}>
              <span className="mr-auto min-w-0 truncate text-xs text-slate-500">
                {adaPerubahan ? `${kotor.size ? `${kotor.size} santri diubah` : 'Isian kegiatan diubah'} · draf boleh belum lengkap` : 'Tidak ada perubahan'}
              </span>
              <button type="button" disabled={menyimpan || !adaPerubahan} onClick={() => simpan(false)}
                className="btn btn-secondary whitespace-nowrap">
                <Save size={15} /> {terkirim ? 'Simpan koreksi' : <><span className="sm:hidden">Draf</span><span className="hidden sm:inline">Simpan draf</span></>}
              </button>
              {!terkirim && (
                <button type="button" disabled={menyimpan || data.rows.length === 0} onClick={() => setKonfirmKirim(true)}
                  className="btn btn-primary">
                  <Send size={15} /> Kirim
                </button>
              )}
            </div>
          )}
        </>
      )}

      <Modal isOpen={konfirmKirim} onClose={() => setKonfirmKirim(false)} title="Kirim form periode?" maxWidth="md">
        <div className="space-y-3 text-sm text-slate-600">
          <p>Setelah dikirim, form terkunci untuk musammi'. Perbaikan berikutnya hanya oleh Admin.</p>
          {mode === 'harian' && <p className="flex gap-2"><CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-1.5" /> Setoran bertanggal dalam periode ini setelahnya hanya bisa ditambah Admin.</p>}
          <div className="kaki-dialog">
            <button type="button" onClick={() => setKonfirmKirim(false)} className="btn btn-secondary">Batal</button>
            <button type="button" disabled={menyimpan} onClick={() => simpan(true)} className="btn btn-primary">
              {menyimpan ? 'Mengirim…' : 'Kirim'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default FormEvaluasiPeriodePage;

/**
 * Fase 3 · satu layar input setoran yang ringkas di HP (target < 15 detik per santri).
 *  1. Pilih santri (hanya yang boleh setor bila sudah diabsen — BUG-12)
 *  2. Pilih jenis (bawaan mengikuti waktu halaqah)
 *  3. Rentang surat:ayat — titik awal otomatis dari setoran terakhir sesuai ARAH HAFALAN santri;
 *     setoran Rasib terakhir diulang pada rentang yang sama
 *  4. Halaman otomatis dari Mushaf Madinah 15 baris
 *  5. Khoto kabir & shoghir -> predikat otomatis dari Tabel Kelancaran (Rasib = ulang)
 *  6. Simpan -> setoran langsung sah, pesan Telegram ke wali (bila diaktifkan), lanjut ke santri berikutnya
 * Lembar Setoran: satu lembar yang sama untuk Admin & musammi', untuk catat maupun koreksi.
 * Mode koreksi: tampil "Tercatat sebelumnya", wajib alasan; Admin juga bisa membatalkan setoran.
 * Server menghitung ulang halaman & predikat; nilai di layar hanya pratinjau.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Plus, Save } from 'lucide-react';
import { SpinnerRing } from '../ui/IndikatorMuat';
import type { Halaqah } from '../../types';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { SURAHS_DATA } from '../../lib/quranPageMap';
import PilihSurat from './PilihSurat';
import { tulisDraf, useDrafHp } from '../../lib/drafHp';
import { DEFAULT_FLUENCY_RULES, hitungPredikat } from '../../lib/kelancaran';
import BilahPredikat from './BilahPredikat';
import { titikAwalBerikutnya, labelArah, arahSantri, sisiSetoran, halamanSetoran, type ArahHafalan } from '../../lib/arahHafalan';
import RentangZiyadah, { type Rentang } from './RentangZiyadah';
import PilihAyat from './PilihAyat';
import { rosterPadaTanggal, hariIni } from '../../lib/sesiHalaqah';
import { bolehSetor, findStatus, type SetoranRow } from '../../lib/v2Adapter';
import { tampilkanError } from '../../lib/pesanError';
import { NotificationStore } from '../../lib/NotificationStore';
import { kirimAntrianSekarang } from '../../lib/antrianPesan';

interface Props {
  halaqahOptions: Halaqah[];
  initialHalaqahId?: number | null;
  date?: string;
  slot?: string;
  /** Kunci pilihan halaqah/tanggal/waktu (dipakai di halaman Sesi Halaqah) */
  lockContext?: boolean;
  /** Mode koreksi oleh Admin */
  editEntry?: SetoranRow | null;
  onDone?: () => void;
  /** Fase 8c: form untuk satu santri saja (dibuka dari daftar santri sesi); selesai simpan -> onDone */
  santriTetap?: number | null;
  /** Admin: tombol "Batalkan setoran" di mode koreksi */
  bolehBatal?: boolean;
}

const Stepper: React.FC<{ label: string; value: number; onChange: (n: number) => void }> = ({ label, value, onChange }) => (
  <div className="min-w-0">
    <div className="field-label">{label}</div>
    <div className="flex h-12 items-stretch overflow-hidden rounded-lg border border-slate-300 bg-white">
      <button type="button" aria-label={`Kurangi ${label}`} onClick={() => onChange(Math.max(0, value - 1))} className="flex w-12 items-center justify-center text-slate-600 active:bg-slate-100"><Minus size={18} /></button>
      <input type="number" inputMode="numeric" min={0} value={value} aria-label={label} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="w-full min-w-0 border-0 text-center text-base font-medium text-slate-900 focus:ring-0" />
      <button type="button" aria-label={`Tambah ${label}`} onClick={() => onChange(value + 1)} className="flex w-12 items-center justify-center text-slate-600 active:bg-slate-100"><Plus size={18} /></button>
    </div>
  </div>
);

const namaSurat = (n?: number | null) => (n ? SURAHS_DATA[n - 1]?.name || String(n) : '');
/** "Al-Kahf 31–40" atau "An-Nas 1 – Al-Kafirun 6" */
export const teksRentang = (r: { surah_start_no?: number | null; ayat_mulai?: any; surah_end_no?: number | null; ayat_selesai?: any; keterangan?: string | null }) =>
  !r.surah_start_no ? (r.keterangan || '').trim() || '-' : r.surah_start_no === r.surah_end_no || !r.surah_end_no
    ? `${namaSurat(r.surah_start_no)} ${r.ayat_mulai}–${r.ayat_selesai}`
    : `${namaSurat(r.surah_start_no)} ${r.ayat_mulai} – ${namaSurat(r.surah_end_no)} ${r.ayat_selesai}`;
const kapan = (tgl: string, hariIniStr: string) => {
  const n = Math.round((new Date(`${hariIniStr}T12:00:00`).getTime() - new Date(`${tgl}T12:00:00`).getTime()) / 86400000);
  return n <= 0 ? 'hari ini' : n === 1 ? 'kemarin' : `${n} hari lalu`;
};

const FormSetoranRingkas: React.FC<Props> = ({ halaqahOptions, initialHalaqahId, date: dateProp, slot: slotProp, lockContext, editEntry, onDone, santriTetap, bolehBatal }) => {
  const {
    allSantri, setoranHarian, attendance, attendanceStatuses, recitationKinds, sessionSlots, fluencyRules,
    simpanSetoran, deleteSetoranHarianRecord,
  } = useSupabaseData();
  const { pastikanTanggal } = useSupabaseData();
  const today = hariIni();
  const isEdit = Boolean(editEntry);

  const [halaqahId, setHalaqahId] = useState<number | null>(editEntry?.halaqah_id ?? initialHalaqahId ?? halaqahOptions[0]?.id ?? null);
  const [date, setDate] = useState(editEntry?.tanggal || dateProp || today);
  const halaqah = halaqahOptions.find((h) => h.id === halaqahId) || null;
  const slotOptions = useMemo(() => {
    const w = (halaqah?.waktu || []).map(String);
    return w.length ? w : sessionSlots.filter((s) => s.is_active).map((s) => s.code);
  }, [halaqah, sessionSlots]);
  const [slot, setSlot] = useState(editEntry?.waktu || slotProp || '');
  useEffect(() => { if (!isEdit && !lockContext && (!slot || !slotOptions.includes(slot))) setSlot(slotOptions[0] || ''); }, [slotOptions]); // eslint-disable-line
  useEffect(() => { if (lockContext && slotProp) setSlot(slotProp); }, [slotProp, lockContext]);
  useEffect(() => { if (lockContext && dateProp) setDate(dateProp); }, [dateProp, lockContext]);
  useEffect(() => { pastikanTanggal(date); }, [date, pastikanTanggal]); // Fase 7
  useEffect(() => { if (lockContext && initialHalaqahId) setHalaqahId(initialHalaqahId); }, [initialHalaqahId, lockContext]);

  const roster = useMemo(() => (halaqah ? rosterPadaTanggal(halaqah, date, allSantri) : []), [halaqah, date, allSantri]);
  const statusOf = (santriId: number) =>
    attendance.find((a) => a.peran === 'Santri' && Number(a.personId) === santriId && a.date === date && a.waktu === slot)?.status as string | undefined;
  const setoranHariIni = (santriId: number) =>
    setoranHarian.filter((r) => r.santri_id === santriId && r.tanggal === date && r.waktu === slot).length;

  const [santriId, setSantriId] = useState<number | null>(editEntry?.santri_id ?? santriTetap ?? null);
  const kinds = recitationKinds.filter((k) => k.is_active);
  const defaultKind = sessionSlots.find((s) => s.code === slot)?.default_kind_code || kinds[0]?.code || 'ziyadah';
  // Setoran santri ini yang sudah tercatat pada sesi yang sama (untuk setoran kedua, mis. murojaah setelah ziyadah).
  const setoranSesiIni = useMemo(
    () => (isEdit || !santriId ? [] : setoranHarian.filter((r) => r.santri_id === santriId && r.tanggal === date && r.waktu === slot)),
    [isEdit, santriId, setoranHarian, date, slot]
  );
  const jenisAwal = useMemo(() => {
    const dipakai = new Set(setoranSesiIni.map((r) => r.kind));
    if (!dipakai.has(defaultKind)) return defaultKind;
    return kinds.find((k) => !dipakai.has(k.code))?.code || defaultKind;
  }, [setoranSesiIni, defaultKind, kinds]);
  const [kind, setKind] = useState<string>(editEntry?.kind || jenisAwal);
  useEffect(() => { if (!isEdit) setKind(jenisAwal); }, [jenisAwal, isEdit]);

  const [s1, setS1] = useState<number>(editEntry?.surah_start_no || 114);
  // Paket 31: ayat boleh kosong (null) — musammi' mengisi sendiri, tanpa menghapus angka bawaan
  const [a1, setA1] = useState<number | null>(Number(editEntry?.ayat_mulai) || null);
  const [s2, setS2] = useState<number>(editEntry?.surah_end_no || 114);
  const [a2, setA2] = useState<number | null>(Number(editEntry?.ayat_selesai) || null);
  const [salahAyat, setSalahAyat] = useState<'mulai' | 'selesai' | null>(null);
  // Paket 31: kunci anti-ganda ikut disimpan di draf HP bila simpan gagal / terputus
  const [idemDraf, setIdemDraf] = useState<string | null>(null);
  const [kabir, setKabir] = useState<number>(editEntry?.kesalahan_kabir || 0);
  const [shoghir, setShoghir] = useState<number>(editEntry?.kesalahan_shoghir || 0);
  const [catatan, setCatatan] = useState<string>(editEntry?.keterangan || '');
  const [bukaCatatan, setBukaCatatan] = useState(Boolean(editEntry?.keterangan));
  const [salahCatatan, setSalahCatatan] = useState(false);
  // Paket 29: predikat manual (null = otomatis dari Tabel Kelancaran)
  const [predManual, setPredManual] = useState<string | null>(editEntry?.predikat_manual ? editEntry?.nilai || null : null);
  const [bukaPred, setBukaPred] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [saving, setSaving] = useState(false);
  const [tersimpan, setTersimpan] = useState(false);
  const jeda = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // Kunci idempotensi per percobaan simpan: kirim ulang setelah jaringan putus tidak membuat setoran ganda.
  const idemKey = useRef<string | null>(null);

  const santri = allSantri.find((s) => Number(s.id) === santriId) || roster.find((s) => Number(s.id) === santriId);
  // Semua santri dua arah: sisi dipilih di form (bawaan ditebak dari setoran terakhir sisi itu)
  const arahData = isEdit ? arahSantri((santri as any)?.arah_hafalan) : 'dua_arah';
  // Santri dua arah: penguji memilih sisi setoran (depan/belakang); bawaan = sisi ziyadah terakhir
  const [sisi, setSisi] = useState<ArahHafalan>('maju');
  const sisiPilihan = useRef<ArahHafalan | null>(null);
  const santriTerakhir = useRef<number | null>(null);
  const [sisiKunci, setSisiKunci] = useState(0);
  const arah: ArahHafalan = arahData === 'dua_arah' ? sisi : arahData;
  const sisiEntri = (r: any): ArahHafalan => sisiSetoran(r.surah_start_no, r.surah_end_no, null, null);
  const kindRef = kinds.find((k) => k.code === kind) || recitationKinds.find((k) => k.code === kind);

  // Titik awal otomatis
  useEffect(() => {
    idemKey.current = null;
    if (isEdit || !santriId || sederhana || tanpa) return;
    const semua = setoranHarian
      .filter((r) => r.santri_id === santriId && (kindRef?.adds_memorization ? recitationKinds.find((k) => k.code === r.kind)?.adds_memorization : r.kind === kind))
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));
    if (santriTerakhir.current !== santriId) { sisiPilihan.current = null; santriTerakhir.current = santriId; }
    let arahPakai = arah;
    if (arahData === 'dua_arah') {
      // Bawaan: sisi setoran terakhir jenis ini; belum ada -> sisi ziyadah terakhir; belum ada -> belakang
      const zTerakhir = setoranHarian
        .filter((r) => r.santri_id === santriId && recitationKinds.find((k) => k.code === r.kind)?.adds_memorization && r.surah_start_no)
        .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))[0];
      arahPakai = sisiPilihan.current ?? (semua[0]?.surah_start_no ? sisiEntri(semua[0]) : zTerakhir ? sisiEntri(zTerakhir) : 'mundur');
      if (sisi !== arahPakai) setSisi(arahPakai);
    }
    const riwayat = arahData === 'dua_arah' ? semua.filter((r) => r.surah_start_no && sisiEntri(r) === arahPakai) : semua;
    const last = riwayat[0];
    if (last?.is_repeat && last.surah_start_no && last.surah_end_no) {
      // Rasib: ulang rentang yang sama
      setS1(last.surah_start_no); setA1(Number(last.ayat_mulai) || 1); setS2(last.surah_end_no); setA2(Number(last.ayat_selesai) || 1);
      return;
    }
    const awal = titikAwalBerikutnya(
      last ? { surah_start_no: last.surah_start_no, ayah_start: Number(last.ayat_mulai) || 1, surah_end_no: last.surah_end_no, ayah_end: Number(last.ayat_selesai) || 1 } : null,
      arahPakai
    );
    // Paket 31: surat terisi otomatis, ayat dibiarkan kosong untuk diisi musammi'
    setS1(awal.surah); setA1(null); setS2(awal.surah); setA2(null); setSalahAyat(null);
    setKabir(0); setShoghir(0); setCatatan(''); setPredManual(null); setBukaPred(false);
  }, [santriId, kind, sisiKunci]); // eslint-disable-line

  // Setoran ziyadah (tambah hafalan) yang baru dicatat memakai RentangZiyadah: titik awal otomatis
  // dari posisi tiap sisi; penguji hanya mengatur "Sampai". Sisi dipilih lewat "Mulai".
  // Paket 32: jenis tanpa rentang Al-Qur'an (mis. Iqro'): cukup catatan, tanpa khoto & predikat
  const tanpa = Boolean(kindRef?.tanpa_rentang);
  const sederhana = !isEdit && !tanpa && Boolean(kindRef?.adds_memorization);
  const [rentangSiap, setRentangSiap] = useState(false);
  const kosongZ = useRef<'mulai' | 'selesai'>('selesai');
  const rentangZ = useRef<Rentang | null>(null);
  // Setoran ziyadah terakhir: cadangan titik awal bila posisi hafalan belum tercatat di rekap.
  const ziyadahTerakhir = useMemo(() => {
    const r = setoranHarian
      .filter((x) => x.santri_id === santriId && (x.adds_memorization || recitationKinds.find((k) => k.code === x.kind)?.adds_memorization) && x.surah_start_no && x.surah_end_no)
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))[0];
    return r ? { s1: Number(r.surah_start_no), a1: Number(r.ayat_mulai) || 1, s2: Number(r.surah_end_no), a2: Number(r.ayat_selesai) || 1 } : null;
  }, [setoranHarian, santriId, recitationKinds]);
  const suratTerakhir = useMemo(() => setoranHarian
    .filter((r) => r.santri_id === santriId && r.adds_memorization)
    .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))[0]?.surah_end_no ?? null,
  [setoranHarian, santriId]);
  useEffect(() => {
    if (!sederhana || !santriId) return;
    setKabir(0); setShoghir(0); setCatatan(''); setPredManual(null); setBukaPred(false); idemKey.current = null;
  }, [santriId, sederhana]);
  // Paket 30 (A1): draf setoran (khoto, catatan, predikat; rentang bila bukan ziyadah) disimpan di HP
  const disentuh = useRef(false);
  const kunciDraf = !isEdit && santriId ? `setoran:${santriId}:${date}:${slot}:${kind}` : null;
  useEffect(() => { disentuh.current = false; }, [kunciDraf]);
  const drafSetoran = useMemo<Record<string, unknown>>(() => (!disentuh.current ? {} : {
    kabir, shoghir, catatan, predManual, ...(sederhana ? {} : { s1, a1, s2, a2 }), ...(idemDraf ? { idem: idemDraf } : {}),
  }), [kabir, shoghir, catatan, predManual, sederhana, s1, a1, s2, a2, idemDraf]); // eslint-disable-line
  useDrafHp(kunciDraf, drafSetoran, (d: any) => {
    disentuh.current = true;
    if (typeof d.kabir === 'number') setKabir(d.kabir);
    if (typeof d.shoghir === 'number') setShoghir(d.shoghir);
    if (typeof d.catatan === 'string') { setCatatan(d.catatan); if (d.catatan) setBukaCatatan(true); }
    if (typeof d.predManual === 'string') setPredManual(d.predManual);
    if (!sederhana && typeof d.s1 === 'number') { setS1(d.s1); setA1(d.a1 ?? null); setS2(d.s2); setA2(d.a2 ?? null); }
    if (typeof d.idem === 'string') { idemKey.current = d.idem; setIdemDraf(d.idem); }
  }, { pesan: 'Isian setoran yang belum tersimpan dipulihkan.' });

  const ubahRentang = (r: Rentang | null, kosong?: 'mulai' | 'selesai') => {
    setRentangSiap(Boolean(r)); rentangZ.current = r; if (kosong) kosongZ.current = kosong;
    if (r) { setS1(r.s1); setA1(r.a1); setS2(r.s2); setA2(r.a2); setSalahAyat(null); }
    else { setA2(null); }
  };

  const halaman = useMemo(() => (a1 == null || a2 == null ? 0 : halamanSetoran(s1, a1, s2, a2)), [s1, a1, s2, a2]);
  const pred = hitungPredikat(fluencyRules, kabir, shoghir, halaman);
  const daftarPredikat = useMemo(() => ((fluencyRules && fluencyRules.length ? fluencyRules : DEFAULT_FLUENCY_RULES) as any[])
    .filter((r) => r.is_active).sort((a, b) => a.sort_order - b.sort_order)
    .map((r) => ({ predikat: String(r.predicate), ulang: Boolean(r.is_repeat) })), [fluencyRules]);
  const maxA = (s: number) => SURAHS_DATA[s - 1]?.totalAyah || 1;
  const lastAtt = santriId ? statusOf(santriId) : undefined;
  const santriBolehSetor = !lastAtt || bolehSetor(lastAtt, attendanceStatuses);

  const nextSantri = () => {
    const idx = roster.findIndex((s) => Number(s.id) === santriId);
    const next = [...roster.slice(idx + 1), ...roster.slice(0, idx + 1)]
      .find((s) => bolehSetor(statusOf(Number(s.id)), attendanceStatuses) && setoranHariIni(Number(s.id)) === 0 && Number(s.id) !== santriId);
    setSantriId(next ? Number(next.id) : null);
  };



  const simpan = async () => {
    const reason = isEdit ? alasan.trim() : '';
    if (isEdit && reason.length < 5) {
      NotificationStore.addNotification('Tulis alasan koreksi (minimal 5 karakter).', 'error');
      return;
    }
    if (!halaqah || !santriId || !slot) {
      NotificationStore.addNotification('Pilih halaqah, waktu, dan santri dulu.', 'error');
      return;
    }
    if (tanpa && !catatan.trim()) {
      setBukaCatatan(true); setSalahCatatan(true);
      NotificationStore.addNotification('Isi catatan setoran.', 'error');
      return;
    }
    if (!tanpa && sederhana && !rentangSiap) {
      const kosong = kosongZ.current;
      setSalahAyat(kosong);
      NotificationStore.addNotification(kosong === 'mulai' ? 'Isi ayat mulai.' : 'Isi ayat sampai.', 'error');
      return;
    }
    if (!tanpa && !sederhana && a2 == null) {
      setSalahAyat('selesai');
      NotificationStore.addNotification('Isi ayat sampai.', 'error');
      return;
    }
    if (!tanpa && a1 == null) {
      setSalahAyat('mulai');
      NotificationStore.addNotification('Isi ayat mulai.', 'error');
      return;
    }
    if (!tanpa && a1 != null && a2 != null && (a1 > maxA(s1) || a2 > maxA(s2))) {
      NotificationStore.addNotification('Nomor ayat melebihi jumlah ayat surat.', 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await simpanSetoran({
        p_santri_id: santriId, p_halaqah_id: halaqah.id, p_recitation_date: date, p_session_slot: slot, p_kind: kind,
        ...(tanpa
          ? { p_surah_start_no: null, p_ayah_start: null, p_surah_end_no: null, p_ayah_end: null, p_calculated_pages: 0, p_minor_mistakes: 0, p_major_mistakes: 0 }
          : { p_surah_start_no: s1, p_ayah_start: a1, p_surah_end_no: s2, p_ayah_end: a2, p_calculated_pages: halaman, p_minor_mistakes: shoghir, p_major_mistakes: kabir }),
        // Paket 32: sisi dipilih di form; ziyadah "mengulang" bila Sampai sebelum Mulai
        p_sisi: tanpa ? null : sederhana ? (rentangZ.current?.sisi ?? null) : !isEdit ? (arah === 'maju' ? 'depan' : 'belakang') : null,
        p_mengulang: sederhana && Boolean(rentangZ.current?.mengulang),
        p_predicate: null, p_notes: catatan.trim() || null, p_status: null,
        p_idempotency_key: isEdit ? null : (idemKey.current ||= `setoran_${santriId}_${date}_${slot}_${Date.now()}`),
        p_existing_entry_id: editEntry?.v2_id || null, p_session_id: null, p_reason: reason || null,
        ...(predManual && !tanpa ? { p_predikat_manual: predManual } : {}),
      });
      NotificationStore.addNotification(
        tanpa ? `${santri?.nama}: ${kindRef?.name || kind} tercatat.`
          : `${santri?.nama}: ${result?.predicate || pred.predicate}${result?.is_repeat ? ' — diulang' : ''}${result?.mengulang ? ' — mengulang' : ''} · ${result?.calculated_pages ?? halaman} hal.`,
        'success'
      );
      idemKey.current = null; setIdemDraf(null); setSalahAyat(null);
      if (kunciDraf) { disentuh.current = false; tulisDraf(kunciDraf, null); }
      // Tombol berubah "Tersimpan" sesaat sebelum lembar ditutup / pindah santri
      setSaving(false);
      setTersimpan(true);
      await jeda(isEdit || santriTetap ? 700 : 900);
      setTersimpan(false);
      if (isEdit) {
        onDone?.();
        return;
      }
      // Fase 6: pesan wali dibuat server (notification_queue); picu kirim sekarang (cadangan: tiap menit)
      kirimAntrianSekarang();
      if (santriTetap) { onDone?.(); return; }
      nextSantri();
    } catch (e) {
      // simpan kunci anti-ganda di draf: bila sebenarnya sudah tersimpan di server, kiriman ulang tidak dobel
      if (!isEdit && idemKey.current) { disentuh.current = true; setIdemDraf(idemKey.current); }
      tampilkanError(e, 'Gagal menyimpan setoran');
    } finally {
      setSaving(false);
    }
  };

  const batalkan = async () => {
    if (!editEntry) return;
    if (alasan.trim().length < 5) { NotificationStore.addNotification('Tulis alasan pembatalan (minimal 5 karakter).', 'error'); return; }
    setSaving(true);
    try {
      await deleteSetoranHarianRecord(editEntry.id, alasan.trim());
      NotificationStore.addNotification('Setoran dibatalkan.', 'info');
      onDone?.();
    } catch (e) { tampilkanError(e, 'Gagal membatalkan setoran'); }
    finally { setSaving(false); }
  };

  const terakhir = useMemo(() => setoranHarian
    .filter((r) => r.santri_id === santriId && (!editEntry || r.id !== editEntry.id))
    .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))[0], [setoranHarian, santriId, editEntry]);
  const statusSantri = santriId ? findStatus(attendanceStatuses, lastAtt || '') : undefined;
  const namaJenis = (code?: string) => recitationKinds.find((k) => k.code === code)?.name || code || '';

  const chip = (active: boolean, disabled?: boolean) =>
    `px-3 py-2 rounded-lg border text-sm font-semibold ${disabled ? 'opacity-40 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
      : active ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'}`;

  return (
    <div className="space-y-4" onInputCapture={() => { disentuh.current = true; }} onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button')) disentuh.current = true; }}>
      {/* Konteks */}
      {!lockContext && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={halaqahId ?? ''} disabled={isEdit} onChange={(e) => { setHalaqahId(Number(e.target.value)); setSantriId(null); }}
            className="field">
            {halaqahOptions.map((h) => <option key={h.id} value={h.id}>{h.nama}</option>)}
          </select>
          <input type="date" value={date} max={today} disabled={isEdit} onChange={(e) => setDate(e.target.value || today)}
            className="field" />
          <select value={slot} disabled={isEdit} onChange={(e) => setSlot(e.target.value)} className="field">
            {slotOptions.map((w) => <option key={w} value={w}>{sessionSlots.find((s) => s.code === w)?.name || w}</option>)}
          </select>
        </div>
      )}

      {halaqah?.recording_mode === 'rekap' && !isEdit && (
        <p className="text-sm sm:text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <b>Mode Rekap</b>: setoran harian tetap tercatat, tetapi tidak dijumlah ke rekap dan tidak dikirim ke wali.
        </p>
      )}

      {/* 1. Santri */}
      <div className={santriTetap ? 'hidden' : ''}>
        <div className="text-sm sm:text-xs font-semibold text-slate-600 mb-1.5">Santri</div>
        {isEdit || santriTetap ? (
          <div className="text-sm font-semibold text-slate-800">{santri?.nama || `Santri ${santriId}`}</div>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
            {roster.length === 0 && <span className="text-sm sm:text-xs text-slate-500">Belum ada santri di halaqah ini.</span>}
            {roster.map((s) => {
              const st = statusOf(Number(s.id));
              const boleh = bolehSetor(st, attendanceStatuses);
              const n = setoranHariIni(Number(s.id));
              return (
                <button key={s.id} type="button" disabled={!boleh} onClick={() => setSantriId(Number(s.id))}
                  title={!boleh ? `Tercatat ${st}: tidak bisa setor` : undefined} className={chip(santriId === Number(s.id), !boleh)}>
                  {s.nama}
                  {st && <span className="ml-1 text-sm sm:text-xs font-normal opacity-80">({findStatus(attendanceStatuses, st)?.name || st})</span>}
                  {n > 0 && <span className="ml-1 text-sm sm:text-xs font-semibold">✓{n}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {santriId && (
        <>
          {isEdit && editEntry ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="keterangan">Tercatat sebelumnya</div>
              <div className="text-sm text-slate-800">
                {namaJenis(editEntry.kind)} · {teksRentang(editEntry)} · kabir {editEntry.kesalahan_kabir || 0}, shoghir {editEntry.kesalahan_shoghir || 0}
              </div>
            </div>
          ) : santriTetap ? (
            <div className="flex items-center justify-between gap-3">
              <span className="keterangan truncate">
                {terakhir ? `Terakhir: ${[namaJenis(terakhir.kind), teksRentang(terakhir)].filter(Boolean).join(' ')} · ${kapan(terakhir.tanggal, today)}` : 'Belum ada setoran sebelumnya'}
              </span>
              {lastAtt ? (
                <span className={`badge ${statusSantri?.counts_as_present ? 'badge-hijau' : 'badge-kuning'}`}>{statusSantri?.name || lastAtt}</span>
              ) : (
                <span className="badge badge-netral">Belum diabsen</span>
              )}
            </div>
          ) : null}

          {setoranSesiIni.length > 0 && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm sm:text-xs text-slate-600">
              Sudah tercatat sesi ini:{' '}
              <b className="font-medium text-slate-800">{setoranSesiIni.map((r) => `${namaJenis(r.kind)} ${teksRentang(r)}`).join('; ')}</b>.
              {' '}Pilih jenis lain untuk setoran berikutnya.
            </div>
          )}

          {!santriBolehSetor && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              Santri tercatat "{statusSantri?.name || lastAtt}" pada waktu ini sehingga tidak bisa setor. Ubah absensinya dulu bila keliru.
            </div>
          )}

          {/* Jenis setoran */}
          <div role="tablist" aria-label="Jenis setoran"
            className={kinds.length > 3 ? 'grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1' : 'tabs flex w-full'}>
            {kinds.map((k) => (
              <button key={k.code} type="button" role="tab" aria-selected={kind === k.code} onClick={() => setKind(k.code)}
                className={`tab flex-1 justify-center ${kind === k.code ? 'tab-aktif' : ''}`}>{k.name}</button>
            ))}
          </div>

          {/* Rentang: ziyadah baru = Mulai otomatis + Sampai; lainnya = surat & ayat bebas */}
          {tanpa ? null : sederhana && santriId ? (
            <RentangZiyadah key={santriId} santriId={santriId} suratTerakhir={suratTerakhir} cadangan={ziyadahTerakhir} onChange={ubahRentang}
              salah={salahAyat} />
          ) : (
            <div className="space-y-3">
              {arahData === 'dua_arah' && !isEdit && (
                <div className="flex items-center justify-between gap-3">
                  <span className="field-label mb-0">Sisi hafalan</span>
                  <div className="tabs" role="group" aria-label="Sisi hafalan">
                    {([['maju', 'Depan'], ['mundur', 'Belakang']] as const).map(([v, t]) => (
                      <button key={v} type="button" onClick={() => { sisiPilihan.current = v; setSisi(v); setSisiKunci((k) => k + 1); }}
                        className={`tab ${arah === v ? 'tab-aktif' : ''}`}>{t}</button>
                    ))}
                  </div>
                </div>
              )}
              {([['Mulai', s1, a1, 'mulai'], ['Sampai', s2, a2, 'selesai']] as const).map(([label, sv, av, pos]) => (
                <div key={label}>
                  <div className="field-label">{label}</div>
                  <div className="grid grid-cols-[1fr_7.5rem] gap-2">
                    <PilihSurat value={sv} ariaLabel={`Surat ${pos}`}
                      onPilih={() => requestAnimationFrame(() => document.getElementById(`ayat-${pos}`)?.focus())}
                      onChange={(v) => {
                        if (pos === 'mulai') { setS1(v); setA1(null); if (v > s2 || arah === 'mundur') { setS2(v); setA2(null); } }
                        else { setS2(v); setA2(a2 == null ? null : Math.min(maxA(v), a2)); }
                      }} />
                    <PilihAyat id={`ayat-${pos}`} value={av} ariaLabel={`Ayat ${pos}`} max={maxA(sv)}
                      min={pos === 'selesai' && s2 === s1 && a1 != null && arah !== 'mundur' ? a1 : 1}
                      salah={salahAyat === pos && av == null}
                      onChange={(n) => { if (pos === 'mulai') setA1(n); else setA2(n); if (n != null) setSalahAyat(null); }} />
                  </div>
                  {salahAyat === pos && av == null && <p className="mt-1 text-xs text-red-600">Isi ayat {label.toLowerCase()}.</p>}
                </div>
              ))}
              <p className="keterangan">± {halaman} halaman · {isEdit ? labelArah(arah) : `dari ${arah === 'maju' ? 'depan' : 'belakang'}`}</p>
            </div>
          )}

          {/* Khoto & predikat (tidak untuk jenis tanpa rentang) */}
          {!tanpa && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Stepper label="Khoto kabir" value={kabir} onChange={setKabir} />
                <Stepper label="Khoto shoghir" value={shoghir} onChange={setShoghir} />
              </div>
              <BilahPredikat otomatis={pred} manual={predManual} pilihan={daftarPredikat} buka={bukaPred}
                onBuka={setBukaPred} onPilih={setPredManual} />
            </>
          )}

          {bukaCatatan || tanpa ? (
            <div>
              <label className="field-label" htmlFor="catatan-setoran">Catatan</label>
              <textarea id="catatan-setoran" rows={tanpa ? 3 : 2} value={catatan}
                onChange={(e) => { setCatatan(e.target.value); if (e.target.value.trim()) setSalahCatatan(false); }}
                placeholder={tanpa ? 'Mis. Iqro\' 3 hal. 12–15, lancar' : undefined}
                className={`field ${salahCatatan && tanpa && !catatan.trim() ? 'border-red-400' : ''}`} />
              {salahCatatan && tanpa && !catatan.trim() && <p className="mt-1 text-xs text-red-600">Isi catatan setoran.</p>}
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm -ml-2" onClick={() => setBukaCatatan(true)}><Plus size={16} /> Tambah catatan</button>
          )}

          {isEdit && (
            <div>
              <label className="field-label" htmlFor="alasan-koreksi">Alasan koreksi</label>
              <textarea id="alasan-koreksi" rows={2} value={alasan} onChange={(e) => setAlasan(e.target.value)} className="field"
                placeholder="Mis. salah ketik ayat akhir" />
            </div>
          )}

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <button type="button" disabled={saving || tersimpan || !santriBolehSetor || !slot} onClick={() => simpan()}
              className={`btn btn-lg w-full justify-center ${tersimpan ? 'border-emerald-600 bg-emerald-600 text-white disabled:opacity-100' : 'btn-primary'}`}>
              {tersimpan ? <><Check size={18} /> Tersimpan</>
                : saving ? <><SpinnerRing size="sm" className="text-white" /> Menyimpan…</>
                : <><Save size={18} /> {isEdit ? 'Simpan koreksi' : santriTetap ? 'Simpan setoran' : 'Simpan & santri berikutnya'}</>}
            </button>
            {isEdit && bolehBatal && (
              <button type="button" disabled={saving} onClick={batalkan} className="btn btn-ghost w-full justify-center text-red-600">Batalkan setoran</button>
            )}
          </div>
        </>
      )}

    </div>
  );
};

export default FormSetoranRingkas;

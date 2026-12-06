import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Minus, Plus, X } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { EmptyState, LoadingState } from '../ui/SaaSPrimitives';
import type { Santri } from '../../types';
import { bolehSetor, findStatus, type SetoranRow } from '../../lib/v2Adapter';
import { hariIni, halaqahSaya, rosterPadaTanggal } from '../../lib/sesiHalaqah';
import {
  bacaHalaqahMusammi,
  simpanHalaqahMusammi,
  identitasHalaqah,
  labelHariRelatif,
  hitungSesiHariIni,
} from '../../lib/musammiWorkspace';
import { calculateHalamanSetoran, SURAHS_DATA } from '../../lib/quranPageMap';
import { hitungPredikat } from '../../lib/kelancaran';
import {
  titikAwalBerikutnya,
  saranAkhir,
  arahSantri,
  sisiSetoran,
  halamanSetoran,
  type ArahHafalan,
} from '../../lib/arahHafalan';
import RentangZiyadah, { type Rentang } from '../setoran/RentangZiyadah';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { kirimAntrianSekarang } from '../../lib/antrianPesan';

const formatRentangSetoran = (r: SetoranRow) =>
  r.surat_mulai === r.surat_selesai
    ? `${r.surat_mulai} ${r.ayat_mulai}–${r.ayat_selesai}`
    : `${r.surat_mulai} ${r.ayat_mulai} – ${r.surat_selesai} ${r.ayat_selesai}`;

const parseRentangAyat = (teks: string, maxMulai: number, maxSelesai: number): { a1: number; a2: number } => {
  const nums = teks.match(/\d+/g);
  if (!nums || nums.length === 0) return { a1: 1, a2: 1 };
  const n1 = Math.min(maxMulai, Math.max(1, Number(nums[0]) || 1));
  const n2 =
    nums.length > 1
      ? Math.min(maxSelesai, Math.max(1, Number(nums[1]) || n1))
      : n1;
  return { a1: n1, a2: n2 };
};

interface StepperRingkasProps {
  label: string;
  value: number;
  min?: number;
  step?: number;
  onChange: (n: number) => void;
}

const StepperRingkas: React.FC<StepperRingkasProps> = ({
  label,
  value,
  min = 0,
  step = 1,
  onChange,
}) => (
  <div>
    <div className="text-xs text-slate-600 mb-1">{label}</div>
    <div className="flex items-center justify-between h-10 rounded-lg border border-slate-300 bg-white overflow-hidden">
      <button
        type="button"
        aria-label={`Kurangi ${label}`}
        onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}
        className="w-9 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 active:bg-slate-100"
      >
        <Minus size={14} />
      </button>
      <span className="text-sm font-semibold text-slate-900 tabular-nums px-1">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Tambah ${label}`}
        onClick={() => onChange(Math.round((value + step) * 10) / 10)}
        className="w-9 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 active:bg-slate-100"
      >
        <Plus size={14} />
      </button>
    </div>
  </div>
);

interface MusammiSetoranProps {
  onBukaRiwayatLengkap?: () => void;
}

const MusammiSetoran: React.FC<MusammiSetoranProps> = ({ onBukaRiwayatLengkap }) => {
  const [params, setParams] = useSearchParams();
  const {
    halaqah,
    musammi,
    attendance,
    attendanceStatuses,
    setoranHarian,
    sessionSlots,
    recitationKinds,
    fluencyRules,
    allSantri,
    userProfile,
    loading,
    simpanSetoran,
    pastikanTanggal,
  } = useSupabaseData();

  const today = hariIni();
  const [date, setDate] = useState(params.get('date') || today);
  useEffect(() => {
    pastikanTanggal(date);
  }, [date, pastikanTanggal]);

  const myMusammiIds = useMemo(
    () =>
      musammi
        .filter((m) => userProfile?.id && m.user_id === userProfile.id)
        .map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );

  const badalHalaqahIds = useMemo(
    () =>
      attendance
        .filter((a) => a.date === date && a.isBadal && myMusammiIds.includes(Number(a.badalMusammiId)))
        .map((a) => Number(a.halaqahId)),
    [attendance, date, myMusammiIds]
  );

  const mine = useMemo(
    () => halaqahSaya(halaqah, { role: 'musammi', userId: userProfile?.id, myMusammiIds, badalHalaqahIds }),
    [halaqah, userProfile?.id, myMusammiIds, badalHalaqahIds]
  );

  const paramHalaqahId = Number(params.get('halaqahId')) || null;
  const [halaqahId, setHalaqahId] = useState<number | null>(
    () => paramHalaqahId || bacaHalaqahMusammi()
  );

  const activeHalaqah = useMemo(
    () => mine.find((h) => Number(h.id) === Number(halaqahId)) || mine[0] || null,
    [mine, halaqahId]
  );

  useEffect(() => {
    if (activeHalaqah) {
      simpanHalaqahMusammi(Number(activeHalaqah.id));
    }
  }, [activeHalaqah]);

  const roster = useMemo(
    () => (activeHalaqah ? rosterPadaTanggal(activeHalaqah, date, allSantri) : []),
    [activeHalaqah, date, allSantri]
  );

  const { sesiBerjalan } = useMemo(
    () =>
      hitungSesiHariIni({
        halaqah: activeHalaqah,
        rosterIds: roster.map((s) => Number(s.id)),
        date,
        sessionSlots,
        recitationKinds,
        attendance,
        attendanceStatuses,
        setoranHarian,
      }),
    [activeHalaqah, roster, date, sessionSlots, recitationKinds, attendance, attendanceStatuses, setoranHarian]
  );

  const slotOptions = useMemo(() => {
    const w = (activeHalaqah?.waktu || []).map(String).filter(Boolean);
    return w.length ? w : sessionSlots.filter((s) => s.is_active).map((s) => s.code);
  }, [activeHalaqah, sessionSlots]);

  const [slot, setSlot] = useState<string>(params.get('slot') || '');
  useEffect(() => {
    if (!slot || !slotOptions.includes(slot)) {
      const def = sesiBerjalan?.info.code;
      setSlot(def && slotOptions.includes(def) ? def : slotOptions[0] || '');
    }
  }, [slotOptions, slot, sesiBerjalan?.info.code]);

  useEffect(() => {
    const p = new URLSearchParams(params);
    if (activeHalaqah) p.set('halaqahId', String(activeHalaqah.id));
    p.set('date', date);
    if (slot) p.set('slot', slot);
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHalaqah?.id, date, slot]);

  // Buka otomatis lembar catat bila ada query ?santriId=...
  const [santriAktifSheet, setSantriAktifSheet] = useState<Santri | null>(null);
  useEffect(() => {
    const qSantriId = Number(params.get('santriId'));
    if (qSantriId && roster.length > 0) {
      const found = roster.find((s) => Number(s.id) === qSantriId);
      if (found) setSantriAktifSheet(found);
    }
  }, [params, roster]);

  const sesiSetoran = useMemo(
    () =>
      setoranHarian
        .filter(
          (r) =>
            Number(r.halaqah_id) === Number(activeHalaqah?.id) &&
            r.tanggal === date &&
            r.waktu === slot
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [setoranHarian, activeHalaqah?.id, date, slot]
  );

  const sesiAbsen = useMemo(
    () =>
      attendance.filter(
        (a) =>
          Number(a.halaqahId) === Number(activeHalaqah?.id) &&
          a.date === date &&
          a.waktu === slot &&
          a.peran === 'Santri'
      ),
    [attendance, activeHalaqah?.id, date, slot]
  );

  const statusOf = (santriId: number) =>
    sesiAbsen.find((a) => Number(a.personId) === santriId)?.status as string | undefined;

  const sudahSetorCount = useMemo(
    () => new Set(sesiSetoran.map((r) => Number(r.santri_id))).size,
    [sesiSetoran]
  );

  // =========================================================================
  // STATE LEMBAR CATAT SETORAN DARI BAWAH
  // =========================================================================
  const activeKinds = useMemo(
    () => recitationKinds.filter((k) => k.is_active),
    [recitationKinds]
  );
  const defaultKind = useMemo(
    () =>
      sessionSlots.find((s) => s.code === slot)?.default_kind_code ||
      activeKinds[0]?.code ||
      'ziyadah',
    [sessionSlots, slot, activeKinds]
  );

  const [kind, setKind] = useState<string>(defaultKind);
  useEffect(() => {
    setKind(defaultKind);
  }, [defaultKind]);

  const [s1, setS1] = useState<number>(78);
  const [a1, setA1] = useState<number>(1);
  const [s2, setS2] = useState<number>(78);
  const [a2, setA2] = useState<number>(15);
  const [teksAyat, setTeksAyat] = useState<string>('1 – 15');
  const [lintasSurat, setLintasSurat] = useState<boolean>(false);
  const [halamanManual, setHalamanManual] = useState<number | null>(null);
  const [kabir, setKabir] = useState<number>(0);
  const [shoghir, setShoghir] = useState<number>(0);
  const [sisi, setSisi] = useState<ArahHafalan>('maju');
  const [saving, setSaving] = useState<boolean>(false);
  const idemKey = useRef<string | null>(null);

  const maxA = (surahNo: number) => SURAHS_DATA[surahNo - 1]?.totalAyah || 1;
  const arahData = arahSantri(santriAktifSheet?.arah_hafalan);
  const arah: ArahHafalan = arahData === 'dua_arah' ? sisi : arahData;
  const kindRef =
    activeKinds.find((k) => k.code === kind) ||
    recitationKinds.find((k) => k.code === kind);
  // Ziyadah: rentang sederhana (titik awal otomatis dari posisi hafalan, lihat RentangZiyadah)
  const sederhana = Boolean(kindRef?.adds_memorization);
  const [rentangSiap, setRentangSiap] = useState(false);
  const suratTerakhir = useMemo(() => {
    if (!santriAktifSheet) return null;
    const id = Number(santriAktifSheet.id);
    return setoranHarian
      .filter((r) => Number(r.santri_id) === id && r.adds_memorization)
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))[0]?.surah_end_no ?? null;
  }, [santriAktifSheet, setoranHarian]);
  const ubahRentang = (r: Rentang | null) => {
    setRentangSiap(Boolean(r));
    if (r) {
      setS1(r.s1); setA1(r.a1); setS2(r.s2); setA2(r.a2);
      setLintasSurat(r.s1 !== r.s2);
      setHalamanManual(null);
    }
  };

  // Riwayat terakhir santri yang sedang dibuka di bottom sheet
  const infoTerakhirSantri = useMemo(() => {
    if (!santriAktifSheet) return null;
    const id = Number(santriAktifSheet.id);
    const semua = setoranHarian
      .filter((r) => Number(r.santri_id) === id)
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));
    const last = semua[0];
    if (!last) return 'Belum ada riwayat setoran';
    const rentang = formatRentangSetoran(last);
    const rel = labelHariRelatif(last.tanggal, today);
    return rel ? `${rentang} · ${rel}` : rentang;
  }, [santriAktifSheet, setoranHarian, today]);

  // Isi otomatis surat & ayat saat membuka santri atau mengganti jenis setoran
  useEffect(() => {
    idemKey.current = null;
    if (!santriAktifSheet) return;
    if (sederhana) {
      setHalamanManual(null);
      setKabir(0);
      setShoghir(0);
      return;
    }
    const id = Number(santriAktifSheet.id);
    const semua = setoranHarian
      .filter(
        (r) =>
          Number(r.santri_id) === id &&
          (kindRef?.adds_memorization
            ? recitationKinds.find((k) => k.code === r.kind)?.adds_memorization
            : r.kind === kind)
      )
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));

    let arahPakai = arah;
    if (arahData === 'dua_arah' && semua[0]?.surah_start_no) {
      arahPakai = sisiSetoran(semua[0].surah_start_no, semua[0].surah_end_no, null, null);
    }
    const riwayat =
      arahData === 'dua_arah'
        ? semua.filter(
            (r) =>
              r.surah_start_no &&
              sisiSetoran(r.surah_start_no, r.surah_end_no, null, null) === arahPakai
          )
        : semua;
    const last = riwayat[0];

    let nextS1 = 78;
    let nextA1 = 1;
    let nextS2 = 78;
    let nextA2 = 15;

    if (last?.is_repeat && last.surah_start_no && last.surah_end_no) {
      nextS1 = last.surah_start_no;
      nextA1 = Number(last.ayat_mulai) || 1;
      nextS2 = last.surah_end_no;
      nextA2 = Number(last.ayat_selesai) || 1;
    } else {
      const awal = titikAwalBerikutnya(
        last
          ? {
              surah_start_no: last.surah_start_no,
              ayah_start: Number(last.ayat_mulai) || 1,
              surah_end_no: last.surah_end_no,
              ayah_end: Number(last.ayat_selesai) || 1,
            }
          : null,
        arahPakai
      );
      const akhir = saranAkhir(awal, 10);
      nextS1 = awal.surah;
      nextA1 = awal.ayah;
      nextS2 = akhir.surah;
      nextA2 = akhir.ayah;
    }

    setS1(nextS1);
    setA1(nextA1);
    setS2(nextS2);
    setA2(nextA2);
    setLintasSurat(nextS1 !== nextS2);
    setTeksAyat(`${nextA1} – ${nextA2}`);
    setHalamanManual(null);
    setKabir(0);
    setShoghir(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [santriAktifSheet?.id, kind]);

  const halamanOtomatis = useMemo(
    () =>
      sederhana
        ? halamanSetoran(s1, a1, s2, a2) || 1
        : calculateHalamanSetoran(s1, a1, lintasSurat ? s2 : s1, a2)?.halaman ?? 1,
    [s1, a1, s2, a2, lintasSurat, sederhana]
  );
  const halaman = halamanManual ?? halamanOtomatis;
  const pred = useMemo(
    () => hitungPredikat(fluencyRules, kabir, shoghir, halaman),
    [fluencyRules, kabir, shoghir, halaman]
  );

  const ubahTeksAyat = (val: string) => {
    setTeksAyat(val);
    const { a1: newA1, a2: newA2 } = parseRentangAyat(
      val,
      maxA(s1),
      maxA(lintasSurat ? s2 : s1)
    );
    setA1(newA1);
    setA2(newA2);
    setHalamanManual(null);
  };

  const tutupSheet = () => {
    setSantriAktifSheet(null);
    if (params.has('santriId')) {
      const next = new URLSearchParams(params);
      next.delete('santriId');
      setParams(next, { replace: true });
    }
  };

  const simpanDariSheet = async () => {
    if (!activeHalaqah || !santriAktifSheet || !slot) return;
    if (sederhana && !rentangSiap) return;
    const surahAkhir = sederhana || lintasSurat ? s2 : s1;
    const { a1: finalA1, a2: finalA2 } = sederhana
      ? { a1, a2 }
      : parseRentangAyat(teksAyat, maxA(s1), maxA(surahAkhir));

    setSaving(true);
    try {
      const santriId = Number(santriAktifSheet.id);
      const result = await simpanSetoran({
        p_santri_id: santriId,
        p_halaqah_id: activeHalaqah.id,
        p_recitation_date: date,
        p_session_slot: slot,
        p_kind: kind,
        p_surah_start_no: s1,
        p_ayah_start: finalA1,
        p_surah_end_no: surahAkhir,
        p_ayah_end: finalA2,
        p_calculated_pages: halaman,
        p_minor_mistakes: shoghir,
        p_major_mistakes: kabir,
        p_predicate: null,
        p_notes: null,
        p_status: null,
        p_idempotency_key: (idemKey.current ||= `setoran_${santriId}_${date}_${slot}_${Date.now()}`),
        p_existing_entry_id: null,
        p_session_id: null,
        p_reason: null,
      });
      NotificationStore.addNotification(
        `${santriAktifSheet.nama}: ${result?.predicate || pred.predicate}${
          result?.is_repeat ? ' — diulang' : ''
        } · ${result?.calculated_pages ?? halaman} hal.`,
        'success'
      );
      idemKey.current = null;
      kirimAntrianSekarang();
      tutupSheet();
    } catch (e) {
      tampilkanError(e, 'Gagal menyimpan setoran');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Memuat setoran…" />;

  if (mine.length === 0 || !activeHalaqah) {
    return (
      <div className="space-y-4">
        <h1 className="judul-halaman">Setoran</h1>
        <EmptyState
          title="Belum ada halaqah"
          description="Anda belum ditugaskan di halaqah aktif pada tahun ajaran ini."
        />
      </div>
    );
  }

  const infoHalaqah = identitasHalaqah(activeHalaqah);
  const slotName = sessionSlots.find((s) => s.code === slot)?.name || slot || 'Sesi';

  // Ambil maksimal 3 tab jenis setoran utama untuk tampilan tab ringkas, sisanya tetap bisa dipilih bila lebih dari 3
  const tabKinds = activeKinds.slice(0, 3);
  const extraKinds = activeKinds.slice(3);

  return (
    <div className="space-y-4">
      {/* =====================================================================
          1. KEPALA & PEMILIH KONTEKS
         ===================================================================== */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-xl font-semibold text-slate-900">
            Setoran · {slotName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {infoHalaqah.kode} ·{' '}
            <span className="tabular-nums">{sudahSetorCount}</span> dari{' '}
            <span className="tabular-nums">{roster.length}</span> santri sudah setor
          </p>
        </div>

        {onBukaRiwayatLengkap && (
          <button
            type="button"
            onClick={onBukaRiwayatLengkap}
            className="btn btn-secondary btn-sm"
          >
            Riwayat & Rekap
          </button>
        )}
      </div>

      {/* Baris Pemilih Halaqah / Tanggal / Waktu */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {mine.length > 1 ? (
          <label className="kontrol-label col-span-2 sm:col-span-1">
            <span>Halaqah</span>
            <select
              value={activeHalaqah.id}
              onChange={(e) => setHalaqahId(Number(e.target.value))}
              className="kontrol-dalam font-medium"
            >
              {mine.map((h) => {
                const idh = identitasHalaqah(h);
                return (
                  <option key={h.id} value={h.id}>
                    {idh.labelLengkap}
                  </option>
                );
              })}
            </select>
          </label>
        ) : (
          <div className="hidden sm:flex kontrol-label bg-slate-50">
            <span>Halaqah</span>
            <span className="text-sm font-medium text-slate-800 truncate pr-3">
              {infoHalaqah.labelLengkap}
            </span>
          </div>
        )}

        <label className="kontrol-label">
          <span>Tanggal</span>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value || today)}
            className="kontrol-dalam font-medium"
          />
        </label>

        <label className="kontrol-label">
          <span>Waktu</span>
          <select
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
            className="kontrol-dalam font-medium"
          >
            {slotOptions.map((w) => (
              <option key={w} value={w}>
                {sessionSlots.find((s) => s.code === w)?.name || w}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* =====================================================================
          2. DAFTAR SANTRI SESI INI
         ===================================================================== */}
      <div className="card divide-y divide-slate-100 overflow-hidden">
        {roster.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">
            Belum ada santri aktif di halaqah ini.
          </div>
        ) : (
          roster.map((s) => {
            const id = Number(s.id);
            const setoranSantri = sesiSetoran.filter((r) => Number(r.santri_id) === id);
            const st = statusOf(id);
            const boleh = bolehSetor(st, attendanceStatuses);
            const namaStatus = st ? findStatus(attendanceStatuses, st)?.name || st : '';
            const entriUtama = setoranSantri[0];

            return (
              <div
                key={s.id}
                onClick={() => {
                  if (boleh) setSantriAktifSheet(s);
                }}
                className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                  boleh ? 'cursor-pointer hover:bg-slate-50' : 'opacity-75'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {s.nama}
                  </div>
                  {entriUtama ? (
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {formatRentangSetoran(entriUtama)} · {entriUtama.jumlah_halaman} hal
                      {setoranSantri.length > 1 ? ` (+${setoranSantri.length - 1} lainnya)` : ''}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {boleh ? 'Belum setor' : namaStatus || 'Tidak hadir'}
                    </div>
                  )}
                </div>

                {entriUtama ? (
                  <span
                    className={`badge ${
                      entriUtama.is_repeat ? 'badge-merah' : 'badge-hijau'
                    }`}
                  >
                    {entriUtama.nilai || 'Selesai'}
                  </span>
                ) : boleh ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSantriAktifSheet(s);
                    }}
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    + Catat
                  </button>
                ) : (
                  <span className="badge badge-netral">{namaStatus || 'Izin'}</span>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* =====================================================================
          3. LEMBAR CATAT SETORAN DARI BAWAH (BOTTOM SHEET DI HP / DIALOG DI DESKTOP)
         ===================================================================== */}
      {santriAktifSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
          onClick={tutupSheet}
        >
          <div
            className="w-full max-w-md rounded-t-xl sm:rounded-xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Pegangan Geser di HP */}
            <div className="sm:hidden w-10 h-1 bg-slate-300 rounded-full mx-auto -mt-1 mb-1" />

            {/* Kepala Lembar Catat */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 truncate">
                  {santriAktifSheet.nama}
                </h2>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  Terakhir: {infoTerakhirSantri}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(() => {
                  const st = statusOf(Number(santriAktifSheet.id));
                  const stRef = st ? findStatus(attendanceStatuses, st) : undefined;
                  return (
                    <span
                      className={`badge ${
                        stRef?.counts_as_present || !st ? 'badge-hijau' : 'badge-kuning'
                      }`}
                    >
                      {stRef?.name || st || 'Hadir'}
                    </span>
                  );
                })()}
                <button
                  type="button"
                  onClick={tutupSheet}
                  className="hidden sm:inline-flex btn-icon h-7 w-7"
                  aria-label="Tutup"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Tab Jenis Setoran (Ziyadah / Murojaah / Sabqi) */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {tabKinds.map((k) => {
                  const aktif = kind === k.code;
                  return (
                    <button
                      key={k.code}
                      type="button"
                      onClick={() => setKind(k.code)}
                      className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                        aktif
                          ? 'bg-white text-slate-900 ring-1 ring-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {k.name}
                    </button>
                  );
                })}
              </div>

              {extraKinds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {extraKinds.map((k) => (
                    <button
                      key={k.code}
                      type="button"
                      onClick={() => setKind(k.code)}
                      className={`btn btn-sm ${
                        kind === k.code ? 'btn-primary' : 'btn-secondary'
                      }`}
                    >
                      {k.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pemilih Surat & Ayat */}
            {sederhana ? (
              <RentangZiyadah
                key={santriAktifSheet.id}
                santriId={Number(santriAktifSheet.id)}
                suratTerakhir={suratTerakhir}
                onChange={ubahRentang}
              />
            ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-7">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-slate-600">Surat</label>
                    <button
                      type="button"
                      onClick={() => {
                        setLintasSurat((v) => {
                          const next = !v;
                          if (!next) setS2(s1);
                          return next;
                        });
                      }}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      {lintasSurat ? 'Satu surat' : 'Lintas surat'}
                    </button>
                  </div>
                  <select
                    value={s1}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setS1(v);
                      if (!lintasSurat) setS2(v);
                      const endA = Math.min(maxA(v), 15);
                      setA1(1);
                      setA2(endA);
                      setTeksAyat(`1 – ${endA}`);
                      setHalamanManual(null);
                    }}
                    className="field"
                    aria-label="Surat"
                  >
                    {SURAHS_DATA.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id}. {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-5">
                  <label className="block text-xs text-slate-600 mb-1">Ayat</label>
                  <input
                    type="text"
                    value={teksAyat}
                    onChange={(e) => ubahTeksAyat(e.target.value)}
                    placeholder="18 – 30"
                    className="field text-center font-medium tabular-nums"
                    aria-label="Rentang ayat"
                  />
                </div>
              </div>

              {lintasSurat && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Sampai surat</label>
                  <select
                    value={s2}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setS2(v);
                      setHalamanManual(null);
                    }}
                    className="field"
                    aria-label="Surat selesai"
                  >
                    {SURAHS_DATA.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id}. {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {arahData === 'dua_arah' && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-500">Sisi hafalan (dua arah):</span>
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
                    {(
                      [
                        ['maju', 'Depan'],
                        ['mundur', 'Belakang'],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setSisi(v)}
                        className={`px-2.5 py-1 text-xs font-medium ${
                          sisi === v
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            )}

            {/* Pengatur Halaman, Kabir, Shoghir */}
            <div className="grid grid-cols-3 gap-2.5">
              <StepperRingkas
                label="Halaman"
                value={halaman}
                min={0}
                step={0.5}
                onChange={(n) => setHalamanManual(n)}
              />
              <StepperRingkas
                label="Kabir"
                value={kabir}
                min={0}
                step={1}
                onChange={setKabir}
              />
              <StepperRingkas
                label="Shoghir"
                value={shoghir}
                min={0}
                step={1}
                onChange={setShoghir}
              />
            </div>

            {/* Pita Predikat Otomatis */}
            <div
              className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between text-sm ${
                pred.isRepeat
                  ? 'bg-red-50 text-red-700'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              <span>Predikat otomatis</span>
              <span className="font-semibold">
                {pred.predicate}
                {pred.isRepeat ? ' (Ulang)' : ''}
              </span>
            </div>

            {/* Tombol Simpan Setoran */}
            <button
              type="button"
              disabled={saving || (sederhana && !rentangSiap)}
              onClick={simpanDariSheet}
              className="btn btn-primary btn-lg w-full justify-center"
            >
              {saving ? 'Menyimpan…' : 'Simpan setoran'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MusammiSetoran;

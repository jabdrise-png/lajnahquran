import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { EmptyState, LoadingState } from '../ui/SaaSPrimitives';
import type { Santri } from '../../types';
import { bolehSetor, findStatus, type SetoranRow } from '../../lib/v2Adapter';
import { hariIni, halaqahSaya, rosterPadaTanggal } from '../../lib/sesiHalaqah';
import {
  bacaHalaqahMusammi,
  simpanHalaqahMusammi,
  identitasHalaqah,
  hitungSesiHariIni,
} from '../../lib/musammiWorkspace';
import Modal from '../Modal';
import FormSetoranRingkas from '../setoran/FormSetoranRingkas';

const formatRentangSetoran = (r: SetoranRow) =>
  r.surat_mulai === r.surat_selesai
    ? `${r.surat_mulai} ${r.ayat_mulai}–${r.ayat_selesai}`
    : `${r.surat_mulai} ${r.ayat_mulai} – ${r.surat_selesai} ${r.ayat_selesai}`;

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
  // Lembar Setoran yang sama untuk koreksi: setoran yang sudah tercatat dibuka dalam mode koreksi
  const [koreksiSheet, setKoreksiSheet] = useState<SetoranRow | null>(null);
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

  const tutupSheet = () => {
    setSantriAktifSheet(null);
    setKoreksiSheet(null);
    if (params.has('santriId')) {
      const next = new URLSearchParams(params);
      next.delete('santriId');
      setParams(next, { replace: true });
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
                  if (entriUtama) { setKoreksiSheet(entriUtama); setSantriAktifSheet(s); }
                  else if (boleh) setSantriAktifSheet(s);
                }}
                className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                  boleh || entriUtama ? 'cursor-pointer hover:bg-slate-50' : 'opacity-75'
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
      <Modal isOpen={Boolean(santriAktifSheet)} onClose={tutupSheet} maxWidth="md"
        title={santriAktifSheet ? `${koreksiSheet ? 'Koreksi setoran' : 'Catat setoran'} · ${santriAktifSheet.nama}` : ''}>
        {santriAktifSheet && (
          <FormSetoranRingkas
            key={`${santriAktifSheet.id}-${koreksiSheet?.id || 'baru'}-${date}-${slot}`}
            halaqahOptions={mine}
            initialHalaqahId={activeHalaqah.id}
            date={date}
            slot={slot}
            lockContext
            santriTetap={Number(santriAktifSheet.id)}
            editEntry={koreksiSheet}
            onDone={tutupSheet}
          />
        )}
      </Modal>
    </div>
  );
};

export default MusammiSetoran;

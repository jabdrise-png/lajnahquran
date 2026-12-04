import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Bell, Clock } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { EmptyState, LoadingState } from '../ui/SaaSPrimitives';
import { halaqahSaya, hariIni, rosterPadaTanggal } from '../../lib/sesiHalaqah';
import { findStatus } from '../../lib/v2Adapter';
import {
  bacaHalaqahMusammi,
  simpanHalaqahMusammi,
  identitasHalaqah,
  sapaanMusammi,
  formatTanggalMasehi,
  formatTanggalHijriah,
  labelHariRelatif,
  hitungSesiHariIni,
} from '../../lib/musammiWorkspace';

const shiftHari = (d: string, n: number) =>
  new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

const MusammiBeranda: React.FC = () => {
  const navigate = useNavigate();
  const {
    halaqah,
    musammi,
    attendance,
    attendanceStatuses,
    setoranHarian,
    sessionSlots,
    recitationKinds,
    allSantri,
    userProfile,
    evaluationPeriods,
    periodForms,
    examAttempts,
    periodeUjianBulanan,
    selectedAcademicYear,
    loading,
  } = useSupabaseData();

  const today = hariIni();
  const tujuhHariLalu = useMemo(() => shiftHari(today, -6), [today]);

  const myMusammiIds = useMemo(
    () =>
      musammi
        .filter((m) => userProfile?.id && m.user_id === userProfile.id)
        .map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );

  const badalIds = useMemo(
    () =>
      attendance
        .filter((a) => a.date === today && a.isBadal && myMusammiIds.includes(Number(a.badalMusammiId)))
        .map((a) => Number(a.halaqahId)),
    [attendance, today, myMusammiIds]
  );

  const mine = useMemo(
    () => halaqahSaya(halaqah, { role: 'musammi', userId: userProfile?.id, myMusammiIds, badalHalaqahIds: badalIds }),
    [halaqah, userProfile?.id, myMusammiIds, badalIds]
  );

  const [selectedId, setSelectedId] = useState<number | null>(() => bacaHalaqahMusammi());

  const activeHalaqah = useMemo(
    () => mine.find((h) => Number(h.id) === Number(selectedId)) || mine[0] || null,
    [mine, selectedId]
  );

  useEffect(() => {
    if (activeHalaqah) {
      simpanHalaqahMusammi(Number(activeHalaqah.id));
    }
  }, [activeHalaqah]);

  const infoHalaqah = useMemo(() => identitasHalaqah(activeHalaqah), [activeHalaqah]);
  const roster = useMemo(
    () => (activeHalaqah ? rosterPadaTanggal(activeHalaqah, today, allSantri) : []),
    [activeHalaqah, today, allSantri]
  );
  const rosterIds = useMemo(() => roster.map((s) => Number(s.id)), [roster]);

  const { daftarSesi, sesiBerjalan } = useMemo(
    () =>
      hitungSesiHariIni({
        halaqah: activeHalaqah,
        rosterIds,
        date: today,
        sessionSlots,
        recitationKinds,
        attendance,
        attendanceStatuses,
        setoranHarian,
      }),
    [activeHalaqah, rosterIds, today, sessionSlots, recitationKinds, attendance, attendanceStatuses, setoranHarian]
  );

  const [slotFokus, setSlotFokus] = useState<string>('');
  useEffect(() => {
    if (sesiBerjalan) setSlotFokus(sesiBerjalan.info.code);
  }, [sesiBerjalan]);

  const sesiAktif = useMemo(
    () => daftarSesi.find((s) => s.info.code === slotFokus) || sesiBerjalan,
    [daftarSesi, slotFokus, sesiBerjalan]
  );

  // Indeks O(1) per santri untuk setoran & kehadiran pada jendela operasional 14 hari
  const { petaSetoranSantri, petaAbsensiSantri, kodeStatusHadir } = useMemo(() => {
    const petaSet = new Map<number, typeof setoranHarian>();
    for (const r of setoranHarian) {
      const sid = Number(r.santri_id);
      const list = petaSet.get(sid);
      if (list) list.push(r);
      else petaSet.set(sid, [r]);
    }
    for (const list of petaSet.values()) {
      list.sort((a, b) => (b.tanggal + (b.created_at || '')).localeCompare(a.tanggal + (a.created_at || '')));
    }

    const petaAtt = new Map<number, typeof attendance>();
    for (const a of attendance) {
      if (a.peran !== 'Santri') continue;
      const sid = Number(a.personId);
      const list = petaAtt.get(sid);
      if (list) list.push(a);
      else petaAtt.set(sid, [a]);
    }

    const setHadir = new Set<string>();
    for (const st of attendanceStatuses) {
      if (st.counts_as_present) {
        if (st.code) setHadir.add(st.code.toLowerCase());
        if (st.name) setHadir.add(st.name.toLowerCase());
      }
    }

    return { petaSetoranSantri: petaSet, petaAbsensiSantri: petaAtt, kodeStatusHadir: setHadir };
  }, [setoranHarian, attendance, attendanceStatuses]);

  // Data Tabel "Santri saya" (Setoran 7 hari terakhir & kehadiran)
  const barisSantri = useMemo(() => {
    return roster.map((s) => {
      const id = Number(s.id);
      const semuaSetoran = petaSetoranSantri.get(id) || [];
      const terakhir = semuaSetoran[0];
      let teksTerakhir = 'Belum ada setoran';
      if (terakhir) {
        const rentangAyat =
          terakhir.surat_mulai === terakhir.surat_selesai
            ? `${terakhir.surat_mulai} ${terakhir.ayat_mulai}–${terakhir.ayat_selesai}`
            : `${terakhir.surat_mulai} ${terakhir.ayat_mulai} – ${terakhir.surat_selesai} ${terakhir.ayat_selesai}`;
        const rel = labelHariRelatif(terakhir.tanggal, today);
        teksTerakhir = rel ? `${rentangAyat} · ${rel}` : rentangAyat;
      }

      const hal7Hari =
        Math.round(
          semuaSetoran
            .filter((r) => r.tanggal >= tujuhHariLalu && r.tanggal <= today)
            .reduce((acc, r) => acc + (Number(r.jumlah_halaman) || 0), 0) * 10
        ) / 10;

      const attSantri = petaAbsensiSantri.get(id) || [];
      const hadirCount = attSantri.filter((a) => {
        const stLower = String(a.status || '').toLowerCase();
        return kodeStatusHadir.has(stLower) || Boolean(findStatus(attendanceStatuses, a.status as string)?.counts_as_present);
      }).length;
      const persenHadir = attSantri.length > 0 ? Math.round((hadirCount / attSantri.length) * 100) : null;

      return {
        santri: s,
        teksTerakhir,
        hal7Hari,
        persenHadir,
      };
    });
  }, [roster, petaSetoranSantri, petaAbsensiSantri, kodeStatusHadir, today, tujuhHariLalu, attendanceStatuses]);

  // Tugas 1: Form Evaluasi Periode yang belum dikirim
  const tugasEvaluasi = useMemo(() => {
    if (!activeHalaqah) return null;
    const periodeTerbuka = [...evaluationPeriods]
      .filter((p) => !selectedAcademicYear?.id || !p.academic_year_id || p.academic_year_id === selectedAcademicYear.id)
      .sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''));
    for (const p of periodeTerbuka) {
      const form = periodForms.find(
        (f) => f.period_id === p.id && Number(f.halaqah_id) === Number(activeHalaqah.id)
      );
      if (!form || form.status !== 'submitted') {
        const batas = p.end_date
          ? new Date(`${p.end_date}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
          : '';
        return {
          id: p.id,
          judul: `Form evaluasi ${p.name}`,
          keteranganHp: batas ? `Belum dikirim · batas ${batas}` : 'Belum dikirim',
          keteranganDesktop: 'Belum dikirim',
        };
      }
    }
    return null;
  }, [activeHalaqah, evaluationPeriods, selectedAcademicYear?.id, periodForms]);

  // Tugas 2: Ujian Bulanan yang belum dinilai
  const tugasUjian = useMemo(() => {
    if (!activeHalaqah || roster.length === 0) return null;
    const periodeTerakhir = periodeUjianBulanan[periodeUjianBulanan.length - 1];
    if (!periodeTerakhir) return null;
    const sudahDinilai = new Set(
      examAttempts
        .filter((e) => e.exam_type === 'bulanan' && e.monthly_period_id === periodeTerakhir.id)
        .map((e) => Number(e.santri_id))
    );
    const belumCount = roster.filter((s) => !sudahDinilai.has(Number(s.id))).length;
    if (belumCount <= 0) return null;
    return {
      judul: periodeTerakhir.label || `Ujian bulanan ke-${periodeTerakhir.ke}`,
      keterangan: `${belumCount} santri belum dinilai`,
    };
  }, [activeHalaqah, roster, periodeUjianBulanan, examAttempts]);

  if (loading) return <LoadingState label="Memuat beranda musammi'…" />;

  const sapaan = sapaanMusammi(userProfile?.full_name);
  const tglMasehiPanjang = formatTanggalMasehi(today, false);
  const tglMasehiPendek = formatTanggalMasehi(today, true);
  const tglHijriah = formatTanggalHijriah(today);

  if (mine.length === 0 || !activeHalaqah) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Assalamualaikum, {sapaan}</h1>
            <p className="text-sm text-slate-500 mt-0.5">{tglMasehiPanjang}</p>
          </div>
        </div>
        <EmptyState
          title="Belum ada halaqah aktif"
          description="Anda belum ditugaskan sebagai musammi' utama maupun pengganti (badal) pada tahun ajaran ini."
        />
      </div>
    );
  }

  const slotCode = sesiAktif?.info.code || '';
  const slotName = sesiAktif?.info.name || 'Sesi';
  const absenLengkap = sesiAktif && sesiAktif.totalSantri > 0 && sesiAktif.terisiAbsen >= sesiAktif.totalSantri;

  const bukaAbsensi = (kodeWaktu: string) => {
    navigate(`/app/attendance?halaqahId=${activeHalaqah.id}&date=${today}&slot=${encodeURIComponent(kodeWaktu)}`);
  };

  const bukaSetoran = (kodeWaktu: string, santriId?: number) => {
    const qSantri = santriId ? `&santriId=${santriId}` : '';
    navigate(`/app/recitations?halaqahId=${activeHalaqah.id}&date=${today}&slot=${encodeURIComponent(kodeWaktu)}${qSantri}`);
  };

  return (
    <div className="space-y-5">
      {/* =====================================================================
          1. KEPALA BERANDA (HP vs DESKTOP)
         ===================================================================== */}
      {/* Kepala HP */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">
                Assalamualaikum, {sapaan}
              </h1>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {tglMasehiPendek}
                {tglHijriah ? ` · ${tglHijriah}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/app/announcements')}
            className="btn-icon shrink-0"
            aria-label="Pengumuman"
          >
            <Bell size={18} />
          </button>
        </div>

        {mine.length > 1 && (
          <label className="kontrol-label">
            <span>Halaqah</span>
            <select
              value={activeHalaqah.id}
              onChange={(e) => {
                const id = Number(e.target.value);
                setSelectedId(id);
                simpanHalaqahMusammi(id);
              }}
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
        )}
      </div>

      {/* Kepala Desktop */}
      <div className="hidden md:flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900">
            Assalamualaikum, {sapaan}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {tglMasehiPanjang} · {infoHalaqah.kode} · {infoHalaqah.nama} · {roster.length} santri
          </p>
        </div>

        <label className="kontrol-label w-72 shrink-0">
          <span>Halaqah</span>
          <select
            value={activeHalaqah.id}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSelectedId(id);
              simpanHalaqahMusammi(id);
            }}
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
      </div>

      {/* =====================================================================
          2. ISI UTAMA (8 KOLOM KIRI + 4 KOLOM KANAN DI DESKTOP)
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* KOLOM KIRI: KARTU SESI BERJALAN & TABEL SANTRI SAYA */}
        <div className="lg:col-span-8 space-y-5">
          {sesiAktif && (
            <section className="rounded-xl border border-blue-200 bg-white p-4 sm:p-5">
              {/* Baris Atas Label Sesi */}
              <div className="flex items-center justify-between gap-2">
                <span className="badge badge-biru">
                  <span>Sedang berjalan · {slotName}</span>
                  <span className="hidden sm:inline ml-1">{sesiAktif.info.rentangJam}</span>
                </span>
                <span className="sm:hidden text-xs text-slate-500 tabular-nums">
                  {sesiAktif.info.rentangJam}
                </span>
                <span className="hidden sm:inline text-xs text-slate-500">
                  Jenis bawaan: {sesiAktif.info.defaultKindName}
                </span>
              </div>

              {/* Judul Halaqah (Tampil di dalam kartu pada HP) */}
              <div className="md:hidden mt-3">
                <h2 className="text-base font-semibold text-slate-900">
                  {infoHalaqah.kode} · {infoHalaqah.nama}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {[ `${roster.length} santri`, activeHalaqah.marhalah ].filter(Boolean).join(' · ')}
                </p>
              </div>

              {/* Kotak Metrik Status Sesi */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 my-4">
                <div className="rounded-xl bg-slate-50 p-3 sm:p-3.5">
                  <div className="text-xs text-slate-500">Absensi</div>
                  {sesiAktif.terisiAbsen === 0 ? (
                    <div className="text-sm sm:text-base font-semibold text-amber-700 mt-1">
                      Belum diisi
                    </div>
                  ) : (
                    <div className="text-sm sm:text-base font-semibold text-emerald-700 tabular-nums mt-1">
                      {sesiAktif.hadirAbsen} / {sesiAktif.totalSantri} hadir
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 p-3 sm:p-3.5">
                  <div className="text-xs text-slate-500">Setoran</div>
                  <div className="text-sm sm:text-xl font-semibold text-slate-900 tabular-nums mt-1">
                    {sesiAktif.sudahSetor} / {sesiAktif.totalSantri}
                  </div>
                </div>

                <div className="hidden sm:block rounded-xl bg-slate-50 p-3.5">
                  <div className="text-xs text-slate-500">Halaman hari ini</div>
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                    {sesiAktif.halamanHariIni}
                  </div>
                </div>
              </div>

              {/* Tombol Aksi Sesi */}
              <div className="sm:hidden">
                <button
                  type="button"
                  onClick={() => (absenLengkap ? bukaSetoran(slotCode) : bukaAbsensi(slotCode))}
                  className="btn btn-primary btn-lg w-full justify-center"
                >
                  Mulai sesi {slotName}
                </button>
              </div>

              <div className="hidden sm:flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => bukaSetoran(slotCode)}
                  className="btn btn-secondary"
                >
                  Catat setoran
                </button>
                <button
                  type="button"
                  onClick={() => bukaAbsensi(slotCode)}
                  className="btn btn-primary"
                >
                  Isi absensi {slotName}
                </button>
              </div>
            </section>
          )}

          {/* Tabel "Santri saya" (Khusus Desktop) */}
          <section className="hidden md:block wadah-tabel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="judul-bagian">Santri saya</h2>
              <span className="text-xs text-slate-500">Setoran 7 hari terakhir</span>
            </div>

            {barisSantri.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">
                Belum ada santri aktif di halaqah ini.
              </div>
            ) : (
              <div>
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="pl-5">Santri</th>
                      <th>Setoran terakhir</th>
                      <th className="text-right">Halaman 7 hari</th>
                      <th className="text-right pr-5">Kehadiran</th>
                    </tr>
                  </thead>
                  <tbody>
                    {barisSantri.map((b) => (
                      <tr
                        key={b.santri.id}
                        onClick={() => bukaSetoran(slotCode, Number(b.santri.id))}
                        className="cursor-pointer"
                      >
                        <td className="pl-5 font-medium text-slate-900">{b.santri.nama}</td>
                        <td className="text-slate-600">{b.teksTerakhir}</td>
                        <td className="text-right font-medium text-slate-900 tabular-nums">
                          {b.hal7Hari}
                        </td>
                        <td className="text-right pr-5 font-medium text-slate-900 tabular-nums">
                          {b.persenHadir === null ? '—' : `${b.persenHadir}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* KOLOM KANAN: JADWAL HARI INI & TUGAS */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-5">
          {/* Jadwal Hari Ini */}
          <section className="space-y-2 sm:space-y-0">
            {/* Header di luar kartu pada HP sesuai gambar 1 */}
            <div className="sm:hidden flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold text-slate-900">Jadwal hari ini</h2>
              <span className="text-xs text-slate-500 tabular-nums">{daftarSesi.length} sesi</span>
            </div>

            <div className="card overflow-hidden">
              <div className="hidden sm:flex items-center justify-between px-4 py-3.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">Jadwal hari ini</h2>
                <span className="text-xs text-slate-500 tabular-nums">{daftarSesi.length} sesi</span>
              </div>

              <div className="divide-y divide-slate-100">
                {daftarSesi.map((s) => {
                  const isFocused = sesiAktif?.info.code === s.info.code;
                  const badgeTone =
                    s.statusJadwal === 'Selesai'
                      ? 'badge-hijau'
                      : s.statusJadwal === 'Belum'
                      ? 'badge-kuning'
                      : 'badge-netral';
                  return (
                    <button
                      key={s.info.code}
                      type="button"
                      onClick={() => {
                        setSlotFokus(s.info.code);
                      }}
                      onDoubleClick={() => bukaAbsensi(s.info.code)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors hover:bg-slate-50 ${
                        isFocused ? 'bg-blue-50/30' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Clock
                          size={16}
                          className={
                            s.statusJadwal === 'Belum'
                              ? 'text-blue-600 shrink-0'
                              : 'text-slate-400 shrink-0'
                          }
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {s.info.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {s.info.jamMulai} · {s.info.defaultKindName}
                          </div>
                        </div>
                      </div>
                      <span className={`badge ${badgeTone}`}>{s.statusJadwal}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Pengingat Evaluasi di HP (1 Kartu Ringkas sesuai gambar 1) */}
          {tugasEvaluasi && (
            <div className="sm:hidden card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 truncate">
                  {tugasEvaluasi.judul}
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {tugasEvaluasi.keteranganHp}
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/app/evaluations')}
                className="btn btn-secondary btn-sm shrink-0"
              >
                Isi
              </button>
            </div>
          )}

          {/* Kartu Tugas di Desktop */}
          <section className="hidden sm:block card overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Tugas</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {tugasEvaluasi && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {tugasEvaluasi.judul}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {tugasEvaluasi.keteranganDesktop}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/app/evaluations')}
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    Isi
                  </button>
                </div>
              )}

              {tugasUjian && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {tugasUjian.judul}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {tugasUjian.keterangan}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/app/exams-monthly')}
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    Nilai
                  </button>
                </div>
              )}

              {!tugasEvaluasi && !tugasUjian && (
                <div className="px-4 py-4 text-xs text-slate-500">
                  Semua form evaluasi dan nilai ujian periode ini sudah terisi.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default MusammiBeranda;

import React, { useMemo, useState, useEffect } from 'react';
import { useProfilSaya } from '../../lib/profilSaya';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Bell, Clock, ChevronRight, AlertTriangle } from 'lucide-react';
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
  LABEL_STATUS_JADWAL,
  sisaWaktuMenuju,
} from '../../lib/musammiWorkspace';
import TabelUrut from '../ui/TabelUrut';

const shiftHari = (d: string, n: number) =>
  new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

const selisihHari = (dari: string, ke: string) =>
  Math.round((new Date(`${ke}T00:00:00Z`).getTime() - new Date(`${dari}T00:00:00Z`).getTime()) / 86400000);

const tglPendek = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

/** Satu baris tugas (form evaluasi / nilai ujian). */
interface Tugas {
  kunci: string;
  judul: string;
  keterangan: string;
  terlambat?: boolean;
  aksi: string;
  tujuan: string;
}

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

  const musammiSaya = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id),
    [musammi, userProfile?.id]
  );
  const myMusammiIds = useMemo(() => musammiSaya.map((m) => Number(m.id)), [musammiSaya]);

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
    if (activeHalaqah) simpanHalaqahMusammi(Number(activeHalaqah.id));
  }, [activeHalaqah]);

  const infoHalaqah = useMemo(() => identitasHalaqah(activeHalaqah), [activeHalaqah]);
  const roster = useMemo(
    () => (activeHalaqah ? rosterPadaTanggal(activeHalaqah, today, allSantri) : []),
    [activeHalaqah, today, allSantri]
  );
  const rosterIds = useMemo(() => roster.map((s) => Number(s.id)), [roster]);

  // Jam berjalan diperbarui tiap menit agar status sesi & hitung mundur tetap akurat.
  const [sekarang, setSekarang] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setSekarang(new Date()), 60000);
    return () => window.clearInterval(t);
  }, []);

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
        now: sekarang,
      }),
    [activeHalaqah, rosterIds, today, sessionSlots, recitationKinds, attendance, attendanceStatuses, setoranHarian, sekarang]
  );

  // Indeks per santri untuk setoran & kehadiran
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
    // Kode/nama status yang dihitung hadir (lookup O(1) per baris absensi)
    const setHadir = new Set<string>();
    for (const st of attendanceStatuses) {
      if (!st.counts_as_present) continue;
      if (st.code) setHadir.add(st.code.toLowerCase());
      if (st.name) setHadir.add(st.name.toLowerCase());
    }
    return { petaSetoranSantri: petaSet, petaAbsensiSantri: petaAtt, kodeStatusHadir: setHadir };
  }, [setoranHarian, attendance, attendanceStatuses]);

  // "Santri saya": setoran & kehadiran dalam 7 hari terakhir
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
      const att7 = (petaAbsensiSantri.get(id) || []).filter((a) => a.date >= tujuhHariLalu && a.date <= today);
      const hadirCount = att7.filter(
        (a) => kodeStatusHadir.has(String(a.status || '').toLowerCase()) || Boolean(findStatus(attendanceStatuses, a.status as string)?.counts_as_present)
      ).length;
      const persenHadir = att7.length > 0 ? Math.round((hadirCount / att7.length) * 100) : null;
      return { santri: s, teksTerakhir, hal7Hari, persenHadir };
    });
  }, [roster, petaSetoranSantri, petaAbsensiSantri, kodeStatusHadir, today, tujuhHariLalu, attendanceStatuses]);

  // Tugas: form evaluasi (periode berjalan, atau lewat batas ≤ 30 hari) & nilai ujian bulanan
  const daftarTugas = useMemo<Tugas[]>(() => {
    if (!activeHalaqah) return [];
    const hasil: Tugas[] = [];
    const batasLama = shiftHari(today, -30);
    const kandidat = [...evaluationPeriods]
      .filter((p) => !selectedAcademicYear?.id || !p.academic_year_id || p.academic_year_id === selectedAcademicYear.id)
      .filter((p) => (!p.start_date || p.start_date <= today) && (!p.end_date || p.end_date >= batasLama))
      .filter((p) => {
        const form = periodForms.find((f) => f.period_id === p.id && Number(f.halaqah_id) === Number(activeHalaqah.id));
        return !form || form.status !== 'submitted';
      })
      .sort((a, b) => (a.end_date || '').localeCompare(b.end_date || ''));
    const p = kandidat[0];
    if (p) {
      const lewat = Boolean(p.end_date && p.end_date < today);
      hasil.push({
        kunci: `evaluasi-${p.id}`,
        judul: `Form evaluasi ${p.name}`,
        keterangan: lewat
          ? `Lewat batas ${tglPendek(p.end_date)} · ${selisihHari(p.end_date, today)} hari`
          : p.end_date
          ? `Belum dikirim · batas ${tglPendek(p.end_date)}`
          : 'Belum dikirim',
        terlambat: lewat,
        aksi: 'Isi',
        tujuan: `/app/evaluations?period=${p.id}&halaqah=${activeHalaqah.id}`,
      });
    }

    if (roster.length > 0) {
      const semester = selectedAcademicYear?.active_semester;
      const periodeSemester = periodeUjianBulanan.filter((x) => !semester || x.semester === semester);
      const periodeTerakhir = periodeSemester[periodeSemester.length - 1];
      if (periodeTerakhir) {
        const sudah = new Set(
          examAttempts
            .filter((e) => e.exam_type === 'monthly' && e.period_id === periodeTerakhir.id && e.status !== 'voided')
            .map((e) => Number(e.santri_id))
        );
        const belum = roster.filter((s) => !sudah.has(Number(s.id))).length;
        if (belum > 0) {
          hasil.push({
            kunci: `ujian-${periodeTerakhir.id}`,
            judul: `Ujian bulanan ${periodeTerakhir.label || `ke-${periodeTerakhir.ke}`}`,
            keterangan: `${belum} santri belum dinilai`,
            aksi: 'Nilai',
            tujuan: '/app/exams-monthly',
          });
        }
      }
    }
    return hasil;
  }, [activeHalaqah, evaluationPeriods, selectedAcademicYear, periodForms, today, roster, periodeUjianBulanan, examAttempts]);

  const [semuaSantriHp, setSemuaSantriHp] = useState(false);
  // Semua hook WAJIB dipanggil sebelum return awal di bawah (aturan hook React);
  // bila tidak, Beranda galat "Rendered more hooks" saat data selesai dimuat.
  const profilSaya = useProfilSaya();

  if (loading) return <LoadingState label="Memuat beranda musammi'…" />;

  const namaSaya = profilSaya?.nama || userProfile?.full_name || musammiSaya[0]?.nama || '';
  const sapaan = sapaanMusammi(namaSaya, profilSaya ? profilSaya.sapaan : undefined);
  const tglMasehiPanjang = formatTanggalMasehi(today, false);
  const tglMasehiPendek = formatTanggalMasehi(today, true);
  const tglHijriah = formatTanggalHijriah(today);

  const gantiHalaqah = (id: number) => {
    setSelectedId(id);
    simpanHalaqahMusammi(id);
  };

  const PilihHalaqah = ({ className = '' }: { className?: string }) => (
    <label className={`kontrol-label ${className}`}>
      <span>Halaqah</span>
      <select value={activeHalaqah?.id} onChange={(e) => gantiHalaqah(Number(e.target.value))} className="kontrol-dalam font-medium">
        {mine.map((h) => (
          <option key={h.id} value={h.id}>
            {identitasHalaqah(h).labelLengkap}
          </option>
        ))}
      </select>
    </label>
  );

  if (mine.length === 0 || !activeHalaqah) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Assalamualaikum, {sapaan}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{tglMasehiPanjang}</p>
        </div>
        <EmptyState
          title="Belum ada halaqah aktif"
          description="Anda belum ditugaskan sebagai musammi' utama maupun pengganti (badal) pada tahun ajaran ini."
        />
      </div>
    );
  }

  const sesiAktif = sesiBerjalan;
  const slotCode = sesiAktif?.info.code || '';
  const slotName = sesiAktif?.info.name || 'Sesi';
  const labelStatus = sesiAktif ? LABEL_STATUS_JADWAL[sesiAktif.statusJadwal] : null;
  const absenLengkap = Boolean(sesiAktif && sesiAktif.totalSantri > 0 && sesiAktif.terisiAbsen >= sesiAktif.totalSantri);
  const hitungMundur =
    sesiAktif && (sesiAktif.statusJadwal === 'Berikutnya' || sesiAktif.statusJadwal === 'Nanti')
      ? sisaWaktuMenuju(sesiAktif.info.urutanJam, sekarang)
      : '';

  const bukaAbsensi = (kodeWaktu: string) => {
    navigate(`/app/attendance?halaqahId=${activeHalaqah.id}&date=${today}&slot=${encodeURIComponent(kodeWaktu)}`);
  };
  const bukaSetoran = (kodeWaktu: string, santriId?: number) => {
    const qSantri = santriId ? `&santriId=${santriId}` : '';
    navigate(`/app/recitations?halaqahId=${activeHalaqah.id}&date=${today}&slot=${encodeURIComponent(kodeWaktu)}${qSantri}`);
  };

  const santriHp = semuaSantriHp ? barisSantri : barisSantri.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* KEPALA HP */}
      <div className="lg:hidden space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Assalamualaikum,</p>
              <h1 className="text-base font-semibold leading-snug text-slate-900 break-words">{sapaan}</h1>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {tglMasehiPendek}
                {tglHijriah ? ` · ${tglHijriah}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => navigate('/app/announcements')} className="btn-icon shrink-0" aria-label="Pengumuman">
            <Bell size={18} />
          </button>
        </div>
        {mine.length > 1 && <PilihHalaqah />}
      </div>

      {/* KEPALA DESKTOP */}
      <div className="hidden lg:flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900">Assalamualaikum, {sapaan}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {[tglMasehiPanjang, tglHijriah, `${roster.length} santri`].filter(Boolean).join(' · ')}
          </p>
        </div>
        {mine.length > 1 ? (
          <PilihHalaqah className="w-72 shrink-0" />
        ) : (
          <span className="badge badge-netral shrink-0">{infoHalaqah.labelLengkap}</span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* KOLOM KIRI */}
        <div className="lg:col-span-8 space-y-5">
          {sesiAktif && labelStatus && (
            <section className={`rounded-xl border bg-white p-4 sm:p-5 ${sesiAktif.statusJadwal === 'Berjalan' ? 'border-blue-200' : sesiAktif.statusJadwal === 'Terlewat' ? 'border-amber-200' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`badge ${sesiAktif.statusJadwal === 'Berikutnya' ? 'badge-netral' : labelStatus.badge}`}>
                  {labelStatus.judulKartu} · {slotName}
                  <span className="hidden sm:inline ml-1">{sesiAktif.info.rentangJam}</span>
                </span>
                <span className="sm:hidden text-xs text-slate-500 tabular-nums">{sesiAktif.info.rentangJam}</span>
                <span className="hidden sm:inline text-xs text-slate-500">
                  {[hitungMundur ? `Dimulai ${hitungMundur}` : '', `Jenis setoran: ${sesiAktif.info.defaultKindName}`].filter(Boolean).join(' · ')}
                </span>
              </div>

              <div className="lg:hidden mt-3">
                <h2 className="text-base font-semibold text-slate-900">{infoHalaqah.labelLengkap}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {[`${roster.length} santri`, activeHalaqah.marhalah, hitungMundur ? `dimulai ${hitungMundur}` : ''].filter(Boolean).join(' · ')}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 my-4">
                <div className="rounded-xl bg-slate-50 p-3 sm:p-3.5">
                  <div className="text-xs text-slate-500">Absensi</div>
                  {sesiAktif.terisiAbsen === 0 ? (
                    <div className="text-sm sm:text-base font-semibold text-amber-700 mt-1">Belum diisi</div>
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
                  <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">{sesiAktif.halamanHariIni}</div>
                </div>
              </div>

              <div className="sm:hidden">
                <button
                  type="button"
                  onClick={() => (absenLengkap ? bukaSetoran(slotCode) : bukaAbsensi(slotCode))}
                  className="btn btn-primary btn-lg w-full justify-center"
                >
                  {absenLengkap ? `Catat setoran ${slotName}` : `Isi absensi ${slotName}`}
                </button>
              </div>
              <div className="hidden sm:flex items-center justify-end gap-2.5">
                <button type="button" onClick={() => bukaSetoran(slotCode)} className="btn btn-secondary">
                  Catat setoran
                </button>
                <button type="button" onClick={() => bukaAbsensi(slotCode)} className="btn btn-primary">
                  {absenLengkap ? `Lihat absensi ${slotName}` : `Isi absensi ${slotName}`}
                </button>
              </div>
            </section>
          )}

          {/* Santri saya (desktop) */}
          <section className="hidden md:block wadah-tabel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="judul-bagian">Santri saya</h2>
              <span className="text-xs text-slate-500">Setoran & kehadiran 7 hari terakhir</span>
            </div>
            {barisSantri.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">Belum ada santri aktif di halaqah ini.</div>
            ) : (
              <TabelUrut className="tabel">
                <thead>
                  <tr>
                    <th className="pl-5">Santri</th>
                    <th>Setoran terakhir</th>
                    <th className="text-right">Halaman 7 hari</th>
                    <th className="text-right pr-5">Hadir 7 hari</th>
                  </tr>
                </thead>
                <tbody>
                  {barisSantri.map((b) => (
                    <tr key={b.santri.id} onClick={() => bukaSetoran(slotCode, Number(b.santri.id))} className="cursor-pointer">
                      <td className="pl-5 font-medium text-slate-900">{b.santri.nama}</td>
                      <td className="text-slate-600">{b.teksTerakhir}</td>
                      <td className="text-right font-medium text-slate-900 tabular-nums">{b.hal7Hari}</td>
                      <td className="text-right pr-5 font-medium text-slate-900 tabular-nums">
                        {b.persenHadir === null ? '—' : `${b.persenHadir}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TabelUrut>
            )}
          </section>
        </div>

        {/* KOLOM KANAN */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-5">
          {/* Jadwal hari ini — ketuk baris untuk membuka absensi sesi itu */}
          <section className="space-y-2 sm:space-y-0">
            <div className="sm:hidden flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold text-slate-900">Jadwal hari ini</h2>
              <span className="text-xs text-slate-500">Ketuk untuk membuka</span>
            </div>
            <div className="card overflow-hidden">
              <div className="hidden sm:flex items-center justify-between px-4 py-3.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">Jadwal hari ini</h2>
                <span className="text-xs text-slate-500 tabular-nums">{daftarSesi.length} sesi</span>
              </div>
              <div className="divide-y divide-slate-100">
                {daftarSesi.map((s) => {
                  const st = LABEL_STATUS_JADWAL[s.statusJadwal];
                  const sorot = s.statusJadwal === 'Berjalan' || s.statusJadwal === 'Berikutnya';
                  return (
                    <button
                      key={s.info.code}
                      type="button"
                      onClick={() => bukaAbsensi(s.info.code)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors hover:bg-slate-50"
                      title={`Buka absensi ${s.info.name}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Clock size={16} className={sorot ? 'text-blue-600 shrink-0' : s.statusJadwal === 'Terlewat' ? 'text-amber-600 shrink-0' : 'text-slate-400 shrink-0'} />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">{s.info.name}</div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {s.info.jamMulai} · {s.info.defaultKindName}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-2 shrink-0">
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                        <ChevronRight size={16} className="text-slate-400" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Tugas */}
          <section className="space-y-2 sm:space-y-0">
            <h2 className="sm:hidden px-0.5 text-sm font-semibold text-slate-900">Tugas</h2>
            <div className="card overflow-hidden">
              <div className="hidden sm:block px-4 py-3.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">Tugas</h2>
              </div>
              <div className="divide-y divide-slate-100">
                {daftarTugas.map((t) => (
                  <div key={t.kunci} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{t.judul}</div>
                      <div className={`text-xs mt-0.5 flex items-center gap-1 ${t.terlambat ? 'text-red-700' : 'text-slate-500'}`}>
                        {t.terlambat && <AlertTriangle size={13} className="shrink-0" />}
                        <span className="truncate">{t.keterangan}</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => navigate(t.tujuan)} className="btn btn-secondary btn-sm shrink-0">
                      {t.aksi}
                    </button>
                  </div>
                ))}
                {daftarTugas.length === 0 && (
                  <div className="px-4 py-4 text-xs text-slate-500">Form evaluasi dan nilai ujian periode ini sudah terisi.</div>
                )}
              </div>
            </div>
          </section>

          {/* Santri saya (HP) */}
          <section className="md:hidden space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold text-slate-900">Santri saya</h2>
              <span className="text-xs text-slate-500">7 hari terakhir</span>
            </div>
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {barisSantri.length === 0 && (
                <div className="px-4 py-6 text-center text-sm text-slate-500">Belum ada santri aktif di halaqah ini.</div>
              )}
              {santriHp.map((b) => (
                <button
                  key={b.santri.id}
                  type="button"
                  onClick={() => bukaSetoran(slotCode, Number(b.santri.id))}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{b.santri.nama}</div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">{b.teksTerakhir}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold text-slate-900 tabular-nums">{b.hal7Hari} hal</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {b.persenHadir === null ? 'belum ada absen' : `hadir ${b.persenHadir}%`}
                    </div>
                  </div>
                </button>
              ))}
              {barisSantri.length > 4 && (
                <button type="button" onClick={() => setSemuaSantriHp((v) => !v)} className="w-full px-4 py-3 text-center text-sm font-medium text-blue-700">
                  {semuaSantriHp ? 'Tampilkan lebih sedikit' : `Lihat semua ${barisSantri.length} santri`}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default MusammiBeranda;

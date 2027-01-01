import React, { useMemo, useState, useEffect, useRef } from 'react';
import { bukaAsisten } from '../ChatWidget';
import TarikSegarkan from '../ui/TarikSegarkan';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Home,
  CheckSquare,
  BookOpen,
  TrendingUp,
  LayoutGrid,
  Bell,
  MessageCircle,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Calendar,
  Megaphone,
  User,
  LogOut,
  RefreshCw,
  History,
  Repeat,
  GraduationCap,
} from 'lucide-react';
import type { Page } from '../../types';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { halaqahSaya, hariIni, rosterPadaTanggal } from '../../lib/sesiHalaqah';
import { bacaHalaqahMusammi, identitasHalaqah, inisialNama } from '../../lib/musammiWorkspace';
import { labelPeran } from '../../lib/activeRole';
import TopUpdateBar from '../TopUpdateBar';
import { GlobalPinnedBanner } from '../GlobalPinnedBanner';
import { IndikatorRiwayat } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { Modal as Dialog } from '../ui/Dialog';
import { bacaPerubahanTertunda, hapusPerubahanTertunda, mintaPindah, pasangPengendaliPindah } from '../../lib/penjagaPerubahan';
import { logoAplikasi } from '../../types/landingPage';

// Pengumuman dianggap "belum dibaca" bila dibuat setelah halaman Pengumuman terakhir dibuka di perangkat ini.
const KUNCI_PENGUMUMAN = 'lq:pengumumanDibuka';
const bacaWaktuPengumuman = () => {
  try {
    return localStorage.getItem(KUNCI_PENGUMUMAN) || new Date(Date.now() - 14 * 86400000).toISOString();
  } catch {
    return new Date(Date.now() - 14 * 86400000).toISOString();
  }
};

interface MusammiShellProps {
  userName?: string;
  userRole?: string;
  orgName?: string;
  orgLogo?: string;
  onNavigatePage: (page: Page) => void;
  onLogout: () => void;
  availableRoles?: string[];
  onSwitchRole?: (role: string) => void;
  children: React.ReactNode;
}

type NavTab = 'beranda' | 'absensi' | 'setoran' | 'evaluasi' | 'lainnya';

const MusammiShell: React.FC<MusammiShellProps> = ({
  userName,
  orgName,
  orgLogo,
  onNavigatePage,
  onLogout,
  availableRoles = [],
  onSwitchRole,
  children,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    halaqah,
    musammi,
    attendance,
    allSantri,
    userProfile,
    examAttempts,
    periodeUjianBulanan,
    selectedAcademicYear,
  } = useSupabaseData();

  const [openLainnyaDesktop, setOpenLainnyaDesktop] = useState(false);
  const [openProfilDesktop, setOpenProfilDesktop] = useState(false);
  const lainnyaRef = useRef<HTMLDivElement>(null);
  const profilRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (lainnyaRef.current && !lainnyaRef.current.contains(e.target as Node)) {
        setOpenLainnyaDesktop(false);
      }
      if (profilRef.current && !profilRef.current.contains(e.target as Node)) {
        setOpenProfilDesktop(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const today = hariIni();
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

  const savedId = bacaHalaqahMusammi();
  const activeHalaqah = useMemo(
    () => mine.find((h) => Number(h.id) === Number(savedId)) || mine[0] || null,
    [mine, savedId]
  );
  const infoHalaqah = useMemo(() => identitasHalaqah(activeHalaqah), [activeHalaqah]);

  const belumDinilaiUjian = useMemo(() => {
    if (!activeHalaqah || !selectedAcademicYear?.id) return 0;
    const roster = rosterPadaTanggal(activeHalaqah, today, allSantri);
    if (roster.length === 0) return 0;
    const semester = selectedAcademicYear.active_semester;
    const periodeSemester = periodeUjianBulanan.filter((p) => !semester || p.semester === semester);
    const activePeriod = periodeSemester[periodeSemester.length - 1];
    if (!activePeriod) return 0;
    const dinilaiIds = new Set(
      examAttempts
        .filter((e) => e.exam_type === 'monthly' && e.period_id === activePeriod.id && e.status !== 'voided')
        .map((e) => Number(e.santri_id))
    );
    return roster.filter((s) => !dinilaiIds.has(Number(s.id))).length;
  }, [activeHalaqah, selectedAcademicYear, today, allSantri, periodeUjianBulanan, examAttempts]);

  const kodeHalaqahSaya = useMemo(() => mine.map((h) => identitasHalaqah(h).kode).join(', '), [mine]);

  // Jumlah pengumuman baru (permintaan ringan: hitung saja, tanpa isi).
  const [pengumumanBaru, setPengumumanBaru] = useState(0);
  useEffect(() => {
    if (location.pathname.startsWith('/app/announcements')) {
      try { localStorage.setItem(KUNCI_PENGUMUMAN, new Date().toISOString()); } catch { /* abaikan */ }
      setPengumumanBaru(0);
      return;
    }
    const org = userProfile?.organization_id;
    if (!org) return;
    let batal = false;
    (async () => {
      const { count } = await supabase
        .from('informasi')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', org)
        .gt('created_at', bacaWaktuPengumuman());
      if (!batal) setPengumumanBaru(count || 0);
    })().catch(() => undefined);
    return () => {
      batal = true;
    };
  }, [location.pathname, userProfile?.organization_id]);

  // Penjaga perubahan belum disimpan (mis. absensi): tanya dulu sebelum pindah halaman.
  const [pindahTertunda, setPindahTertunda] = useState<(() => void) | null>(null);
  const [menyimpanPindah, setMenyimpanPindah] = useState(false);
  useEffect(() => {
    pasangPengendaliPindah((lanjut) => setPindahTertunda(() => lanjut));
    return () => pasangPengendaliPindah(null);
  }, []);
  const perubahan = pindahTertunda ? bacaPerubahanTertunda() : null;
  const tutupPindah = () => setPindahTertunda(null);
  const lanjutkanPindah = (lanjut: () => void) => {
    setPindahTertunda(null);
    lanjut();
  };

  const isMobileLainnyaOpen = searchParams.get('menu') === 'lainnya';

  const activeTab: NavTab = useMemo(() => {
    if (isMobileLainnyaOpen) return 'lainnya';
    const p = location.pathname;
    if (p.startsWith('/app/dashboard')) return 'beranda';
    if (p === '/app/attendance') return 'absensi';
    if (p.startsWith('/app/recitations')) return searchParams.get('lihat') === 'riwayat' ? 'lainnya' : 'setoran';
    if (p === '/app/evaluations') return 'evaluasi';
    return 'lainnya';
  }, [location.pathname, isMobileLainnyaOpen, searchParams]);

  const goTab = (tab: NavTab) => {
    setOpenLainnyaDesktop(false);
    setOpenProfilDesktop(false);
    mintaPindah(() => goTabLangsung(tab));
  };

  const goTabLangsung = (tab: NavTab) => {
    if (tab === 'beranda') navigate('/app/dashboard');
    else if (tab === 'absensi') navigate('/app/attendance');
    else if (tab === 'setoran') navigate('/app/recitations');
    else if (tab === 'evaluasi') navigate('/app/evaluations');
    else if (tab === 'lainnya') {
      const next = new URLSearchParams(searchParams);
      next.set('menu', 'lainnya');
      setSearchParams(next);
    }
  };

  const goPath = (path: string) => {
    setOpenLainnyaDesktop(false);
    setOpenProfilDesktop(false);
    mintaPindah(() => navigate(path));
  };

  // Tinggi navigasi bawah (HP) sebagai variabel CSS, agar bilah tombol yang menempel di dasar layar
  // (mis. Simpan di Lembar Evaluasi) diletakkan di atasnya, tidak tertutup.
  const navBawahRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const el = navBawahRef.current;
    const atur = () => {
      const tinggi = el && getComputedStyle(el).display !== 'none' ? el.offsetHeight : 0;
      document.documentElement.style.setProperty('--tinggi-nav-bawah', `${tinggi}px`);
    };
    atur();
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(atur) : null;
    if (ro && el) ro.observe(el);
    window.addEventListener('resize', atur);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', atur);
      document.documentElement.style.removeProperty('--tinggi-nav-bawah');
    };
  }, []);

  const displayName = userName || userProfile?.full_name || 'Musammi';
  const displayOrg = orgName || 'Pondok Pesantren';
  const inisial = inisialNama(displayName);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 print:bg-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <TopUpdateBar onNavigate={onNavigatePage} />
      <GlobalPinnedBanner onNavigate={onNavigatePage} />
      <IndikatorRiwayat />

      {/* =====================================================================
          BILAH NAVIGASI ATAS (DESKTOP)
         ===================================================================== */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white border-b border-slate-200 print:hidden">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Kiri: Identitas Aplikasi / Lembaga */}
          <button
            type="button"
            onClick={() => goTab('beranda')}
            className="flex items-center gap-3 text-left min-w-0 shrink-0"
          >
            <img
              src={orgLogo || logoAplikasi(null)}
              alt=""
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
            />
            <div className="min-w-0 max-w-[150px] xl:max-w-[180px]">
              <div className="text-sm font-semibold text-slate-900 truncate">{orgName || 'Lajnah Quran'}</div>
              <div className="text-xs text-slate-500 truncate">Lajnah Quran</div>
            </div>
          </button>

          {/* Tengah: 5 Menu Utama */}
          <nav className="flex items-center h-full gap-1">
            {(
              [
                ['beranda', 'Beranda', Home],
                ['absensi', 'Absensi', CheckSquare],
                ['setoran', 'Setoran', BookOpen],
                ['evaluasi', 'Evaluasi', TrendingUp],
              ] as const
            ).map(([key, label, Icon]) => {
              const aktif = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => goTab(key)}
                  className={`h-full px-3 xl:px-4 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                    aktif
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              );
            })}

            {/* Menu Tarik-Turun "Lainnya" di Desktop */}
            <div ref={lainnyaRef} className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => setOpenLainnyaDesktop((v) => !v)}
                className={`h-full px-3 xl:px-4 inline-flex items-center gap-1.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'lainnya'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid size={16} />
                <span>Lainnya</span>
                <ChevronDown size={14} className="text-slate-400" />
              </button>

              {openLainnyaDesktop && (
                <div className="absolute left-0 top-full mt-1 w-64 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg z-40">
                  <button
                    type="button"
                    onClick={() => goPath('/app/exams-monthly')}
                    className="menu-item justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ClipboardCheck size={16} className="text-slate-400" />
                      <span>Ujian bulanan</span>
                    </span>
                      {belumDinilaiUjian > 0 && (
                      <span className="badge badge-kuning" title="Santri belum dinilai">{belumDinilaiUjian}</span>
                    )}
                  </button>
                  <button type="button" onClick={() => goPath('/app/exams-semester')} className="menu-item">
                    <GraduationCap size={16} className="text-slate-400" />
                    <span>Ujian semester</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath('/app/attendance-book')}
                    className="menu-item"
                  >
                    <Calendar size={16} className="text-slate-400" />
                    <span>Buku absensi</span>
                  </button>
                  <button type="button" onClick={() => goPath('/app/recitations?lihat=riwayat')} className="menu-item">
                    <History size={16} className="text-slate-400" />
                    <span>Riwayat & rekap setoran</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath('/app/evaluations-master')}
                    className="menu-item"
                  >
                    <TrendingUp size={16} className="text-slate-400" />
                    <span>Progres santri</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath('/app/announcements')}
                    className="menu-item justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Megaphone size={16} className="text-slate-400" />
                      <span>Pengumuman</span>
                    </span>
                    {pengumumanBaru > 0 && <span className="badge badge-biru">{pengumumanBaru} baru</span>}
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Kanan: Notifikasi & Profil Musammi' */}
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={bukaAsisten} className="btn-icon" aria-label="Asisten" title="Asisten">
              <MessageCircle size={18} />
            </button>
            <button
              type="button"
              onClick={() => goPath('/app/announcements')}
              className="btn-icon relative"
              aria-label={pengumumanBaru > 0 ? `Pengumuman, ${pengumumanBaru} baru` : 'Pengumuman'}
              title="Pengumuman"
            >
              <Bell size={18} />
              {pengumumanBaru > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />}
            </button>

            <div ref={profilRef} className="relative">
              <button
                type="button"
                onClick={() => setOpenProfilDesktop((v) => !v)}
                className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-slate-50 transition-colors text-left"
              >
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {inisial}
                </div>
                <div className="hidden xl:block max-w-[130px] whitespace-nowrap">
                  <div className="text-sm font-medium text-slate-900 truncate">{displayName}</div>
                  <div className="text-xs text-slate-500 truncate">
                    Musammi'{kodeHalaqahSaya ? ` · ${kodeHalaqahSaya}` : ''}
                  </div>
                </div>
                <ChevronDown size={14} className="text-slate-400 shrink-0" />
              </button>

              {openProfilDesktop && (
                <div className="absolute right-0 top-full mt-1 w-64 rounded-xl border border-slate-200 bg-white py-2 shadow-lg z-40">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <div className="text-sm font-semibold text-slate-900 truncate">{displayName}</div>
                    <div className="text-xs text-slate-500 truncate">
                      Musammi'{kodeHalaqahSaya ? ` · ${kodeHalaqahSaya}` : ''}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">{displayOrg}</div>
                  </div>

                  {availableRoles.length > 1 && onSwitchRole && (
                    <div className="py-1 border-b border-slate-100">
                      <div className="px-3.5 py-1 text-xs text-slate-400">Ganti peran</div>
                      {availableRoles.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setOpenProfilDesktop(false);
                            onSwitchRole(r);
                          }}
                          className="menu-item justify-between"
                        >
                          <span className="inline-flex items-center gap-2">
                            <RefreshCw size={14} className="text-slate-400" />
                            <span>{labelPeran(r)}</span>
                          </span>
                          {r === 'musammi' && <span className="badge badge-biru">Aktif</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  <button type="button" onClick={() => { setOpenProfilDesktop(false); goPath('/app/profile'); }} className="menu-item mt-1">
                    <User size={16} />
                    <span>Profil saya</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="menu-item text-red-600 hover:bg-red-50 mt-1"
                  >
                    <LogOut size={16} />
                    <span>Keluar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* =====================================================================
          ISI HALAMAN UTAMA ATAU LAYAR "LAINNYA" DI HP
         ===================================================================== */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-36 lg:pb-10 print:p-0 print:max-w-none">
        <TarikSegarkan />
        {isMobileLainnyaOpen ? (
          <div className="max-w-lg mx-auto space-y-4">
            <div className="pb-2 border-b border-slate-200">
              <h1 className="text-base font-semibold text-slate-900">Lainnya</h1>
            </div>

            {/* Kartu Profil Musammi' */}
            <div className="card p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-full bg-blue-600 text-white text-sm font-semibold flex items-center justify-center shrink-0">
                {inisial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 truncate">{displayName}</div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  Musammi'{kodeHalaqahSaya ? ` · ${kodeHalaqahSaya}` : ''}
                </div>
                <div className="text-xs text-slate-500 truncate">{displayOrg}</div>
              </div>
            </div>

            {/* Daftar Menu Lainnya */}
            <div className="card divide-y divide-slate-100 overflow-hidden">
              <button
                type="button"
                onClick={() => goPath('/app/exams-monthly')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <ClipboardCheck size={17} className="text-slate-500 shrink-0" />
                  <span>Ujian bulanan</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  {belumDinilaiUjian > 0 && (
                    <span className="badge badge-kuning">{belumDinilaiUjian} belum dinilai</span>
                  )}
                  <ChevronRight size={16} className="text-slate-400" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/exams-semester')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <GraduationCap size={17} className="text-slate-500 shrink-0" />
                  <span>Ujian semester</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/attendance-book')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <Calendar size={17} className="text-slate-500 shrink-0" />
                  <span>Buku absensi</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/recitations?lihat=riwayat')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <History size={17} className="text-slate-500 shrink-0" />
                  <span>Riwayat & rekap setoran</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/evaluations-master')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <TrendingUp size={17} className="text-slate-500 shrink-0" />
                  <span>Progres santri</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/announcements')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <Megaphone size={17} className="text-slate-500 shrink-0" />
                  <span>Pengumuman</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  {pengumumanBaru > 0 && <span className="badge badge-biru">{pengumumanBaru} belum dibaca</span>}
                  <ChevronRight size={16} className="text-slate-400" />
                </span>
              </button>
            </div>

            {/* Kartu Akun & Keluar */}
            <div className="card divide-y divide-slate-100 overflow-hidden">
              <button type="button" onClick={bukaAsisten}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors">
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <MessageCircle size={17} className="text-slate-500 shrink-0" />
                  <span>Asisten</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => goPath('/app/profile')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                  <User size={17} className="text-slate-500 shrink-0" />
                  <span>Profil saya</span>
                </span>
                <ChevronRight size={16} className="text-slate-400" />
              </button>

              {availableRoles.length > 1 && onSwitchRole && (
                <div className="px-4 py-3.5 space-y-2">
                  <span className="inline-flex items-center gap-3 text-sm text-slate-800">
                    <Repeat size={17} className="text-slate-500 shrink-0" />
                    <span>Beralih peran</span>
                  </span>
                  <div className="flex flex-wrap gap-1.5 pl-8">
                    {availableRoles.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => onSwitchRole(r)}
                        className={`btn btn-sm ${r === 'musammi' ? 'btn-primary' : 'btn-secondary'}`}
                      >
                        {labelPeran(r)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut size={17} className="shrink-0" />
                <span>Keluar</span>
              </button>
            </div>

            <p className="text-center text-xs text-slate-400 pt-2">
              Lajnah Quran · Platform Manajemen Tahfidz
            </p>
          </div>
        ) : (
          children
        )}
      </main>

      {/* =====================================================================
          BILAH NAVIGASI BAWAH 5 MENU (HP)
         ===================================================================== */}
      <nav
        ref={navBawahRef}
        aria-label="Navigasi utama Musammi'"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-2 pt-1.5 print:hidden"
        style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }}
      >
        <div className="grid grid-cols-5 items-center max-w-md mx-auto">
          {(
            [
              ['beranda', 'Beranda', Home],
              ['absensi', 'Absensi', CheckSquare],
              ['setoran', 'Setoran', BookOpen],
              ['evaluasi', 'Evaluasi', TrendingUp],
              ['lainnya', 'Lainnya', LayoutGrid],
            ] as const
          ).map(([key, label, Icon]) => {
            const aktif = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => goTab(key)}
                className="flex flex-col items-center justify-center py-1 gap-1 min-h-11"
              >
                <span
                  className={`inline-flex items-center justify-center rounded-full px-3.5 py-1 transition-colors ${
                    aktif ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                  }`}
                >
                  <Icon size={18} />
                </span>
                <span
                  className={`text-xs leading-none ${
                    aktif ? 'text-blue-600 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <Dialog
        isOpen={Boolean(pindahTertunda)}
        onClose={tutupPindah}
        title={`${perubahan?.label ? perubahan.label.charAt(0).toUpperCase() + perubahan.label.slice(1) : 'Perubahan'} belum disimpan`}
        description={`Ada ${perubahan?.jumlah || 0} perubahan. Simpan dulu sebelum pindah halaman?`}
        maxWidthClass="max-w-sm"
      >
        <div className="grid gap-2">
          <button
            type="button"
            disabled={menyimpanPindah}
            className="btn btn-primary btn-lg w-full justify-center"
            onClick={async () => {
              const lanjut = pindahTertunda;
              if (!perubahan || !lanjut) return;
              setMenyimpanPindah(true);
              const ok = await perubahan.simpan().catch(() => false);
              setMenyimpanPindah(false);
              if (ok) lanjutkanPindah(lanjut);
            }}
          >
            {menyimpanPindah ? 'Menyimpan…' : 'Simpan lalu pindah'}
          </button>
          <button
            type="button"
            disabled={menyimpanPindah}
            className="btn btn-secondary btn-lg w-full justify-center"
            onClick={() => {
              const lanjut = pindahTertunda;
              hapusPerubahanTertunda();
              if (lanjut) lanjutkanPindah(lanjut);
            }}
          >
            Buang perubahan
          </button>
          <button type="button" className="btn btn-ghost w-full justify-center" onClick={tutupPindah}>
            Tetap di sini
          </button>
        </div>
      </Dialog>
    </div>
  );
};

export default MusammiShell;

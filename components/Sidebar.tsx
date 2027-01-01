import React, { useState, useEffect, useRef } from 'react';
import { bukaAsisten } from './ChatWidget';
import type { Page } from '../types';
import { CircleHelp, MessageCircle,
  UserRound,
  Home, CheckSquare, BookOpen, X, Megaphone, ChevronRight,
  Book, TrendingUp, ShieldCheck, ChevronDown, Database, LogOut, Check, Settings, Layout, Building2, FileCheck2,
  Users, CreditCard, KeyRound, Activity, Globe, Send
} from 'lucide-react';
import { useAcademicYear } from '../lib/AcademicYearContext';
import { hasUnreadUpdates } from '../lib/appUpdates';
import { normalizeRole, formatCanonicalRoleLabel, SupportSessionStore, ActiveSupportSession } from '../lib/permissions';
import { LOGO_PRODUK, NAMA_PRODUK, judulTab } from '../lib/merek';
import { useNamaSingkatLembaga, useTampilkanMerek } from '../lib/merekMuat';
import { SAAS_ROUTE_MAP } from '../lib/rute';

interface SidebarProps {
  currentPage: Page;
  setPage: (page: Page) => void;
  isOpen: boolean;
  setOpen: (isOpen: boolean) => void;
  isCollapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  orgName?: string;
  orgLogo?: string;
  isSuperAdmin?: boolean;
  userName?: string;
  userRole?: string;
  onLogout?: () => void;
  /** Paket 38: butir Asisten di menu HP (di laptop ada di bilah atas) */
  asisten?: boolean;
  className?: string;
}

interface NavItemConfig {
  id: string;
  label: string;
  icon?: React.ReactNode;
  page?: Page;
  children?: NavItemConfig[];
  isGroup?: boolean;
  badge?: string;
}

const Sidebar: React.FC<SidebarProps> = ({
  currentPage, setPage, isOpen, setOpen, isCollapsed, isSuperAdmin,
  userName, userRole, orgName, orgLogo, onLogout, asisten
}) => {
  const canonicalRole = normalizeRole(isSuperAdmin ? 'superadmin' : userRole);
  const isPlatformSuperadmin = canonicalRole === 'superadmin';
  const [expandedMenus, setExpandedMenus] = useState<string[]>([
    'perkembangan_group'
  ]);
  const [isProfileMenuOpen, setProfileMenuOpen] = useState(false);
  const [sedangGulir, setSedangGulir] = useState(false);
  const gulirTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const { academicYears, selectedAcademicYear, setSelectedAcademicYear } = useAcademicYear();
  const [hasUnread, setHasUnread] = useState(false);
  const [supportSession, setSupportSession] = useState<ActiveSupportSession | null>(() =>
    SupportSessionStore.getSession()
  );

  useEffect(() => {
    setHasUnread(hasUnreadUpdates());
    const handleUpdateChange = () => setHasUnread(hasUnreadUpdates());
    window.addEventListener('app_updates_changed', handleUpdateChange);
    const unsubSupport = SupportSessionStore.subscribe((sess) => setSupportSession(sess));
    return () => {
      window.removeEventListener('app_updates_changed', handleUpdateChange);
      unsubSupport();
      if (gulirTimerRef.current) clearTimeout(gulirTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavScroll = () => {
    if (!sedangGulir) setSedangGulir(true);
    if (gulirTimerRef.current) clearTimeout(gulirTimerRef.current);
    gulirTimerRef.current = setTimeout(() => {
      setSedangGulir(false);
    }, 700);
  };

  const toggleMenu = (id: string) => {
    setExpandedMenus(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  let navStructure: NavItemConfig[] = [];

  if (canonicalRole === 'superadmin') {
    navStructure.push(
      { id: 'g_platform', label: 'Konsol platform', isGroup: true },
      { id: 'platform_dashboard', label: 'Ringkasan', icon: <Layout size={16} />, page: 'PlatformDashboard' },
      { id: 'platform_tenants', label: 'Lembaga', icon: <Building2 size={16} />, page: 'PlatformTenants' },
      { id: 'platform_accounts', label: 'Akun & hak akses', icon: <Users size={16} />, page: 'PlatformAccounts' },
      { id: 'platform_plans', label: 'Pendaftaran & langganan', icon: <CreditCard size={16} />, page: 'PlatformPlans' },
      {
        id: 'platform_support',
        label: 'Sesi bantuan',
        icon: <KeyRound size={16} />,
        page: 'PlatformSupport',
        badge: supportSession ? 'Aktif' : undefined,
      },
      { id: 'platform_audit', label: 'Audit & kesehatan', icon: <Activity size={16} />, page: 'PlatformAudit' },
      { id: 'platform_settings', label: 'Pengaturan platform', icon: <Settings size={16} />, page: 'PlatformSettings' },
      { id: 'website_editor', label: 'Editor website', icon: <Globe size={16} />, page: 'WebsiteEditor' }
    );
  }

  const tenantNav: NavItemConfig[] = [
    {
      id: 'g_ikhtisar',
      label: supportSession
        ? `Bantuan: ${supportSession.organizationName.slice(0, 18)}`
        : 'Ringkasan',
      isGroup: true,
    },
    { id: 'dashboard', label: 'Beranda', icon: <Home size={16} />, page: 'Dashboard' },
    { id: 'informasi', label: 'Pengumuman', icon: <Megaphone size={16} />, page: 'Pusat Informasi' },

    { id: 'g_operasional', label: 'Operasional harian', isGroup: true },
    { id: 'sesi_halaqah', label: 'Sesi Halaqah', icon: <BookOpen size={16} />, page: 'SesiHalaqah' },
    {
      id: 'absensi_group',
      label: 'Absensi',
      icon: <CheckSquare size={16} />,
      children: [
        { id: 'absensi', label: 'Absensi', page: 'Absensi' },
        { id: 'buku_absensi', label: 'Buku Absensi', page: 'Buku Absensi' },
        { id: 'laporan_absensi', label: 'Analitik & Laporan', page: 'LaporanRekap' },
      ]
    },
    {
      id: 'perkembangan_group',
      label: 'Setoran & Evaluasi',
      icon: <TrendingUp size={16} />,
      children: [
        { id: 'setoran_harian', label: 'Setoran & Murojaah', page: 'SetoranHarian' },
        { id: 'perkembangan_input', label: 'Form Evaluasi', page: 'Input Evaluasi' },
        { id: 'perkembangan_master_data', label: 'Progres Evaluasi', page: 'Master Data Perkembangan' },
        ...(canonicalRole !== 'musammi'
          ? [{ id: 'pengaturan_evaluasi', label: 'Target & Periode', page: 'Pengaturan Evaluasi' as Page }]
          : []),
      ]
    },
  ];

  // Fase 5: musammi' penguji mengisi ujian halaqahnya (bulanan & semester)
  if (canonicalRole === 'musammi') {
    tenantNav.push({
      id: 'ujian_raport_group',
      label: 'Ujian & Raport',
      icon: <Book size={16} />,
      children: [
        { id: 'ujian_bulanan', label: 'Ujian Bulanan', page: 'UjianBulanan' },
        { id: 'ujian_semester', label: 'Ujian Semester', page: 'UjianSemester' },
      ]
    });
  }

  if (canonicalRole === 'admin' || canonicalRole === 'superadmin') {
    tenantNav.push(
      {
        id: 'ujian_raport_group',
        label: 'Ujian & Raport',
        icon: <Book size={16} />,
        children: [
          { id: 'ujian_bulanan', label: 'Ujian Bulanan', page: 'UjianBulanan' },
          { id: 'ujian_semester', label: 'Ujian Semester', page: 'UjianSemester' },
          { id: 'rekap_nilai', label: 'Nilai & Raport', page: 'RekapNilai' },
          { id: 'pengaturan_nilai', label: 'Pengaturan Nilai', page: 'PengaturanNilai' },
        ]
      },
      {
        id: 'laporan_wali_group',
        label: 'Laporan & Wali',
        icon: <Send size={16} />,
        children: [
          { id: 'notifikasi_telegram', label: 'Notifikasi Telegram', page: 'NotifikasiTelegram' },
          { id: 'laporan_wali_kelas', label: 'Laporan Wali Kelas', page: 'LaporanWaliKelas' },
          { id: 'laporan_mudir', label: 'Laporan Lembaga', page: 'LaporanMudir' },
        ]
      },
      { id: 'g_sistem', label: 'Data & sistem', isGroup: true },
      {
        id: 'data',
        label: 'Data Master',
        icon: <Database size={16} />,
        children: [
          { id: 'tahun_ajaran', label: 'Tahun Ajaran', page: 'TahunAjaran' },
          { id: 'marhalah_kelas', label: 'Marhalah & Kelas', page: 'MarhalahKelas' },
          { id: 'referensi', label: 'Referensi', page: 'Referensi' },
          { id: 'data_halaqah', label: 'Halaqah', page: 'DataHalaqah' },
          { id: 'kenaikan_kelas', label: 'Kenaikan Kelas', page: 'KenaikanKelas' },
          { id: 'data_santri', label: 'Santri', page: 'DataSantri' },
          { id: 'data_musammi', label: "Musammi'", page: 'DataMusammi' },
          { id: 'data_wali', label: 'Wali Kelas', page: 'DataWaliKelas' },
          { id: 'data_musyrif', label: 'Musyrif Asrama', page: 'DataMusyrif' },
        ]
      },
      { id: 'users', label: 'Akses & Undangan', icon: <ShieldCheck size={16} />, page: 'Users' },
      { id: 'audit_lembaga', label: 'Audit & Arsip', icon: <FileCheck2 size={16} />, page: 'AuditLembaga' },
      { id: 'settings', label: 'Pengaturan', icon: <Settings size={16} />, page: 'Settings' }
    );
  }

  // Pemisahan tegas Shell: Superadmin hanya melihat menu operasional Tenant apabila sedang membuka Support Access Session
  if (canonicalRole !== 'superadmin' || Boolean(supportSession)) {
    navStructure = [...navStructure, ...tenantNav];
  }

  // Paket 26: merek kecil Lajnah Quran (bisa dimatikan per lembaga) & judul tab "Halaman · Lembaga — Lajnah Quran"
  const orgIdMerek = supportSession?.organizationId || selectedAcademicYear?.organization_id || null;
  const tampilkanMerek = useTampilkanMerek(isPlatformSuperadmin && !supportSession ? null : orgIdMerek);
  const namaSingkat = useNamaSingkatLembaga(isPlatformSuperadmin && !supportSession ? null : orgIdMerek);
  const labelHalaman = (() => {
    const cari = (xs: NavItemConfig[]): string | undefined => {
      for (const x of xs) {
        if (x.page === currentPage && !x.isGroup) return x.label;
        const c = x.children ? cari(x.children) : undefined;
        if (c) return c;
      }
      return undefined;
    };
    // Paket 28 (U9): halaman di luar menu (mis. Profil) memakai label rutenya
    return cari(navStructure) || SAAS_ROUTE_MAP.find((r) => r.pageKey === currentPage)?.label;
  })();
  useEffect(() => {
    document.title = judulTab(labelHalaman, isPlatformSuperadmin && !supportSession ? 'Konsol platform' : (namaSingkat || orgName), tampilkanMerek);
  }, [labelHalaman, orgName, namaSingkat, tampilkanMerek, isPlatformSuperadmin, supportSession]);

  useEffect(() => {
    const parentWithActiveChild = tenantNav.find(
      (item) => item.children?.some((child) => child.page === currentPage)
    );
    if (parentWithActiveChild) {
      setExpandedMenus((prev) =>
        prev.includes(parentWithActiveChild.id) ? prev : [...prev, parentWithActiveChild.id]
      );
    }
  }, [currentPage]);

  const renderNavItem = (item: NavItemConfig, depth: number = 0) => {
    if (item.isGroup) {
      if (isCollapsed) return <div key={item.id} className="my-3.5 border-t border-slate-200 mx-4"></div>;
      return (
        <li key={item.id} className="px-3 mt-5 mb-1 first:mt-1">
          <span className="text-xs font-medium text-slate-500 px-2.5">{item.label}</span>
        </li>
      );
    }

    const isParent = Boolean(item.children && item.children.length > 0);
    const isExpanded = expandedMenus.includes(item.id);

    const checkActive = (navItem: NavItemConfig): boolean => {
      if (navItem.page === currentPage) return true;
      if (navItem.children) return navItem.children.some(checkActive);
      return false;
    };
    const isActive = checkActive(item);
    // Hanya beri latar biru penuh pada item akhir (atau induk saat tertutup/terlipat)
    const showActiveFill = isActive && (!isParent || !isExpanded || isCollapsed);

    const baseClasses = `flex items-center w-full ${
      isCollapsed ? 'justify-center px-2' : 'px-2.5'
    } h-10 md:h-9 mb-0.5 rounded-lg transition-colors group relative`;
    const activeClasses = isPlatformSuperadmin
      ? 'bg-blue-50 text-blue-600 font-semibold'
      : 'bg-slate-200/70 text-slate-900 font-medium';
    const inactiveClasses = isPlatformSuperadmin
      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-normal'
      : 'text-slate-800 hover:text-slate-900 hover:bg-slate-200/50 font-normal';

    const itemClass = `${baseClasses} ${showActiveFill ? activeClasses : inactiveClasses}`;

    if (depth > 0) {
      return (
        <li key={item.id} className="relative">
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); if (item.page) setPage(item.page); }}
            className={`flex items-center h-10 md:h-8 px-2.5 rounded-lg text-sm transition-colors ${
              isActive
                ? 'text-slate-900 font-medium bg-slate-200/70'
                : 'text-slate-800 hover:text-slate-900 hover:bg-slate-200/50'
            }`}
          >
            <span className="whitespace-nowrap truncate">{item.label}</span>
          </a>
        </li>
      );
    }

    return (
      <li key={item.id} className="px-3">
        {isParent ? (
          <button
            onClick={() => toggleMenu(item.id)}
            title={isCollapsed ? item.label : undefined}
            className={`${itemClass} justify-between outline-none`}
          >
            <div className="flex items-center min-w-0">
              <div className={`flex-shrink-0 transition-colors ${showActiveFill ? 'text-slate-900' : 'text-slate-800'}`}>
                {item.icon}
              </div>
              {!isCollapsed && <span className="ml-2.5 text-sm whitespace-nowrap leading-5 truncate">{item.label}</span>}
            </div>
            {!isCollapsed && (
              <div className={`transition-transform duration-200 flex-shrink-0 ${showActiveFill ? 'text-slate-700' : 'text-slate-400 group-hover:text-slate-700'} ${isExpanded ? 'rotate-90' : ''}`}>
                <ChevronRight size={14} />
              </div>
            )}
          </button>
        ) : (
          <a
            href="#"
            title={isCollapsed ? item.label : undefined}
            onClick={(e) => {
              e.preventDefault();
              if (item.page) setPage(item.page);
            }}
            className={itemClass}
          >
            <div className={`flex-shrink-0 transition-colors relative ${showActiveFill ? 'text-slate-900' : 'text-slate-800'}`}>
              {item.icon}
              {item.id === 'informasi' && hasUnread && isCollapsed && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-500" title="Pembaruan Baru"></span>
              )}
            </div>
            {!isCollapsed && (
              <span className="ml-2.5 text-sm whitespace-nowrap leading-5 flex-1 truncate">
                {item.label}
              </span>
            )}
            {!isCollapsed && item.badge && (
              <span className="ml-2 px-1.5 py-0.5 text-xs font-semibold rounded bg-amber-100 text-amber-800 border border-amber-300">
                {item.badge}
              </span>
            )}
            {!isCollapsed && item.id === 'informasi' && hasUnread && (
              <span className="ml-auto w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Pembaruan Baru"></span>
            )}
          </a>
        )}

        {isParent && isExpanded && !isCollapsed && (
          <ul className="mt-0.5 mb-1 space-y-0.5 ml-[18px] border-l border-slate-200 pl-2.5 relative">
            {item.children?.map(child => renderNavItem(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const displayLogo = orgLogo || LOGO_PRODUK;
  const displayOrgName = isPlatformSuperadmin && !supportSession ? 'Lajnah Quran' : orgName || 'Lajnah Quran';
  const userInitial = (userName || (isPlatformSuperadmin ? 'S' : 'A')).trim().charAt(0).toUpperCase() || 'A';
  const roleWithAcademicYear = `${formatCanonicalRoleLabel(canonicalRole)}${
    (!isPlatformSuperadmin || Boolean(supportSession)) && selectedAcademicYear?.name
      ? ` · ${selectedAcademicYear.name}`
      : ''
  }`;

  return (
    <>
      <div
        className={`fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-30 md:hidden transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setOpen(false)}
      />

      <aside
        aria-label="Navigasi Utama"
        className={`print:hidden flex flex-col h-full bg-slate-50 z-40 border-r border-slate-200
          fixed md:relative inset-y-0 left-0
          transform transition-all duration-300 ease-in-out
          overflow-hidden 
          w-[272px]
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}
          md:transform-none
          ${isCollapsed ? 'md:w-20' : 'md:w-[272px]'}
        `}
      >
        <div className={`flex-grow flex flex-col min-h-0 ${isCollapsed ? 'w-20' : 'w-[272px]'}`}>
          {/* Brand Header: Nama lembaga dua baris penuh tanpa tombol lipat di samping */}
          <div
            className={`flex items-center justify-between h-14 shrink-0 ${
              isCollapsed ? 'px-2 justify-center' : 'px-5'
            }`}
          >
            <div className="flex items-center min-w-0 flex-1">
              <div className="w-8 h-8 flex-shrink-0 relative flex items-center justify-center rounded-lg overflow-hidden border border-slate-200 bg-white">
                <img
                  src={
                    isPlatformSuperadmin && !supportSession
                      ? LOGO_PRODUK
                      : displayLogo
                  }
                  alt={displayOrgName}
                  className="w-full h-full object-cover"
                />
              </div>

              {!isCollapsed && (
                <div className="ml-2.5 min-w-0 flex-1">
                  <h1
                    title={displayOrgName}
                    className="text-sm font-semibold text-slate-900 leading-tight line-clamp-2 break-words"
                  >
                    {displayOrgName}
                  </h1>
                </div>
              )}
            </div>

            {isOpen && (
              <button
                type="button"
                className="btn-icon md:hidden ml-1"
                onClick={() => setOpen(false)}
                aria-label="Tutup menu navigasi"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Navigation Items: batang gulir tipis tanpa panah, baru terlihat saat digulir */}
          <nav
            onScroll={handleNavScroll}
            className={`flex-grow overflow-y-auto gulir-menu pt-3 pb-8 ${sedangGulir ? 'sedang-gulir' : ''}`}
          >
            <ul>
              {navStructure.map(item => renderNavItem(item))}
            </ul>
            {asisten && (
              <div className="mt-3 border-t border-slate-200 px-3 pt-3 sm:hidden">
                <button type="button" onClick={() => { setOpen(false); bukaAsisten(); }}
                  className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <MessageCircle size={16} className="shrink-0" /> Asisten
                </button>
              </div>
            )}
          </nav>

          {/* User Profile Footer: menampilkan peran & tahun ajaran aktif */}
          <div className="p-3 relative border-t border-slate-200 bg-slate-50" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen(!isProfileMenuOpen)}
              className={`p-2 flex items-center ${
                isCollapsed ? 'justify-center' : 'justify-between'
              } rounded-lg hover:bg-slate-200/50 border border-transparent transition-colors w-full focus:outline-none cursor-pointer ${
                isProfileMenuOpen ? 'bg-slate-50 border-slate-200' : ''
              }`}
            >
              <div className="flex items-center space-x-2.5 overflow-hidden min-w-0">
                <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex-shrink-0 flex items-center justify-center text-xs font-semibold">
                  {userInitial}
                </div>
                {!isCollapsed && (
                  <div className="flex flex-col truncate text-left min-w-0">
                    <span className="text-sm font-semibold text-slate-900 truncate leading-tight">
                      {userName || (isPlatformSuperadmin ? 'Superadmin Platform' : 'Administrator')}
                    </span>
                    <span
                      title={roleWithAcademicYear}
                      className="text-xs text-slate-500 truncate mt-0.5"
                    >
                      {roleWithAcademicYear}
                    </span>
                  </div>
                )}
              </div>
              {!isCollapsed && (
                <div className="text-slate-400 flex-shrink-0 ml-1">
                  <ChevronDown size={14} />
                </div>
              )}
            </button>

            {isProfileMenuOpen && (
              <div className="absolute bottom-full left-3 right-3 mb-2 bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900 truncate" title={displayOrgName}>
                    {isPlatformSuperadmin && !supportSession
                      ? 'Konsol Platform Global'
                      : displayOrgName}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {userName || 'Administrator'} · {formatCanonicalRoleLabel(canonicalRole)}
                  </p>
                </div>

                {(!isPlatformSuperadmin || Boolean(supportSession)) ? (
                  <div className="p-2">
                    <div className="px-3 pb-0.5 pt-1.5">
                      <p className="text-xs text-slate-500">
                        Tahun ajaran yang dibuka
                      </p>
                    </div>
                    <div className="max-h-48 overflow-y-auto custom-scrollbar my-1 space-y-0.5">
                      {academicYears.length > 0 ? (
                        academicYears.map((ay) => (
                          <button
                            key={ay.id}
                            type="button"
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between group ${
                              selectedAcademicYear?.id === ay.id
                                ? 'bg-slate-100 text-slate-900 font-medium'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                            onClick={() => {
                              setSelectedAcademicYear(ay);
                              setProfileMenuOpen(false);
                            }}
                          >
                            <span className="min-w-0">
                              <span className="block truncate tabular-nums">{ay.name}</span>
                              <span className="block text-xs font-normal text-slate-500">Semester {ay.active_semester}{ay.is_active ? ' · berjalan' : ''}</span>
                            </span>
                            {selectedAcademicYear?.id === ay.id && <Check size={16} className="ml-2 shrink-0 text-slate-700" />}
                          </button>
                        ))
                      ) : (
                        <div className="px-3 py-2 text-sm text-slate-500 text-center italic">
                          Tidak ada data
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPage('PlatformSupport');
                        setProfileMenuOpen(false);
                      }}
                      className="menu-item text-blue-600"
                    >
                      <KeyRound size={14} />
                      Buka sesi bantuan lembaga
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPage('PlatformSettings');
                        setProfileMenuOpen(false);
                      }}
                      className="menu-item"
                    >
                      <Settings size={14} />
                      Kebijakan Global Platform
                    </button>
                  </div>
                )}

                <div className="p-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setPage(isSuperAdmin && !SupportSessionStore.getSession() ? 'PlatformProfil' : 'Profil');
                      setProfileMenuOpen(false);
                    }}
                    className="menu-item"
                  >
                    <UserRound size={16} className="mr-2" />
                    Profil saya
                  </button>
                  <a href="/#faq" target="_blank" rel="noreferrer" className="menu-item" onClick={() => setProfileMenuOpen(false)}>
                    <CircleHelp size={16} className="mr-2" />
                    Bantuan
                  </a>
                </div>
                {onLogout && (
                  <div className="p-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        onLogout();
                        setProfileMenuOpen(false);
                      }}
                      className="menu-item"
                    >
                      <LogOut size={16} className="mr-2" />
                      Keluar
                    </button>
                  </div>
                )}
                {/* Paket 26: merek kecil Lajnah Quran (dimatikan untuk paket white-label) */}
                {tampilkanMerek && (
                  <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 hover:text-slate-700">
                    <img src={LOGO_PRODUK} alt="" className="h-3.5 w-3.5" /> Dibuat dengan {NAMA_PRODUK}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;



import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useSupabaseData, useRiwayat } from '../hooks/useSupabaseData';
import ActionDropdown from '../components/ActionDropdown';
import Modal from '../components/Modal';
import { supabase } from '../lib/supabaseClient';
import { NotificationStore } from '../lib/NotificationStore';
import { format, startOfWeek, endOfWeek, eachDayOfInterval } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import {
  Printer,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Check,
  Plus
} from 'lucide-react';
import RekapPerSantri from './BukuAbsensiPage.rekap';
import TambahAbsensiManual from '../components/absensi/TambahAbsensiManual';
import CetakBukuAbsensi from '../components/absensi/CetakBukuAbsensi';
import { BilahHalaman, useTabelData } from '../components/ui/TabelData';
import { PageHeader } from '../components/ui/SaaSPrimitives';
import type { Page, Peran, Waktu } from '../types';
import { useBukuAbsensiPageLogika, type BukuAbsensiPageLogika, type BukuAbsensiPageProps, type StudentRow } from './BukuAbsensiPage.logika';

export * from './BukuAbsensiPage.logika';

export const BukuAbsensiPage: React.FC<BukuAbsensiPageProps> = (props) => {
  const s = useBukuAbsensiPageLogika(props);
  const { onNavigate, halaqah, santri, attendance, addAttendanceRecords, userProfile, globalWaktuHalaqah, globalAttendanceStatus, masterMarhalahs, orgName, orgLogo, loading, isAdminUser, correctionTarget, setCorrectionTarget, isSavingCorrection, setIsSavingCorrection, handleSaveCorrection, startDate, setStartDate, endDate, setEndDate, daysInRange, availableWaktuList, selectedWaktuSessions, setSelectedWaktuSessions, isWaktuDropdownOpen, setIsWaktuDropdownOpen, waktuDropdownRef, toggleWaktuSession, handleSelectAllWaktu, activeWaktuSessions, filterMarhalah, setFilterMarhalah, filterKelas, setFilterKelas, filterJenisHalaqah, setFilterJenisHalaqah, filterPeran, setFilterPeran, searchQuery, setSearchQuery, permittedHalaqah, availableMarhalahList, availableJenisHalaqahList, availableKelasList, handleResetFilters, isAnyFilterActive, sortField, setSortField, sortDirection, setSortDirection, handleSort, attendanceLookup, statusAbsensi, studentRows, renderStatusCell, calculateStudentSummary, handlePrint, lembarCetak, waktuCetak } = s;
  // Paket 23: 50 baris per halaman di layar (urutan dari judul kolom matriks); cetak tetap memuat semua baris
  const halamanBaris = useTabelData(studentRows, {
    kolom: {}, awal: null, cadangan: [],
    reset: [startDate, endDate, filterMarhalah, filterKelas, filterJenisHalaqah, filterPeran, searchQuery, sortField, sortDirection],
  });

  // Rekap per santri (pindahan dari Analitik) & tambah absensi manual
  const [tampilan, setTampilan] = useState<'matriks' | 'rekap'>('matriks');
  const [filterLanjut, setFilterLanjut] = useState(false);
  const [bukaTambah, setBukaTambah] = useState(false);
  useEffect(() => {
    // Dari Analitik › Santri perlu perhatian: buka rekap dengan nama & rentang yang sama
    try {
      const raw = sessionStorage.getItem('bukuAbsensi:rekap');
      if (!raw) return;
      sessionStorage.removeItem('bukuAbsensi:rekap');
      const x = JSON.parse(raw) as { cari?: string; mulai?: string; selesai?: string };
      if (x.mulai) setStartDate(x.mulai);
      if (x.selesai) setEndDate(x.selesai);
      if (x.cari) setSearchQuery(x.cari);
      setTampilan(x.cari ? 'matriks' : 'rekap');
    } catch { /* abaikan */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Paket 34: rincian kehadiran satu orang per tanggal & waktu (HP)
  const [rincian, setRincian] = useState<StudentRow | null>(null);
  const bukaMatriks = (baris: StudentRow) => {
    // Di HP matriks tidak tampil, jadi langsung buka rinciannya
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches) { setRincian(baris); return; }
    setSearchQuery(baris.nama);
    setTampilan('matriks');
  };

  return (
    <div className="halaman-buku space-y-5 pb-12 print:space-y-0 print:p-0">
      {/* =====================================================================
          HEADER HALAMAN
      ===================================================================== */}
      <div className="print:hidden">
        <PageHeader
          title="Buku Absensi"
          description="Rekapitulasi kehadiran santri dalam format matriks tanggal dan sesi halaqah."
          actions={
            <>
            {isAdminUser && (
              <button type="button" className="btn btn-secondary" onClick={() => setBukaTambah(true)}>
                <Plus size={15} /> Tambah absensi manual
              </button>
            )}
            <ActionDropdown
              label="Cetak"
              icon={<Printer size={15} />}
              variant="blue"
            >
              <button
                type="button"
                onClick={handlePrint}
                className="menu-item"
              >
                Cetak Data
              </button>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('CetakBukuFisik')}
                  className="menu-item border-t border-slate-100"
                >
                  Cetak Buku Fisik
                </button>
              )}
            </ActionDropdown>
            </>
          }
        />
      </div>

      {/* =====================================================================
          FILTER BAR (Seragam dengan Input Absensi: Tanpa Judul Kolom, Tinggi h-11)
          Urutan: 1. Rentang Tanggal, 2. Marhalah, 3. Kelas, 4. Jenis Halaqah, 5. Waktu, 6. Cari Nama Santri
      ===================================================================== */}
      <div className="tabs print:hidden">
        <button type="button" className={`tab ${tampilan === 'matriks' ? 'tab-aktif' : ''}`} onClick={() => setTampilan('matriks')}>Matriks tanggal</button>
        <button type="button" className={`tab ${tampilan === 'rekap' ? 'tab-aktif' : ''}`} onClick={() => setTampilan('rekap')}>Rekap per santri</button>
      </div>

      <div className="panel-filter relative z-40 print:hidden">
        <div className="grid-filter items-center">
          {/* 1. Tanggal Mulai */}
          <div className="col-span-1">
            <label className="kontrol-label"><span>Dari</span><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="kontrol-dalam" title="Tanggal Mulai" /></label>
          </div>

          {/* 2. Tanggal Selesai */}
          <div className="col-span-1">
            <label className="kontrol-label"><span>Sampai</span><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="kontrol-dalam" title="Tanggal Selesai" /></label>
          </div>

          {/* Musammi': filter peran/marhalah/kelas/jenis disembunyikan di balik satu tombol */}
          {!isAdminUser && (
            <button type="button" onClick={() => setFilterLanjut((v) => !v)} className="btn btn-secondary col-span-full sm:col-span-1">
              {filterLanjut ? 'Sembunyikan filter' : 'Filter lainnya'}
            </button>
          )}
          {(isAdminUser || filterLanjut) && <>
          {/* 3. Peran */}
          <div className="relative w-full col-span-1">
            <select
              value={filterPeran}
              onChange={e => setFilterPeran(e.target.value)}
              className="kontrol"
            >
              <option value="all">Semua Peran</option>
              <option value="Santri">Santri</option>
              <option value="Musammi">Musammi'</option>
            </select>
          </div>

          {/* 4. Marhalah */}
          <div className="relative w-full col-span-1">
            <select
              value={filterMarhalah}
              onChange={e => setFilterMarhalah(e.target.value)}
              className="kontrol"
            >
              <option value="all">Semua Marhalah</option>
              {availableMarhalahList.map(m => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Kelas */}
          <div className="relative w-full col-span-1">
            <select
              value={filterKelas}
              onChange={e => setFilterKelas(e.target.value)}
              className="kontrol"
            >
              <option value="all">Semua Kelas</option>
              {availableKelasList.map(k => (
                <option key={k} value={k}>
                  Kelas {k}
                </option>
              ))}
            </select>
          </div>

          {/* 6. Jenis Halaqah */}
          <div className="relative w-full col-span-1">
            <select
              value={filterJenisHalaqah}
              onChange={e => setFilterJenisHalaqah(e.target.value)}
              className="kontrol"
            >
              <option value="all">Semua Jenis Halaqah</option>
              {availableJenisHalaqahList.map(j => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
          </div>
          </>}

          {/* 7. Waktu (Dropdown Multiselect) */}
          <div className="col-span-1 relative z-50" ref={waktuDropdownRef}>
            <button
              type="button"
              onClick={() => setIsWaktuDropdownOpen(prev => !prev)}
              className="kontrol flex items-center justify-between gap-2 pr-9 text-left"
            >
              <span className="truncate">
                {selectedWaktuSessions.length === availableWaktuList.length
                  ? `Semua Waktu (${availableWaktuList.length})`
                  : selectedWaktuSessions.length === 0
                  ? 'Pilih Waktu...'
                  : selectedWaktuSessions.join(', ')}
              </span>
              <ChevronDown
                size={16}
                className={`absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform duration-200 ${
                  isWaktuDropdownOpen ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            {/* Menu Popover Multiselect */}
            {isWaktuDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200/90 rounded-xl shadow-xl p-2 space-y-1 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-slate-100 px-1">
                  <span className="text-xs font-semibold text-slate-500">Pilih Sesi Waktu</span>
                  <button
                    type="button"
                    onClick={handleSelectAllWaktu}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                  >
                    {selectedWaktuSessions.length === availableWaktuList.length
                      ? 'Kosongkan'
                      : 'Pilih Semua'}
                  </button>
                </div>
                <div className="space-y-0.5 max-h-48 overflow-y-auto">
                  {availableWaktuList.map(session => {
                    const isChecked = selectedWaktuSessions.includes(session);
                    return (
                      <label
                        key={session}
                        onClick={e => {
                          e.preventDefault();
                          toggleWaktuSession(session);
                        }}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-50 cursor-pointer select-none transition-colors"
                      >
                        <span className="text-slate-800 font-medium">{session}</span>
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
                            isChecked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <Check size={12} strokeWidth={3} />}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 8. Cari Nama (Santri / Musammi) */}
          <div className="relative group w-full col-span-1">
            <input
              type="text"
              placeholder="Cari nama..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="kontrol kontrol-cari"
            />
          </div>
        </div>
      </div>

      {/* =====================================================================
          TABEL MATRIKS BUKU ABSENSI TUNGGAL (TIDAK DIPISAH PER HALAQAH)
      ===================================================================== */}
      {loading ? (
        <div className="card p-12 text-center">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-slate-500">Memuat data buku absensi…</p>
        </div>
      ) : activeWaktuSessions.length === 0 ? (
        <div className="card p-12 text-center text-slate-500 text-xs">
          Silakan pilih minimal 1 sesi waktu pada filter Sesi Waktu di atas untuk menampilkan data absensi.
        </div>
      ) : studentRows.length === 0 ? (
        <div className="card p-12 text-center text-slate-500 text-xs">
          Tidak ada data santri yang sesuai dengan filter yang dipilih.
        </div>
      ) : tampilan === 'rekap' ? (
        <RekapPerSantri baris={studentRows} ringkas={calculateStudentSummary} bukaMatriks={bukaMatriks} />
      ) : (
        <>
        {/* Fase 7 · HP: ringkasan per santri sebagai kartu (matriks tanggal tampil di layar ≥ 640 px & saat cetak) */}
        <div className="sm:hidden print:hidden space-y-2">
          <p className="text-sm text-slate-500 px-1">Ringkasan kehadiran {studentRows.length} orang. Ketuk kartu untuk melihat rincian per tanggal.</p>
          {halamanBaris.isi.map((student) => {
            const summary = calculateStudentSummary(student.id, student.peran, student.halaqahId);
            return (
              <button type="button" onClick={() => setRincian(student)} key={`hp_${student.peran}_${student.id}_${student.halaqahId}`} className="card block w-full p-3.5 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 text-base truncate">{student.nama}</div>
                    <div className="text-sm text-slate-500">{student.peran} · {student.halaqahNama}{student.kelas && student.kelas !== '-' ? ` · ${student.kelas}` : ''}</div>
                  </div>
                  <div className="flex items-center gap-1 text-xl font-semibold text-slate-900 tabular-nums">{summary.percentage}%<ChevronRight size={18} className="text-slate-400" /></div>
                </div>
                <div className="mt-2.5 grid grid-cols-5 gap-1.5 text-center text-sm">
                  {([['Hadir', summary.h, 'text-emerald-600 bg-emerald-50'], ['Izin', summary.i, 'text-blue-600 bg-blue-50'], ['Sakit', summary.s, 'text-amber-600 bg-amber-50'], ['Alpa', summary.a, 'text-red-600 bg-red-50'], ['Telat', summary.t, 'text-yellow-600 bg-yellow-50']] as [string, number, string][]).map(([l, v, c]) => (
                    <div key={l} className={`rounded-lg py-1.5 ${v ? c : 'bg-slate-50 text-slate-400'}`}><div className="font-semibold tabular-nums">{v}</div><div className="text-xs">{l}</div></div>
                  ))}
                </div>
              </button>
            );
          })}
          <BilahHalaman t={halamanBaris} className="card" />
        </div>
        <div className="hidden sm:block print:hidden relative z-10 bg-white rounded-xl border border-slate-200/90 overflow-hidden print:border print:border-slate-300 print:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                {/* Header Baris 1: No, Nama Santri, Peran, Kelas, Halaqah, Header Tanggal, Header Rekapitulasi */}
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th
                    rowSpan={2}
                    className="sticky left-0 print:static print:left-auto z-20 bg-slate-100 py-3.5 px-3 text-center font-semibold text-slate-700 border-r border-slate-200 w-12 min-w-[48px] max-w-[48px] text-xs select-none"
                  >
                    No
                  </th>

                  {/* Kolom Nama Santri (Sortable) */}
                  <th
                    rowSpan={2}
                    onClick={() => handleSort('nama')}
                    className="kolom-beku sticky left-[47px] print:static print:left-auto z-20 bg-slate-100 py-3.5 px-3.5 font-semibold text-slate-800 border-r border-slate-200 min-w-[160px] lg:min-w-[180px] text-sm select-none cursor-pointer hover:bg-slate-200/70 transition-colors group print:shadow-none"
                    title="Klik untuk menyortir nama"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span>Nama</span>
                      <span
                        className={`p-0.5 rounded transition-colors ${
                          sortField === 'nama'
                            ? 'text-blue-600 bg-blue-50'
                            : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        {sortField === 'nama' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={13} strokeWidth={2.5} />
                          ) : (
                            <ArrowDown size={13} strokeWidth={2.5} />
                          )
                        ) : (
                          <ArrowUpDown size={13} />
                        )}
                      </span>
                    </div>
                  </th>

                  {/* Kolom Peran (Sortable) */}
                  <th
                    rowSpan={2}
                    onClick={() => handleSort('peran')}
                    className="py-3.5 px-3 font-semibold text-slate-800 border-r border-slate-200 w-24 text-center text-xs select-none cursor-pointer hover:bg-slate-200/70 transition-colors group"
                    title="Klik untuk menyortir peran"
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span>Peran</span>
                      <span
                        className={`p-0.5 rounded transition-colors ${
                          sortField === 'peran'
                            ? 'text-blue-600 bg-blue-50'
                            : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        {sortField === 'peran' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={13} strokeWidth={2.5} />
                          ) : (
                            <ArrowDown size={13} strokeWidth={2.5} />
                          )
                        ) : (
                          <ArrowUpDown size={13} />
                        )}
                      </span>
                    </div>
                  </th>

                  {/* Kolom Kelas (Sortable) */}
                  <th
                    rowSpan={2}
                    onClick={() => handleSort('kelas')}
                    className="py-3.5 px-3 font-semibold text-slate-800 border-r border-slate-200 w-24 text-center text-xs select-none cursor-pointer hover:bg-slate-200/70 transition-colors group"
                    title="Klik untuk menyortir kelas"
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span>Kelas</span>
                      <span
                        className={`p-0.5 rounded transition-colors ${
                          sortField === 'kelas'
                            ? 'text-blue-600 bg-blue-50'
                            : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        {sortField === 'kelas' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={13} strokeWidth={2.5} />
                          ) : (
                            <ArrowDown size={13} strokeWidth={2.5} />
                          )
                        ) : (
                          <ArrowUpDown size={13} />
                        )}
                      </span>
                    </div>
                  </th>

                  {/* Kolom Halaqah (Sortable) */}
                  <th
                    rowSpan={2}
                    onClick={() => handleSort('halaqah')}
                    className="py-3.5 px-3.5 font-semibold text-slate-800 border-r border-slate-200 min-w-[150px] text-xs select-none cursor-pointer hover:bg-slate-200/70 transition-colors group"
                    title="Klik untuk menyortir halaqah"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span>Halaqah</span>
                      <span
                        className={`p-0.5 rounded transition-colors ${
                          sortField === 'halaqah'
                            ? 'text-blue-600 bg-blue-50'
                            : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                      >
                        {sortField === 'halaqah' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp size={13} strokeWidth={2.5} />
                          ) : (
                            <ArrowDown size={13} strokeWidth={2.5} />
                          )
                        ) : (
                          <ArrowUpDown size={13} />
                        )}
                      </span>
                    </div>
                  </th>

                  {/* Header Tanggal */}
                  {daysInRange.map((day, idx) => (
                    <th
                      key={idx}
                      colSpan={activeWaktuSessions.length}
                      className="py-2.5 px-2 text-center font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap bg-slate-100"
                    >
                      <div className="text-xs font-semibold text-slate-800">
                        {format(day, 'EEE', { locale: localeId })}
                      </div>
                      <div className="text-xs font-medium text-slate-500">
                        {format(day, 'dd/MM')}
                      </div>
                    </th>
                  ))}

                  {/* Header Ringkasan */}
                  <th
                    colSpan={6}
                    className="py-3.5 px-3 text-center font-semibold text-slate-800 bg-slate-100 text-xs"
                  >
                    Rekapitulasi
                  </th>
                </tr>

                {/* Header Baris 2: Sub-kolom Sesi Waktu & Sub-kolom Ringkasan */}
                <tr className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                  {daysInRange.map((_, dayIdx) =>
                    activeWaktuSessions.map((session, sIdx) => (
                      <th
                        key={`${dayIdx}_${sIdx}`}
                        className="py-2 px-1 text-center border-r border-slate-200 min-w-[32px]"
                        title={session}
                      >
                        {session.substring(0, 3)}
                      </th>
                    ))
                  )}

                  {/* Sub-kolom Ringkasan */}
                  <th className="py-2 px-1.5 text-center font-semibold text-emerald-800 border-r border-slate-200 w-8 text-xs">
                    H
                  </th>
                  <th className="py-2 px-1.5 text-center font-semibold text-blue-800 border-r border-slate-200 w-8 text-xs">
                    I
                  </th>
                  <th className="py-2 px-1.5 text-center font-semibold text-amber-800 border-r border-slate-200 w-8 text-xs">
                    S
                  </th>
                  <th className="py-2 px-1.5 text-center font-semibold text-red-800 border-r border-slate-200 w-8 text-xs">
                    A
                  </th>
                  <th className="py-2 px-1.5 text-center font-semibold text-yellow-800 border-r border-slate-200 w-8 text-xs">
                    T
                  </th>
                  <th className="py-2 px-2 text-center font-semibold text-slate-800 w-12 text-xs">%</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {halamanBaris.isi.map((student, sIdx) => {
                  const summary = calculateStudentSummary(student.id, student.peran, student.halaqahId);

                  return (
                    <tr
                      key={`${student.peran}_${student.id}_${student.halaqahId}`}
                      className="group hover:bg-slate-50/70 transition-colors text-slate-800"
                    >
                      {/* Nomor Urut */}
                      <td className="sticky left-0 print:static print:left-auto z-20 bg-white group-hover:bg-slate-50 py-3 px-2.5 text-center text-slate-500 border-r border-slate-100 text-sm w-12 min-w-[48px] max-w-[48px] transition-colors">
                        {halamanBaris.nomor(sIdx)}
                      </td>

                      {/* Nama */}
                      <td className="kolom-beku sticky left-[47px] print:static print:left-auto z-20 bg-white group-hover:bg-slate-50 py-3 px-3.5 font-semibold text-slate-900 border-r border-slate-100 max-w-[200px] leading-snug lg:max-w-none lg:whitespace-nowrap text-sm print:shadow-none transition-colors">
                        {student.nama}
                      </td>

                      {/* Peran */}
                      <td className="py-3 px-2.5 text-center border-r border-slate-100 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                            student.peran === 'Musammi'
                              ? 'bg-purple-100 text-purple-800 border border-purple-200'
                              : 'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {student.peran}
                        </span>
                      </td>

                      {/* Kelas */}
                      <td className="py-3 px-2.5 text-center text-slate-600 border-r border-slate-100 text-xs font-medium whitespace-nowrap">
                        {student.kelas}
                      </td>

                      {/* Halaqah */}
                      <td className="py-3 px-3.5 text-slate-600 border-r border-slate-100 text-xs font-medium whitespace-nowrap">
                        {student.halaqahNama}
                      </td>

                      {/* Sel Kehadiran Tiap Hari & Sesi */}
                      {daysInRange.map((day, dayIdx) =>
                        activeWaktuSessions.map((session, sessIdx) => {
                          const dateStr = format(day, 'yyyy-MM-dd');
                          const existingSt = statusAbsensi(student.id, student.peran, student.halaqahId, dateStr, session);

                          return (
                            <td
                              key={`${dayIdx}_${sessIdx}`}
                              onClick={() => {
                                if (!isAdminUser) return;
                                setCorrectionTarget({
                                  student,
                                  dateStr,
                                  session,
                                  currentStatus: existingSt,
                                  newStatus: existingSt || (globalAttendanceStatus?.[0] || 'Hadir'),
                                  reason: ''
                                });
                              }}
                              title={
                                isAdminUser
                                  ? `Klik untuk koreksi kehadiran ${student.nama} (${dateStr} - ${session})`
                                  : undefined
                              }
                              className={`py-2.5 px-1 text-center border-r border-slate-100 min-w-[32px] ${
                                isAdminUser ? 'cursor-pointer hover:bg-blue-50/70 transition-colors' : ''
                              }`}
                            >
                              {renderStatusCell(student.id, student.peran, student.halaqahId, day, session)}
                            </td>
                          );
                        })
                      )}

                      {/* Rekapitulasi: Hadir, Izin, Sakit, Alpa, Terlambat, Persentase */}
                      <td className="py-3 px-1.5 text-center font-semibold text-emerald-700 bg-emerald-50/30 border-r border-slate-100 text-xs">
                        {summary.h}
                      </td>
                      <td className="py-3 px-1.5 text-center font-semibold text-blue-700 bg-blue-50/30 border-r border-slate-100 text-xs">
                        {summary.i}
                      </td>
                      <td className="py-3 px-1.5 text-center font-semibold text-amber-700 bg-amber-50/30 border-r border-slate-100 text-xs">
                        {summary.s}
                      </td>
                      <td className="py-3 px-1.5 text-center font-semibold text-red-700 bg-red-50/30 border-r border-slate-100 text-xs">
                        {summary.a}
                      </td>
                      <td className="py-3 px-1.5 text-center font-semibold text-yellow-700 bg-yellow-50/30 border-r border-slate-100 text-xs">
                        {summary.t}
                      </td>
                      <td className="py-3 px-2 text-center font-semibold text-slate-900 bg-slate-50/50 text-xs">
                        {summary.percentage}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <BilahHalaman t={halamanBaris} />
        </div>
        </>
      )}

      {/* HP: rincian kehadiran satu orang per tanggal & waktu */}
      <Modal isOpen={Boolean(rincian)} onClose={() => setRincian(null)} title={rincian ? rincian.nama : ''}>
        {rincian && (() => { const r = calculateStudentSummary(rincian.id, rincian.peran, rincian.halaqahId); return (
          <div className="space-y-3">
            <div className="text-sm text-slate-500">{rincian.peran} · {rincian.halaqahNama}{rincian.kelas && rincian.kelas !== '-' ? ` · ${rincian.kelas}` : ''} · kehadiran {r.percentage}%</div>
            <div className="text-sm text-slate-600">{r.h} hadir · {r.i} izin · {r.s} sakit · {r.a} alpa · {r.t} telat</div>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {daysInRange.map((day) => { const ds = format(day, 'yyyy-MM-dd'); return (
                <div key={ds} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="text-sm text-slate-700">{format(day, 'EEE, d MMM', { locale: localeId })}</div>
                  <div className="flex gap-1.5">
                    {activeWaktuSessions.map((w) => (
                      <button key={w} type="button" disabled={!isAdminUser} onClick={() => { const st = statusAbsensi(rincian.id, rincian.peran, rincian.halaqahId, ds, w); setCorrectionTarget({ student: rincian, dateStr: ds, session: w, currentStatus: st, newStatus: st || (globalAttendanceStatus?.[0] || 'Hadir'), reason: '' }); }} className="flex w-10 flex-col items-center gap-0.5">
                        <span className="text-xs text-slate-400">{w.slice(0, 3)}</span>{renderStatusCell(rincian.id, rincian.peran, rincian.halaqahId, day, w)}
                      </button>
                    ))}
                  </div>
                </div>
              ); })}
            </div>
            {isAdminUser && <p className="keterangan">Ketuk status untuk mengoreksi.</p>}
          </div>
        ); })()}
      </Modal>

      {/* Modal Koreksi Kehadiran Teraudit (Admin) */}
      <Modal
        isOpen={Boolean(correctionTarget)}
        onClose={() => setCorrectionTarget(null)}
        title="Koreksi Kehadiran Buku Absensi (Teraudit)"
      >
        {correctionTarget && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Peserta:</span>
                <span className="font-semibold text-slate-900">
                  {correctionTarget.student.nama} ({correctionTarget.student.peran})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Halaqah:</span>
                <span className="font-medium text-slate-800">{correctionTarget.student.halaqahNama}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal & Sesi:</span>
                <span className="font-semibold text-slate-800">
                  {correctionTarget.dateStr} — {correctionTarget.session}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status Saat Ini:</span>
                <span className="font-semibold text-slate-700">
                  {correctionTarget.currentStatus || 'Belum diisi (-)'}
                </span>
              </div>
            </div>

            <div>
              <label className="field-label">
                Status Kehadiran Baru
              </label>
              <select
                value={correctionTarget.newStatus}
                onChange={e =>
                  setCorrectionTarget(prev => (prev ? { ...prev, newStatus: e.target.value } : null))
                }
                className="field"
              >
                {(globalAttendanceStatus?.length
                  ? globalAttendanceStatus
                  : ['Hadir', 'Izin', 'Sakit', 'Alpa', 'Terlambat']
                ).map(st => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">
                Alasan Koreksi (Wajib untuk Audit Log) <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={3}
                value={correctionTarget.reason}
                onChange={e =>
                  setCorrectionTarget(prev => (prev ? { ...prev, reason: e.target.value } : null))
                }
                placeholder="Contoh: Koreksi berdasarkan surat keterangan dokter / konfirmasi musyrif..."
                className="field min-h-[84px] py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="btn btn-secondary btn-sm"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!correctionTarget.reason.trim() || isSavingCorrection}
                onClick={handleSaveCorrection}
                className="btn btn-primary btn-sm"
              >
                {isSavingCorrection ? 'Menyimpan...' : 'Simpan Koreksi & Catat Audit'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <CetakBukuAbsensi lembar={lembarCetak} orgName={orgName} orgLogo={orgLogo}
        dicetakOleh={(userProfile as { full_name?: string } | null)?.full_name || null} dicetakPada={waktuCetak} />

      <TambahAbsensiManual buka={bukaTambah} onTutup={() => setBukaTambah(false)} halaqahDiizinkan={permittedHalaqah as never} />
    </div>
  );
};

export default BukuAbsensiPage;

// Dipecah otomatis dari BukuAbsensiPage.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen BukuAbsensiPage.
// Ubah perilaku di sini; tampilan ada di BukuAbsensiPage.tsx.
import { kunciAbsensi } from '../lib/bukuAbsensi';
import { awalJendelaOperasional } from '../hooks/useSupabaseData.absensi';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { susunLembar, type HalaqahBuku, type LembarBuku } from '../lib/cetakBukuAbsensi';
import { useSupabaseData, useRiwayat } from '../hooks/useSupabaseData';
import ActionDropdown from '../components/ActionDropdown';
import Modal from '../components/Modal';
import { supabase } from '../lib/supabaseClient';
import { NotificationStore } from '../lib/NotificationStore';
import { format, startOfWeek, endOfWeek, eachDayOfInterval } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import {
  Printer,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Check
} from 'lucide-react';
import type { Page, Peran, Waktu } from '../types';



export interface BukuAbsensiPageProps {
  onNavigate?: (page: Page) => void;
}

export interface StudentRow {
  id: number;
  nama: string;
  kelas: string;
  halaqahId: number;
  halaqahNama: string;
  halaqahJenis: string;
  marhalah: string;
  peran: string;
}

export function useBukuAbsensiPageLogika({ onNavigate }: BukuAbsensiPageProps) {
  const {
    halaqah,
    santri,
    attendance,
    addAttendanceRecords,
    userProfile,
    globalWaktuHalaqah,
    globalJenisHalaqah,
    globalAttendanceStatus,
    masterMarhalahs,
    orgName,
    orgLogo,
    loading
  } = useSupabaseData();

  const isAdminUser = userProfile?.role === 'admin' || userProfile?.role === 'superadmin';
  const [correctionTarget, setCorrectionTarget] = useState<{
    student: StudentRow;
    dateStr: string;
    session: string;
    currentStatus: string;
    newStatus: string;
    reason: string;
  } | null>(null);
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);

  const handleSaveCorrection = async () => {
    if (!correctionTarget || !correctionTarget.newStatus || !correctionTarget.reason.trim()) return;
    setIsSavingCorrection(true);
    try {
      await addAttendanceRecords([
        {
          date: correctionTarget.dateStr,
          waktu: correctionTarget.session as Waktu,
          personId: correctionTarget.student.id,
          peran: correctionTarget.student.peran as Peran,
          status: correctionTarget.newStatus as any,
          halaqahId: correctionTarget.student.halaqahId
        }
      ], correctionTarget.reason.trim());

      // Audit Log dicatat server (rpc_record_attendance → correct_attendance), tidak perlu insert dari browser.

      NotificationStore.addNotification(
        `Koreksi kehadiran ${correctionTarget.student.nama} (${correctionTarget.dateStr} - ${correctionTarget.session}) berhasil disimpan & dicatat di Audit Log.`,
        'success'
      );
      setCorrectionTarget(null);
    } catch (err: any) {
      NotificationStore.addNotification(err?.message || 'Gagal menyimpan koreksi absensi.', 'error');
    } finally {
      setIsSavingCorrection(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 1. RENTANG TANGGAL (Dari Tanggal s.d. Sampai Tanggal Saja)
  // ---------------------------------------------------------------------------
  const [startDate, setStartDate] = useState<string>(() => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 });
    return format(monday, 'yyyy-MM-dd');
  });

  const [endDate, setEndDate] = useState<string>(() => {
    const sunday = endOfWeek(new Date(), { weekStartsOn: 1 });
    return format(sunday, 'yyyy-MM-dd');
  });

  // Kinerja: absensi 14 hari terakhir sudah termuat saat aplikasi dibuka. Riwayat semester (berat)
  // hanya diunduh bila rentang yang dipilih mulai sebelum jendela itu.
  useRiwayat({ aktif: Boolean(startDate) && startDate < awalJendelaOperasional() });

  const daysInRange: Date[] = useMemo(() => {
    if (!startDate || !endDate) return [new Date()];
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return [new Date()];
    if (s > e) return [s];
    return eachDayOfInterval({ start: s, end: e });
  }, [startDate, endDate]);

  // ---------------------------------------------------------------------------
  // 2. SESI WAKTU (Dropdown Multiselect, Default Terpilih Semua)
  // ---------------------------------------------------------------------------
  const [filterMarhalah, setFilterMarhalah] = useState<string>('all');
  const [filterKelas, setFilterKelas] = useState<string>('all');
  const [filterJenisHalaqah, setFilterJenisHalaqah] = useState<string>('all');
  // Tahap 1: waktu dari referensi lembaga + waktu lama yang masih ada di jadwal halaqah.
  // Bila Jenis halaqah (atau Marhalah) dipilih, hanya waktu yang tertaut ke halaqah jenis/marhalah itu yang tampil.
  const availableWaktuList: string[] = useMemo(() => {
    let aktif = (halaqah || []).filter(h => h.is_active !== false && !h.is_archived);
    // Musammi': hanya waktu yang dipakai halaqahnya sendiri (Paket 6).
    const isMusammi = userProfile?.role === 'musammi';
    if (isMusammi) aktif = aktif.filter(h => Boolean(h.musammi?.user_id && userProfile?.id && h.musammi.user_id === userProfile.id));
    const tersaring = isMusammi || filterJenisHalaqah !== 'all' || filterMarhalah !== 'all';
    if (tersaring) {
      const dipakai = new Set<string>();
      aktif.filter(h => (filterJenisHalaqah === 'all' || (h.jenis || '') === filterJenisHalaqah)
        && (filterMarhalah === 'all' || h.marhalah === filterMarhalah))
        .forEach(h => (h.waktu || []).forEach(w => { if (w) dipakai.add(w); }));
      const urut = (globalWaktuHalaqah || []).filter(w => dipakai.has(w));
      dipakai.forEach(w => { if (!urut.includes(w)) urut.push(w); });
      return urut;
    }
    const list = [...(globalWaktuHalaqah || [])];
    aktif.forEach(h => (h.waktu || []).forEach(w => { if (w && !list.includes(w)) list.push(w); }));
    return list;
  }, [globalWaktuHalaqah, halaqah, filterJenisHalaqah, filterMarhalah, userProfile]);

  const [selectedWaktuSessions, setSelectedWaktuSessions] = useState<string[]>([]);

  // Default: semua waktu terpilih begitu referensi termuat, dan dipilih ulang semuanya
  // setiap kali daftar waktu berubah (mis. Jenis halaqah diganti)
  const kunciWaktu = availableWaktuList.join('|');
  useEffect(() => {
    setSelectedWaktuSessions(availableWaktuList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciWaktu]);

  const [isWaktuDropdownOpen, setIsWaktuDropdownOpen] = useState(false);
  const waktuDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        waktuDropdownRef.current &&
        !waktuDropdownRef.current.contains(event.target as Node)
      ) {
        setIsWaktuDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleWaktuSession = (waktu: string) => {
    setSelectedWaktuSessions(prev => {
      if (prev.includes(waktu)) {
        return prev.filter(w => w !== waktu);
      } else {
        return [...prev, waktu];
      }
    });
  };

  const handleSelectAllWaktu = () => {
    if (selectedWaktuSessions.length === availableWaktuList.length) {
      setSelectedWaktuSessions([]);
    } else {
      setSelectedWaktuSessions([...availableWaktuList]);
    }
  };

  const activeWaktuSessions = useMemo(() => {
    return availableWaktuList.filter(w => selectedWaktuSessions.includes(w));
  }, [availableWaktuList, selectedWaktuSessions]);

  // ---------------------------------------------------------------------------
  // 3. FILTER-FILTER: Marhalah, Kelas, Jenis Halaqah, Pencarian
  // ---------------------------------------------------------------------------
  const [filterPeran, setFilterPeran] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Batasi halaqah berdasarkan role user (wajib via user_id sesuai Blueprint Fase 2)
  const permittedHalaqah = useMemo(() => {
    if (!halaqah) return [];
    const active = halaqah.filter(h => h.is_active !== false);
    if (userProfile?.role === 'musammi') {
      return active.filter(h =>
        Boolean(h.musammi?.user_id && userProfile.id && h.musammi.user_id === userProfile.id)
      );
    }
    return active;
  }, [halaqah, userProfile]);

  // Daftar opsi Marhalah unik
  const availableMarhalahList = useMemo(() => {
    const setM = new Set<string>();
    if (masterMarhalahs && masterMarhalahs.length > 0) {
      masterMarhalahs.forEach((m) => {
        if (m.nama) setM.add(m.nama);
      });
    }
    (permittedHalaqah || []).forEach(h => {
      if (h.marhalah) setM.add(h.marhalah);
    });
    (santri || []).forEach(s => {
      if (s.marhalah) setM.add(s.marhalah);
    });
    return Array.from(setM).filter(Boolean).sort();
  }, [masterMarhalahs, permittedHalaqah, santri]);

  // Daftar opsi Jenis Halaqah unik
  const availableJenisHalaqahList = useMemo(() => {
    // Jenis dari halaqah yang ada, urut sesuai referensi lembaga
    const setJ = new Set<string>();
    (permittedHalaqah || []).forEach(h => {
      if (h.jenis) setJ.add(h.jenis);
    });
    const urut = (globalJenisHalaqah || []).filter(j => setJ.has(j));
    setJ.forEach(j => { if (!urut.includes(j)) urut.push(j); });
    return urut;
  }, [permittedHalaqah, globalJenisHalaqah]);

  // Daftar opsi Kelas unik
  const availableKelasList = useMemo(() => {
    const setKelas = new Set<string>();
    (santri || []).filter(s => filterMarhalah === 'all' || s.marhalah === filterMarhalah).forEach(s => {
      if (s.kelas && s.kelas !== '-') {
        setKelas.add(s.kelas);
      }
    });
    return Array.from(setKelas).sort();
  }, [santri, filterMarhalah]);
  // Tahap 3: Kelas mengikuti Marhalah
  useEffect(() => {
    if (filterKelas !== 'all' && !availableKelasList.includes(filterKelas)) setFilterKelas('all');
  }, [availableKelasList, filterKelas]);

  // Reset all filters to default
  const handleResetFilters = () => {
    const monday = startOfWeek(new Date(), { weekStartsOn: 1 });
    const sunday = endOfWeek(new Date(), { weekStartsOn: 1 });
    setStartDate(format(monday, 'yyyy-MM-dd'));
    setEndDate(format(sunday, 'yyyy-MM-dd'));
    setSelectedWaktuSessions([...availableWaktuList]);
    setFilterMarhalah('all');
    setFilterKelas('all');
    setFilterJenisHalaqah('all');
    setFilterPeran('all');
    setSearchQuery('');
  };

  const isAnyFilterActive = useMemo(() => {
    return (
      filterKelas !== 'all' ||
      filterMarhalah !== 'all' ||
      filterJenisHalaqah !== 'all' ||
      filterPeran !== 'all' ||
      searchQuery.trim() !== '' ||
      selectedWaktuSessions.length !== availableWaktuList.length
    );
  }, [
    filterKelas,
    filterMarhalah,
    filterJenisHalaqah,
    filterPeran,
    searchQuery,
    selectedWaktuSessions,
    availableWaktuList
  ]);

  // ---------------------------------------------------------------------------
  // 4. SORTING: Paket 23 · default nama A–Z (urut per halaqah tinggal klik judul kolom Halaqah)
  // ---------------------------------------------------------------------------
  const [sortField, setSortField] = useState<'nama' | 'kelas' | 'halaqah' | 'peran'>('nama');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: 'nama' | 'kelas' | 'halaqah' | 'peran') => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // ---------------------------------------------------------------------------
  // 5. PEMETAAN DATA ABSENSI (Lookup Map O(1))
  // ---------------------------------------------------------------------------
  // Absensi disimpan per sesi halaqah. Kunci memuat halaqah agar santri yang ikut dua halaqah
  // tidak menampilkan status halaqah lain di barisnya. Catatan lama tanpa halaqah memakai kunci tanpa halaqah.
  const attendanceLookup = useMemo(() => {
    const map = new Map<string, string>();
    (attendance || []).forEach(rec => {
      if (rec.date && rec.personId && rec.waktu) {
        const dateKey = rec.date.length >= 10 ? rec.date.substring(0, 10) : rec.date;
        const peranKey = rec.peran || 'Santri';
        const st = rec.status || 'Hadir';
        if (rec.halaqahId !== null && rec.halaqahId !== undefined) {
          map.set(kunciAbsensi(rec.personId, peranKey, rec.halaqahId, dateKey, rec.waktu), st);
        } else {
          const tanpaHalaqah = kunciAbsensi(rec.personId, peranKey, null, dateKey, rec.waktu);
          if (!map.has(tanpaHalaqah)) map.set(tanpaHalaqah, st);
        }
      }
    });
    return map;
  }, [attendance]);

  const statusAbsensi = (personId: number, peran: string, halaqahId: number | null, dateStr: string, session: string) =>
    attendanceLookup.get(kunciAbsensi(personId, peran, halaqahId, dateStr, session))
    || attendanceLookup.get(kunciAbsensi(personId, peran, null, dateStr, session))
    || '';

  // ---------------------------------------------------------------------------
  // 6. DAFTAR SANTRI & MUSAMMI SATU TABEL TUNGGAL (DENGAN FILTER & SORTIR)
  // ---------------------------------------------------------------------------
  const studentRows: StudentRow[] = useMemo(() => {
    const list: StudentRow[] = [];
    const seenKey = new Set<string>();
    const q = searchQuery.toLowerCase().trim();

    permittedHalaqah.forEach(h => {
      // Filter Jenis Halaqah
      const hJenis = h.jenis || '';
      if (filterJenisHalaqah !== 'all' && hJenis !== filterJenisHalaqah) {
        return;
      }

      // 1. Musammi (jika ada dan sesuai filter peran)
      if (h.musammi && (filterPeran === 'all' || filterPeran === 'Musammi')) {
        const mMarhalah = h.marhalah || '-';
        const matchesMarhalah =
          filterMarhalah === 'all' ||
          mMarhalah === filterMarhalah ||
          h.marhalah === filterMarhalah;
        const matchesKelas = filterKelas === 'all';
        const matchesQuery = !q || h.musammi.nama.toLowerCase().includes(q);

        if (matchesMarhalah && matchesKelas && matchesQuery) {
          const uniqueKey = `Musammi_${h.musammi.id}_${h.id}`;
          if (!seenKey.has(uniqueKey)) {
            seenKey.add(uniqueKey);
            list.push({
              id: h.musammi.id,
              nama: h.musammi.nama,
              kelas: '-',
              halaqahId: h.id,
              halaqahNama: h.nama,
              halaqahJenis: hJenis,
              marhalah: mMarhalah,
              peran: 'Musammi'
            });
          }
        }
      }

      // 2. Santri
      if (filterPeran === 'all' || filterPeran === 'Santri') {
        (h.santri || []).forEach((s) => {
          // Filter Marhalah (cocokkan santri marhalah atau halaqah marhalah)
          const sMarhalah = s.marhalah || h.marhalah || '-';
          if (
            filterMarhalah !== 'all' &&
            sMarhalah !== filterMarhalah &&
            h.marhalah !== filterMarhalah
          ) {
            return;
          }

          // Filter Kelas
          const sKelas = s.kelas || '-';
          if (filterKelas !== 'all' && sKelas !== filterKelas) {
            return;
          }

          // Pencarian Nama Santri
          if (q && !s.nama.toLowerCase().includes(q)) {
            return;
          }

          const uniqueKey = `Santri_${s.id}_${h.id}`;
          if (!seenKey.has(uniqueKey)) {
            seenKey.add(uniqueKey);
            list.push({
              id: s.id,
              nama: s.nama,
              kelas: sKelas,
              halaqahId: h.id,
              halaqahNama: h.nama,
              halaqahJenis: hJenis,
              marhalah: sMarhalah,
              peran: 'Santri'
            });
          }
        });
      }
    });

    // Urutkan data berdasarkan sortField dan sortDirection (Default urut per halaqah)
    return list.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'halaqah') {
        comparison = a.halaqahNama.localeCompare(b.halaqahNama, 'id');
        if (comparison === 0) {
          if (a.peran !== b.peran) {
            comparison = a.peran === 'Musammi' ? -1 : 1;
          } else {
            comparison = a.nama.localeCompare(b.nama, 'id');
          }
        }
      } else if (sortField === 'nama') {
        comparison = a.nama.localeCompare(b.nama, 'id') || a.halaqahNama.localeCompare(b.halaqahNama, 'id', { numeric: true });
      } else if (sortField === 'kelas') {
        comparison = a.kelas.localeCompare(b.kelas, 'id', { numeric: true });
      } else if (sortField === 'peran') {
        comparison = a.peran.localeCompare(b.peran, 'id');
        if (comparison === 0) {
          comparison = a.nama.localeCompare(b.nama, 'id');
        }
      }

      // Jika sama, urutkan sekunder berdasarkan nama santri
      if (comparison === 0 && sortField !== 'nama') {
        comparison = a.nama.localeCompare(b.nama, 'id');
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [
    permittedHalaqah,
    filterJenisHalaqah,
    filterMarhalah,
    filterKelas,
    filterPeran,
    searchQuery,
    sortField,
    sortDirection
  ]);

  // Render badge status cell
  const renderStatusCell = (personId: number, peran: string, halaqahId: number | null, date: Date, session: string) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const status = statusAbsensi(personId, peran, halaqahId, dateStr, session);

    if (!status) {
      return <span className="text-slate-300 font-normal">-</span>;
    }

    const sLower = status.toLowerCase();
    if (sLower === 'hadir') {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-800">
          H
        </span>
      );
    }
    if (sLower === 'izin') {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-blue-100 text-blue-800">
          I
        </span>
      );
    }
    if (sLower === 'sakit') {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-amber-100 text-amber-800">
          S
        </span>
      );
    }
    if (sLower === 'alpa' || sLower === 'alpha') {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-red-100 text-red-800">
          A
        </span>
      );
    }
    if (sLower === 'terlambat') {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-yellow-100 text-yellow-800">
          T
        </span>
      );
    }

    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-semibold bg-slate-100 text-slate-800">
        {status.charAt(0).toUpperCase()}
      </span>
    );
  };

  // Ringkasan per santri / musammi
  const calculateStudentSummary = (personId: number, peran: string, halaqahId: number | null = null) => {
    let h = 0,
      i = 0,
      s = 0,
      a = 0,
      t = 0;

    daysInRange.forEach(d => {
      const dateStr = format(d, 'yyyy-MM-dd');
      activeWaktuSessions.forEach(sess => {
        const st = statusAbsensi(personId, peran, halaqahId, dateStr, sess);
        if (st) {
          const stL = st.toLowerCase();
          if (stL === 'hadir') h++;
          else if (stL === 'izin') i++;
          else if (stL === 'sakit') s++;
          else if (stL === 'alpa' || stL === 'alpha') a++;
          else if (stL === 'terlambat') t++;
        }
      });
    });

    const totalRecorded = h + i + s + a + t;
    // Kehadiran = hadir + terlambat (sama dengan Analitik)
    const percentage = totalRecorded > 0 ? Math.round(((h + t) / totalRecorded) * 100) : 0;

    return { h, i, s, a, t, totalRecorded, percentage };
  };

  // Paket 22: cetak memakai tata letak khusus (matriks per halaqah, A4 mendatar), disusun saat akan dicetak.
  const [lembarCetak, setLembarCetak] = useState<LembarBuku[]>([]);
  const [waktuCetak, setWaktuCetak] = useState<Date>(() => new Date());
  const siapkanCetak = useCallback(() => {
    flushSync(() => {
      setWaktuCetak(new Date());
      setLembarCetak(susunLembar({
        baris: studentRows,
        halaqah: permittedHalaqah as unknown as HalaqahBuku[],
        tanggal: daysInRange.map((d) => format(d, 'yyyy-MM-dd')),
        waktuAktif: activeWaktuSessions,
        status: (id, peran, hid, tgl, w) => statusAbsensi(id, peran, hid, tgl, w),
      }));
    });
  }, [studentRows, permittedHalaqah, daysInRange, activeWaktuSessions, attendanceLookup]);
  // Ctrl+P / menu Cetak browser juga memakai tata letak cetak
  useEffect(() => {
    window.addEventListener('beforeprint', siapkanCetak);
    return () => window.removeEventListener('beforeprint', siapkanCetak);
  }, [siapkanCetak]);
  const handlePrint = () => {
    siapkanCetak();
    window.print();
  };
  return { onNavigate, halaqah, santri, attendance, addAttendanceRecords, userProfile, globalWaktuHalaqah, globalAttendanceStatus, masterMarhalahs, orgName, orgLogo, loading, isAdminUser, correctionTarget, setCorrectionTarget, isSavingCorrection, setIsSavingCorrection, handleSaveCorrection, startDate, setStartDate, endDate, setEndDate, daysInRange, availableWaktuList, selectedWaktuSessions, setSelectedWaktuSessions, isWaktuDropdownOpen, setIsWaktuDropdownOpen, waktuDropdownRef, toggleWaktuSession, handleSelectAllWaktu, activeWaktuSessions, filterMarhalah, setFilterMarhalah, filterKelas, setFilterKelas, filterJenisHalaqah, setFilterJenisHalaqah, filterPeran, setFilterPeran, searchQuery, setSearchQuery, permittedHalaqah, availableMarhalahList, availableJenisHalaqahList, availableKelasList, handleResetFilters, isAnyFilterActive, sortField, setSortField, sortDirection, setSortDirection, handleSort, attendanceLookup, statusAbsensi, studentRows, renderStatusCell, calculateStudentSummary, handlePrint, lembarCetak, waktuCetak };
}

export type BukuAbsensiPageLogika = ReturnType<typeof useBukuAbsensiPageLogika>;

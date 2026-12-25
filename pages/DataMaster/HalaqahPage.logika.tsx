// Dipecah otomatis dari HalaqahPage.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen HalaqahPage.
// Ubah perilaku di sini; tampilan ada di HalaqahPage.tsx.
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown from '../../components/ActionDropdown';
import SantriMultiSelect from '../../components/SantriMultiSelect';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { HalaqahType, Marhalah, Waktu, Halaqah, Santri } from '../../types';
import { samaJenis, waktuDariTeks, kunciJenisHalaqah } from '../../lib/referensiHalaqah';
import { halaqahAktif } from '../../lib/statusAktif';
import {   Plus, Trash, Users, Edit, ArrowLeft, X, Search, Upload, Download, FileSpreadsheet, FileText, Save, CheckSquare, Square, Clock, ChevronDown, Hash, Check, ChevronRight, RefreshCw , Calendar  } from 'lucide-react';
import { useLocation, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { supabase } from '../../lib/supabaseClient';
import { StatusBadge, LoadingState } from '../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { WaktuDropdown, SearchableMusammiSelect } from './HalaqahPage.pilihan';
import { rencanaAnggota, type RencanaAnggota } from '../../lib/rencanaAnggota';
import type { HalaqahArsip } from '../../components/halaqah/ArsipHalaqahDialog';
import { KOLOM_HALAQAH, periksaHalaqah, type DataHalaqahImpor } from '../../lib/imporHalaqah';
import { type BarisImpor, type HasilSimpanBaris } from '../../lib/pratinjauImpor';
import { pesanErrorRamah } from '../../lib/pesanError';
import { useTabelData } from '../../components/ui/TabelData';
export * from './HalaqahPage.pilihan';

export function useHalaqahPageLogika() {
    const location = useLocation();
    const { halaqahId } = useParams<{ halaqahId?: string }>();
    const { halaqah: halaqahAktifCtx, halaqahSemua, musammi, santri, addHalaqah, deleteHalaqah, deleteHalaqahBatch, restoreHalaqah, updateHalaqah, addSantriToHalaqah, keluarkanSantri, mutasiSantri, assignHalaqahMusammi, fetchData, loading, error, getOrgId, globalMarhalahs, globalJenisHalaqah, globalWaktuHalaqah, masterMarhalahs, masterKelasRelasi, setModeHalaqah, sessionSlots } = useSupabaseData();
    // Halaman pengelolaan: semua halaqah (filter status Aktif/Diarsipkan); pemeriksaan mutasi memakai yang aktif saja
    const halaqah = halaqahSemua;
    const { selectedAcademicYear } = useAcademicYear();
    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // State
    const [activeViewTab, setActiveViewTab] = useState<'groups' | 'schedule'>(() =>
        location.pathname.includes('/schedule') ? 'schedule' : 'groups'
    );
    const [selectedHalaqah, setSelectedHalaqah] = useState<Halaqah | null>(null);
    const [modalType, setModalType] = useState<'create' | 'edit' | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (location.pathname.includes('/schedule')) {
            setActiveViewTab('schedule');
        }
    }, [location.pathname]);

    useEffect(() => {
        if (halaqahId && halaqah.length > 0) {
            const target = halaqah.find((h) => String(h.id) === String(halaqahId));
            if (target) setSelectedHalaqah(target);
        }
    }, [halaqahId, halaqah]);
    
    // Manage Status State
    const [manageStatusModalOpen, setManageStatusModalOpen] = useState(false);
    const [manageStatusType, setManageStatusType] = useState<'mutasi' | 'keluar'>('mutasi');
    const [manageSantriId, setManageSantriId] = useState<number | null>(null);
    const [manageTargetHalaqahId, setManageTargetHalaqahId] = useState<string>('');
    const [manageDate, setManageDate] = useState<string>(new Date().toISOString().split('T')[0]);

    // Detail Tab State & Historical Roster Date Filter (Fase 4 Section 4)
    const [showRiwayat, setShowRiwayat] = useState(false);
    const [rosterAsOfDate, setRosterAsOfDate] = useState<string>('');

    // Musammi Assignment Modal State (Primary & Substitute - Fase 4 Section 5)
    const [musammiModalOpen, setMusammiModalOpen] = useState(false);
    const [musammiAssignType, setMusammiAssignType] = useState<'primary' | 'substitute'>('substitute');
    const [musammiAssignId, setMusammiAssignId] = useState<string>('');
    const [musammiValidFrom, setMusammiValidFrom] = useState<string>(new Date().toISOString().split('T')[0]);
    const [musammiValidTo, setMusammiValidTo] = useState<string>('');
    const [musammiAssignNotes, setMusammiAssignNotes] = useState<string>('');

    // Bulk Selection & Pagination State
    const [selectedHalaqahIds, setSelectedHalaqahIds] = useState<number[]>([]);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const itemsPerPage = 25;

    // Archive filter
    const [filterStatus, setFilterStatus] = useState<'Aktif' | 'Diarsipkan' | 'Semua'>('Aktif');
    // Paket 20 · dialog berbasis janji: arsip (keluarkan santri), pulihkan, konfirmasi anggota
    const [dialogArsip, setDialogArsip] = useState<{ halaqah: HalaqahArsip[]; selesai: (tanggal: string | null) => void } | null>(null);
    const [dialogPulih, setDialogPulih] = useState<{ nama: string; jumlah: number; selesai: (h: { kembalikan: boolean; tanggal: string } | null) => void } | null>(null);
    const [dialogAnggota, setDialogAnggota] = useState<{ halaqah: string; jenis: string | null; rencana: RencanaAnggota; selesai: (tanggal: string | null) => void } | null>(null);
    const mintaArsip = (h: HalaqahArsip[]) => new Promise<string | null>((selesai) => setDialogArsip({ halaqah: h, selesai: (t) => { setDialogArsip(null); selesai(t); } }));
    const mintaPulih = (nama: string, jumlah: number) => new Promise<{ kembalikan: boolean; tanggal: string } | null>((selesai) => setDialogPulih({ nama, jumlah, selesai: (x) => { setDialogPulih(null); selesai(x); } }));
    const mintaKonfirmasiAnggota = (halaqahNama: string, jenis: string | null, rencana: RencanaAnggota) =>
        new Promise<string | null>((selesai) => setDialogAnggota({ halaqah: halaqahNama, jenis, rencana, selesai: (t) => { setDialogAnggota(null); selesai(t); } }));
    const jumlahAnggotaAktif = (id: number) => {
        const h = halaqah.find((x) => x.id === id);
        return h ? (h.active_santri || h.santri || []).length : 0;
    };
    const hariIniStr = () => new Date().toISOString().slice(0, 10);

    // Form
    const [newHalaqahName, setNewHalaqahName] = useState('');
    const [noUrut, setNoUrut] = useState<number>(999);
    const [selectedMusammiId, setSelectedMusammiId] = useState('');
    const [selectedJenis, setSelectedJenis] = useState<string>('');
    const [selectedMode, setSelectedMode] = useState<'harian' | 'rekap'>('harian');
    const [selectedMarhalah, setSelectedMarhalah] = useState<string>('');
    const [selectedWaktu, setSelectedWaktu] = useState<string[]>([]); 
    const [selectedSantriIds, setSelectedSantriIds] = useState<number[]>([]);
    
    // Custom Type
    const [isCustomJenis, setIsCustomJenis] = useState(false);
    const [customJenisName, setCustomJenisName] = useState('');

    // Filters
    const [filterJenis, setFilterJenis] = useState<string>('all');
    const [filterMarhalah, setFilterMarhalah] = useState<string | 'all'>('all');
    const [filterSearch, setFilterSearch] = useState('');

    const availableTypes = useMemo(() => {
        // Urutan mengikuti referensi jenis di Pengaturan; jenis lama yang belum ada di referensi menyusul
        const types: string[] = [...globalJenisHalaqah];
        halaqah.forEach(h => { if (h.jenis && !types.some(t => samaJenis(t, h.jenis))) types.push(h.jenis); });
        return types;
    }, [halaqah, globalJenisHalaqah]);

    // Bentrok dihitung server (rpc_jadwal_bentrok) — aturan yang sama dengan halaman Sesi Halaqah:
    // musammi' & santri hanya bentrok di dua halaqah SAMA jenis; daftar pengganti tidak dihitung.
    const [bentrokServer, setBentrokServer] = useState<{ jenis: string; nama: string; waktu: string; halaqah_nama: string[] }[] | null>(null);
    useEffect(() => {
        let batal = false;
        (async () => {
            try {
                const orgId = await getOrgId();
                if (!orgId) return;
                const { data, error } = await (supabase as any).rpc('rpc_jadwal_bentrok', { p_org: orgId });
                if (!batal) setBentrokServer(error || !Array.isArray(data) ? null : data);
            } catch { if (!batal) setBentrokServer(null); }
        })();
        return () => { batal = true; };
    }, [halaqahAktifCtx, getOrgId]);

    // Deteksi Bentrok Jadwal Otomatis (Musammi & Santri di Waktu Sesi yang Sama)
    const scheduleAnalysis = useMemo(() => {
        const activeHalaqahs = halaqah.filter((h) => halaqahAktif(h));
        const timeSlots = globalWaktuHalaqah;

        const musammiConflicts: { waktu: string; musammiName: string; halaqahNames: string[] }[] = [];
        const santriConflicts: { waktu: string; santriName: string; halaqahNames: string[] }[] = [];
        const bySlot: Record<string, Halaqah[]> = {};

        timeSlots.forEach((slot) => {
            const groupsInSlot = activeHalaqahs.filter((h) => (h.waktu || []).includes(slot as Waktu));
            bySlot[slot] = groupsInSlot;

            // Cek bentrok Musammi
            const musammiMap = new Map<string, { name: string; groups: string[] }>();
            // Cek bentrok Santri
            const santriMap = new Map<string, { name: string; groups: string[] }>();

            groupsInSlot.forEach((g) => {
                // Musammi' & santri hanya bentrok bila dua halaqahnya SAMA jenis (beda jenis = bukan bentrok).
                // Daftar pengganti tidak dihitung: pengganti hanya cadangan, bukan sedang mengajar.
                const kunciJenis = kunciJenisHalaqah(g);
                if (g.musammi?.id) {
                    const kunciM = `${g.musammi.id}|${kunciJenis}`;
                    const existing = musammiMap.get(kunciM) || { name: g.musammi.nama, groups: [] };
                    if (!existing.groups.includes(g.nama)) existing.groups.push(g.nama);
                    musammiMap.set(kunciM, existing);
                }
                (g.active_santri || g.santri || []).forEach((s) => {
                    const kunci = `${s.id}|${kunciJenis}`;
                    const existingS = santriMap.get(kunci) || { name: s.nama, groups: [] };
                    if (!existingS.groups.includes(g.nama)) existingS.groups.push(g.nama);
                    santriMap.set(kunci, existingS);
                });
            });

            musammiMap.forEach((val) => {
                if (val.groups.length > 1) {
                    musammiConflicts.push({ waktu: slot, musammiName: val.name, halaqahNames: val.groups });
                }
            });
            santriMap.forEach((val) => {
                if (val.groups.length > 1) {
                    santriConflicts.push({ waktu: slot, santriName: val.name, halaqahNames: val.groups });
                }
            });
        });

        // Hasil server dipakai bila tersedia (sumber yang sama dengan halaman Sesi Halaqah)
        if (bentrokServer) {
            const namaWaktu = (w: string) => sessionSlots.find((x: any) => x.code === w)?.name || w;
            const dari = (j: string) => bentrokServer.filter((b) => b.jenis === j)
                .map((b) => ({ waktu: namaWaktu(b.waktu), halaqahNames: b.halaqah_nama || [] }));
            const mc = dari('musammi').map((x, i) => ({ ...x, musammiName: bentrokServer.filter((b) => b.jenis === 'musammi')[i].nama }));
            const sc = dari('santri').map((x, i) => ({ ...x, santriName: bentrokServer.filter((b) => b.jenis === 'santri')[i].nama }));
            return { timeSlots, bySlot, musammiConflicts: mc, santriConflicts: sc, totalConflicts: mc.length + sc.length };
        }

        return {
            timeSlots,
            bySlot,
            musammiConflicts,
            santriConflicts,
            totalConflicts: musammiConflicts.length + santriConflicts.length,
        };
    }, [halaqah, globalWaktuHalaqah, bentrokServer, sessionSlots]);

    // Initial value setting for create flow
    useEffect(() => {
        if (modalType === 'create') {
            setSelectedMarhalah(globalMarhalahs[0] || '');
            setSelectedJenis(availableTypes[0] || '');
            setSelectedMode('harian');
            if (globalWaktuHalaqah.length > 0) {
                // Determine implicit defaults based on time if possible, or just the first time
                setSelectedWaktu([globalWaktuHalaqah[0]]);
            }
        }
    }, [modalType, availableTypes, globalWaktuHalaqah]);

    const filteredHalaqah = useMemo(() => {
        return halaqah.filter(h => {
            if (filterStatus === 'Aktif' && !halaqahAktif(h)) return false;
            if (filterStatus === 'Diarsipkan' && halaqahAktif(h)) return false;
            if (filterJenis !== 'all' && h.jenis !== filterJenis) return false;
            if (filterMarhalah !== 'all') {
                const targetMarhalahId = masterMarhalahs?.find((m) => m.nama === filterMarhalah)?.id;
                if (h.marhalah !== filterMarhalah && h.marhalah_id !== targetMarhalahId) return false;
            }
            if (filterSearch && !h.nama.toLowerCase().includes(filterSearch.toLowerCase()) && !h.musammi.nama.toLowerCase().includes(filterSearch.toLowerCase())) return false;
            return true;
        }).sort((a,b) => {
            // Sort: No Urut (Primary) -> Jenis -> Marhalah -> Nama
            if ((a.no_urut || 999) !== (b.no_urut || 999)) return (a.no_urut || 999) - (b.no_urut || 999);
            if (a.jenis !== b.jenis) return (a.jenis || '').localeCompare(b.jenis || '');
            const marhalahOrder = globalMarhalahs;
            const mIdxA = marhalahOrder.indexOf(a.marhalah);
            const mIdxB = marhalahOrder.indexOf(b.marhalah);
            if (mIdxA !== mIdxB) return mIdxA - mIdxB;
            return (a.nama || '').localeCompare(b.nama || '');
        });
    }, [halaqah, filterJenis, filterMarhalah, filterSearch, filterStatus]);

    // Reset selection & page when filters change
    useEffect(() => {
        setSelectedHalaqahIds([]);
        setCurrentPage(1);
    }, [filterJenis, filterMarhalah, filterSearch, filterStatus]);

    const totalPages = Math.max(1, Math.ceil(filteredHalaqah.length / itemsPerPage));
    const paginatedHalaqah = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage;
        return filteredHalaqah.slice(start, start + itemsPerPage);
    }, [filteredHalaqah, currentPage]);

    // Santri list for selection
    const availableSantri = useMemo(() => {
        const targetMarhalah = (modalType === 'edit' && selectedHalaqah) ? selectedMarhalah : selectedMarhalah;
        return santri.filter(s => s.marhalah === targetMarhalah);
    }, [santri, modalType, selectedMarhalah, selectedHalaqah]);

    // --- BULK ACTION HANDLERS ---
    
    // Paket 23: urut nama A–Z bawaan, sortir per kolom, 50 baris per halaman
    const tabel = useTabelData(filteredHalaqah, {
      kolom: {
        nama: (h) => h.nama, no: (h) => h.no_urut ?? null, jenis: (h) => h.jenis,
        musammi: (h) => h.musammi?.nama, waktu: (h) => (h.waktu || []).join(', '),
      },
      reset: [filterStatus, filterJenis, filterMarhalah, filterSearch],
    });
    const toggleSelectAll = () => {
        if (selectedHalaqahIds.length === filteredHalaqah.length && filteredHalaqah.length > 0) {
            setSelectedHalaqahIds([]);
        } else {
            setSelectedHalaqahIds(filteredHalaqah.map(h => h.id));
        }
    };

    const toggleSelectRow = (id: number) => {
        setSelectedHalaqahIds(prev => 
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    const handleBulkDelete = async () => {
        if (selectedHalaqahIds.length === 0) return;
        const tanggal = await mintaArsip(selectedHalaqahIds.map((id) => ({ id, nama: halaqah.find((h) => h.id === id)?.nama || `#${id}`, jumlahSantri: jumlahAnggotaAktif(id) })));
        if (!tanggal) return;
        setIsSubmitting(true);
        try {
            const r = await deleteHalaqahBatch(selectedHalaqahIds, tanggal);
            setSelectedHalaqahIds([]);
            NotificationStore.addNotification(`${r.halaqah} halaqah diarsipkan${r.santri ? `, ${r.santri} santri dikeluarkan` : ''}.`, "success");
        } catch (e: any) {
            NotificationStore.addNotification("Gagal mengarsipkan beberapa data: " + e.message, "error");
        } finally {
            setIsSubmitting(false);
        }
    };

    // --- EXISTING HANDLERS ---

    const openEditModal = () => {
        if (!selectedHalaqah) return;
        setNewHalaqahName(selectedHalaqah.nama);
        setNoUrut(selectedHalaqah.no_urut || 999);
        setSelectedMusammiId(String(selectedHalaqah.musammi.id));
        setSelectedJenis(selectedHalaqah.jenis);
        setSelectedMode(selectedHalaqah.recording_mode === 'rekap' ? 'rekap' : 'harian');
        setSelectedMarhalah(selectedHalaqah.marhalah);
        setSelectedWaktu(selectedHalaqah.waktu || []); // Load existing times
        setSelectedSantriIds(selectedHalaqah.santri.map(s => s.id));
        setModalType('edit');
    };

    const toggleWaktuSelection = (w: Waktu) => {
        setSelectedWaktu(prev => 
            prev.includes(w) ? prev.filter(item => item !== w) : [...prev, w]
        );
    };

    const handleCreate = async () => {
        setIsSubmitting(true);
        try {
            if (!newHalaqahName) throw new Error("Nama wajib diisi");
            if (!selectedMusammiId) throw new Error("Pilih Musammi'");
            if (selectedWaktu.length === 0) throw new Error("Pilih setidaknya satu waktu halaqah.");
            
            const finalJenis = isCustomJenis ? customJenisName : selectedJenis;
            const namaSantri = (id: number) => santri.find((x) => x.id === id)?.nama || `Santri #${id}`;
            const ringkas = halaqahAktifCtx.map((h) => ({ id: h.id, nama: h.nama, jenis: h.jenis, jenis_id: (h as any).jenis_id ?? null, santri: h.active_santri || h.santri || [] }));
            const rencana = rencanaAnggota({ targetId: null, jenis: finalJenis, dipilih: selectedSantriIds, sekarang: [], halaqahAktif: ringkas, namaSantri });
            let tanggal = hariIniStr();
            if (rencana.tambah.length) {
                const t = await mintaKonfirmasiAnggota(newHalaqahName, finalJenis || null, rencana);
                if (!t) return;
                tanggal = t;
            }

            const m_id = masterMarhalahs?.find((m) => m.nama === selectedMarhalah)?.id || null;
            const idBaru = await addHalaqah({
                marhalah_id: m_id,
                nama: newHalaqahName,
                musammi_id: parseInt(selectedMusammiId),
                santri: [],
                marhalah: selectedMarhalah,
                jenis: finalJenis,
                waktu: selectedWaktu,
                no_urut: noUrut,
                recording_mode: selectedMode
            });
            // Paket 20: anggota lewat server — santri dari halaqah berjenis sama dipindahkan, bukan tercatat ganda
            if (idBaru && rencana.tambah.length) await addSantriToHalaqah(idBaru, rencana.tambah.map((x) => x.id), tanggal);
            setModalType(null);
            NotificationStore.addNotification("Berhasil membuat halaqah baru dan menambahkan anggota santri.", "success");
        } catch (e: any) { 
            console.error(e);
            if (e.message?.includes('duplicate key value') && e.message?.includes('halaqah_pkey')) {
                NotificationStore.addNotification("TERJADI ERROR SEQUENCE DATABASE (ID Konflik). Silakan jalankan script 'fix_id_sequences.sql' di SQL Editor Supabase.", "error");
            } else {
                NotificationStore.addNotification(e.message, "error"); 
            }
        }
        finally { setIsSubmitting(false); }
    };

    const handleUpdateHalaqahSubmit = async () => {
        if (!selectedHalaqah) return;
        setIsSubmitting(true);
        try {
            const finalJenis = isCustomJenis ? customJenisName : selectedJenis;
            if (selectedWaktu.length === 0) throw new Error("Pilih setidaknya satu waktu halaqah.");

            await updateHalaqah(selectedHalaqah.id, {
                nama: newHalaqahName,
                musammi_id: parseInt(selectedMusammiId, 10),
                marhalah: selectedMarhalah,
                jenis: finalJenis,
                waktu: selectedWaktu,
                no_urut: noUrut
            });
            // Mode pencatatan lewat RPC (periode berjalan tetap memakai mode sebelumnya)
            if ((selectedHalaqah.recording_mode === 'rekap' ? 'rekap' : 'harian') !== selectedMode) {
                await setModeHalaqah(selectedHalaqah.id, selectedMode);
                NotificationStore.addNotification(`Mode ${selectedMode === 'rekap' ? 'Rekap' : 'Harian'} berlaku mulai periode berikutnya.`, 'success');
            }

            const currentIds = (selectedHalaqah.active_santri || selectedHalaqah.santri).map(s => s.id);
            const namaSantri = (id: number) => santri.find((x) => x.id === id)?.nama || [...(selectedHalaqah.active_santri || selectedHalaqah.santri)].find((x) => x.id === id)?.nama || `Santri #${id}`;
            const ringkas = halaqahAktifCtx.map((h) => ({ id: h.id, nama: h.nama, jenis: h.jenis, jenis_id: (h as any).jenis_id ?? null, santri: h.active_santri || h.santri || [] }));
            const rencana = rencanaAnggota({ targetId: selectedHalaqah.id, jenis: finalJenis, dipilih: selectedSantriIds, sekarang: currentIds, halaqahAktif: ringkas, namaSantri });
            if (rencana.tambah.length || rencana.keluar.length) {
                const tanggal = await mintaKonfirmasiAnggota(newHalaqahName || selectedHalaqah.nama, finalJenis || null, rencana);
                if (tanggal) {
                    // Paket 20: satu panggilan server — tambah, pindah (jenis sama), keluarkan; dulu santri baru gagal tersimpan
                    await addSantriToHalaqah(selectedHalaqah.id, rencana.tambah.map((x) => x.id), tanggal, rencana.keluar.map((x) => x.id), false);
                } else {
                    NotificationStore.addNotification('Data halaqah tersimpan. Perubahan anggota dibatalkan.', 'info');
                }
            }

            await fetchData({ tanpaAbsensi: true });
            setModalType(null);
            NotificationStore.addNotification("Berhasil menyimpan perubahan dan memperbarui data anggota santri.", "success");
        } catch (e: any) {
            NotificationStore.addNotification(e.message || "Gagal memperbarui data halaqah.", "error");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleAssignMusammiSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedHalaqah || !musammiAssignId || !musammiValidFrom) {
            NotificationStore.addNotification("Pilih Musammi' dan tanggal mulai berlaku.", "error");
            return;
        }
        if (musammiValidTo && musammiValidTo < musammiValidFrom) {
            NotificationStore.addNotification("Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.", "error");
            return;
        }
        setIsSubmitting(true);
        try {
            const res = await assignHalaqahMusammi({
                halaqahId: selectedHalaqah.id,
                musammiId: parseInt(musammiAssignId, 10),
                assignmentType: musammiAssignType,
                validFrom: musammiValidFrom,
                validTo: musammiValidTo || null,
                notes: musammiAssignNotes.trim() || null,
            });
            setMusammiModalOpen(false);
            if (res?.has_schedule_conflict && (res?.conflicts || []).length > 0) {
                const conflictNames = (res.conflicts || []).map((c) => c.halaqah_nama).join(', ');
                NotificationStore.addNotification(
                    `Penugasan Musammi disimpan, namun terdeteksi irisan jadwal dengan halaqah: ${conflictNames}.`,
                    'info'
                );
            } else {
                NotificationStore.addNotification(
                    `Penugasan Musammi ${musammiAssignType === 'primary' ? 'Utama' : 'Pengganti'} berhasil disimpan.`,
                    'success'
                );
            }
        } catch (err: any) {
            NotificationStore.addNotification(err.message || "Gagal menyimpan penugasan Musammi'.", "error");
        } finally {
            setIsSubmitting(false);
        }
    };

    React.useEffect(() => {
        if(selectedHalaqah) {
            const found = halaqah.find(h => h.id === selectedHalaqah.id);
            if(found) setSelectedHalaqah(found);
        }
    }, [halaqah]);

    const handleDelete = async (id: number) => {
        const nama = halaqah.find((h) => h.id === id)?.nama || 'halaqah ini';
        const tanggal = await mintaArsip([{ id, nama, jumlahSantri: jumlahAnggotaAktif(id) }]);
        if (!tanggal) return;
        try {
            const r = await deleteHalaqah(id, tanggal);
            if(selectedHalaqah?.id === id) setSelectedHalaqah(null);
            NotificationStore.addNotification(`Halaqah diarsipkan${r.santri ? `, ${r.santri} santri dikeluarkan` : ''}.`, "info");
        } catch { /* pesan sudah ditampilkan */ }
    };

    const handleRestore = async (id: number) => {
        const nama = halaqah.find((h) => h.id === id)?.nama || 'halaqah ini';
        const { count } = await (supabase as any).from('halaqah_arsip_anggota').select('student_id', { count: 'exact', head: true })
            .eq('halaqah_id', id).is('dipulihkan_pada', null);
        const pilihan = await mintaPulih(nama, Number(count) || 0);
        if (!pilihan) return;
        try {
            const r = await restoreHalaqah(id, pilihan.kembalikan, pilihan.tanggal);
            if(selectedHalaqah?.id === id) setSelectedHalaqah(null);
            const lewat = r.dilewati?.length ? ` ${r.dilewati.length} santri dilewati (${r.dilewati.slice(0, 3).map((x) => `${x.nama}: ${x.alasan}`).join('; ')}${r.dilewati.length > 3 ? '; …' : ''}).` : '';
            NotificationStore.addNotification(`Halaqah aktif kembali${r.dikembalikan ? `, ${r.dikembalikan} santri dikembalikan` : ''}.${lewat}`, "success");
        } catch (e: any) { NotificationStore.addNotification(`Gagal memulihkan halaqah: ${e?.message || e}`, 'error'); }
    };

    const openManageStatusModal = (santriId: number) => {
        setManageSantriId(santriId);
        setManageTargetHalaqahId('');
        setManageDate(new Date().toISOString().split('T')[0]);
        setManageStatusType('mutasi');
        setManageStatusModalOpen(true);
    };

    const handleManageStatusSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedHalaqah || !manageSantriId || !manageDate) {
            NotificationStore.addNotification("Harap lengkapi semua data.", "error");
            return;
        }

        if (manageDate > hariIniStr()) {
            NotificationStore.addNotification("Tanggal tidak boleh setelah hari ini.", "error");
            return;
        }
        const masuk = (selectedHalaqah.active_santri || selectedHalaqah.santri || []).find((x: any) => x.id === manageSantriId) as any;
        if (masuk?.valid_from && manageDate < masuk.valid_from) {
            NotificationStore.addNotification(`Tanggal tidak boleh sebelum santri masuk halaqah ini (${masuk.valid_from}).`, "error");
            return;
        }

        if (manageStatusType === 'mutasi' && !manageTargetHalaqahId) {
            NotificationStore.addNotification("Pilih halaqah tujuan.", "error");
            return;
        }

        try {
            setIsSubmitting(true);
            if (manageStatusType === 'mutasi') {
                await mutasiSantri(manageSantriId, selectedHalaqah.id, parseInt(manageTargetHalaqahId), manageDate);
                NotificationStore.addNotification("Santri berhasil dipindahkan!", "success");
            } else {
                await keluarkanSantri(selectedHalaqah.id, manageSantriId, manageDate);
                NotificationStore.addNotification("Santri berhasil dikeluarkan dari halaqah.", "success");
            }
            await fetchData({ tanpaAbsensi: true });
            setManageStatusModalOpen(false);
            setManageSantriId(null);
        } catch (err: any) {
            console.error(err);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Import/Export Logic
    // Paket 10 · template satu baris per santri, pratinjau impor, simpan per halaqah.
    const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<DataHalaqahImpor>[] | null>(null);
    /** Paket 20: tanggal masuk anggota hasil impor (sekali untuk seluruh berkas). */
    const [tanggalImpor, setTanggalImpor] = useState(() => new Date().toISOString().slice(0, 10));
    // Paket 20: ringkasan impor per halaqah (baru/diperbarui, santri ditambah/dipindah, galat)
    const ringkasImpor = useMemo(() => {
      const m = new Map<string, { nama: string; baru: boolean; tambah: number; pindah: number; galat: number }>();
      (pratinjauImpor || []).forEach((b) => {
        const nama = String(b.tampil['Nama Halaqah'] || '').trim(); if (!nama) return;
        const r = m.get(nama.toLowerCase()) || { nama, baru: b.status === 'baru', tambah: 0, pindah: 0, galat: 0 };
        if (b.status === 'galat') r.galat += 1;
        else if (b.data?.santriId && !b.data.sudahAnggota) { r.tambah += 1; if (b.data.pindahDari) r.pindah += 1; }
        if (b.status === 'perbarui') r.baru = false;
        m.set(nama.toLowerCase(), r);
      });
      return [...m.values()];
    }, [pratinjauImpor]);
    const handleDownloadTemplate = () => {
        const contohJenis = globalJenisHalaqah[0] || '';
        const contohMarhalah = globalMarhalahs[0] || '';
        const contohWaktu = globalWaktuHalaqah.slice(0, 2).map((w) => sessionSlots.find((x: any) => x.code === w)?.name || w).join(', ');
        const m = musammi[0];
        const sx = santri.slice(0, 2);
        const data = [
            { 'Nama Halaqah': 'Halaqah 1', 'No Urut': '1', Jenis: contohJenis, Marhalah: contohMarhalah, Waktu: contohWaktu, "Musammi'": m?.kode || m?.nama || 'Ustadz Fulan', 'ID Santri': sx[0]?.id || '', 'NIS Santri': sx[0]?.kode || '', 'Nama Santri': sx[0]?.nama || 'Santri A' },
            { 'Nama Halaqah': 'Halaqah 1', 'No Urut': '', Jenis: '', Marhalah: '', Waktu: '', "Musammi'": '', 'ID Santri': sx[1]?.id || '', 'NIS Santri': sx[1]?.kode || '', 'Nama Santri': sx[1]?.nama || 'Santri B' },
        ];
        const panduan = [
            { Kolom: 'Nama Halaqah', Keterangan: 'Wajib di setiap baris. Satu baris = satu santri anggota.' },
            { Kolom: "No Urut, Jenis, Marhalah, Waktu, Musammi'", Keterangan: 'Cukup diisi di baris pertama halaqah tersebut.' },
            { Kolom: 'Jenis', Keterangan: `Pilihan: ${globalJenisHalaqah.join(', ') || '-'}` },
            { Kolom: 'Marhalah', Keterangan: `Pilihan: ${globalMarhalahs.join(', ') || '-'}` },
            { Kolom: 'Waktu', Keterangan: `Pisahkan dengan koma. Pilihan: ${globalWaktuHalaqah.map((w) => sessionSlots.find((x: any) => x.code === w)?.name || w).join(', ') || '-'}` },
            { Kolom: "Musammi'", Keterangan: "Kode atau nama persis seperti di Data Musammi'." },
            { Kolom: 'ID Santri / NIS Santri', Keterangan: 'Isi salah satu (lebih pasti daripada nama). Bila keduanya diisi, harus santri yang sama.' },
        ];
        panduan.push(
            { Kolom: 'Satu santri, beberapa halaqah', Keterangan: 'Boleh, asal jenis halaqahnya berbeda. Bila santri sudah di halaqah lain berjenis SAMA, ia dipindahkan ke halaqah di file ini.' },
            { Kolom: 'Halaqah yang sudah ada', Keterangan: 'Dikenali dari namanya. Kolom yang dikosongkan tidak mengubah data lama. Santri yang tidak ada di file TIDAK dikeluarkan.' },
            { Kolom: 'Daftar Santri / Daftar Musammi\'', Keterangan: 'Lembar bantuan: salin ID/NIS dan nama dari sana agar tidak salah ketik.' },
        );
        // Lembar bantuan: data yang sudah ada di aplikasi (santri aktif & musammi')
        const daftarSantri = [...santri].sort((a, b) => String(a.kelas || '').localeCompare(String(b.kelas || '')) || a.nama.localeCompare(b.nama))
            .map((x) => ({ 'ID Santri': x.id, 'NIS Santri': x.kode || '', 'Nama Santri': x.nama, Marhalah: x.marhalah || '', Kelas: x.kelas || '' }));
        const daftarMusammi = [...musammi].sort((a, b) => a.nama.localeCompare(b.nama)).map((x) => ({ "Musammi'": x.kode || x.nama, 'Nama lengkap': x.nama }));
        import('../../lib/excel').then(({ unduhExcel }) => unduhExcel([
            { nama: 'Data Halaqah', data, lebar: [18, 9, 14, 14, 18, 20, 10, 12, 22] },
            { nama: 'Panduan', data: panduan, lebar: [32, 70] },
            { nama: 'Daftar Santri', data: daftarSantri.length ? daftarSantri : [{ 'ID Santri': '', 'NIS Santri': '', 'Nama Santri': '', Marhalah: '', Kelas: '' }], lebar: [10, 14, 28, 14, 12] },
            { nama: "Daftar Musammi'", data: daftarMusammi.length ? daftarMusammi : [{ "Musammi'": '', 'Nama lengkap': '' }], lebar: [18, 28] },
        ], 'template_import_halaqah.xlsx')).catch(() => NotificationStore.addNotification('Gagal membuat template Excel.', 'error'));
    };

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
            if (!selectedAcademicYear) { NotificationStore.addNotification('Pilih tahun ajaran terlebih dahulu', 'error'); return; }
            const rows = await parseSpreadsheet(file);
            // Paket 20: hanya halaqah AKTIF yang boleh dituju (arsip = is_active false ATAU is_archived)
            const aktif = halaqah.filter((h) => halaqahAktif(h));
            const arsip = halaqah.filter((h) => !halaqahAktif(h)).map((h) => h.nama);
            const halaqahSantri = new Map<number, { nama: string; jenis: string | null }[]>();
            aktif.forEach((h) => (h.active_santri || h.santri || []).forEach((x) => halaqahSantri.set(x.id, [...(halaqahSantri.get(x.id) || []), { nama: h.nama, jenis: h.jenis || null }])));
            setTanggalImpor(new Date().toISOString().slice(0, 10));
            setPratinjauImpor(periksaHalaqah(rows, {
                arsip,
                halaqah: aktif.map((h) => ({ id: h.id, nama: h.nama, jenis: h.jenis || null, marhalah: h.marhalah || null, santri: (h.active_santri || h.santri || []).map((x) => ({ id: x.id })) })),
                musammi: musammi.map((x) => ({ id: x.id, nama: x.nama, kode: x.kode })),
                santri: santri.map((x) => ({ id: x.id, nama: x.nama, kode: x.kode })),
                halaqahSantri, jenis: globalJenisHalaqah, marhalah: globalMarhalahs,
                waktuDariTeks: (t) => waktuDariTeks(sessionSlots, t),
            }));
        } catch (e: any) { NotificationStore.addNotification(`File tidak bisa dibaca: ${e?.message || e}`, 'error'); }
        finally { if (fileInputRef.current) fileInputRef.current.value = ''; }
    };

    const simpanImporHalaqah = async (baris: BarisImpor[], lapor: (n: number) => void): Promise<HasilSimpanBaris[]> => {
        const orgId = await getOrgId();
        const tahunId = selectedAcademicYear?.id;
        const kelompok = new Map<string, BarisImpor<DataHalaqahImpor>[]>();
        (baris as BarisImpor<DataHalaqahImpor>[]).forEach((b) => kelompok.set(b.data!.kunci, [...(kelompok.get(b.data!.kunci) || []), b]));
        const hasil: HasilSimpanBaris[] = [];
        for (const daftar of kelompok.values()) {
            const d = daftar[0].data!;
            let halaqahId = d.halaqahId;
            try {
                const lama = halaqahId ? halaqah.find((h) => h.id === halaqahId) : undefined;
                const isi: Record<string, unknown> = { marhalah: d.marhalah, jenis: d.jenis, academic_year_id: tahunId };
                if (!d.noUrutKosong || !halaqahId) isi.no_urut = d.noUrut;
                if (d.waktu.length) isi.waktu = d.waktu;
                if (halaqahId) {
                    const { error } = await supabase.from('halaqah').update(isi as any).eq('id', halaqahId).eq('organization_id', orgId);
                    if (error) throw error;
                } else {
                    const { data, error } = await supabase.from('halaqah').insert({
                        ...isi, organization_id: orgId, nama: d.nama, musammi_id: d.musammiId, waktu: d.waktu.length ? d.waktu : globalWaktuHalaqah.slice(0, 1),
                    } as any).select('id').single();
                    if (error) throw error;
                    halaqahId = (data as any).id;
                }
                // Paket 20: musammi' lewat penugasan (riwayat tercatat, penugasan lama ditutup) — dulu kolomnya ditimpa langsung
                const musammiLama = lama ? Number((lama as any).musammi_id ?? lama.musammi?.id ?? 0) : 0;
                if (!lama || musammiLama !== d.musammiId) {
                    await assignHalaqahMusammi({ halaqahId: halaqahId!, musammiId: d.musammiId, assignmentType: 'primary', validFrom: tanggalImpor });
                }
            } catch (e) {
                const pesan = `Halaqah gagal disimpan: ${pesanErrorRamah(e)}`;
                daftar.forEach((b) => hasil.push({ no: b.no, ok: false, pesan }));
                lapor(hasil.length);
                continue;
            }
            // Paket 20: anggota lewat server — jenis sama dipindahkan, jenis lain dibiarkan; tanggal dari pratinjau
            const tambahIds = [...new Set(daftar.filter((b) => b.data!.santriId && !b.data!.sudahAnggota).map((b) => b.data!.santriId!))];
            const galatAnggota = new Map<number, string>();
            if (tambahIds.length) {
                try { await addSantriToHalaqah(halaqahId!, tambahIds, tanggalImpor, [], false); }
                catch (e) {
                    const pesan = `Santri gagal ditambahkan: ${pesanErrorRamah(e)}`;
                    daftar.filter((b) => b.data!.santriId && !b.data!.sudahAnggota).forEach((b) => galatAnggota.set(b.no, pesan));
                }
            }
            daftar.forEach((b) => hasil.push(galatAnggota.has(b.no) ? { no: b.no, ok: false, pesan: galatAnggota.get(b.no) } : { no: b.no, ok: true }));
            lapor(hasil.length);
        }
        await fetchData({ tanpaAbsensi: true });
        return hasil;
    };

    const getDetailedExportData = () => {
        const rows: Record<string, string>[] = [];
        const namaWaktu = (w: string) => sessionSlots.find((x: any) => x.code === w)?.name || w;
        filteredHalaqah.forEach((h) => {
            const dasar = {
                'Nama Halaqah': h.nama, 'No Urut': String((h as any).no_urut ?? ''), Jenis: h.jenis || '', Marhalah: h.marhalah || '',
                Waktu: (h.waktu || []).map(namaWaktu).join(', '), "Musammi'": h.musammi?.kode || h.musammi?.nama || '',
            };
            if (!h.santri?.length) rows.push({ ...dasar, 'ID Santri': '', 'NIS Santri': '', 'Nama Santri': '', Kelas: '' });
            h.santri.forEach((x, i) => rows.push({
                ...(i === 0 ? dasar : { 'Nama Halaqah': h.nama, 'No Urut': '', Jenis: '', Marhalah: '', Waktu: '', "Musammi'": '' }),
                'ID Santri': String(x.id), 'NIS Santri': x.kode || '', 'Nama Santri': x.nama, Kelas: x.kelas || '',
            }));
        });
        return rows;
    };

    const handleExportExcel = () => exportToExcel(getDetailedExportData(), 'Data_Halaqah_Lengkap');
    const handleExportPDF = () => {
        const data = getDetailedExportData();
        const columns = ['Nama Halaqah', 'Waktu', "Musammi'", 'NIS / ID', 'Nama Santri', 'Kelas'];
        const rows = data.map(d => [d['Nama Halaqah'], d['Waktu'], d["Musammi'"], d['NIS Santri'] || d['ID Santri'], d['Nama Santri'], d['Kelas']]);
        exportToPDF("Data Halaqah Lengkap", columns, rows, "Data_Halaqah_Lengkap");
    };

    // Fase 8b: hook tidak boleh mengembalikan JSX langsung; komponen membaca __berhenti/__kembali
    if (loading) return { __berhenti: true, __kembali: <LoadingState label="Memuat data…" /> } as any;
    if (error) return { __berhenti: true, __kembali: <p className="text-error">{error}</p> } as any;

    // Common Form Content for both Add and Edit
    const renderFormContent = (isEdit: boolean) => (
        <div className="flex flex-col gap-5">
            {/* Section 1: Identitas */}
            <div className="bg-white p-1">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    {/* No Urut (Small) & Nama Halaqah (Wide) */}
                    <div className="md:col-span-3">
                        <label className="field-label">No. Urut</label>
                        <div className="relative">
                            <Hash size={14} className="absolute left-3 top-2.5 text-slate-400" />
                            <input type="number" placeholder="999" className="w-full border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition-all py-2 pl-9 pr-3" value={noUrut} onChange={e => setNoUrut(parseInt(e.target.value))} />
                        </div>
                    </div>
                    <div className="md:col-span-9">
                        <label className="field-label">Nama Halaqah <span className="text-red-500">*</span></label>
                        <input type="text" placeholder="Contoh: Halaqah Abu Bakar" className="w-full border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition-all py-2 px-3 placeholder:text-slate-300" value={newHalaqahName} onChange={e => setNewHalaqahName(e.target.value)} />
                    </div>

                    {/* Row 2: Jenis, Marhalah, Waktu */}
                    <div className="md:col-span-4">
                        <label className="field-label">Jenis Halaqah</label>
                        {isCustomJenis ? (
                            <div className="flex gap-2">
                                <input type="text" placeholder="Jenis Baru..." className="w-full border-slate-200 rounded-lg text-sm" value={customJenisName} onChange={e => setCustomJenisName(e.target.value)} autoFocus />
                                <button onClick={() => setIsCustomJenis(false)} className="btn-icon"><X size={16}/></button>
                            </div>
                        ) : (
                            <select className="w-full border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition-all py-2 px-3 bg-white" value={selectedJenis} onChange={e => e.target.value === 'NEW' ? setIsCustomJenis(true) : setSelectedJenis(e.target.value)}>
                                {availableTypes.map(t => <option key={t} value={t}>{t}</option>)}
                                <option value="NEW">+ Tambah Jenis Baru</option>
                            </select>
                        )}
                    </div>
                    <div className="md:col-span-4">
                        <label className="field-label">Marhalah</label>
                        <select className="w-full border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition-all py-2 px-3 bg-white" value={selectedMarhalah} onChange={e => setSelectedMarhalah(e.target.value as any)}>
                            {masterMarhalahs?.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>) || globalMarhalahs.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                    </div>
                    <div className="md:col-span-4">
                        <WaktuDropdown selected={selectedWaktu} options={globalWaktuHalaqah} onChange={toggleWaktuSelection} />
                    </div>

                    {/* Row 3: Musammi */}
                    <div className="md:col-span-8">
                        <SearchableMusammiSelect 
                            musammiList={musammi} 
                            selectedId={selectedMusammiId} 
                            onChange={setSelectedMusammiId} 
                        />
                    </div>
                    <div className="md:col-span-4">
                        <label className="field-label">Mode Pencatatan</label>
                        <select className="w-full border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition-all py-2 px-3 bg-white" value={selectedMode} onChange={e => setSelectedMode(e.target.value === 'rekap' ? 'rekap' : 'harian')}>
                            <option value="harian">Harian (setoran dicatat tiap hari)</option>
                            <option value="rekap">Rekap (diisi sekali per periode)</option>
                        </select>
                        <p className="text-xs text-slate-400 mt-1">Perubahan berlaku mulai periode evaluasi berikutnya.</p>
                    </div>
                </div>
            </div>

            {/* Section 3: Members */}
            <div className="bg-white mt-2">
                <div className="border border-slate-200 rounded-xl bg-slate-50/50 p-1">
                    <SantriMultiSelect 
                        santriList={availableSantri} 
                        selectedIds={selectedSantriIds} 
                        onToggle={id => setSelectedSantriIds(p => p.includes(id) ? p.filter(x => x!==id) : [...p, id])} 
                        label={`Anggota (${selectedMarhalah})`}
                    />
                </div>
                <p className="text-xs text-slate-400 mt-2 px-1">*Centang nama santri untuk memasukkan ke dalam halaqah ini.</p>
            </div>

            {/* Footer Buttons */}
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 mt-2">
                <button onClick={() => setModalType(null)} className="btn btn-secondary">
                    Batal
                </button>
                <button 
                    onClick={isEdit ? handleUpdateHalaqahSubmit : handleCreate} 
                    disabled={isSubmitting} 
                    className="btn btn-primary"
                >
                    {isSubmitting ? 'Menyimpan...' : (isEdit ? <><Save size={16} className="mr-2"/> Simpan Perubahan</> : <><Plus size={16} className="mr-2"/> Buat Halaqah</>)}
                </button>
            </div>
        </div>
    );
  return { ringkasImpor, tanggalImpor, setTanggalImpor, dialogArsip, dialogPulih, dialogAnggota, location, halaqahId, halaqah, musammi, santri, addHalaqah, deleteHalaqah, deleteHalaqahBatch, restoreHalaqah, updateHalaqah, addSantriToHalaqah, keluarkanSantri, mutasiSantri, assignHalaqahMusammi, fetchData, loading, error, getOrgId, globalMarhalahs, globalJenisHalaqah, globalWaktuHalaqah, masterMarhalahs, masterKelasRelasi, selectedAcademicYear, fileInputRef, activeViewTab, setActiveViewTab, selectedHalaqah, setSelectedHalaqah, modalType, setModalType, isSubmitting, setIsSubmitting, manageStatusModalOpen, setManageStatusModalOpen, manageStatusType, setManageStatusType, manageSantriId, setManageSantriId, manageTargetHalaqahId, setManageTargetHalaqahId, manageDate, setManageDate, showRiwayat, setShowRiwayat, rosterAsOfDate, setRosterAsOfDate, musammiModalOpen, setMusammiModalOpen, musammiAssignType, setMusammiAssignType, musammiAssignId, setMusammiAssignId, musammiValidFrom, setMusammiValidFrom, musammiValidTo, setMusammiValidTo, musammiAssignNotes, setMusammiAssignNotes, selectedHalaqahIds, setSelectedHalaqahIds, currentPage, setCurrentPage, itemsPerPage, filterStatus, setFilterStatus, newHalaqahName, setNewHalaqahName, noUrut, setNoUrut, selectedMusammiId, setSelectedMusammiId, selectedJenis, setSelectedJenis, selectedMarhalah, setSelectedMarhalah, selectedWaktu, setSelectedWaktu, selectedSantriIds, setSelectedSantriIds, isCustomJenis, setIsCustomJenis, customJenisName, setCustomJenisName, filterJenis, setFilterJenis, filterMarhalah, setFilterMarhalah, filterSearch, setFilterSearch, availableTypes, scheduleAnalysis, filteredHalaqah, totalPages, paginatedHalaqah, availableSantri, toggleSelectAll, toggleSelectRow, handleBulkDelete, openEditModal, toggleWaktuSelection, handleCreate, handleUpdateHalaqahSubmit, handleAssignMusammiSubmit, handleDelete, handleRestore, openManageStatusModal, handleManageStatusSubmit, handleDownloadTemplate, handleImportCSV, pratinjauImpor, setPratinjauImpor, simpanImporHalaqah, KOLOM_HALAQAH, getDetailedExportData, handleExportExcel, handleExportPDF, renderFormContent, tabel };
}

export type HalaqahPageLogika = ReturnType<typeof useHalaqahPageLogika>;

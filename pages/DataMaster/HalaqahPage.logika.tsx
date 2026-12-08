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
import { konfirmasi } from '../../components/ui/Konfirmasi';
import { KOLOM_HALAQAH, periksaHalaqah, type DataHalaqahImpor } from '../../lib/imporHalaqah';
import { type BarisImpor, type HasilSimpanBaris } from '../../lib/pratinjauImpor';
import { pesanErrorRamah } from '../../lib/pesanError';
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
        if (!(await konfirmasi({ title: `Arsipkan ${selectedHalaqahIds.length} halaqah?`, description: 'Halaqah yang diarsipkan tidak tampil di halaman mana pun. Riwayatnya tetap tersimpan dan bisa dikembalikan dari filter Diarsipkan.', confirmLabel: 'Arsipkan' }))) return;
        setIsSubmitting(true);
        try {
            await deleteHalaqahBatch(selectedHalaqahIds);
            setSelectedHalaqahIds([]);
            NotificationStore.addNotification("Data halaqah berhasil diarsipkan.", "success");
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
            if (!selectedMusammiId) throw new Error("Pilih Musammi");
            if (selectedWaktu.length === 0) throw new Error("Pilih setidaknya satu waktu halaqah.");
            
            const today = new Date().toISOString().split('T')[0];
            // Removed mutasi checking for create to allow multiple halaqahs

            const finalJenis = isCustomJenis ? customJenisName : selectedJenis;

            const mutasiList: { santriId: number, oldHalaqahId: number, santriName: string, oldHalaqahName: string }[] = [];
            for (const santriId of selectedSantriIds) {
                for (const h of halaqahAktifCtx) {
                    // Check if santri is in another halaqah with the SAME jenis
                    if (samaJenis(h.jenis, finalJenis) && (h.active_santri || h.santri).find(s => s.id === santriId)) {
                        const santriName = santri.find(s => s.id === santriId)?.nama || `ID ${santriId}`;
                        mutasiList.push({ santriId, oldHalaqahId: h.id, santriName, oldHalaqahName: h.nama });
                        break;
                    }
                }
            }

            if (mutasiList.length > 0) {
                NotificationStore.addNotification(`Memindahkan (mutasi) ${mutasiList.length} santri dari halaqah sebelumnya ke halaqah baru ini.`, 'info');
            }

            const santriObj = santri.filter(s => selectedSantriIds.includes(s.id));
            
            const m_id = masterMarhalahs?.find((m) => m.nama === selectedMarhalah)?.id || null;
            await addHalaqah({
                marhalah_id: m_id,
                nama: newHalaqahName,
                musammi_id: parseInt(selectedMusammiId),
                santri: santriObj,
                marhalah: selectedMarhalah,
                jenis: finalJenis,
                waktu: selectedWaktu,
                no_urut: noUrut,
                recording_mode: selectedMode
            });

            // Tutup keanggotaan lama untuk santri yang dimutasi ke halaqah baru ini (tanpa menelan error)
            const orgId = await getOrgId();
            for (const m of mutasiList) {
                const { error: hsmMutErr } = await (supabase as any)
                    .from('halaqah_student_memberships')
                    .update({
                        valid_to: today,
                        status: 'transferred',
                    })
                    .eq('organization_id', orgId)
                    .eq('halaqah_id', m.oldHalaqahId)
                    .eq('student_id', m.santriId)
                    .is('valid_to', null);
                if (hsmMutErr) throw hsmMutErr;

            }
            if (mutasiList.length > 0) {
                await fetchData();
            }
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
            const newIds = selectedSantriIds;
            const toAdd = newIds.filter(id => !currentIds.includes(id));
            const toRemove = currentIds.filter(id => !newIds.includes(id));
            const today = new Date().toISOString().split('T')[0];

            if (toAdd.length > 0) {
                const directAddIds: number[] = [];
                for (const santriId of toAdd) {
                    let oldHalaqah: Halaqah | undefined;
                    for (const h of halaqahAktifCtx) {
                        if (h.id !== selectedHalaqah.id && samaJenis(h.jenis, finalJenis) && (h.active_santri || h.santri).find(s => s.id === santriId)) {
                            oldHalaqah = h;
                            break;
                        }
                    }

                    if (oldHalaqah) {
                        await mutasiSantri(santriId, oldHalaqah.id, selectedHalaqah.id, today);
                    } else {
                        directAddIds.push(santriId);
                    }
                }
                if (directAddIds.length > 0) {
                    await addSantriToHalaqah(selectedHalaqah.id, directAddIds, today);
                }
            }

            if (toRemove.length > 0) {
                for (const santriId of toRemove) {
                    await keluarkanSantri(selectedHalaqah.id, santriId, today);
                }
            }

            await fetchData();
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
            NotificationStore.addNotification("Pilih Musammi dan tanggal mulai berlaku.", "error");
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
            NotificationStore.addNotification(err.message || "Gagal menyimpan penugasan Musammi.", "error");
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
        if (!(await konfirmasi({ title: `Arsipkan ${nama}?`, description: 'Halaqah yang diarsipkan tidak tampil di halaman mana pun. Riwayatnya tetap tersimpan dan bisa dikembalikan dari filter Diarsipkan.', confirmLabel: 'Arsipkan' }))) return;
        await deleteHalaqah(id);
        if(selectedHalaqah?.id === id) setSelectedHalaqah(null);
        NotificationStore.addNotification("Halaqah berhasil diarsipkan.", "info");
    };

    const handleRestore = async (id: number) => {
        await restoreHalaqah(id);
        if(selectedHalaqah?.id === id) setSelectedHalaqah(null);
        NotificationStore.addNotification("Halaqah berhasil dikembalikan menjadi aktif.", "success");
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
            await fetchData();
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
    const handleDownloadTemplate = () => {
        const contohJenis = globalJenisHalaqah[0] || '';
        const contohMarhalah = globalMarhalahs[0] || '';
        const contohWaktu = globalWaktuHalaqah.slice(0, 2).map((w) => sessionSlots.find((x: any) => x.code === w)?.name || w).join(', ');
        const m = musammi[0];
        const sx = santri.slice(0, 2);
        const data = [
            { 'Nama Halaqah': 'Halaqah 1', 'No Urut': '1', Jenis: contohJenis, Marhalah: contohMarhalah, Waktu: contohWaktu, "Musammi'": m?.kode || m?.nama || 'Ustadz Fulan', 'NIS Santri': sx[0]?.kode || '2024001', 'Nama Santri': sx[0]?.nama || 'Santri A' },
            { 'Nama Halaqah': 'Halaqah 1', 'No Urut': '', Jenis: '', Marhalah: '', Waktu: '', "Musammi'": '', 'NIS Santri': sx[1]?.kode || '2024002', 'Nama Santri': sx[1]?.nama || 'Santri B' },
        ];
        const panduan = [
            { Kolom: 'Nama Halaqah', Keterangan: 'Wajib di setiap baris. Satu baris = satu santri anggota.' },
            { Kolom: "No Urut, Jenis, Marhalah, Waktu, Musammi'", Keterangan: 'Cukup diisi di baris pertama halaqah tersebut.' },
            { Kolom: 'Jenis', Keterangan: `Pilihan: ${globalJenisHalaqah.join(', ') || '-'}` },
            { Kolom: 'Marhalah', Keterangan: `Pilihan: ${globalMarhalahs.join(', ') || '-'}` },
            { Kolom: 'Waktu', Keterangan: `Pisahkan dengan koma. Pilihan: ${globalWaktuHalaqah.map((w) => sessionSlots.find((x: any) => x.code === w)?.name || w).join(', ') || '-'}` },
            { Kolom: "Musammi'", Keterangan: "Kode atau nama persis seperti di Data Musammi'." },
            { Kolom: 'NIS Santri', Keterangan: 'Disarankan diisi (lebih pasti daripada nama).' },
        ];
        import('../../lib/excel').then(({ unduhExcel }) => unduhExcel([
            { nama: 'Data Halaqah', data, lebar: [18, 9, 14, 14, 18, 20, 12, 22] },
            { nama: 'Panduan', data: panduan, lebar: [32, 70] },
        ], 'template_import_halaqah.xlsx')).catch(() => NotificationStore.addNotification('Gagal membuat template Excel.', 'error'));
    };

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
            if (!selectedAcademicYear) { NotificationStore.addNotification('Pilih tahun ajaran terlebih dahulu', 'error'); return; }
            const rows = await parseSpreadsheet(file);
            const aktif = halaqah.filter((h) => !h.is_archived);
            const halaqahSantri = new Map<number, string[]>();
            aktif.forEach((h) => (h.santri || []).forEach((x) => halaqahSantri.set(x.id, [...(halaqahSantri.get(x.id) || []), h.nama])));
            setPratinjauImpor(periksaHalaqah(rows, {
                halaqah: aktif.map((h) => ({ id: h.id, nama: h.nama, santri: (h.santri || []).map((x) => ({ id: x.id })) })),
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
                const isi: Record<string, unknown> = { musammi_id: d.musammiId, marhalah: d.marhalah, jenis: d.jenis, no_urut: d.noUrut, academic_year_id: tahunId };
                if (d.waktu.length) isi.waktu = d.waktu;
                if (halaqahId) {
                    const { error } = await supabase.from('halaqah').update(isi as any).eq('id', halaqahId).eq('organization_id', orgId);
                    if (error) throw error;
                } else {
                    const { data, error } = await supabase.from('halaqah').insert({
                        ...isi, organization_id: orgId, nama: d.nama, waktu: d.waktu.length ? d.waktu : globalWaktuHalaqah.slice(0, 1),
                    } as any).select('id').single();
                    if (error) throw error;
                    halaqahId = (data as any).id;
                }
            } catch (e) {
                const pesan = `Halaqah gagal disimpan: ${pesanErrorRamah(e)}`;
                daftar.forEach((b) => hasil.push({ no: b.no, ok: false, pesan }));
                lapor(hasil.length);
                continue;
            }
            const tambah = daftar.filter((b) => b.data!.santriId && !b.data!.sudahAnggota);
            const ditambah = new Set<number>();
            const galatAnggota = new Map<number, string>();
            for (const b of tambah) {
                if (ditambah.has(b.data!.santriId!)) continue;
                const { error } = await (supabase as any).from('halaqah_student_memberships').insert({
                    organization_id: orgId, academic_year_id: tahunId || null, halaqah_id: halaqahId, student_id: b.data!.santriId,
                    valid_from: new Date().toISOString().slice(0, 10), status: 'active',
                });
                if (error) galatAnggota.set(b.no, `Santri gagal ditambahkan: ${pesanErrorRamah(error)}`);
                else ditambah.add(b.data!.santriId!);
            }
            daftar.forEach((b) => hasil.push(galatAnggota.has(b.no) ? { no: b.no, ok: false, pesan: galatAnggota.get(b.no) } : { no: b.no, ok: true }));
            lapor(hasil.length);
        }
        await fetchData();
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
            if (!h.santri?.length) rows.push({ ...dasar, 'NIS Santri': '', 'Nama Santri': '', Kelas: '' });
            h.santri.forEach((x, i) => rows.push({
                ...(i === 0 ? dasar : { 'Nama Halaqah': h.nama, 'No Urut': '', Jenis: '', Marhalah: '', Waktu: '', "Musammi'": '' }),
                'NIS Santri': x.kode || '', 'Nama Santri': x.nama, Kelas: x.kelas || '',
            }));
        });
        return rows;
    };

    const handleExportExcel = () => exportToExcel(getDetailedExportData(), 'Data_Halaqah_Lengkap');
    const handleExportPDF = () => {
        const data = getDetailedExportData();
        const columns = ['Nama Halaqah', 'Waktu', "Musammi'", 'NIS', 'Nama Santri', 'Kelas'];
        const rows = data.map(d => [d['Nama Halaqah'], d['Waktu'], d["Musammi'"], d['NIS Santri'], d['Nama Santri'], d['Kelas']]);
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
  return { location, halaqahId, halaqah, musammi, santri, addHalaqah, deleteHalaqah, deleteHalaqahBatch, restoreHalaqah, updateHalaqah, addSantriToHalaqah, keluarkanSantri, mutasiSantri, assignHalaqahMusammi, fetchData, loading, error, getOrgId, globalMarhalahs, globalJenisHalaqah, globalWaktuHalaqah, masterMarhalahs, masterKelasRelasi, selectedAcademicYear, fileInputRef, activeViewTab, setActiveViewTab, selectedHalaqah, setSelectedHalaqah, modalType, setModalType, isSubmitting, setIsSubmitting, manageStatusModalOpen, setManageStatusModalOpen, manageStatusType, setManageStatusType, manageSantriId, setManageSantriId, manageTargetHalaqahId, setManageTargetHalaqahId, manageDate, setManageDate, showRiwayat, setShowRiwayat, rosterAsOfDate, setRosterAsOfDate, musammiModalOpen, setMusammiModalOpen, musammiAssignType, setMusammiAssignType, musammiAssignId, setMusammiAssignId, musammiValidFrom, setMusammiValidFrom, musammiValidTo, setMusammiValidTo, musammiAssignNotes, setMusammiAssignNotes, selectedHalaqahIds, setSelectedHalaqahIds, currentPage, setCurrentPage, itemsPerPage, filterStatus, setFilterStatus, newHalaqahName, setNewHalaqahName, noUrut, setNoUrut, selectedMusammiId, setSelectedMusammiId, selectedJenis, setSelectedJenis, selectedMarhalah, setSelectedMarhalah, selectedWaktu, setSelectedWaktu, selectedSantriIds, setSelectedSantriIds, isCustomJenis, setIsCustomJenis, customJenisName, setCustomJenisName, filterJenis, setFilterJenis, filterMarhalah, setFilterMarhalah, filterSearch, setFilterSearch, availableTypes, scheduleAnalysis, filteredHalaqah, totalPages, paginatedHalaqah, availableSantri, toggleSelectAll, toggleSelectRow, handleBulkDelete, openEditModal, toggleWaktuSelection, handleCreate, handleUpdateHalaqahSubmit, handleAssignMusammiSubmit, handleDelete, handleRestore, openManageStatusModal, handleManageStatusSubmit, handleDownloadTemplate, handleImportCSV, pratinjauImpor, setPratinjauImpor, simpanImporHalaqah, KOLOM_HALAQAH, getDetailedExportData, handleExportExcel, handleExportPDF, renderFormContent };
}

export type HalaqahPageLogika = ReturnType<typeof useHalaqahPageLogika>;

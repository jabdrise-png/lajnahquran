// Dipecah otomatis dari SantriPage.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen SantriPage.
// Ubah perilaku di sini; tampilan ada di SantriPage.tsx.
import { tampilKode } from '../../lib/telegramPesan';
import { PeringatanLangganan } from '../../components/LanggananLembaga';
import { arahSantri } from '../../lib/arahHafalan';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown from '../../components/ActionDropdown';
import { useSupabaseData, useRiwayat } from '../../hooks/useSupabaseData';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { Marhalah, Santri } from '../../types';
import { Plus, Trash, Upload, Download, Search, Edit, FileText, FileSpreadsheet, ChevronRight, Send, Link as LinkIcon, ListFilter, ArrowUpDown } from 'lucide-react';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { nisWajib } from '../../lib/pengaturanNis';
import { supabase } from '../../lib/supabaseClient';
import { StatusBadge, LoadingState } from '../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { KOLOM_SANTRI, periksaSantri, type DataSantriImpor } from '../../lib/imporData';
import { cobaSimpan, simpanBertahap, type BarisImpor } from '../../lib/pratinjauImpor';
import { pesanErrorRamah } from '../../lib/pesanError';
import { statusSantriAktif } from '../../lib/statusAktif';
import { konfirmasiHapus } from '../../components/ui/Konfirmasi';


/** Terima tanggal "2012-05-01", "01/05/2012", atau angka tanggal Excel. */
export const normalizeTanggal = (v: any): string | null => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
        const d = new Date(Math.round((v - 25569) * 86400 * 1000));
        return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
    const t = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

export function useSantriPageLogika() {
    const { studentId } = useParams<{ studentId?: string }>();
    const navigate = useNavigate();

    const handleWA = (phone: string) => {
        const clean = phone.replace(/\D/g, '');
        const final = clean.startsWith('0') ? '62' + clean.slice(1) : clean;
        window.open(`https://wa.me/${final}`, '_blank');
    };

    const { allSantri, santri, halaqah, setoranHarian, fetchData, loading, error, getOrgId, masterKelas, globalMarhalahs, masterMarhalahs, masterKelasRelasi, appSettings } = useSupabaseData();
    // Paket 26: NIS wajib hanya bila lembaga menyalakannya di Pengaturan
    const wajibNis = nisWajib(appSettings);
    const { selectedAcademicYear, academicYears } = useAcademicYear();
    
    // State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editingPerson, setEditingPerson] = useState<Santri | null>(null);
    const [detailSantri, setDetailSantri] = useState<Santri | null>(null);
    useRiwayat({ aktif: Boolean(detailSantri) }); // Fase 7: jumlah setoran di detail santri butuh riwayat
    const [studentEnrollmentHistory, setStudentEnrollmentHistory] = useState<any[]>([]);
    const [formData, setFormData] = useState({
        nama: '', kode: '', marhalah: '', 
        kelas: '',
        nama_wali: '', no_hp_wali: '', status: 'active', telegram_chat_id: '',
        tanggal_lahir: '', asal: '', arah_hafalan: 'maju'
    });

    // Filters
    const [filterMarhalah, setFilterMarhalah] = useState<string | 'all'>('all');
    const [filterKelas, setFilterKelas] = useState<string | 'all'>('all');
    const [filterSearch, setFilterSearch] = useState('');
    const [filterStatus, setFilterStatus] = useState<string>('active');
    const [filterUnenrolledOnly, setFilterUnenrolledOnly] = useState(false);
    const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);

    const handleSort = (key: string) => {
        setSortConfig(current => {
            if (current?.key === key) {
                if (current.direction === 'asc') return { key, direction: 'desc' };
                return null; // Reset sort
            }
            return { key, direction: 'asc' };
        });
    };

    const getSortIcon = (key: string) => {
        if (sortConfig?.key === key) {
            return <ArrowUpDown size={12} className="text-blue-500 opacity-100 transition-opacity" />;
        }
        return <ArrowUpDown size={12} className="opacity-40 group-hover:opacity-100 transition-opacity" />;
    };
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 50; // Paket 23: 50 baris per halaman
    // Kembali ke halaman 1 setiap filter/pencarian/urutan berubah, agar tidak terdampar di halaman kosong
    useEffect(() => { setCurrentPage(1); }, [filterMarhalah, filterKelas, filterSearch, filterStatus, filterUnenrolledOnly, sortConfig]);

    // Derived Data (Identitas Master Santri vs Enrollment Tahun Ajaran Aktif)
    const activeSantri = useMemo(() => {
        return allSantri;
    }, [allSantri]);

    const enrolledIdSet = useMemo(() => {
        const ids = new Set<number>();
        (santri || []).forEach((s) => {
            if (s.kelas && s.kelas !== '-') {
                ids.add(s.id);
            }
        });
        return ids;
    }, [santri]);

    const unenrolledCount = useMemo(() => {
        return activeSantri.filter((s) => statusSantriAktif(s.status) && !enrolledIdSet.has(s.id)).length;
    }, [activeSantri, enrolledIdSet]);

    const openDetailTimeline = async (person: Santri) => {
        setDetailSantri(person);
        try {
            const orgId = await getOrgId();
            if (!orgId) return;
            // Fase 2: riwayat kelas hanya dari student_enrollments
            const { data: v2Data, error: v2Err } = await (supabase.from('student_enrollments' as any) as any)
                .select('*')
                .eq('organization_id', orgId)
                .eq('student_id', person.id)
                .order('academic_year_id', { ascending: false });
            if (v2Err) throw v2Err;

            const mergedByAy = new Map<number, any>();
            (v2Data || []).forEach((row) => {
                const ayId = Number(row.academic_year_id);
                const prev = mergedByAy.get(ayId);
                const mObj = (masterMarhalahs || []).find((m) => Number(m.id) === Number(row.master_marhalah_id));
                const kObj = (masterKelasRelasi || []).find((k) => Number(k.id) === Number(row.master_kelas_id));
                mergedByAy.set(ayId, {
                    ...prev,
                    ...row,
                    marhalah: row.marhalah || mObj?.nama || prev?.marhalah || person.marhalah,
                    kelas: row.kelas || kObj?.nama_kelas || prev?.kelas || person.kelas,
                    status: row.status || row.enrollment_status || 'active',
                });
            });

            setStudentEnrollmentHistory(
                Array.from(mergedByAy.values()).sort((a, b) => Number(b.academic_year_id) - Number(a.academic_year_id))
            );
        } catch (err: any) {
            NotificationStore.addNotification(`Gagal memuat riwayat enrollment: ${err.message}`, 'error');
            setStudentEnrollmentHistory([]);
        }
    };

    useEffect(() => {
        if (studentId && allSantri && allSantri.length > 0) {
            const target = allSantri.find((s) => String(s.id) === String(studentId));
            if (target && detailSantri?.id !== target.id) {
                openDetailTimeline(target);
            }
        }
    }, [studentId, allSantri]);

    const availableFilterKelas = useMemo(() => {
        if (filterMarhalah === 'all') return [];
        const targetMarhalah = masterMarhalahs?.find((m) => m.nama === filterMarhalah);
        if (targetMarhalah) {
            const relasiClasses = masterKelasRelasi
                ?.filter((k) => k.marhalah_id === targetMarhalah.id)
                .map((k) => k.nama_kelas);
            if (relasiClasses && relasiClasses.length > 0) return Array.from(new Set(relasiClasses));
        }
        return Array.from(new Set(masterKelas?.filter(m => m.marhalah === filterMarhalah).map(m => m.nama_kelas) || []));
    }, [filterMarhalah, masterMarhalahs, masterKelasRelasi, masterKelas]);

    const availableFormKelas = useMemo(() => {
        if (!formData.marhalah) return [];
        const targetMarhalah = masterMarhalahs?.find((m) => m.nama === formData.marhalah);
        if (targetMarhalah) {
            const relasiClasses = masterKelasRelasi
                ?.filter((k) => k.marhalah_id === targetMarhalah.id)
                .map((k) => k.nama_kelas);
            if (relasiClasses && relasiClasses.length > 0) return Array.from(new Set(relasiClasses));
        }
        return Array.from(new Set(masterKelas?.filter(m => m.marhalah === formData.marhalah).map(m => m.nama_kelas) || []));
    }, [formData.marhalah, masterMarhalahs, masterKelasRelasi, masterKelas]);

    const filteredData = useMemo(() => {
        let result = activeSantri.filter(item => {
            if (filterUnenrolledOnly && enrolledIdSet.has(item.id)) return false;
            if (filterMarhalah !== 'all' && item.marhalah !== filterMarhalah) return false;
            if (filterKelas !== 'all' && item.kelas !== filterKelas) return false;
            if (filterSearch && !item.nama.toLowerCase().includes(filterSearch.toLowerCase()) && item.id.toString() !== filterSearch.trim()) return false;
            if (filterStatus === 'active' && !statusSantriAktif(item.status)) return false;
            if (filterStatus === 'inactive' && statusSantriAktif(item.status)) return false;
            return true;
        });

        if (sortConfig) {
            result.sort((a, b) => {
                let aVal = a[sortConfig.key];
                let bVal = b[sortConfig.key];

                if (sortConfig.key === 'marhalah_kelas') {
                    const mIdxA = globalMarhalahs.indexOf(a.marhalah);
                    const mIdxB = globalMarhalahs.indexOf(b.marhalah);
                    if (mIdxA !== mIdxB) return sortConfig.direction === 'asc' ? mIdxA - mIdxB : mIdxB - mIdxA;
                    aVal = a.kelas;
                    bVal = b.kelas;
                } else if (sortConfig.key === 'wali_kontak') {
                    aVal = a.nama_wali || '';
                    bVal = b.nama_wali || '';
                }

                if (aVal == null) aVal = '';
                if (bVal == null) bVal = '';

                if (typeof aVal === 'string' && typeof bVal === 'string') {
                    return sortConfig.direction === 'asc' ? aVal.localeCompare(bVal, undefined, {numeric: true}) : bVal.localeCompare(aVal, undefined, {numeric: true});
                }
                
                if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        } else {
            // Paket 23: urutan bawaan nama A–Z (pemutus seri: kelas)
            result.sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id', { numeric: true, sensitivity: 'base' })
                || (a.kelas || '').localeCompare(b.kelas || '', 'id', { numeric: true }));
        }

        return result;
    }, [activeSantri, filterUnenrolledOnly, enrolledIdSet, filterMarhalah, filterKelas, filterSearch, filterStatus, globalMarhalahs, sortConfig]);

    const paginatedData = useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        return filteredData.slice(startIndex, startIndex + itemsPerPage);
    }, [filteredData, currentPage]);

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);

    // Actions
    const openModal = (person: Santri | null) => {
        setEditingPerson(person);
        
        if (person) {
            setFormData({
                nama: person.nama,
                kode: person.kode || '',
                marhalah: person.marhalah,
                kelas: person.kelas,
                nama_wali: person.nama_wali || '',
                no_hp_wali: person.no_hp_wali || '',
                status: person.status || 'active',
                telegram_chat_id: person.telegram_chat_id || '',
                tanggal_lahir: (person as any).tanggal_lahir || '',
                asal: (person as any).asal || '',
                arah_hafalan: arahSantri(person.arah_hafalan)
            });
        } else {
            const initialMarhalah = masterMarhalahs?.length > 0 ? masterMarhalahs[0].nama : (globalMarhalahs?.[0] || 'Mutawassithah');
            const targetMarhalah = masterMarhalahs?.find((m) => m.nama === initialMarhalah);
            let initialClasses = targetMarhalah
                ? masterKelasRelasi?.filter((k) => k.marhalah_id === targetMarhalah.id).map((k) => k.nama_kelas)
                : [];
            if (!initialClasses || initialClasses.length === 0) {
                initialClasses = masterKelas?.filter(m => m.marhalah === initialMarhalah).map(m => m.nama_kelas) || [];
            }
            setFormData({
                nama: '', 
                kode: '', 
                marhalah: initialMarhalah,
                kelas: initialClasses[0] || '',
                nama_wali: '', 
                no_hp_wali: '', 
                status: 'active',
                telegram_chat_id: '',
                tanggal_lahir: '',
                asal: '',
                arah_hafalan: 'maju'
            });
        }
        setIsModalOpen(true);
    };

    const handleSubmit = async () => {
        if (!formData.nama) {
            NotificationStore.addNotification("Nama wajib diisi", "error");
            return;
        }
        // Paket 26: NIS wajib hanya bila lembaga mewajibkan (juga dijaga database); NIS yang sudah ada tidak boleh dikosongkan
        if (!formData.kode.trim() && !editingPerson && wajibNis) {
            NotificationStore.addNotification("NIS wajib diisi (diatur di Santri › Format NIS)", "error");
            return;
        }
        if (!formData.kode.trim() && editingPerson?.kode) {
            NotificationStore.addNotification("NIS yang sudah terisi tidak boleh dikosongkan", "error");
            return;
        }
        if (formData.tanggal_lahir && formData.tanggal_lahir > new Date().toISOString().slice(0, 10)) {
            NotificationStore.addNotification("Tanggal lahir tidak boleh di masa depan", "error");
            return;
        }
        
        const finalKelas = formData.kelas;
        if (!finalKelas) {
            NotificationStore.addNotification("Kelas wajib diisi", "error");
            return;
        }

        setIsSubmitting(true);
        try {
            const orgId = await getOrgId();
            
            const m_id = masterMarhalahs?.find((m) => m.nama === formData.marhalah)?.id || null;
            const k_id = masterKelasRelasi?.find((k) => k.nama_kelas === finalKelas && (!m_id || k.marhalah_id === m_id))?.id || null;

            const legacyEnumList = ['Mutawassithah', 'Aliyah', 'Jamiah'];
            const safeLegacyMarhalah = legacyEnumList.includes(formData.marhalah) ? formData.marhalah : 'Mutawassithah';

            const payload: any = {
                marhalah_id: m_id,
                kelas_id: k_id,
                organization_id: orgId,
                nama: formData.nama,
                marhalah: formData.marhalah,
                kelas: finalKelas,
                kode: formData.kode.trim(),
                nama_wali: formData.nama_wali || null,
                no_hp_wali: formData.no_hp_wali || null,
                telegram_chat_id: formData.telegram_chat_id || null,
                status: formData.status,
                tanggal_lahir: formData.tanggal_lahir || null,
                asal: formData.asal.trim() || null,
                arah_hafalan: arahSantri(formData.arah_hafalan)
            };

            let santriId = editingPerson?.id;

            if (editingPerson) {
                delete payload.organization_id;
                let { error } = await supabase.from('santri').update(payload).eq('id', editingPerson.id).eq('organization_id', orgId);
                if (error && (error.message?.toLowerCase().includes('enum') || error.code === '22P02')) {
                    payload.marhalah = safeLegacyMarhalah;
                    const res = await supabase.from('santri').update(payload).eq('id', editingPerson.id).eq('organization_id', orgId);
                    error = res.error;
                }
                if (error) throw error;
            } else {
                let { data, error } = await supabase.from('santri').insert(payload).select().single();
                if (error && (error.message?.toLowerCase().includes('enum') || error.code === '22P02')) {
                    payload.marhalah = safeLegacyMarhalah;
                    const res = await supabase.from('santri').insert(payload).select().single();
                    data = res.data;
                    error = res.error;
                }
                if (error) throw error;
                santriId = data?.id;
            }

            // Penulisan kanonikal ke student_enrollments V2 (sinkron otomatis ke student_classes)
            if (santriId && selectedAcademicYear) {
                const enrollmentStatus = formData.status === 'active' ? 'active' : 'withdrawn';
                const { error: enrollErr } = await (supabase.from('student_enrollments' as any) as any).upsert(
                    {
                        organization_id: orgId,
                        student_id: santriId,
                        santri_id: santriId,
                        academic_year_id: selectedAcademicYear.id,
                        master_marhalah_id: m_id || null,
                        master_kelas_id: k_id || null,
                        marhalah: formData.marhalah,
                        kelas: finalKelas,
                        status: enrollmentStatus,
                        enrollment_status: enrollmentStatus,
                        enrolled_at: new Date().toISOString().split('T')[0],
                        left_at: enrollmentStatus === 'active' ? null : new Date().toISOString().split('T')[0],
                    },
                    { onConflict: 'organization_id,student_id,academic_year_id' }
                );
                if (enrollErr) throw enrollErr;
            }

            await fetchData({ tanpaAbsensi: true });
            setIsModalOpen(false);
            NotificationStore.addNotification(`Berhasil ${editingPerson ? 'memperbarui' : 'menambahkan'} data santri & enrollment ${formData.nama}!`, 'success');
        } catch (e: any) {
            NotificationStore.addNotification(`Error: ${e.message}`, 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = async (id: number) => {
        const nama = allSantri.find((s) => s.id === id)?.nama || 'santri ini';
        if (!(await konfirmasiHapus(nama, 'Bila santri sudah punya riwayat (absensi, setoran, nilai), ia dinonaktifkan saja: tidak tampil di halaman mana pun, riwayatnya tetap tersimpan.'))) return;
        try {
            const orgId = await getOrgId();
            const { error } = await supabase.from('santri').delete().eq('id', id).eq('organization_id', orgId);
            if (error) {
                const { error: softErr } = await supabase
                    .from('santri')
                    .update({ status: 'non-aktif' })
                    .eq('id', id)
                    .eq('organization_id', orgId);
                if (softErr) throw error;
                NotificationStore.addNotification('Santri memiliki riwayat akademik aktif; status santri telah diubah menjadi Non-Aktif agar histori nilai/absensi tidak hilang.', 'info');
            } else {
                NotificationStore.addNotification('Data santri berhasil dihapus.', 'success');
            }
            await fetchData({ tanpaAbsensi: true });
        } catch (e: any) {
            NotificationStore.addNotification(`Error: ${e.message}`, 'error');
        }
    };

    // Import/Export Logic
    // Paket 10 · template, pratinjau impor, dan ekspor dengan kolom yang sama (file ekspor bisa diimpor ulang).
    const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<DataSantriImpor>[] | null>(null);
    const [imporDilewati, setImporDilewati] = useState('');

    const panduanReferensi = () => [
        ...(masterMarhalahs || []).map((m) => ({ Jenis: 'Marhalah', Nama: m.nama, Keterangan: 'Tulis persis di kolom Marhalah' })),
        ...(masterKelasRelasi || []).map((k) => ({
            Jenis: 'Kelas', Nama: k.nama_kelas,
            Keterangan: `Kelas di marhalah ${(masterMarhalahs || []).find((m) => m.id === k.marhalah_id)?.nama || 'mana saja'}`,
        })),
    ];

    const handleDownloadTemplate = () => {
        const m = masterMarhalahs?.[0];
        const k = masterKelasRelasi?.find((x) => !m || x.marhalah_id === m.id);
        const contoh = [
            { ID: '', 'Nama Santri': 'Abdullah Pratama', NIS: wajibNis ? '2024001' : '', Marhalah: m?.nama || 'Ulya', Kelas: k?.nama_kelas || '10-A', 'Tanggal Lahir': '2012-05-01', Asal: 'Bogor', 'Nama Wali': 'Fulan Ahmad', 'No HP Wali': '081234567890' },
            { ID: '', 'Nama Santri': 'Zaid bin Tsabit', NIS: wajibNis ? '2024002' : '', Marhalah: m?.nama || 'Ulya', Kelas: k?.nama_kelas || '10-A', 'Tanggal Lahir': '20/11/2011', Asal: 'Bandung', 'Nama Wali': 'Tsabit', 'No HP Wali': '081298765432' },
        ];
        import('../../lib/excel').then(({ unduhExcel }) => unduhExcel([
            { nama: 'Data Santri', data: contoh, lebar: [8, 24, 12, 16, 12, 14, 16, 20, 16] },
            { nama: 'Cara isi ID & NIS', data: [
                { Kolom: 'ID', Keterangan: 'Kosongkan untuk santri baru. Isi ID (lihat Ekspor) untuk memperbarui santri yang sudah ada, termasuk mengisi/mengubah NIS-nya.' },
                { Kolom: 'NIS', Keterangan: wajibNis ? 'Wajib untuk santri baru. Unik per lembaga.' : 'Opsional. Bila diisi harus unik. Santri yang sudah ada juga bisa dikenali lewat NIS saja.' },
                { Kolom: 'Tips', Keterangan: 'Ekspor Data Santri → isi kolom NIS di Excel → impor lagi: NIS seluruh santri terisi sekaligus.' },
            ], lebar: [12, 90] },
            { nama: 'Panduan', data: panduanReferensi().length ? panduanReferensi() : [{ Jenis: 'Info', Nama: '-', Keterangan: 'Belum ada marhalah/kelas. Atur di Pengaturan.' }], lebar: [12, 22, 45] },
        ], 'template_import_santri.xlsx')).catch(() => NotificationStore.addNotification('Gagal membuat template Excel.', 'error'));
    };

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const rows = await parseSpreadsheet(file);
            const hitung = { tidakBerubah: 0 };
            const hasil = periksaSantri(rows, {
                marhalah: (masterMarhalahs || []).map((m) => ({ id: String(m.id), nama: m.nama })),
                kelas: (masterKelasRelasi || []).map((k) => ({ id: String(k.id), nama_kelas: k.nama_kelas, marhalah_id: k.marhalah_id ? String(k.marhalah_id) : null })),
                santriAda: (allSantri || []).map((x) => ({
                    id: x.id, kode: x.kode, nama: x.nama, status: x.status, marhalah_id: x.marhalah_id ? String(x.marhalah_id) : null,
                    kelas_id: x.kelas_id ? String(x.kelas_id) : null, kelas: x.kelas, tanggal_lahir: x.tanggal_lahir ?? null, asal: x.asal ?? null,
                    nama_wali: x.nama_wali ?? null, no_hp_wali: x.no_hp_wali ?? null,
                })),
                wajibNis,
            }, hitung);
            setImporDilewati(hitung.tidakBerubah ? `${hitung.tidakBerubah} santri tidak berubah, dilewati` : '');
            setPratinjauImpor(hasil);
        } catch (e: any) {
            NotificationStore.addNotification(`File tidak bisa dibaca: ${e?.message || e}`, 'error');
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const simpanImporSantri = async (baris: BarisImpor[], lapor: (n: number) => void) => {
        const orgId = await getOrgId();
        const tahun = selectedAcademicYear;
        // Paket 35: santri baru dicek terhadap sisa kuota paket sebelum disimpan (tidak tersimpan sebagian)
        const jumlahBaru = (baris as BarisImpor<DataSantriImpor>[]).filter((b) => b.data && !b.data.id).length;
        if (jumlahBaru > 0 && orgId) {
            const { data: kuota } = await (supabase as any).rpc('rpc_langganan_saya', { p_org: orgId });
            const batas = kuota?.batas_santri;
            if (batas != null) {
                const sisa = Math.max(0, Number(batas) - Number(kuota.santri_aktif || 0));
                if (jumlahBaru > sisa) {
                    throw new Error(`Kuota paket ${kuota.nama_paket || ''} tidak cukup: impor berisi ${jumlahBaru} santri baru, sisa kuota ${sisa} dari ${batas}. Kurangi baris santri baru, nonaktifkan santri yang sudah lulus/keluar, atau hubungi pengelola untuk naik paket.`);
                }
            }
        }
        const hasil = await simpanBertahap(baris as BarisImpor<DataSantriImpor>[], (b) => cobaSimpan(b.no, async () => {
            const d = b.data!;
            const isi: Record<string, unknown> = {
                nama: d.nama, marhalah: d.marhalah.nama, kelas: d.kelas.nama_kelas,
                marhalah_id: d.marhalah.id, kelas_id: d.kelas.id, tanggal_lahir: d.tanggal_lahir, asal: d.asal,
                nama_wali: d.nama_wali, no_hp_wali: d.no_hp_wali,
            };
            // Paket 26: NIS hanya dikirim bila ada (NIS lama tidak pernah dikosongkan lewat impor)
            if (d.kode) isi.kode = d.kode;
            let santriId = d.id;
            if (santriId) {
                const { error } = await supabase.from('santri').update(isi).eq('id', santriId).eq('organization_id', orgId);
                if (error) throw error;
            } else {
                const { data, error } = await supabase.from('santri').insert({ ...isi, organization_id: orgId, status: 'active' } as any).select('id').single();
                if (error) throw error;
                santriId = (data as any)?.id;
            }
            if (santriId && tahun) {
                const { error } = await (supabase.from('student_enrollments' as any) as any).upsert({
                    organization_id: orgId, student_id: santriId, santri_id: santriId, academic_year_id: tahun.id,
                    master_marhalah_id: d.marhalah.id, master_kelas_id: d.kelas.id, marhalah: d.marhalah.nama, kelas: d.kelas.nama_kelas,
                    status: 'active', enrollment_status: 'active', enrolled_at: new Date().toISOString().slice(0, 10),
                }, { onConflict: 'organization_id,student_id,academic_year_id' });
                if (error) throw new Error(`Santri tersimpan, tetapi kelas tahun ajaran gagal: ${pesanErrorRamah(error)}`);
            }
        }, pesanErrorRamah), lapor);
        await fetchData({ tanpaAbsensi: true });
        return hasil;
    };

    const handleExportExcel = () => exportToExcel(filteredData.map((x) => ({
        ID: x.id, 'Nama Santri': x.nama, NIS: x.kode || '', Marhalah: x.marhalah || '', Kelas: x.kelas || '',
        'Tanggal Lahir': (x as any).tanggal_lahir || '', Asal: (x as any).asal || '', 'Nama Wali': x.nama_wali || '', 'No HP Wali': x.no_hp_wali || '',
        Status: statusSantriAktif(x.status) ? 'Aktif' : 'Nonaktif',
    })), 'Data_Santri');

    const handleExportPDF = () => {
        // Mengubah kolom Kode menjadi ID
        const columns = ['NIS', 'Nama', 'Marhalah', 'Kelas', 'Wali', 'No HP'];
        const rows = filteredData.map(s => [
            s.kode || '-', s.nama, s.marhalah, s.kelas, s.nama_wali || '-', s.no_hp_wali || '-'
        ]);
        exportToPDF('Data Santri', columns, rows, 'Data_Santri');
    };
  return { wajibNis, imporDilewati, studentId, navigate, handleWA, allSantri, santri, halaqah, setoranHarian, fetchData, loading, error, getOrgId, masterKelas, globalMarhalahs, masterMarhalahs, masterKelasRelasi, selectedAcademicYear, academicYears, isModalOpen, setIsModalOpen, isSubmitting, setIsSubmitting, editingPerson, setEditingPerson, detailSantri, setDetailSantri, studentEnrollmentHistory, setStudentEnrollmentHistory, formData, setFormData, filterMarhalah, setFilterMarhalah, filterKelas, setFilterKelas, filterSearch, setFilterSearch, filterStatus, setFilterStatus, filterUnenrolledOnly, setFilterUnenrolledOnly, sortConfig, setSortConfig, handleSort, getSortIcon, fileInputRef, currentPage, setCurrentPage, itemsPerPage, activeSantri, enrolledIdSet, unenrolledCount, openDetailTimeline, availableFilterKelas, availableFormKelas, filteredData, paginatedData, totalPages, openModal, handleSubmit, handleDelete, handleDownloadTemplate, handleImportCSV, handleExportPDF, handleExportExcel, pratinjauImpor, setPratinjauImpor, simpanImporSantri, KOLOM_SANTRI };
}

export type SantriPageLogika = ReturnType<typeof useSantriPageLogika>;

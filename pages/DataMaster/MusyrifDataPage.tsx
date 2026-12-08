import React, { useState, useEffect, useRef, useMemo } from 'react'; 
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown from '../../components/ActionDropdown';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { Marhalah } from '../../types';
import { Plus, Trash, Download, Edit, Upload, FileSpreadsheet, FileText, Search, ChevronRight } from 'lucide-react';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { supabase } from '../../lib/supabaseClient';
import { PageHeader, StatusBadge, LoadingState } from '../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { konfirmasiHapus } from '../../components/ui/Konfirmasi';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import { cobaSimpan, simpanBertahap, type BarisImpor } from '../../lib/pratinjauImpor';
import { pesanErrorRamah } from '../../lib/pesanError';
import { KOLOM_MUSYRIF, periksaMusyrif, type DataMusyrifImpor } from '../../lib/imporData';

export interface Musyrif {
    id: number;
    academic_year_id?: number;
    nama: string;
    marhalah: string;
    no_hp?: string;
}

const MusyrifDataPage: React.FC = () => {
    const { getOrgId, selectedAcademicYear, masterKelas, globalMarhalahs, masterMarhalahs, masterKelasRelasi, fetchData } = useSupabaseData();
    const [musyrifList, setMusyrifList] = useState<Musyrif[]>([]);
    const [loading, setLoading] = useState(true);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 100;
    
    // Filters
    const [filterMarhalah, setFilterMarhalah] = useState<string | 'all'>('all');
    const [search, setSearch] = useState('');

    // Form
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [menyimpan, setMenyimpan] = useState(false);
    const [editingMusyrif, setEditingMusyrif] = useState<Musyrif | null>(null);
    const [formData, setFormData] = useState({
        nama: '', marhalah: '' as string, no_hp: ''
    });

    const fetchMusyrif = async () => {
        if (!selectedAcademicYear) return;
        setLoading(true);
        const orgId = await getOrgId();
        if (!orgId) {
            setLoading(false);
            return;
        }
        // Fallback or handle if table doesn't exist yet gracefully
        const { data, error } = await (supabase as any).from('musyrifs').select('*').eq('organization_id', orgId).eq('academic_year_id', selectedAcademicYear.id);
        if (error) {
            console.warn('Table musyrifs might not exist yet:', error.message);
        }
        if (data) setMusyrifList(data as unknown as Musyrif[]);
        setLoading(false);
    };

    useEffect(() => { fetchMusyrif(); }, [selectedAcademicYear]);

    // Derived Data
    const filteredData = useMemo(() => {
        return musyrifList.filter(w => {
            if (filterMarhalah !== 'all' && w.marhalah !== filterMarhalah) return false;
            if (search && !w.nama.toLowerCase().includes(search.toLowerCase())) return false;
            return true;
        }).sort((a, b) => {
            const marhalahOrder = globalMarhalahs;
            const mIdxA = marhalahOrder.indexOf(a.marhalah);
            const mIdxB = marhalahOrder.indexOf(b.marhalah);
            if (mIdxA !== mIdxB) return mIdxA - mIdxB;
            return (a.nama || '').localeCompare(b.nama || '');
        });
    }, [musyrifList, filterMarhalah, search]);

    const paginatedData = useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        return filteredData.slice(startIndex, startIndex + itemsPerPage);
    }, [filteredData, currentPage]);

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);

    const openModal = (musyrif: Musyrif | null) => {
        setEditingMusyrif(musyrif);
        if (musyrif) {
            setFormData({ nama: musyrif.nama, marhalah: musyrif.marhalah, no_hp: musyrif.no_hp || '' });
        } else {
            setFormData({ nama: '', marhalah: masterMarhalahs?.length > 0 ? masterMarhalahs[0].nama : 'Mutawassithah', no_hp: '' });
        }
        setIsModalOpen(true);
    };

    const handleSubmit = async () => {
        if (menyimpan) return;
        if (!selectedAcademicYear) return NotificationStore.addNotification("Tahun ajaran belum dipilih", "error");
        if (!formData.nama.trim()) return NotificationStore.addNotification("Nama Musyrif wajib diisi", "error");
        setMenyimpan(true);
        try {
        const orgId = await getOrgId();
        const mObj = (masterMarhalahs || []).find((m) => m.nama === formData.marhalah);
        // Tabel musyrifs hanya punya kolom nama, marhalah (teks), no_hp, academic_year_id, organization_id.
        // Jangan kirim marhalah_id: kolom itu tidak ada dan membuat penyimpanan selalu gagal.
        const payload: Record<string, unknown> = {
            organization_id: orgId,
            academic_year_id: selectedAcademicYear.id,
            nama: formData.nama.trim(),
            marhalah: formData.marhalah,
            no_hp: formData.no_hp.trim() || null,
        };
        
        if (editingMusyrif) {
            delete payload.organization_id;
            const { error } = await (supabase as any).from('musyrifs').update(payload).eq('id', editingMusyrif.id).eq('organization_id', orgId);
            if(error) return NotificationStore.addNotification(error.message, "error");
        } else {
            const { error } = await (supabase as any).from('musyrifs').insert(payload);
            if(error) return NotificationStore.addNotification(error.message, "error");
        }
        setIsModalOpen(false);

        // Sinkronisasi atribut administratif musyrif_name ke master_kelas_relasi & santri pada marhalah terkait
        try {
            if (mObj?.id) {
                await (supabase as any)
                    .from('master_kelas_relasi')
                    .update({ musyrif_name: formData.nama.trim() })
                    .eq('organization_id', orgId)
                    .eq('marhalah_id', mObj.id);
            }
            await (supabase as any)
                .from('santri')
                .update({ musyrif_nama: formData.nama.trim() })
                .eq('organization_id', orgId)
                .eq('marhalah', formData.marhalah);
        } catch {}

        NotificationStore.addNotification(`Data musyrif ${formData.nama.trim()} tersimpan.`, "success");
        await fetchMusyrif();
        // Muat ulang data besar di latar belakang agar dialog tidak menunggu.
        if (fetchData) void fetchData();
        } finally {
            setMenyimpan(false);
        }
    };

    const handleDelete = async (id: number) => {
        if (!(await konfirmasiHapus('data musyrif ini'))) return;
        const orgId = await getOrgId();
        if (!orgId) return;
        await (supabase as any).from('musyrifs').delete().eq('id', id).eq('organization_id', orgId);
        fetchMusyrif();
        NotificationStore.addNotification("Data musyrif berhasil dihapus.", "info");
    };

    // Import/Export
    // Paket 10 · template Excel, pratinjau impor, ekspor dengan kolom template.
    const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<DataMusyrifImpor>[] | null>(null);
    const handleDownloadTemplate = () => {
        const contoh = [{ Nama: 'Ustadz Fulan', Marhalah: masterMarhalahs?.[0]?.nama || 'Ulya', 'No HP': '081234567890' }];
        const panduan = (masterMarhalahs || []).map((m) => ({ Marhalah: m.nama }));
        import('../../lib/excel').then(({ unduhExcel }) => unduhExcel([
            { nama: 'Data Musyrif', data: contoh, lebar: [26, 18, 16] },
            { nama: 'Pilihan Marhalah', data: panduan.length ? panduan : [{ Marhalah: 'Belum ada marhalah' }], lebar: [26] },
        ], 'template_import_musyrif.xlsx')).catch(() => NotificationStore.addNotification('Gagal membuat template Excel.', 'error'));
    };

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
            if (!selectedAcademicYear) { NotificationStore.addNotification('Pilih tahun ajaran terlebih dahulu', 'error'); return; }
            const rows = await parseSpreadsheet(file);
            setPratinjauImpor(periksaMusyrif(rows, {
                marhalah: (masterMarhalahs || []).map((m) => ({ id: String(m.id), nama: m.nama })),
                musyrifAda: musyrifList.map((m) => ({ id: m.id, nama: m.nama })),
            }));
        } catch (e: any) { NotificationStore.addNotification(`File tidak bisa dibaca: ${e?.message || e}`, 'error'); }
        finally { if (fileInputRef.current) fileInputRef.current.value = ''; }
    };

    const simpanImpor = async (baris: BarisImpor[], lapor: (n: number) => void) => {
        const orgId = await getOrgId();
        const hasil = await simpanBertahap(baris as BarisImpor<DataMusyrifImpor>[], (b) => cobaSimpan(b.no, async () => {
            const d = b.data!;
            const isi = { nama: d.nama, marhalah: d.marhalah.nama, no_hp: d.no_hp };
            const { error } = d.id
                ? await (supabase as any).from('musyrifs').update(isi).eq('id', d.id).eq('organization_id', orgId)
                : await (supabase as any).from('musyrifs').insert({ ...isi, organization_id: orgId, academic_year_id: selectedAcademicYear!.id });
            if (error) throw error;
        }, pesanErrorRamah), lapor);
        await fetchMusyrif();
        return hasil;
    };

    const handleExportExcel = () => exportToExcel(filteredData.map((m) => ({ Nama: m.nama, Marhalah: m.marhalah || '', 'No HP': m.no_hp || '' })), 'Data_Musyrif');

    const handleExportPDF = () => {
        const columns = ['Nama', 'Marhalah', 'No HP'];
        const rows = musyrifList.map(w => [w.nama, w.marhalah, w.no_hp || '-']);
        exportToPDF("Data Musyrif", columns, rows, "Data_Musyrif");
    };

    if (loading) return <LoadingState label="Memuat data…" />;

    return (
        <div className="space-y-5 pb-12 font-sans">
            <input type="file" ref={fileInputRef} onChange={handleImportCSV} accept=".csv,.xlsx" className="hidden" />
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor musyrif" kolom={KOLOM_MUSYRIF} baris={pratinjauImpor || []}
                satuan="musyrif" onImpor={simpanImpor} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_musyrif" />

            <PageHeader
                title="Musyrif Asrama"
                description="Nama musyrif pendamping per marhalah/santri (hanya data, bukan akun login)."
                actions={
                    <>
                        <ActionDropdown label="Impor data" icon={<Upload size={16}/>}>
                            <button onClick={() => fileInputRef.current?.click()} className="menu-item">
                                <FileSpreadsheet size={14} className="mr-2 text-emerald-600"/> Unggah file Excel/CSV
                            </button>
                            <button onClick={handleDownloadTemplate} className="menu-item border-t border-slate-100">
                                <Download size={14} className="mr-2 text-blue-600"/> Unduh template
                            </button>
                        </ActionDropdown>

                        <ActionDropdown label="Ekspor data" icon={<Download size={16}/>}>
                            <button onClick={handleExportExcel} className="menu-item">
                                <FileSpreadsheet size={14} className="mr-2 text-emerald-600"/> Ekspor Excel
                            </button>
                            <button onClick={handleExportPDF} className="menu-item border-t border-slate-100">
                                <FileText size={14} className="mr-2 text-red-600"/> Ekspor PDF
                            </button>
                        </ActionDropdown>

                        <button
                            onClick={() => openModal(null)}
                            className="btn btn-primary justify-center"
                        >
                            <Plus size={16} strokeWidth={2.5}/> Tambah Baru
                        </button>
                    </>
                }
            />

            <div className="panel-filter">
              <div className="grid-filter sm:grid-cols-2 lg:grid-cols-2">
                <input
                  type="text"
                  placeholder="Cari nama musyrif..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="kontrol kontrol-cari"
                />
                <select
                  value={filterMarhalah}
                  onChange={e => setFilterMarhalah(e.target.value)}
                  className="kontrol"
                >
                  <option value="all">Semua Marhalah</option>
                  {masterMarhalahs?.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>) || globalMarhalahs.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>
            <div className="wadah-tabel flex flex-col h-auto min-h-[500px]">
                <div className="flex-1 overflow-auto p-0 min-h-[300px]">
                    <table className="tabel tabel-kartu">
                        <thead className="sticky top-0 z-10">
                            <tr>
                                <th>Nama Musyrif</th>
                                <th>Marhalah (Yang Diampu)</th>
                                <th>No HP</th>
                                <th className="text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedData.map(w => (
                                <tr key={w.id}>
                                    <td className="text-sm font-semibold text-slate-800 group-hover:text-blue-600 transition-colors">{w.nama}</td>
                                    <td data-label="Marhalah" className="text-sm font-semibold text-slate-600">
                                        <span className="badge badge-kuning">
                                            <MarhalahLabel text={w.marhalah} id={(w as any).marhalah_id} />
                                        </span>
                                    </td>
                                    <td data-label="No HP" className="text-sm font-medium text-slate-600">{w.no_hp || '-'}</td>
                                    <td data-label="Aksi" className="text-right">
                                        <div className="flex items-center justify-end gap-2 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                            <button onClick={() => openModal(w)} className="btn-icon w-9">
                                                <Edit size={14} strokeWidth={2.5}/>
                                            </button>
                                            <button onClick={() => handleDelete(w.id)} className="btn-icon btn-icon-bahaya w-9">
                                                <Trash size={14} strokeWidth={2.5}/>
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {paginatedData.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="py-16 text-center">
                                        <div className="flex flex-col items-center justify-center text-slate-400">
                                            <Search size={48} className="mb-4 opacity-20" />
                                            <p className="text-sm font-medium">Tidak ada data musyrif ditemukan.</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                    <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row justify-between items-center gap-4">
                        <span className="text-xs font-medium text-slate-500">
                            Menampilkan <span className="font-semibold text-slate-700">{((currentPage - 1) * itemsPerPage) + 1}</span> - <span className="font-semibold text-slate-700">{Math.min(currentPage * itemsPerPage, filteredData.length)}</span> dari <span className="font-semibold text-slate-700">{filteredData.length}</span> data
                        </span>
                        <div className="flex items-center gap-2">
                            <button 
                                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                disabled={currentPage === 1}
                                className="btn btn-secondary btn-sm"
                            >
                                Sebelumnya
                            </button>
                            <span className="text-xs font-semibold text-slate-600 min-w-[80px] text-center">
                                {currentPage} / {totalPages}
                            </span>
                            <button 
                                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                disabled={currentPage === totalPages}
                                className="btn btn-secondary btn-sm"
                            >
                                Selanjutnya
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingMusyrif ? "Edit Musyrif" : "Tambah Musyrif"}>
                <div className="space-y-5 mt-2">
                    <div>
                        <label className="field-label">Nama <span className="text-red-500">*</span></label>
                        <input type="text" placeholder="Masukkan nama musyrif..." className="field w-full" value={formData.nama} onChange={e => setFormData({...formData, nama: e.target.value})} />
                    </div>
                    <div>
                        <label className="field-label">No HP</label>
                        <input type="text" placeholder="Contoh: 08123456789" className="field w-full" value={formData.no_hp} onChange={e => setFormData({...formData, no_hp: e.target.value})} />
                    </div>
                    <div>
                        <label className="field-label">Marhalah yang Diampu <span className="text-red-500">*</span></label>
                        <select className="field w-full" value={formData.marhalah} onChange={e => setFormData({...formData, marhalah: e.target.value})}>
                            {masterMarhalahs?.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>) || globalMarhalahs.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                    </div>
                    <div className="flex justify-end gap-3 pt-6 border-t border-slate-200/80">
                        <button onClick={() => setIsModalOpen(false)} className="btn btn-secondary">Batal</button>
                        <button onClick={handleSubmit} disabled={menyimpan} className="btn btn-primary justify-center min-w-[120px]">{menyimpan ? 'Menyimpan…' : 'Simpan data'}</button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};

export default MusyrifDataPage;

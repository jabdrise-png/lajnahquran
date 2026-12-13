
import React, { useState, useEffect, useRef, useMemo } from 'react'; 
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown from '../../components/ActionDropdown';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { Marhalah, WaliKelas } from '../../types';
import { Plus, Trash, Download, Edit, Upload, FileSpreadsheet, FileText, Search, ChevronRight } from 'lucide-react';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { supabase } from '../../lib/supabaseClient';
import { muatGrant, aturPeran } from '../../lib/tautAkun';
import { PageHeader, StatusBadge, LoadingState } from '../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { konfirmasi, konfirmasiHapus } from '../../components/ui/Konfirmasi';
import SambungTelegramWali from '../../components/wali/SambungTelegramWali';
import { Link2, UserPlus } from 'lucide-react';
import { UndangWaliKelasDialog } from '../../components/UndangWaliKelasDialog';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import { cobaSimpan, simpanBertahap, type BarisImpor } from '../../lib/pratinjauImpor';
import { pesanErrorRamah } from '../../lib/pesanError';
import { KOLOM_WALI, periksaWali, type DataWaliImpor } from '../../lib/imporData';

const WaliKelasPage: React.FC = () => {
    const { getOrgId, selectedAcademicYear, masterKelas, globalMarhalahs, fetchData, masterMarhalahs, masterKelasRelasi } = useSupabaseData();
    const [waliList, setWaliList] = useState<WaliKelas[]>([]);
    const [loading, setLoading] = useState(true);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 100;
    // Filters
    const [filterMarhalah, setFilterMarhalah] = useState<string | 'all'>('all');
    const [filterKelas, setFilterKelas] = useState<string | 'all'>('all');
    const [search, setSearch] = useState('');
    const [sambung, setSambung] = useState<WaliKelas | null>(null);
    const [undang, setUndang] = useState<WaliKelas | null>(null);
    // Paket 17: status akun dibaca dari peran sebenarnya (access_grants), bukan hanya "ada akun tertaut"
    const [grantPeta, setGrantPeta] = useState<Map<string, { id: string; role: string; status: string }[]>>(new Map());
    const [sibukAkun, setSibukAkun] = useState<number | null>(null);

    // Form
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingWali, setEditingWali] = useState<WaliKelas | null>(null);
    const [formData, setFormData] = useState({
        nama: '', marhalah: '' as string, kelas: '', no_hp: '', user_id: '' as string | null
    });

    // Custom Kelas State
    const [isCustomKelas, setIsCustomKelas] = useState(false);
    const [customKelas, setCustomKelas] = useState('');

    const fetchWali = async () => {
        if (!selectedAcademicYear) return;
        setLoading(true);
        const orgId = await getOrgId();
        if (!orgId) {
            setLoading(false);
            return;
        }
        const { data } = await (supabase.from('wali_kelas') as any).select('*').eq('organization_id', orgId).eq('academic_year_id', selectedAcademicYear.id);
        if (data) setWaliList(data as unknown as WaliKelas[]);
        const ids = Array.from(new Set(((data || []) as WaliKelas[]).map((w) => w.user_id).filter(Boolean))) as string[];
        if (ids.length) {
            const g = await muatGrant(orgId, ids);
            const peta = new Map<string, { id: string; role: string; status: string }[]>();
            g.forEach((x) => peta.set(x.user_id, [...(peta.get(x.user_id) || []), x]));
            setGrantPeta(peta);
        } else setGrantPeta(new Map());
        setLoading(false);
    };

    /** Status akun wali kelas: wali aktif / undangan / akun tertaut tapi belum berperan wali kelas / belum ada akun. */
    const statusAkun = (w: WaliKelas): 'aktif' | 'diundang' | 'belum_peran' | 'tanpa_akun' => {
        if (!w.user_id) return 'tanpa_akun';
        const g = (grantPeta.get(w.user_id) || []).find((x) => x.role === 'wali_kelas');
        if (g?.status === 'active') return 'aktif';
        if (g?.status === 'invited') return 'diundang';
        return 'belum_peran';
    };
    const jadikanWali = async (w: WaliKelas) => {
        if (!w.user_id) return;
        setSibukAkun(w.id);
        try {
            const orgId = await getOrgId();
            await aturPeran(null, w.user_id, orgId, 'wali_kelas', 'active', `Penetapan wali kelas ${w.nama}`);
            NotificationStore.addNotification(`${w.nama} sekarang bisa masuk sebagai Wali Kelas.`, 'success');
            await fetchWali();
        } catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); } finally { setSibukAkun(null); }
    };
    const lepasTautan = async (w: WaliKelas) => {
        if (!w.user_id) return;
        if (!(await konfirmasi({ title: `Lepas akun dari ${w.nama}?`, description: 'Akun ini tidak lagi melihat Kelas Saya untuk kelas ini. Data kelas dan santri tidak berubah.', confirmLabel: 'Lepas', tone: 'danger' }))) return;
        setSibukAkun(w.id);
        try {
            const orgId = await getOrgId();
            const { error } = await (supabase.from('wali_kelas') as any).update({ user_id: null }).eq('id', w.id).eq('organization_id', orgId);
            if (error) throw error;
            // cabut peran wali kelas bila akun ini tidak lagi menjadi wali kelas mana pun
            const masihWali = waliList.some((x) => x.id !== w.id && x.user_id === w.user_id);
            const g = (grantPeta.get(w.user_id) || []).find((x) => x.role === 'wali_kelas' && x.status !== 'revoked');
            if (!masihWali && g) {
                await aturPeran(g.id, w.user_id, orgId, 'wali_kelas', 'revoked', `Lepas tautan wali kelas ${w.nama}`);
            }
            NotificationStore.addNotification('Tautan akun dilepas.', 'success');
            await fetchWali();
        } catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); } finally { setSibukAkun(null); }
    };

    useEffect(() => { fetchWali(); }, [selectedAcademicYear]);

    // Derived Data
    const availableFilterKelas = useMemo(() => {
        if (filterMarhalah === 'all') return [];
        return masterKelas.filter(m => m.marhalah === filterMarhalah).map(m => m.nama_kelas);
    }, [filterMarhalah, masterKelas]);

    const availableFormKelas = useMemo(() => {
        if (!formData.marhalah) return [];
        return masterKelas.filter(m => m.marhalah === formData.marhalah).map(m => m.nama_kelas);
    }, [formData.marhalah, masterKelas]);

    const filteredData = useMemo(() => {
        return waliList.filter(w => {
            if (filterMarhalah !== 'all' && w.marhalah !== filterMarhalah) return false;
            if (filterKelas !== 'all' && w.kelas !== filterKelas) return false;
            if (search && !w.nama.toLowerCase().includes(search.toLowerCase())) return false;
            return true;
        }).sort((a, b) => {
            const marhalahOrder = globalMarhalahs;
            const mIdxA = marhalahOrder.indexOf(a.marhalah);
            const mIdxB = marhalahOrder.indexOf(b.marhalah);
            if (mIdxA !== mIdxB) return mIdxA - mIdxB;
            if (a.kelas !== b.kelas) return (a.kelas || '').localeCompare(b.kelas || '', undefined, { numeric: true });
            return (a.nama || '').localeCompare(b.nama || '');
        });
    }, [waliList, filterMarhalah, filterKelas, search, globalMarhalahs]);

    const paginatedData = useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        return filteredData.slice(startIndex, startIndex + itemsPerPage);
    }, [filteredData, currentPage]);

    const totalPages = Math.ceil(filteredData.length / itemsPerPage);

    const openModal = (wali: WaliKelas | null) => {
        setEditingWali(wali);
        setIsCustomKelas(false);
        setCustomKelas('');
        
        if (wali) {
            const predefinedClasses = masterKelas.filter(m => m.marhalah === wali.marhalah).map(m => m.nama_kelas);
            if (!predefinedClasses.includes(wali.kelas)) {
                setIsCustomKelas(true);
                setCustomKelas(wali.kelas);
            }
            setFormData({ nama: wali.nama, marhalah: wali.marhalah, kelas: wali.kelas, no_hp: wali.no_hp || '', user_id: wali.user_id || '' });
        } else {
            const initialMarhalah = masterMarhalahs.length > 0 ? masterMarhalahs[0].nama : 'Mutawassithah';
            const initialClasses = masterKelasRelasi.filter((k) => k.marhalah_id === masterMarhalahs.find((m) => m.nama === initialMarhalah)?.id).map((k) => k.nama_kelas);
            setFormData({ nama: '', marhalah: initialMarhalah, kelas: initialClasses[0] || '', no_hp: '', user_id: '' });
        }
        setIsModalOpen(true);
    };

    const handleSubmit = async () => {
        try {
            const orgId = await getOrgId();
            if (!selectedAcademicYear) return NotificationStore.addNotification("Tahun ajaran belum dipilih", "error");
            if (!formData.nama) return NotificationStore.addNotification("Nama wajib diisi", "error");
            
            const finalKelas = isCustomKelas ? customKelas : formData.kelas;
            if (!finalKelas) return NotificationStore.addNotification("Kelas wajib diisi", "error");
            
            
            const m_id = masterMarhalahs.find((m) => m.nama === formData.marhalah)?.id || null;
            const k_id = masterKelasRelasi.find((k) => k.nama_kelas === finalKelas && k.marhalah_id === m_id)?.id || null;

            const legacyEnumList = ['Mutawassithah', 'Aliyah', 'Jamiah'];
            const safeLegacyMarhalah = legacyEnumList.includes(formData.marhalah) ? formData.marhalah : 'Mutawassithah';

            const payload: any = {
                marhalah_id: m_id,
                kelas_id: k_id, 
                organization_id: orgId, 
                academic_year_id: selectedAcademicYear.id,
                nama: formData.nama,
                marhalah: formData.marhalah,
                kelas: finalKelas, 
                no_hp: formData.no_hp || null,
                user_id: formData.user_id || null 
            };
            
            if (editingWali) {
                // @ts-ignore
                delete payload.organization_id;
                let { error } = await supabase.from('wali_kelas').update(payload).eq('id', editingWali.id).eq('organization_id', orgId);
                if (error && (error.message?.toLowerCase().includes('enum') || error.code === '22P02')) {
                    payload.marhalah = safeLegacyMarhalah;
                    const res = await supabase.from('wali_kelas').update(payload).eq('id', editingWali.id).eq('organization_id', orgId);
                    error = res.error;
                }
                if (error) throw error;
            } else {
                let { error } = await supabase.from('wali_kelas').insert(payload);
                if (error && (error.message?.toLowerCase().includes('enum') || error.code === '22P02')) {
                    payload.marhalah = safeLegacyMarhalah;
                    const res = await supabase.from('wali_kelas').insert(payload);
                    error = res.error;
                }
                if (error) throw error;
            }

            // Sinkronisasi dua arah ke master_kelas_relasi (wali_kelas_name, wali_kelas_phone) & santri (wali_kelas_nama)
            try {
                if (k_id) {
                    await (supabase as any)
                        .from('master_kelas_relasi')
                        .update({
                            wali_kelas_name: formData.nama,
                            wali_kelas_phone: formData.no_hp || null,
                        })
                        .eq('id', k_id)
                        .eq('organization_id', orgId);
                }
                await (supabase as any)
                    .from('santri')
                    .update({ wali_kelas_nama: formData.nama })
                    .eq('organization_id', orgId)
                    .eq('kelas', finalKelas);
            } catch {}

            await fetchWali();
            if (fetchData) await fetchData();
            setIsModalOpen(false);
            NotificationStore.addNotification("Data wali kelas berhasil disimpan dan disinkronkan ke struktur kelas.", "success");
        } catch (error: any) {
            console.error(error);
            NotificationStore.addNotification("Gagal menyimpan data: " + error.message, "error");
        }
    };

    const handleDelete = async (id: number) => {
        if (!(await konfirmasiHapus('data wali kelas ini'))) return;
        const orgId = await getOrgId();
        if (!orgId) return;
        await supabase.from('wali_kelas').delete().eq('id', id).eq('organization_id', orgId);
        fetchWali();
        NotificationStore.addNotification("Data wali kelas berhasil dihapus.", "info");
    };

    // Import/Export
    // Paket 10 · template Excel, pratinjau impor (kelas ditautkan ke data kelas), ekspor dengan kolom template.
    const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<DataWaliImpor>[] | null>(null);
    const handleDownloadTemplate = () => {
        const m = masterMarhalahs?.[0];
        const k = masterKelasRelasi?.find((x) => !m || x.marhalah_id === m.id);
        const contoh = [{ Nama: 'Ustadz Abu Fulan', Marhalah: m?.nama || 'Ulya', Kelas: k?.nama_kelas || '10-A', 'No HP': '081234567890' }];
        const panduan = (masterKelasRelasi || []).map((x) => ({ Marhalah: (masterMarhalahs || []).find((mm) => mm.id === x.marhalah_id)?.nama || '-', Kelas: x.nama_kelas }));
        import('../../lib/excel').then(({ unduhExcel }) => unduhExcel([
            { nama: 'Data Wali Kelas', data: contoh, lebar: [26, 18, 12, 16] },
            { nama: 'Pilihan Kelas', data: panduan.length ? panduan : [{ Marhalah: '-', Kelas: 'Belum ada kelas' }], lebar: [18, 14] },
        ], 'template_import_wali_kelas.xlsx')).catch(() => NotificationStore.addNotification('Gagal membuat template Excel.', 'error'));
    };

    const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
            if (!selectedAcademicYear) { NotificationStore.addNotification('Pilih tahun ajaran terlebih dahulu', 'error'); return; }
            const rows = await parseSpreadsheet(file);
            setPratinjauImpor(periksaWali(rows, {
                marhalah: (masterMarhalahs || []).map((m) => ({ id: String(m.id), nama: m.nama })),
                kelas: (masterKelasRelasi || []).map((k) => ({ id: String(k.id), nama_kelas: k.nama_kelas, marhalah_id: k.marhalah_id ? String(k.marhalah_id) : null })),
                waliAda: waliList.map((w) => ({ id: w.id, nama: w.nama, kelas: w.kelas, kelas_id: (w as any).kelas_id ? String((w as any).kelas_id) : null })),
            }));
        } catch (e: any) { NotificationStore.addNotification(`File tidak bisa dibaca: ${e?.message || e}`, 'error'); }
        finally { if (fileInputRef.current) fileInputRef.current.value = ''; }
    };

    const simpanImpor = async (baris: BarisImpor[], lapor: (n: number) => void) => {
        const orgId = await getOrgId();
        const hasil = await simpanBertahap(baris as BarisImpor<DataWaliImpor>[], (b) => cobaSimpan(b.no, async () => {
            const d = b.data!;
            const isi = { nama: d.nama, marhalah: d.marhalah.nama, kelas: d.kelas.nama_kelas, marhalah_id: d.marhalah.id, kelas_id: d.kelas.id, no_hp: d.no_hp };
            const { error } = d.id
                ? await supabase.from('wali_kelas').update(isi as any).eq('id', d.id).eq('organization_id', orgId)
                : await supabase.from('wali_kelas').insert({ ...isi, organization_id: orgId, academic_year_id: selectedAcademicYear!.id } as any);
            if (error) throw error;
        }, pesanErrorRamah), lapor);
        await fetchWali();
        return hasil;
    };

    const handleExportExcel = () => exportToExcel(filteredData.map((w) => ({ Nama: w.nama, Marhalah: w.marhalah || '', Kelas: w.kelas || '', 'No HP': w.no_hp || '' })), 'Data_Wali_Kelas');

    const handleExportPDF = () => {
        const columns = ['Nama', 'Marhalah', 'Kelas', 'No HP'];
        const rows = waliList.map(w => [w.nama, w.marhalah, w.kelas, w.no_hp || '-']);
        exportToPDF("Data Wali Kelas", columns, rows, "Data_Wali_Kelas");
    };

    if (loading) return <LoadingState label="Memuat data…" />;

    return (
        <div className="space-y-5 pb-12 font-sans">
            <input type="file" ref={fileInputRef} onChange={handleImportExcel} accept=".xlsx,.csv" className="hidden" />
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor wali kelas" kolom={KOLOM_WALI} baris={pratinjauImpor || []}
                satuan="wali kelas" onImpor={simpanImpor} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_wali_kelas" />

            <PageHeader
                title="Wali Kelas"
                description="Nama wali kelas per kelas, dipakai di dokumen kelas & raport."
                actions={
                    <>
                        <ActionDropdown label="Impor Excel" icon={<Upload size={16}/>}>
                            <button onClick={() => fileInputRef.current?.click()} className="menu-item">
                                <FileSpreadsheet size={14} className="mr-2 text-emerald-600"/> Unggah File Excel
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
              <div className="grid-filter sm:grid-cols-3 lg:grid-cols-3">
                <input
                  type="text"
                  placeholder="Cari nama wali kelas..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="kontrol kontrol-cari"
                />
                <select
                  value={filterMarhalah}
                  onChange={e => {setFilterMarhalah(e.target.value as any); setFilterKelas('all')}}
                  className="kontrol"
                >
                  <option value="all">Semua Marhalah</option>
                  {masterMarhalahs.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>)}
                </select>
                <select
                  value={filterKelas}
                  onChange={e => setFilterKelas(e.target.value)}
                  disabled={filterMarhalah === 'all'}
                  className="kontrol"
                >
                  <option value="all">Semua Kelas</option>
                  {filterMarhalah !== 'all' && availableFilterKelas.map(k => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
            </div>
            <div className="wadah-tabel flex flex-col h-auto min-h-[500px]">
                <div className="flex-1 overflow-auto p-0 min-h-[300px]">
                    <table className="tabel tabel-kartu">
                        <thead className="sticky top-0 z-10">
                            <tr>
                                <th>Nama Wali Kelas</th>
                                <th>Marhalah</th>
                                <th>Kelas</th>
                                <th>No HP</th>
                                <th>Telegram</th>
                                <th>Akun</th>
                                <th className="text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedData.map(w => (
                                <tr key={w.id}>
                                    <td className="text-sm font-semibold text-slate-800 group-hover:text-blue-600 transition-colors">{w.nama}</td>
                                    <td data-label="Marhalah" className="text-sm font-semibold text-slate-600"><MarhalahLabel text={w.marhalah} id={w.marhalah_id} /></td>
                                    <td data-label="Kelas">
                                        <span className="badge badge-biru">
                                            <KelasLabel text={w.kelas} id={w.kelas_id} />
                                        </span>
                                    </td>
                                    <td data-label="No HP" className="text-sm font-medium text-slate-600">{w.no_hp || '-'}</td>
                                    <td data-label="Telegram">
                                        {w.telegram_chat_id ? (
                                            <div className="flex items-center gap-2">
                                                <StatusBadge label="Tersambung" tone="success" dot />
                                                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                                                    if (!(await konfirmasi({ title: `Putuskan Telegram ${w.nama}?`, description: 'Wali kelas ini tidak lagi menerima laporan kehadiran sampai disambungkan kembali.', confirmLabel: 'Putuskan', tone: 'danger' }))) return;
                                                    const { error } = await (supabase as any).rpc('rpc_wali_kelas_putus', { p_id: w.id });
                                                    if (error) NotificationStore.addNotification(error.message, 'error'); else fetchWali();
                                                }}>Putuskan</button>
                                            </div>
                                        ) : (
                                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSambung(w)}><Link2 size={14} /> Sambungkan</button>
                                        )}
                                    </td>
                                    <td data-label="Akun">
                                        {(() => {
                                            const st = statusAkun(w);
                                            if (st === 'tanpa_akun') return <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUndang(w)}><UserPlus size={14} /> Buat akun</button>;
                                            return (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    {st === 'aktif' && <StatusBadge label="Wali kelas aktif" tone="success" dot />}
                                                    {st === 'diundang' && <StatusBadge label="Undangan belum diterima" tone="warning" dot />}
                                                    {st === 'belum_peran' && (<>
                                                        <StatusBadge label="Belum jadi wali kelas" tone="warning" dot />
                                                        <button type="button" className="btn btn-primary btn-sm" disabled={sibukAkun === w.id} onClick={() => jadikanWali(w)}>Jadikan wali kelas</button>
                                                    </>)}
                                                    <button type="button" className="btn btn-ghost btn-sm" disabled={sibukAkun === w.id} onClick={() => lepasTautan(w)}>Lepas</button>
                                                </div>
                                            );
                                        })()}
                                    </td>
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
                                    <td colSpan={7} className="py-16 text-center">
                                        <div className="flex flex-col items-center justify-center text-slate-400">
                                            <Search size={48} className="mb-4 opacity-20" />
                                            <p className="text-sm font-medium">Tidak ada data wali kelas ditemukan.</p>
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

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingWali ? "Edit Wali Kelas" : "Tambah Wali Kelas"}>
                <div className="space-y-5 mt-2">
                    <div>
                        <label className="field-label">Nama <span className="text-red-500">*</span></label>
                        <input type="text" placeholder="Masukkan nama wali kelas..." className="field w-full" value={formData.nama} onChange={e => setFormData({...formData, nama: e.target.value})} />
                    </div>
                    <div>
                        <label className="field-label">No HP</label>
                        <input type="text" placeholder="Contoh: 08123456789" className="field w-full" value={formData.no_hp} onChange={e => setFormData({...formData, no_hp: e.target.value})} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="field-label">Marhalah <span className="text-red-500">*</span></label>
                            <select className="field w-full" value={formData.marhalah} onChange={e => {
                                const newMarhalah = e.target.value;
                                const availableForNew = masterKelasRelasi.filter((k) => k.marhalah_id === masterMarhalahs.find((m) => m.nama === newMarhalah)?.id).map((k) => k.nama_kelas);
                                setFormData({...formData, marhalah: newMarhalah, kelas: availableForNew[0] || ''});
                                setIsCustomKelas(false);
                            }}>
                                {masterMarhalahs.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>)}
                            </select>
                        </div>
                        <div className="flex flex-col gap-2">
                             <label className="field-label">Kelas <span className="text-red-500">*</span></label>
                            <select className="field w-full" value={isCustomKelas ? 'NEW_CLASS' : formData.kelas} onChange={e => {
                                if (e.target.value === 'NEW_CLASS') {
                                    setIsCustomKelas(true);
                                    setFormData({...formData, kelas: ''});
                                } else {
                                    setIsCustomKelas(false);
                                    setFormData({...formData, kelas: e.target.value});
                                }
                            }}>
                                {availableFormKelas.map(k => <option key={k} value={k}>{k}</option>)}
                                <option value="NEW_CLASS" className="font-semibold text-blue-600">+ Buat Kelas Baru</option>
                            </select>
                            {isCustomKelas && (
                                <input 
                                    type="text" 
                                    placeholder="Ketik nama kelas baru..." 
                                    className="w-full border border-blue-300 rounded-xl px-4 py-2 bg-blue-50/50 outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-sm font-semibold text-blue-900 placeholder:text-blue-400" 
                                    value={customKelas} 
                                    onChange={e => setCustomKelas(e.target.value)} 
                                    autoFocus
                                />
                            )}
                        </div>
                    </div>
                     
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                        Nama Wali Kelas ini otomatis disinkronkan ke struktur <span className="font-semibold text-slate-800">master_kelas_relasi</span> dan atribut santri pada kelas terkait untuk keperluan cetak raport.
                    </div>
                    <div className="flex justify-end gap-3 pt-6 border-t border-slate-200/80">
                        <button onClick={() => setIsModalOpen(false)} className="btn btn-secondary">Batal</button>
                        <button onClick={handleSubmit} className="btn btn-primary justify-center min-w-[120px]">Simpan Data</button>
                    </div>
                </div>
            </Modal>
            <SambungTelegramWali wali={sambung} onTutup={() => { setSambung(null); fetchWali(); }} />
            {undang && <UndangWaliKelasDialog waliKelasId={undang.id} nama={undang.nama} kelas={`${undang.marhalah || ''} ${undang.kelas || ''}`.trim()} onTutup={(ok) => { setUndang(null); if (ok) fetchWali(); }} />}
        </div>
    );
};

export default WaliKelasPage;

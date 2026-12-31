import { NomorHalaman } from '../../components/ui/TabelData';
import SaringHp from '../../components/ui/SaringHp';
import { tampilKode } from '../../lib/telegramPesan';
import { PeringatanLangganan, useLanggananSaya, DialogKuotaPenuh } from '../../components/LanggananLembaga';
import { arahSantri } from '../../lib/arahHafalan';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown, { MenuLainnya } from '../../components/ActionDropdown';
import { useSupabaseData, useRiwayat } from '../../hooks/useSupabaseData';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { Marhalah, Santri } from '../../types';
import { Plus, Trash, Upload, Download, Search, Edit, FileText, FileSpreadsheet, ChevronRight, Send, Link as LinkIcon, ListFilter, ArrowUpDown, TrendingUp, ArrowRightLeft } from 'lucide-react';
import { PindahKelasDialog } from '../../components/PindahKelasDialog';
import { tampilkanError } from '../../lib/pesanError';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { supabase } from '../../lib/supabaseClient';
import { PageHeader, StatusBadge, LoadingState } from '../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { useSantriPageLogika, type SantriPageLogika, normalizeTanggal } from './SantriPage.logika';
import { statusSantriAktif } from '../../lib/statusAktif';
import { namaRapi } from '../../lib/tampilan';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import TabelUrut from '../../components/ui/TabelUrut';
import { PengaturanNis } from '../../components/PengaturanNis';

export * from './SantriPage.logika';

const SantriPage: React.FC = () => {
  const s = useSantriPageLogika();
  // Paket 35: kuota santri aktif per paket; saat penuh, tombol Tambah membuka penjelasan
  const langganan = useLanggananSaya();
  const [kuotaBuka, setKuotaBuka] = useState(false);
  const { wajibNis, imporDilewati, studentId, navigate, handleWA, allSantri, santri, halaqah, setoranHarian, fetchData, loading, error, getOrgId, masterKelas, globalMarhalahs, masterMarhalahs, masterKelasRelasi, selectedAcademicYear, academicYears, isModalOpen, setIsModalOpen, isSubmitting, setIsSubmitting, editingPerson, setEditingPerson, detailSantri, setDetailSantri, studentEnrollmentHistory, setStudentEnrollmentHistory, formData, setFormData, filterMarhalah, setFilterMarhalah, filterKelas, setFilterKelas, filterSearch, setFilterSearch, filterStatus, setFilterStatus, filterUnenrolledOnly, setFilterUnenrolledOnly, sortConfig, setSortConfig, handleSort, getSortIcon, fileInputRef, currentPage, setCurrentPage, itemsPerPage, activeSantri, enrolledIdSet, unenrolledCount, openDetailTimeline, availableFilterKelas, availableFormKelas, filteredData, paginatedData, totalPages, openModal, handleSubmit, handleDelete, handleDownloadTemplate, handleImportCSV, handleExportPDF, handleExportExcel, pratinjauImpor, setPratinjauImpor, simpanImporSantri, KOLOM_SANTRI } = s;


  const tampilStatus = filterStatus !== 'active';
  // Paket 16: pindah kelas bertanggal (riwayat kelas tetap tercatat)
  const [pindah, setPindah] = useState<Santri | null>(null);
  // Paket 33 (UI/UX): Format NIS pindah dari Pengaturan ke halaman Santri (dibuka dalam modal)
  const [bukaNis, setBukaNis] = useState(false);
  const pindahkan = async (o: { kelasId: string; berlaku: string; catatan: string }) => {
    if (!pindah) return;
    const { error: e } = await (supabase as any).rpc('rpc_pindah_kelas', { p_student_id: pindah.id, p_kelas_id: o.kelasId, p_berlaku: o.berlaku, p_catatan: o.catatan || null, p_academic_year_id: selectedAcademicYear?.id ?? null });
    if (e) { tampilkanError(e, 'Gagal memindahkan kelas'); return; }
    NotificationStore.addNotification(`${namaRapi(pindah.nama)} dipindahkan kelas.`, 'success');
    setPindah(null);
    await fetchData({ tanpaAbsensi: true });
  };
  const pilihanKelas = (masterKelasRelasi || []).map((k) => ({
    id: String(k.id),
    nama: `${(masterMarhalahs || []).find((m) => String(m.id) === String(k.marhalah_id))?.nama || ''} ${k.nama_kelas}`.trim(),
  })).sort((a, b) => a.nama.localeCompare(b.nama, 'id', { numeric: true }));
  const waliBelumLengkap = filteredData.filter((x) => !x.nama_wali || !x.no_hp_wali).length;

    if (loading) return <LoadingState label="Memuat data…" />;
    if (error) return <p className="text-error">{error}</p>;
  return (
        <div className="space-y-4 pb-12 font-sans">
            <input type="file" ref={fileInputRef} onChange={handleImportCSV} accept=".csv,.xlsx" hidden />
            <Modal isOpen={bukaNis} onClose={() => setBukaNis(false)} title="Format NIS" maxWidth="md">
                <PengaturanNis tanpaKartu />
            </Modal>
            {pindah && (
                <PindahKelasDialog nama={namaRapi(pindah.nama)} kelasLama={`${pindah.marhalah || ''} ${pindah.kelas || ''}`.trim()}
                    pilihanKelas={pilihanKelas.filter((k) => k.id !== String(pindah.kelas_id))} onBatal={() => setPindah(null)} onPindah={pindahkan} />
            )}
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor santri" kolom={KOLOM_SANTRI} baris={pratinjauImpor || []}
                satuan="santri" onImpor={simpanImporSantri} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_santri" dilewati={imporDilewati}
                keterangan="Periksa dulu sebelum disimpan. Santri dikenali lewat ID atau NIS (cukup salah satu) lalu diperbarui; baris tanpa ID & NIS menjadi santri baru. Baris bergalat tidak diimpor." />
            <PageHeader
                title="Santri"
                description="Identitas santri dan kelasnya pada tahun ajaran ini. Klik nama santri untuk melihat progres & riwayat kelas."
                actions={
                    <>
                        <button type="button" className="btn btn-secondary" onClick={() => setBukaNis(true)}>Format NIS</button>
                        <ActionDropdown label="Impor / Ekspor" icon={<Download size={16}/>}>
                            <button onClick={handleExportExcel} className="menu-item">
                                <FileSpreadsheet size={16} className="text-emerald-600"/> Ekspor Excel
                            </button>
                            <button onClick={handleExportPDF} className="menu-item">
                                <FileText size={16} className="text-red-600"/> Ekspor PDF
                            </button>
                            <button onClick={() => fileInputRef.current?.click()} className="menu-item border-t border-slate-100">
                                <Upload size={16} className="text-blue-600"/> Impor dari Excel/CSV
                            </button>
                            <button onClick={handleDownloadTemplate} className="menu-item">
                                <Download size={16} className="text-slate-500"/> Unduh templat impor
                            </button>
                        </ActionDropdown>

                        <button
                            onClick={() => (langganan?.kuota_penuh ? setKuotaBuka(true) : openModal(null))}
                            className="btn btn-primary justify-center"
                        >
                            <Plus size={16}/> Tambah Santri
                        </button>
                    </>
                }
            />

            <PeringatanLangganan />
            {langganan && <DialogKuotaPenuh l={langganan} isOpen={kuotaBuka} onClose={() => setKuotaBuka(false)} />}

            {/* Banner hanya bila ada santri aktif tanpa kelas */}
            {unenrolledCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                    <span className="text-sm">
                        <span className="font-semibold">{unenrolledCount} santri aktif</span> belum punya kelas pada Tahun Ajaran {selectedAcademicYear?.name || 'ini'}.
                    </span>
                    <button
                        type="button"
                        onClick={() => setFilterUnenrolledOnly((prev) => !prev)}
                        className="btn btn-secondary btn-sm"
                    >
                        {filterUnenrolledOnly ? 'Tampilkan semua santri' : 'Tampilkan yang belum punya kelas'}
                    </button>
                </div>
            )}

            {/* Content Wrap */}
            <div className="panel-filter">
              <div className="grid-filter">
                <input 
                                                type="text" 
                                                placeholder="Cari nama / ID santri..."
                                                value={filterSearch} 
                                                onChange={e => setFilterSearch(e.target.value)} 
                                                className="kontrol kontrol-cari"
                                            />
                <SaringHp><select 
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
                <select 
                                                        value={filterStatus}
                                                        onChange={e => setFilterStatus(e.target.value)}
                                                        className="kontrol"
                                                    >
                                                        <option value="active">Aktif</option>
                                                        <option value="inactive">Tidak Aktif</option>
                                                        <option value="all">Semua Status</option>
                                                    </select></SaringHp>
              </div>
            </div>
            <div className="wadah-tabel">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <span className="text-sm text-slate-600">
                        <span className="font-medium text-slate-900 tabular-nums">{filteredData.length}</span> santri
                        {unenrolledCount === 0 && <span className="text-slate-500"> · semua sudah punya kelas</span>}
                    </span>
                    {waliBelumLengkap > 0 && <StatusBadge label={`${waliBelumLengkap} data wali belum lengkap`} tone="warning" />}
                </div>
                <ul className="divide-y divide-slate-100 md:hidden">
                    {paginatedData.map((s) => (
                        <li key={s.id} className="flex items-center gap-2 py-2 pl-4 pr-2">
                            <button type="button" onClick={() => openDetailTimeline(s)} className="min-w-0 flex-1 py-1 text-left">
                                <span className="block truncate text-sm font-medium text-slate-900">{namaRapi(s.nama)}</span>
                                <span className="block truncate text-xs text-slate-500">{s.kelas} {s.marhalah} · {s.kode ? `NIS ${s.kode}` : `ID ${s.id}`}</span>
                            </button>
                            {!enrolledIdSet.has(s.id) ? <StatusBadge label="Belum punya kelas" tone="warning" />
                                : !s.telegram_chat_id && <span className="shrink-0 text-xs text-slate-500">Telegram belum</span>}
                            <MenuLainnya label={`Tindakan untuk ${s.nama}`} items={[
                                            { label: 'Profil capaian', onClick: () => navigate(`/app/capaian/${s.id}`) },
                                            ...(s.kelas_id ? [{ label: 'Pindah kelas', onClick: () => setPindah(s) }] : []),
                                            { label: 'Ubah data', onClick: () => openModal(s) },
                                            { label: 'Hapus', bahaya: true, onClick: () => handleDelete(s.id) },
                                        ]} />
                        </li>
                    ))}
                    {paginatedData.length === 0 && <li className="px-4 py-12 text-center text-sm text-slate-500">Tidak ada santri yang cocok dengan filter ini.</li>}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                    <TabelUrut className="tabel tabel-kartu">
                        <thead>
                            <tr>
                                <th data-urut="tidak" className="w-12 text-center">No</th>
                                <th data-urut="tidak" className="min-w-[220px]"><button type="button" onClick={() => handleSort('nama')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Santri {getSortIcon('nama')}</button></th>
                                <th data-urut="tidak" className="min-w-[140px]"><button type="button" onClick={() => handleSort('marhalah_kelas')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Kelas {getSortIcon('marhalah_kelas')}</button></th>
                                {tampilStatus && <th data-urut="tidak" className="w-28 text-center"><button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Status {getSortIcon('status')}</button></th>}
                                <th data-urut="tidak" className="min-w-[180px]"><button type="button" onClick={() => handleSort('nama_wali')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Wali {getSortIcon('nama_wali')}</button></th>
                                <th data-urut="tidak" className="min-w-[160px]"><button type="button" onClick={() => handleSort('telegram_chat_id')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Telegram wali {getSortIcon('telegram_chat_id')}</button></th>
                                <th data-urut="tidak" className="w-16"><span className="sr-only">Aksi</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedData.map((s, idx) => {
                                const kodeTg = (s as Santri & { kode_telegram?: string | null }).kode_telegram;
                                return (
                                <tr key={s.id}>
                                    <td data-label="No" className="text-center text-slate-400 tabular-nums">{(currentPage - 1) * itemsPerPage + idx + 1}</td>
                                    <td data-label="Santri">
                                        <div>
                                            <button type="button" onClick={() => openDetailTimeline(s)} className="text-left font-medium text-slate-900 hover:text-blue-700">{namaRapi(s.nama)}</button>
                                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                                                <span>ID {s.id}{s.kode ? ` · NIS ${s.kode}` : ''}</span>
                                                {!enrolledIdSet.has(s.id) && <StatusBadge label="Belum punya kelas" tone="warning" />}
                                            </div>
                                        </div>
                                    </td>
                                    <td data-label="Kelas">
                                        <span className="text-slate-900"><KelasLabel text={s.kelas} id={s.kelas_id} /></span>
                                        <span className="text-slate-500"> · <MarhalahLabel text={s.marhalah} id={s.marhalah_id} /></span>
                                    </td>
                                    {tampilStatus && (
                                        <td data-label="Status" className="text-center">
                                            <StatusBadge label={statusSantriAktif(s.status) ? 'Aktif' : 'Tidak aktif'} tone={statusSantriAktif(s.status) ? 'success' : 'neutral'} />
                                        </td>
                                    )}
                                    <td data-label="Wali">
                                        {s.nama_wali || s.no_hp_wali ? (
                                            <div>
                                                <div className="text-slate-900">{s.nama_wali ? namaRapi(s.nama_wali) : <span className="text-slate-400">—</span>}</div>
                                                {s.no_hp_wali && (
                                                    <button type="button" onClick={() => handleWA(s.no_hp_wali!)} className="text-xs text-slate-500 tabular-nums hover:text-blue-700" title="Kirim WhatsApp">{s.no_hp_wali}</button>
                                                )}
                                            </div>
                                        ) : (
                                            <span className="text-slate-400">—</span>
                                        )}
                                    </td>
                                    <td data-label="Telegram wali">
                                        <span className="inline-flex items-center gap-2">
                                            {s.telegram_chat_id
                                                ? <StatusBadge label="Terhubung" tone="success" />
                                                : <StatusBadge label="Belum" tone="neutral" />}
                                            {!s.telegram_chat_id && kodeTg && <span className="text-xs text-slate-500">{tampilKode(kodeTg)}</span>}
                                        </span>
                                    </td>
                                    <td data-label="Aksi" className="text-right">
                                        <MenuLainnya label={`Tindakan untuk ${s.nama}`} items={[
                                            { label: 'Profil capaian', onClick: () => navigate(`/app/capaian/${s.id}`) },
                                            ...(s.kelas_id ? [{ label: 'Pindah kelas', onClick: () => setPindah(s) }] : []),
                                            { label: 'Ubah data', onClick: () => openModal(s) },
                                            { label: 'Hapus', bahaya: true, onClick: () => handleDelete(s.id) },
                                        ]} />
                                    </td>
                                </tr>
                                );
                            })}
                            {paginatedData.length === 0 && (
                                <tr>
                                    <td colSpan={tampilStatus ? 7 : 6} className="py-16 text-center text-sm text-slate-500">
                                        Tidak ada santri yang cocok dengan filter ini.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </TabelUrut>
                </div>

                {totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                        <span className="tabular-nums">
                            Menampilkan {((currentPage - 1) * itemsPerPage) + 1}–{Math.min(currentPage * itemsPerPage, filteredData.length)} dari {filteredData.length}
                        </span>
                        <NomorHalaman halaman={currentPage} jumlah={totalPages} ke={setCurrentPage} />
                    </div>
                )}
            </div>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingPerson ? "Ubah santri" : "Tambah santri"}>
                <div className="space-y-5">
                    <div className="space-y-4">
                        <div>
                            <label className="field-label">NIS {wajibNis ? <span className="text-red-500">*</span> : <span className="font-normal text-slate-400">(opsional)</span>}</label>
                            <input type="text" placeholder={wajibNis ? 'Masukkan NIS' : 'Kosongkan bila lembaga belum memakai NIS'} className="field w-full" value={formData.kode} onChange={e => setFormData({...formData, kode: e.target.value})} />
                        </div>
                        <div>
                            <label className="field-label">Nama Lengkap <span className="text-red-500">*</span></label>
                            <input type="text" placeholder="Nama Lengkap" className="field w-full" value={formData.nama} onChange={e => setFormData({...formData, nama: e.target.value})} />
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="field-label">Tanggal Lahir</label>
                                <input type="date" max={new Date().toISOString().slice(0, 10)} className="field w-full" value={formData.tanggal_lahir} onChange={e => setFormData({...formData, tanggal_lahir: e.target.value})} />
                            </div>
                            <div>
                                <label className="field-label">Asal</label>
                                <input type="text" placeholder="Kota/kabupaten asal" className="field w-full" value={formData.asal} onChange={e => setFormData({...formData, asal: e.target.value})} />
                            </div>
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="field-label">Marhalah <span className="text-red-500">*</span></label>
                                <select 
                                    className="field w-full" 
                                    value={formData.marhalah} 
                                    onChange={e => {
                                        const newMarhalah = e.target.value;
                                        const targetM = masterMarhalahs?.find((m) => m.nama === newMarhalah);
                                        let availableForNew = targetM
                                            ? masterKelasRelasi?.filter((k) => k.marhalah_id === targetM.id).map((k) => k.nama_kelas)
                                            : [];
                                        if (!availableForNew || availableForNew.length === 0) {
                                            availableForNew = masterKelas?.filter(m => m.marhalah === newMarhalah).map(m => m.nama_kelas) || [];
                                        }
                                        setFormData({
                                            ...formData, 
                                            marhalah: newMarhalah, 
                                            kelas: availableForNew[0] || ''
                                        });
                                    }}
                                >
                                    {masterMarhalahs?.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>)}
                                </select>
                            </div>
                            <div className="flex flex-col">
                                <label className="field-label">Kelas <span className="text-red-500">*</span></label>
                                <select 
                                    className="field w-full" 
                                    value={formData.kelas} 
                                    onChange={e => setFormData({...formData, kelas: e.target.value})}
                                >
                                    {availableFormKelas.length === 0 && <option value="">Tidak ada kelas (atur di Pengaturan)</option>}
                                    {availableFormKelas.map(k => <option key={k} value={k}>{k}</option>)}
                                </select>
                            </div>
                        </div>
                    </div>
                    
                    <div className="border-t border-slate-200/80 pt-5 space-y-4">
                        <div className="flex items-center gap-2 mb-2">
                            <p className="judul-bagian">Data wali</p>
                        </div>
                        <div>
                            <label className="field-label">Nama Wali</label>
                            <input type="text" placeholder="Nama Wali Santri" className="field w-full" value={formData.nama_wali} onChange={e => setFormData({...formData, nama_wali: e.target.value})} />
                        </div>
                        <div>
                            <label className="field-label">No HP / WhatsApp</label>
                            <input type="text" placeholder="08xxxxxxxxxx" className="field w-full" value={formData.no_hp_wali} onChange={e => setFormData({...formData, no_hp_wali: e.target.value})} />
                        </div>

                        <div>
                            <label className="field-label">Telegram Chat ID <span className="normal-case font-medium text-slate-400">(terisi otomatis saat wali mengirim kode ke bot)</span></label>
                            <input type="text" placeholder="Contoh: 123456789" className="field w-full" value={formData.telegram_chat_id} onChange={e => setFormData({...formData, telegram_chat_id: e.target.value})} />
                        </div>
                    </div>

                    <div className="space-y-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center gap-2 mb-2">
                            <p className="judul-bagian">Status santri</p>
                        </div>
                        <div>
                            <label className="field-label">Status <span className="text-red-500">*</span></label>
                            <select className="field w-full" value={formData.status} onChange={e => setFormData({...formData, status: e.target.value as any})}>
                                <option value="active">Aktif</option>
                                <option value="inactive">Tidak Aktif</option>
                            </select>
                        </div>
                    </div>
                    
                    <div className="kaki-dialog">
                        <button onClick={() => setIsModalOpen(false)} className="btn btn-secondary">Batal</button>
                        <button onClick={handleSubmit} disabled={isSubmitting} className="btn btn-primary justify-center min-w-[120px]">
                            {isSubmitting ? (
                                <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2"></div> Menyimpan...</>
                            ) : 'Simpan Data'}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Modal Linimasa Progres & Riwayat Enrollment Santri */}
            <Modal
                isOpen={Boolean(detailSantri)}
                onClose={() => {
                    setDetailSantri(null);
                    if (studentId) navigate('/app/students', { replace: true });
                }}
                title={`${detailSantri?.nama || 'Santri'}`}
            >
                {detailSantri && (
                    <div className="space-y-4">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="text-sm text-slate-900">{detailSantri.kelas} {detailSantri.marhalah}</div>
                                <div className="text-xs text-slate-500 mt-0.5">ID {detailSantri.id} · NIS {detailSantri.kode || '-'}</div>
                            </div>
                            <StatusBadge
                                label={statusSantriAktif(detailSantri.status) ? 'Aktif' : 'Tidak aktif'}
                                tone={statusSantriAktif(detailSantri.status) ? 'success' : 'neutral'}
                            />
                        </div>

                        <div>
                            <h4 className="judul-bagian mb-2">Wali</h4>
                            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-slate-500">Nama</dt><dd className="text-slate-900">{detailSantri.nama_wali ? namaRapi(detailSantri.nama_wali) : '—'}</dd></div>
                                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-slate-500">Nomor HP</dt><dd className="tabular-nums text-slate-900">{detailSantri.no_hp_wali || '—'}</dd></div>
                                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-slate-500">Telegram</dt><dd className="text-slate-900">{detailSantri.telegram_chat_id ? 'Terhubung' : 'Belum terhubung'}</dd></div>
                            </dl>
                        </div>

                        <div>
                            <h4 className="judul-bagian mb-2">
                                Riwayat kelas per tahun ajaran
                            </h4>
                            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                                {studentEnrollmentHistory.map((row) => {
                                    const st = String(row.status || row.enrollment_status || 'active');
                                    return (
                                        <div key={row.id || row.academic_year_id} className="flex justify-between gap-3 px-4 py-2.5">
                                            <dt className="text-slate-900">{(academicYears || []).find((a) => a.id === row.academic_year_id)?.name || `Tahun ${row.academic_year_id}`}
                                                <span className="block text-xs text-slate-500">{row.enrolled_at || '-'} {row.left_at ? `s/d ${row.left_at}` : 's/d sekarang'}</span></dt>
                                            <dd className="text-right text-slate-900">{row.kelas} {row.marhalah}
                                                <span className="block text-xs text-slate-500">{({ active: 'Aktif', promoted: 'Naik kelas', graduated: 'Lulus' } as Record<string, string>)[st] || st}</span></dd>
                                        </div>
                                    );
                                })}
                                {studentEnrollmentHistory.length === 0 && <div className="px-4 py-3 text-slate-500">Belum ada riwayat kelas.</div>}
                            </dl>
                        </div>

                        <div>
                            <h4 className="judul-bagian mb-2">
                                Halaqah & setoran
                            </h4>
                            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-slate-500">Halaqah</dt><dd className="text-right text-slate-900">
                                    {(halaqah || [])
                                        .filter((h) => (h.active_santri || h.santri).some((st) => st.id === detailSantri.id))
                                        .map((h) => `${h.nama} (${h.musammi?.nama || '-'})`)
                                        .join(', ') || 'Belum punya halaqah'}
                                </dd></div>
                                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-slate-500">Setoran tercatat</dt><dd className="tabular-nums text-slate-900">{(setoranHarian || []).filter((st) => st.santri_id === detailSantri.id).length} kali</dd></div>
                            </dl>
                        </div>

                        <div className="kaki-dialog">
                            <button
                                type="button"
                                onClick={() => {
                                    const target = detailSantri;
                                    setDetailSantri(null);
                                    if (studentId) navigate('/app/students', { replace: true });
                                    openModal(target);
                                }}
                                className="btn btn-primary"
                            >
                                Ubah data
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setDetailSantri(null);
                                    if (studentId) navigate('/app/students', { replace: true });
                                }}
                                className="btn btn-secondary"
                            >
                                Tutup
                            </button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default SantriPage;

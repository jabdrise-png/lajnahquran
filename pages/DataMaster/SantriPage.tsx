import { tampilKode } from '../../lib/telegramPesan';
import { PeringatanLangganan, useLanggananSaya, DialogKuotaPenuh } from '../../components/LanggananLembaga';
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
        <div className="space-y-5 pb-12 font-sans">
            <input type="file" ref={fileInputRef} onChange={handleImportCSV} accept=".csv,.xlsx" className="hidden" />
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
                <select 
                                                        value={filterStatus}
                                                        onChange={e => setFilterStatus(e.target.value)}
                                                        className="kontrol"
                                                    >
                                                        <option value="active">Aktif</option>
                                                        <option value="inactive">Tidak Aktif</option>
                                                        <option value="all">Semua Status</option>
                                                    </select>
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
                <div className="overflow-x-auto">
                    <TabelUrut className="tabel tabel-kartu">
                        <thead>
                            <tr>
                                <th className="w-12 text-center">No</th>
                                <th className="min-w-[220px]"><button type="button" onClick={() => handleSort('nama')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Santri {getSortIcon('nama')}</button></th>
                                <th className="min-w-[140px]"><button type="button" onClick={() => handleSort('marhalah_kelas')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Kelas {getSortIcon('marhalah_kelas')}</button></th>
                                {tampilStatus && <th className="w-28 text-center"><button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Status {getSortIcon('status')}</button></th>}
                                <th className="min-w-[180px]"><button type="button" onClick={() => handleSort('nama_wali')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Wali {getSortIcon('nama_wali')}</button></th>
                                <th className="min-w-[160px]"><button type="button" onClick={() => handleSort('telegram_chat_id')} className="inline-flex items-center gap-1.5 hover:text-slate-900">Telegram wali {getSortIcon('telegram_chat_id')}</button></th>
                                <th className="w-24 text-right">Aksi</th>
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
                                            {!s.telegram_chat_id && kodeTg && <span className="font-mono text-xs text-slate-500">{tampilKode(kodeTg)}</span>}
                                        </span>
                                    </td>
                                    <td data-label="Aksi" className="text-right">
                                        <div className="inline-flex items-center justify-end gap-1">
                                            <button type="button" onClick={() => navigate(`/app/capaian/${s.id}`)} className="btn-icon" aria-label="Profil capaian" title="Profil capaian">
                                                <TrendingUp size={16} />
                                            </button>
                                            {s.kelas_id && (
                                                <button type="button" onClick={() => setPindah(s)} className="btn-icon" aria-label="Pindah kelas" title="Pindah kelas">
                                                    <ArrowRightLeft size={16} />
                                                </button>
                                            )}
                                            <button type="button" onClick={() => openModal(s)} className="btn-icon" aria-label="Ubah santri" title="Ubah">
                                                <Edit size={16} />
                                            </button>
                                            <button type="button" onClick={() => handleDelete(s.id)} className="btn-icon btn-icon-bahaya" aria-label="Hapus santri" title="Hapus">
                                                <Trash size={16} />
                                            </button>
                                        </div>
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
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="btn btn-secondary btn-sm">Sebelumnya</button>
                            <span className="tabular-nums">{currentPage} / {totalPages}</span>
                            <button type="button" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="btn btn-secondary btn-sm">Berikutnya</button>
                        </div>
                    </div>
                )}
            </div>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingPerson ? "Edit Santri" : "Tambah Santri"}>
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
                        <div className="grid grid-cols-2 gap-5">
                            <div>
                                <label className="field-label">Tanggal Lahir</label>
                                <input type="date" max={new Date().toISOString().slice(0, 10)} className="field w-full" value={formData.tanggal_lahir} onChange={e => setFormData({...formData, tanggal_lahir: e.target.value})} />
                            </div>
                            <div>
                                <label className="field-label">Asal</label>
                                <input type="text" placeholder="Kota/kabupaten asal" className="field w-full" value={formData.asal} onChange={e => setFormData({...formData, asal: e.target.value})} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-5">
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
                            <div className="w-1.5 h-4 bg-emerald-500 rounded-full"></div>
                            <p className="text-xs font-semibold text-slate-700">Data Wali</p>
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
                            <div className="w-1.5 h-4 bg-orange-500 rounded-full"></div>
                            <p className="text-xs font-semibold text-slate-700">Status Santri</p>
                        </div>
                        <div>
                            <label className="field-label">Status <span className="text-red-500">*</span></label>
                            <select className="field w-full" value={formData.status} onChange={e => setFormData({...formData, status: e.target.value as any})}>
                                <option value="active">Aktif</option>
                                <option value="inactive">Tidak Aktif</option>
                            </select>
                        </div>
                    </div>
                    
                    <div className="flex justify-end pt-6 gap-3 border-t border-slate-200/80">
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
                title={`Profil Induk & Linimasa Santri — ${detailSantri?.nama || ''}`}
            >
                {detailSantri && (
                    <div className="space-y-4">
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="text-sm font-semibold text-slate-900">{detailSantri.nama}</div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                    ID #{detailSantri.id} • NIS: {detailSantri.kode || '-'} • Wali: {detailSantri.nama_wali || '-'}
                                </div>
                            </div>
                            <StatusBadge
                                label={statusSantriAktif(detailSantri.status) ? 'SANTRI AKTIF' : 'NON-AKTIF'}
                                tone={statusSantriAktif(detailSantri.status) ? 'success' : 'neutral'}
                            />
                        </div>

                        <div>
                            <h4 className="text-xs font-semibold text-slate-600 mb-2">
                                Riwayat kelas per tahun ajaran
                            </h4>
                            <div className="wadah-tabel">
                                <TabelUrut className="tabel">
                                    <thead>
                                        <tr>
                                            <th>Tahun Ajaran</th>
                                            <th>Marhalah & Kelas</th>
                                            <th>Status penempatan</th>
                                            <th>Periode Efektif</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {studentEnrollmentHistory.map((row) => {
                                            const ayObj = (academicYears || []).find((a) => a.id === row.academic_year_id);
                                            const st = row.status || row.enrollment_status || 'active';
                                            return (
                                                <tr key={row.id || row.academic_year_id}>
                                                    <td className="font-semibold text-slate-800">
                                                        {ayObj?.name || `TA #${row.academic_year_id}`}
                                                    </td>
                                                    <td>
                                                        <span className="text-slate-600">{row.marhalah}</span> •{' '}
                                                        <span className="font-semibold text-blue-700">Kelas {row.kelas}</span>
                                                    </td>
                                                    <td>
                                                        <StatusBadge
                                                            label={String(st).toUpperCase()}
                                                            tone={
                                                                st === 'active'
                                                                    ? 'success'
                                                                    : st === 'promoted' || st === 'graduated'
                                                                    ? 'primary'
                                                                    : 'warning'
                                                            }
                                                        />
                                                    </td>
                                                    <td className="font-mono text-xs text-slate-500">
                                                        {row.enrolled_at || '-'} {row.left_at ? `s/d ${row.left_at}` : '(Aktif)'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {studentEnrollmentHistory.length === 0 && (
                                            <tr>
                                                <td colSpan={4} className="px-3.5 py-4 text-center text-slate-400">
                                                    Belum ada riwayat enrollment tercatat pada tahun ajaran manapun.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </TabelUrut>
                            </div>
                        </div>

                        <div>
                            <h4 className="text-xs font-semibold text-slate-600 mb-2">
                                2. Keanggotaan Halaqah & Ringkasan Setoran
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                                    <div className="text-xs font-semibold text-slate-500">Halaqah Binaan</div>
                                    <div className="text-xs font-semibold text-slate-900 mt-1">
                                        {(halaqah || [])
                                            .filter((h) => (h.active_santri || h.santri).some((st) => st.id === detailSantri.id))
                                            .map((h) => `${h.nama} (${h.musammi?.nama || '-'})`)
                                            .join(', ') || 'Belum tergabung di halaqah aktif'}
                                    </div>
                                </div>
                                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                                    <div className="text-xs font-semibold text-slate-500">Transaksi Setoran Tercatat</div>
                                    <div className="text-xs font-semibold text-slate-900 mt-1">
                                        {(setoranHarian || []).filter((st) => st.santri_id === detailSantri.id).length} kali setoran pada periode aktif
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                            <button
                                type="button"
                                onClick={() => {
                                    const target = detailSantri;
                                    setDetailSantri(null);
                                    if (studentId) navigate('/app/students', { replace: true });
                                    openModal(target);
                                }}
                                className="btn btn-primary btn-sm"
                            >
                                Edit Santri / Penempatan Kelas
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

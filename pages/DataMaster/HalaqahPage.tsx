import SaringHp from '../../components/ui/SaringHp';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import { TabResponsif } from '../../components/ui/HalamanBermenu';
import { MarhalahLabel, KelasLabel } from '../../components/Labels';
import Card from '../../components/Card';
import Modal from '../../components/Modal';
import ActionDropdown, { MenuLainnya } from '../../components/ActionDropdown';
import { tanggalId } from '../../lib/bisnis';
import SantriMultiSelect from '../../components/SantriMultiSelect';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { useAcademicYear } from '../../lib/AcademicYearContext';
import { HalaqahType, Marhalah, Waktu, Halaqah, Santri } from '../../types';
import { halaqahAktif } from '../../lib/statusAktif';
import { Plus, Trash, Users, Edit, ArrowLeft, X, Search, Upload, Download, FileSpreadsheet, FileText, Save, ChevronDown, Hash, Check, ChevronRight, RefreshCw } from 'lucide-react';
import { useLocation, useParams } from 'react-router-dom';
import { parseSpreadsheet, exportToExcel, exportToPDF } from '../../lib/utils';
import { supabase } from '../../lib/supabaseClient';
import { PageHeader, LoadingState } from '../../components/ui/SaaSPrimitives';
import { BilahHalaman, TombolUrut } from '../../components/ui/TabelData';
import { NotificationStore } from '../../lib/NotificationStore';
import ArsipHalaqahDialog from '../../components/halaqah/ArsipHalaqahDialog';
import PulihkanHalaqahDialog from '../../components/halaqah/PulihkanHalaqahDialog';
import KonfirmasiTambahSantri from '../../components/halaqah/KonfirmasiTambahSantri';
import { useHalaqahPageLogika, type HalaqahPageLogika, WaktuDropdown, SearchableMusammiSelect } from './HalaqahPage.logika';

export * from './HalaqahPage.logika';

const HalaqahPage: React.FC = () => {
  const s = useHalaqahPageLogika();
  if ((s as any).__berhenti) return (s as any).__kembali;
  const { ringkasImpor, tanggalImpor, setTanggalImpor, dialogArsip, dialogPulih, dialogAnggota, location, halaqahId, halaqah, musammi, santri, addHalaqah, deleteHalaqah, deleteHalaqahBatch, restoreHalaqah, updateHalaqah, addSantriToHalaqah, keluarkanSantri, mutasiSantri, assignHalaqahMusammi, fetchData, loading, error, getOrgId, globalMarhalahs, globalJenisHalaqah, globalWaktuHalaqah, masterMarhalahs, masterKelasRelasi, selectedAcademicYear, fileInputRef, activeViewTab, setActiveViewTab, selectedHalaqah, setSelectedHalaqah, modalType, setModalType, isSubmitting, setIsSubmitting, manageStatusModalOpen, setManageStatusModalOpen, manageStatusType, setManageStatusType, manageSantriId, setManageSantriId, manageTargetHalaqahId, setManageTargetHalaqahId, manageDate, setManageDate, showRiwayat, setShowRiwayat, rosterAsOfDate, setRosterAsOfDate, musammiModalOpen, setMusammiModalOpen, musammiAssignType, setMusammiAssignType, musammiAssignId, setMusammiAssignId, musammiValidFrom, setMusammiValidFrom, musammiValidTo, setMusammiValidTo, musammiAssignNotes, setMusammiAssignNotes, selectedHalaqahIds, setSelectedHalaqahIds, currentPage, setCurrentPage, itemsPerPage, filterStatus, setFilterStatus, newHalaqahName, setNewHalaqahName, noUrut, setNoUrut, selectedMusammiId, setSelectedMusammiId, selectedJenis, setSelectedJenis, selectedMarhalah, setSelectedMarhalah, selectedWaktu, setSelectedWaktu, selectedSantriIds, setSelectedSantriIds, isCustomJenis, setIsCustomJenis, customJenisName, setCustomJenisName, filterJenis, setFilterJenis, filterMarhalah, setFilterMarhalah, filterSearch, setFilterSearch, availableTypes, scheduleAnalysis, filteredHalaqah, totalPages, paginatedHalaqah, availableSantri, toggleSelectAll, toggleSelectRow, handleBulkDelete, openEditModal, toggleWaktuSelection, handleCreate, handleUpdateHalaqahSubmit, handleAssignMusammiSubmit, handleDelete, handleRestore, openManageStatusModal, handleManageStatusSubmit, handleDownloadTemplate, handleImportCSV, pratinjauImpor, setPratinjauImpor, simpanImporHalaqah, KOLOM_HALAQAH, getDetailedExportData, handleExportExcel, handleExportPDF, renderFormContent, tabel } = s;

  return (
        <div className="space-y-5 pb-12 font-sans">
            <input type="file" ref={fileInputRef} onChange={handleImportCSV} accept=".csv,.xlsx" hidden />
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor halaqah" kolom={KOLOM_HALAQAH} baris={pratinjauImpor || []}
                satuan="baris" onImpor={simpanImporHalaqah} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_halaqah"
                keterangan={<div className="space-y-2">
                    <p>Satu baris = satu santri. Halaqah yang namanya sudah ada diperbarui; santri yang belum menjadi anggota ditambahkan.
                        Santri yang sudah di halaqah lain berjenis <span className="font-semibold">sama</span> dipindahkan; jenis berbeda dibiarkan. Santri yang tidak ada di file tidak dikeluarkan.</p>
                    {ringkasImpor.length > 0 && (
                        <ul className="max-h-32 overflow-auto rounded-lg border border-slate-200 bg-white text-xs">
                            {ringkasImpor.map((r) => (
                                <li key={r.nama} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 px-3 py-1.5 last:border-0">
                                    <span className="font-medium text-slate-800">{r.nama} <span className="font-normal text-slate-500">· {r.baru ? 'halaqah baru' : 'diperbarui'}</span></span>
                                    <span className="text-slate-600">{[r.tambah && `${r.tambah} santri ditambahkan`, r.pindah && `${r.pindah} dipindahkan dari halaqah lain`, r.galat && `${r.galat} baris galat`].filter(Boolean).join(' · ') || 'tanpa perubahan anggota'}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <label className="flex flex-wrap items-center gap-2">
                        <span className="field-label">Santri masuk mulai</span>
                        <input type="date" className="field !w-auto" value={tanggalImpor} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setTanggalImpor(e.target.value)} />
                    </label>
                </div>} />
            <PageHeader
                title="Halaqah"
                description="Kelompok halaqah, musammi', anggota, dan jadwalnya."
                actions={!selectedHalaqah && activeViewTab === 'groups' ? (
                    <>
                        {selectedHalaqahIds.length > 0 && (
                            <button
                                onClick={handleBulkDelete}
                                disabled={isSubmitting}
                                className="btn btn-danger-soft"
                            >
                                <Trash size={16} strokeWidth={2.5}/> Arsipkan {selectedHalaqahIds.length} Terpilih
                            </button>
                        )}
                        <ActionDropdown label="Impor / Ekspor" icon={<Download size={16}/>}>
                            <button type="button" onClick={handleExportExcel} className="menu-item"><FileSpreadsheet size={16} className="text-slate-500"/> Ekspor Excel</button>
                            <button type="button" onClick={handleExportPDF} className="menu-item"><FileText size={16} className="text-slate-500"/> Ekspor PDF</button>
                            <button type="button" onClick={() => fileInputRef.current?.click()} className="menu-item"><Upload size={16} className="text-slate-500"/> Impor dari Excel/CSV</button>
                            <button type="button" onClick={handleDownloadTemplate} className="menu-item"><Download size={16} className="text-slate-500"/> Unduh templat impor</button>
                        </ActionDropdown>

                        <button
                            onClick={() => { setModalType('create'); setNewHalaqahName(''); setNoUrut(Math.max(0, ...halaqah.map((h) => Number(h.no_urut) || 0).filter((n) => n < 900)) + 1); setSelectedSantriIds([]); setSelectedWaktu(globalWaktuHalaqah.slice(0, 1)); setSelectedMusammiId(''); }}
                            className="btn btn-primary justify-center"
                        >
                            <Plus size={16} strokeWidth={2.5}/> Buat halaqah
                        </button>
                    </>
                ) : undefined}
            />

            {!selectedHalaqah && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <TabResponsif label="Tampilan" className="w-full sm:w-auto" aktif={activeViewTab} onPilih={(k) => setActiveViewTab(k as typeof activeViewTab)}
                        pilihan={[
                            { k: 'groups', t: `Daftar (${filteredHalaqah.length})` },
                            { k: 'schedule', t: scheduleAnalysis.totalConflicts > 0 ? `Jadwal (${scheduleAnalysis.totalConflicts} bentrok)` : 'Jadwal' },
                        ]} />
                    {scheduleAnalysis.totalConflicts > 0 && activeViewTab === 'groups' && (
                        <button
                            type="button"
                            onClick={() => setActiveViewTab('schedule')}
                            className="btn btn-danger-soft btn-sm"
                        >
                            Lihat {scheduleAnalysis.totalConflicts} bentrok waktu
                        </button>
                    )}
                </div>
            )}

            {selectedHalaqah ? (
                // DETAIL VIEW
                <div className="space-y-6">
                    <div className="!mb-0">
                        <button type="button" onClick={() => setSelectedHalaqah(null)} className="btn btn-ghost btn-sm -ml-3">
                            <ArrowLeft size={16} /> Semua halaqah
                        </button>
                    </div>

                    <section className="card !mt-3">
                        <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
                            <div className="min-w-0">
                                <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900">
                                    {selectedHalaqah.nama}
                                    {selectedHalaqah.is_active === false && <span className="badge badge-kuning">Diarsipkan</span>}
                                </h2>
                                <p className="mt-1 text-sm text-slate-500"><MarhalahLabel text={selectedHalaqah.marhalah} id={selectedHalaqah.marhalah_id} /> · {selectedHalaqah.jenis} · {selectedHalaqah.waktu.join(', ')}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                {selectedHalaqah.is_active === false ? (
                                    <button type="button" onClick={() => handleRestore(selectedHalaqah.id)} className="btn btn-secondary"><RefreshCw size={16} /> Kembalikan</button>
                                ) : (
                                    <>
                                        <button type="button" onClick={openEditModal} className="btn btn-secondary hidden sm:inline-flex"><Edit size={16} /> Ubah</button>
                                        <MenuLainnya items={[
                                            { label: 'Ubah data', ikon: <Edit size={16} />, onClick: openEditModal },
                                            { label: 'Arsipkan halaqah', ikon: <Trash size={16} />, bahaya: true, onClick: () => handleDelete(selectedHalaqah.id) },
                                        ]} />
                                    </>
                                )}
                            </div>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 p-4 text-sm sm:grid-cols-4 sm:p-5">
                            <div><dt className="keterangan">Nomor urut</dt><dd className="mt-0.5 text-slate-900">{selectedHalaqah.no_urut || '-'}</dd></div>
                            <div><dt className="keterangan">ID</dt><dd className="mt-0.5 text-slate-900">{selectedHalaqah.id}</dd></div>
                            <div><dt className="keterangan">Dibuat</dt><dd className="mt-0.5 text-slate-900">{tanggalId(selectedHalaqah.created_at)}</dd></div>
                            {selectedHalaqah.is_active === false && selectedHalaqah.updated_at
                                ? <div><dt className="keterangan">Diarsipkan</dt><dd className="mt-0.5 text-slate-900">{tanggalId(selectedHalaqah.updated_at)}</dd></div>
                                : <div><dt className="keterangan">Pencatatan</dt><dd className="mt-0.5 text-slate-900">{selectedHalaqah.recording_mode === 'rekap' ? 'Rekap per periode' : 'Harian'}</dd></div>}
                        </dl>
                    </section>

                    <section className="card">
                        <div className="card-header">
                            <h3 className="judul-bagian">Musammi'</h3>
                            {selectedHalaqah.is_active !== false && (
                                <button type="button" className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        setMusammiAssignType('substitute');
                                        setMusammiAssignId('');
                                        setMusammiValidFrom(new Date().toISOString().split('T')[0]);
                                        setMusammiValidTo('');
                                        setMusammiAssignNotes('');
                                        setMusammiModalOpen(true);
                                    }}>
                                    <Users size={16} /> Ganti / badal
                                </button>
                            )}
                        </div>
                        <ul className="divide-y divide-slate-200 text-sm">
                            {(selectedHalaqah.musammi_assignments || []).filter((a) => a.is_active).length > 0
                                ? (selectedHalaqah.musammi_assignments || []).filter((a) => a.is_active).map((a, idx) => (
                                    <li key={a.id || idx} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-slate-900">{a.musammi?.nama || (a.assignment_type === 'primary' ? selectedHalaqah.musammi.nama : musammi.find((m) => m.id === a.musammi_id)?.nama) || `ID ${a.musammi_id}`}</span>
                                            <span className="block text-xs text-slate-500">Sejak {tanggalId(a.valid_from)}{a.valid_to ? ` sampai ${tanggalId(a.valid_to)}` : ''}</span>
                                        </span>
                                        <span className="badge badge-netral">{a.assignment_type === 'primary' ? 'Utama' : 'Pengganti'}</span>
                                    </li>
                                ))
                                : <li className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"><span className="font-medium text-slate-900">{selectedHalaqah.musammi.nama}</span><span className="badge badge-netral">Utama</span></li>}
                        </ul>
                    </section>

                    <div className="card overflow-hidden">
                        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                            <h3 className="judul-bagian">
                                {rosterAsOfDate
                                    ? `Anggota per ${tanggalId(rosterAsOfDate)}`
                                    : `Anggota (${selectedHalaqah.active_santri?.length || selectedHalaqah.santri.length})`}
                            </h3>
                            <div className="flex items-center gap-2">
                                <label className="kontrol-label sm:w-64"><span>Lihat per tanggal</span>
                                    <input type="date" value={rosterAsOfDate} onChange={(e) => setRosterAsOfDate(e.target.value)} className="kontrol-dalam" />
                                </label>
                                {rosterAsOfDate && <button type="button" onClick={() => setRosterAsOfDate('')} className="btn btn-secondary shrink-0">Hari ini</button>}
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            {(() => {
                                const displayMembers: Santri[] = rosterAsOfDate
                                    ? (selectedHalaqah.history || [])
                                          .filter(
                                              (h) =>
                                                  h.start_date <= rosterAsOfDate &&
                                                  (!h.end_date || h.end_date >= rosterAsOfDate) &&
                                                  h.santri
                                          )
                                          .map((h) => h.santri!)
                                    : selectedHalaqah.active_santri || selectedHalaqah.santri;
                                const uniqueMembers: Santri[] = Array.from(
                                    new Map<number, Santri>(displayMembers.map((m) => [m.id, m])).values()
                                ).sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));

                                return (
                                    <table className="tabel">
                                        <thead className="hidden sm:table-header-group">
                                            <tr>
                                                <th className="w-12">No</th>
                                                <th>Nama santri</th>
                                                <th>Kelas</th>
                                                <th className="text-right">Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {uniqueMembers.map((s, idx) => (
                                                <tr key={s.id}>
                                                    <td className="hidden tabular-nums !text-slate-500 sm:table-cell">{idx + 1}</td>
                                                    <td><div className="font-medium">{s.nama}</div><div className="text-xs text-slate-500 sm:hidden"><KelasLabel text={s.kelas} id={s.kelas_id} /></div></td>
                                                    <td className="hidden sm:table-cell"><KelasLabel text={s.kelas} id={s.kelas_id} /></td>
                                                    <td className="w-px whitespace-nowrap text-right">
                                                        {!rosterAsOfDate && <button type="button" onClick={() => openManageStatusModal(s.id)} className="btn btn-secondary btn-sm">Pindah / keluar</button>}
                                                    </td>
                                                </tr>
                                            ))}
                                            {uniqueMembers.length === 0 && (
                                                <tr>
                                                    <td colSpan={5} className="text-center py-16 text-sm text-slate-500 font-medium">
                                                        {rosterAsOfDate
                                                            ? `Tidak ada anggota pada ${tanggalId(rosterAsOfDate)}.`
                                                            : 'Belum ada anggota aktif.'}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                );
                            })()}
                            
                            <div className="border-t border-slate-200 p-3">
                                <button type="button" onClick={() => setShowRiwayat(!showRiwayat)} className="btn btn-ghost w-full">
                                    {showRiwayat ? 'Tutup riwayat anggota' : `Lihat anggota yang pindah / keluar (${(selectedHalaqah.history || []).filter(h => h.status !== 'Aktif').length})`}
                                </button>
                            </div>

                            {showRiwayat && (
                                <table className="tabel">
                                    <thead>
                                        <tr>
                                            <th className="w-12 text-center">No.</th>
                                            <th>Nama Santri</th>
                                            <th>Masuk</th>
                                            <th>Keluar</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(selectedHalaqah.history || []).filter(h => h.status !== 'Aktif').sort((a,b) => new Date(b.end_date || '').getTime() - new Date(a.end_date || '').getTime()).map((h, idx) => (
                                            <tr key={`${h.santri_id}-${h.start_date}-${idx}`}>
                                                <td className="text-xs font-semibold text-slate-500 text-center">{idx + 1}</td>
                                                <td className="font-medium">{h.santri?.nama || '-'}</td>
                                                <td>{tanggalId(h.start_date)}</td>
                                                <td>{tanggalId(h.end_date)}</td>
                                                <td className="text-sm font-semibold text-slate-500">
                                                    <span className="badge badge-netral">{h.status}</span>
                                                </td>
                                            </tr>
                                        ))}
                                        {(selectedHalaqah.history || []).filter(h => h.status !== 'Aktif').length === 0 && <tr><td colSpan={5} className="text-center py-16 text-sm text-slate-500 font-medium">Belum ada riwayat anggota yang keluar/pindah.</td></tr>}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                    
                    {/* EDIT MODAL */}
                    <Modal isOpen={modalType === 'edit'} onClose={() => setModalType(null)} title="Ubah halaqah">
                        {renderFormContent(true)}
                    </Modal>

                    {/* MODAL PENUGASAN MUSAMMI UTAMA / PENGGANTI (FASE 4 SECTION 5) */}
                    <Modal
                        isOpen={musammiModalOpen}
                        onClose={() => setMusammiModalOpen(false)}
                        title={`Ganti musammi' · ${selectedHalaqah.nama}`}
                    >
                        <form onSubmit={handleAssignMusammiSubmit} className="space-y-4">
                            <div>
                                <label className="field-label">
                                    Jenis penugasan
                                </label>
                                <select
                                    value={musammiAssignType}
                                    onChange={(e) => setMusammiAssignType(e.target.value as 'primary' | 'substitute')}
                                    className="field"
                                >
                                    <option value="primary">Utama, menggantikan musammi' utama sekarang</option>
                                    <option value="substitute">Pengganti sementara (badal)</option>
                                </select>
                            </div>

                            <SearchableMusammiSelect
                                musammiList={musammi}
                                selectedId={musammiAssignId}
                                onChange={setMusammiAssignId}
                            />

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="field-label">
                                        Mulai <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        value={musammiValidFrom}
                                        onChange={(e) => setMusammiValidFrom(e.target.value)}
                                        className="field"
                                    />
                                </div>
                                <div>
                                    <label className="field-label">
                                        Sampai (opsional)
                                    </label>
                                    <input
                                        type="date"
                                        value={musammiValidTo}
                                        onChange={(e) => setMusammiValidTo(e.target.value)}
                                        className="field"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="field-label">
                                    Catatan (opsional)
                                </label>
                                <input
                                    type="text"
                                    placeholder="Contoh: musammi' utama sedang keluar kota"
                                    value={musammiAssignNotes}
                                    onChange={(e) => setMusammiAssignNotes(e.target.value)}
                                    className="field"
                                />
                            </div>

                            <div className="kaki-dialog">
                                <button
                                    type="button"
                                    onClick={() => setMusammiModalOpen(false)}
                                    className="btn btn-secondary"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || !musammiAssignId}
                                    className="btn btn-primary"
                                >
                                    {isSubmitting ? 'Menyimpan…' : 'Simpan'}
                                </button>
                            </div>
                        </form>
                    </Modal>
                </div>
            ) : activeViewTab === 'schedule' ? (
                <div className="space-y-4">
                    {scheduleAnalysis.totalConflicts === 0 ? (
                        <p className="flex items-center gap-2 text-sm text-slate-600"><Check size={16} className="shrink-0 text-emerald-600" /> Tidak ada musammi' atau santri yang bentrok waktu.</p>
                    ) : (
                        <section className="card">
                            <div className="card-header"><h3 className="judul-bagian">{scheduleAnalysis.totalConflicts} bentrok waktu</h3></div>
                            <ul className="divide-y divide-slate-200 text-sm">
                                {[...scheduleAnalysis.musammiConflicts.map((c) => ({ nama: c.musammiName, jenis: "Musammi'", waktu: c.waktu, di: c.halaqahNames })),
                                  ...scheduleAnalysis.santriConflicts.map((c) => ({ nama: c.santriName, jenis: 'Santri', waktu: c.waktu, di: c.halaqahNames }))].map((c, i) => (
                                    <li key={i} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                                        <span className="min-w-0"><span className="block font-medium text-slate-900">{c.nama}</span><span className="block text-xs text-slate-500">{c.jenis} · terdaftar di {c.di.join(', ')}</span></span>
                                        <span className="badge badge-merah">{c.waktu}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    {/* Matriks Jadwal Harian per Waktu Sesi */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {scheduleAnalysis.timeSlots.map((slot) => {
                            const slotGroups = scheduleAnalysis.bySlot[slot] || [];
                            return (
                                <div key={slot} className="card overflow-hidden flex flex-col">
                                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                                        <span className="judul-bagian">{slot}</span>
                                        <span className="keterangan">{slotGroups.length} halaqah</span>
                                    </div>
                                    <div className="divide-y divide-slate-200 flex-1">
                                        {slotGroups.map((g) => (
                                            <button type="button" key={g.id} onClick={() => setSelectedHalaqah(g)}
                                                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50">
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-medium text-slate-900">{g.nama}</span>
                                                    <span className="block truncate text-xs text-slate-500">{g.musammi?.nama || '-'} · {g.marhalah}</span>
                                                </span>
                                                <span className="shrink-0 text-xs text-slate-500">{(g.active_santri || g.santri || []).length} santri</span>
                                            </button>
                                        ))}
                                        {slotGroups.length === 0 && (
                                            <div className="px-4 py-8 text-center text-xs text-slate-400">
                                                Belum ada halaqah.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : (
                // LIST VIEW
                <>

                    <div className="panel-filter">
                      <div className="grid-filter">
                        <input 
                                                                type="text" 
                                                                placeholder="Cari halaqah atau musammi'..."
                                                                value={filterSearch} 
                                                                onChange={e => setFilterSearch(e.target.value)} 
                                                                className="kontrol kontrol-cari"
                                                            />
                        <SaringHp><select 
                                                                        value={filterJenis} onChange={e => setFilterJenis(e.target.value as any)}
                                                                        className="kontrol"
                                                                    >
                                                                        <option value="all">Semua Jenis</option>{availableTypes.map(t => <option key={t} value={t}>{t}</option>)}
                                                                    </select>
                        <select 
                                                                        value={filterMarhalah} onChange={e => setFilterMarhalah(e.target.value as any)}
                                                                        className="kontrol"
                                                                    >
                                                                        <option value="all">Semua Marhalah</option>{masterMarhalahs?.map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>) || globalMarhalahs.map((m) => <option key={m} value={m}>{m}</option>)}
                                                                    </select>
                        <select 
                                                                        value={filterStatus}
                                                                        onChange={(e) => setFilterStatus(e.target.value as any)}
                                                                        className="kontrol"
                                                                    >
                                                                        <option value="Aktif">Aktif</option>
                                                                        <option value="Diarsipkan">Diarsipkan</option>
                                                                        <option value="Semua">Semua status</option>
                                                                    </select></SaringHp>
                      </div>
                    </div>
                    <div className="wadah-tabel">
                        

                        <ul className="divide-y divide-slate-100 md:hidden">
                            {tabel.isi.map((h) => (
                                <li key={h.id}>
                                    <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                                        onClick={() => { setSelectedHalaqah(h); setShowRiwayat(false); setRosterAsOfDate(''); }}>
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium text-slate-900">{h.nama}{h.is_active === false ? ' (arsip)' : ''}</span>
                                            <span className="block truncate text-xs text-slate-500">{h.musammi.nama} · {h.marhalah}</span>
                                        </span>
                                        <span className="shrink-0 text-right text-xs text-slate-500"><span className="block text-sm font-medium tabular-nums text-slate-900">{(h.active_santri || h.santri || []).length} santri</span>{h.waktu.length} waktu</span>
                                    </button>
                                </li>
                            ))}
                            {filteredHalaqah.length === 0 && <li className="px-4 py-12 text-center text-sm text-slate-500">Tidak ada data ditemukan.</li>}
                        </ul>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="tabel tabel-kartu">
                                <thead>
                                    <tr>
                                        <th className="w-12 text-center">
                                            <input type="checkbox" aria-label="Pilih semua" className="align-middle" onChange={toggleSelectAll}
                                                checked={selectedHalaqahIds.length === filteredHalaqah.length && filteredHalaqah.length > 0} />
                                        </th>
                                        <th className="w-16 text-center"><TombolUrut t={tabel} kunci="no">No/ID</TombolUrut></th>
                                        <th><TombolUrut t={tabel} kunci="nama">Nama Halaqah</TombolUrut> <span className="font-normal text-slate-400">&</span> <TombolUrut t={tabel} kunci="jenis">Jenis</TombolUrut></th>
                                        <th><TombolUrut t={tabel} kunci="musammi">Musammi'</TombolUrut></th>
                                        <th><TombolUrut t={tabel} kunci="waktu">Waktu</TombolUrut></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tabel.isi.map(h => {
                                        const isSelected = selectedHalaqahIds.includes(h.id);
                                        return (
                                            <tr key={h.id} className={`hover:bg-blue-50/30 transition-colors cursor-pointer group ${isSelected ? 'bg-blue-50/50' : ''}`} onClick={() => { setSelectedHalaqah(h); setShowRiwayat(false); setRosterAsOfDate(''); }}>
                                                <td className="text-center" onClick={(e) => { e.stopPropagation(); toggleSelectRow(h.id); }}>
                                                    <input type="checkbox" aria-label={`Pilih ${h.nama}`} className="align-middle" checked={isSelected} readOnly />
                                                </td>
                                                <td data-label="No/ID" className="text-center tabular-nums">
                                                    <div className="text-slate-700">{h.no_urut || '-'}</div>
                                                    <div className="text-xs text-slate-500">ID {h.id}</div>
                                                </td>
                                                <td>
                                                    <div className="flex flex-col">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-sm font-medium text-slate-900 group-hover:text-blue-700 transition-colors">{h.nama}</span>
                                                            {h.is_active === false && (
                                                                <span className="text-xs font-semibold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">Arsip</span>
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-slate-500">{h.jenis} · <MarhalahLabel text={h.marhalah} id={h.marhalah_id} />{h.recording_mode === 'rekap' ? ' · mode rekap' : ''}</div>
                                                    </div>
                                                </td>
                                                <td data-label="Musammi'">
                                                    <div>{h.musammi.nama}</div>
                                                    {(h.substitute_musammi || []).length > 0 && (
                                                        <div className="text-xs font-semibold text-blue-600 mt-0.5">
                                                            Pengganti: {(h.substitute_musammi || []).map((s) => s.nama).join(', ')}
                                                        </div>
                                                    )}
                                                </td>
                                                <td data-label="Waktu" title={h.waktu.join(', ')}>
                                                    {h.waktu.join(', ')}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {filteredHalaqah.length === 0 && <tr><td colSpan={5} className="text-center py-16 text-sm text-slate-500 font-medium">Tidak ada data ditemukan.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                        <BilahHalaman t={tabel} />
                    </div>

                    {/* Create Modal */}
                    <Modal isOpen={modalType === 'create'} onClose={() => setModalType(null)} title="Buat halaqah">
                        {renderFormContent(false)}
                    </Modal>
                </>
            )}

            {/* Manage Status Modal */}
            <Modal isOpen={manageStatusModalOpen} onClose={() => setManageStatusModalOpen(false)} title="Pindah / keluar halaqah">
                <form onSubmit={handleManageStatusSubmit} className="space-y-4">
                    <div>
                        <label className="field-label">Tindakan</label>
                        <div className="relative">
                            <select 
                                value={manageStatusType}
                                onChange={(e) => setManageStatusType(e.target.value as 'mutasi' | 'keluar')}
                                className="field"
                            >
                                <option value="mutasi">Pindah Halaqah</option>
                                <option value="keluar">Keluar / Berhenti</option>
                            </select>
                        </div>
                    </div>
                    
                    <div>
                        <label className="field-label">Tanggal <span className="text-red-500">*</span></label>
                        <input 
                            type="date"
                            value={manageDate}
                            max={new Date().toISOString().slice(0, 10)}
                            onChange={(e) => setManageDate(e.target.value)}
                            className="field"
                            required
                        />
                    </div>

                    {manageStatusType === 'mutasi' && (
                        <div>
                            <label className="field-label">Halaqah tujuan <span className="text-red-500">*</span></label>
                            <div className="relative">
                                <select 
                                    value={manageTargetHalaqahId}
                                    onChange={(e) => setManageTargetHalaqahId(e.target.value)}
                                    className="field"
                                    required={manageStatusType === 'mutasi'}
                                >
                                    <option value="" disabled>Pilih halaqah tujuan…</option>
                                    {halaqah.filter(h => h.id !== selectedHalaqah?.id && halaqahAktif(h)).map(h => (
                                        <option key={h.id} value={h.id}>{h.nama} - {h.jenis} ({h.musammi.nama})</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    )}

                    <div className="kaki-dialog">
                        <button type="button" onClick={() => setManageStatusModalOpen(false)} className="btn btn-secondary">Batal</button>
                        <button type="submit" disabled={isSubmitting || (manageStatusType === 'mutasi' && !manageTargetHalaqahId)} className="btn btn-primary">
                            {isSubmitting ? 'Menyimpan…' : 'Simpan'}
                        </button>
                    </div>
                </form>
            </Modal>
            {dialogArsip && <ArsipHalaqahDialog isOpen halaqah={dialogArsip.halaqah} onClose={() => dialogArsip.selesai(null)} onArsipkan={(t) => dialogArsip.selesai(t)} />}
            {dialogPulih && <PulihkanHalaqahDialog isOpen nama={dialogPulih.nama} jumlahSantri={dialogPulih.jumlah} onClose={() => dialogPulih.selesai(null)} onPulihkan={(k, t) => dialogPulih.selesai({ kembalikan: k, tanggal: t })} />}
            {dialogAnggota && <KonfirmasiTambahSantri isOpen halaqah={dialogAnggota.halaqah} jenis={dialogAnggota.jenis} tambah={dialogAnggota.rencana.tambah} keluar={dialogAnggota.rencana.keluar}
                onClose={() => dialogAnggota.selesai(null)} onSimpan={(t) => dialogAnggota.selesai(t)} />}
        </div>
    );
};

export default HalaqahPage;

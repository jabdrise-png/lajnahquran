/**
 * Fase 3 · Setoran & Murojaah.
 *  - Daftar setoran (langsung sah) dengan filter; Admin bisa koreksi / batalkan dengan alasan.
 *  - "Catat setoran" membuka input ringkas yang sama dengan Sesi Halaqah.
 *  - Tab Rekap: ringkasan per santri.
 * Tidak ada lagi alur validasi (accepted/returned).
 */
import SaringHp from '../components/ui/SaringHp';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Download, BookOpen, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { angkaId } from '../lib/tampilanMusammi';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { normalizeRole } from '../lib/permissions';
import { PageHeader, LoadingState } from '../components/ui/SaaSPrimitives';
import Modal from '../components/Modal';
import FormSetoranRingkas from '../components/setoran/FormSetoranRingkas';
import DaftarSetoran from '../components/setoran/DaftarSetoran';
import SetoranHarianRekap, { SetoranHarianRekapRef } from '../components/SetoranHarianRekap';
import { hariIni, halaqahSaya } from '../lib/sesiHalaqah';
import { santriAktif } from '../lib/statusAktif';
import { useFilterAkademik } from '../components/FilterAkademik';
import MusammiSetoran from '../components/musammi/MusammiSetoran';

const shiftHari = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

export default function SetoranHarianPage() {
  const { halaqah, setoranHarian, recitationKinds, musammi, allSantri, userProfile, loading } = useSupabaseData();
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const isMusammi = role === 'musammi';
  // Musammi': riwayat & rekap dibuka dari menu Lainnya lewat ?lihat=riwayat
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const lihatRiwayatMusammi = params.get('lihat') === 'riwayat';
  const [filterLanjut, setFilterLanjut] = useState(false);
  const today = hariIni();

  const myMusammiIds = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id).map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );
  const mine = useMemo(() => halaqahSaya(halaqah, { role, userId: userProfile?.id, myMusammiIds }), [halaqah, role, userProfile?.id, myMusammiIds]);

  const fa = useFilterAkademik('keduanya');
  const halaqahMine = useMemo(() => mine.filter((h) => fa.cocokHalaqah(h)), [mine, fa.filter]);
  const [tab, setTab] = useState<'daftar' | 'rekap'>('daftar');
  const [dari, setDari] = useState(shiftHari(today, -6));
  const [sampai, setSampai] = useState(today);
  const { pastikanTanggal } = useSupabaseData();
  useEffect(() => { pastikanTanggal(dari); }, [dari, pastikanTanggal]); // Fase 7: rentang lama → muat riwayat
  const [halaqahId, setHalaqahId] = useState<string>('all');
  const [jenis, setJenis] = useState<string>('all');
  const [hanyaUlang, setHanyaUlang] = useState(false);
  const [cari, setCari] = useState('');
  const [catat, setCatat] = useState(false);
  const rekapRef = useRef<SetoranHarianRekapRef>(null);

  const mineIds = useMemo(() => new Set(mine.map((h) => h.id)), [mine]);
  const rows = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return setoranHarian
      .filter((r) => r.tanggal >= dari && r.tanggal <= sampai)
      .filter((r) => isAdmin || (r.halaqah_id !== null && mineIds.has(r.halaqah_id)))
      .filter((r) => halaqahId === 'all' || String(r.halaqah_id) === halaqahId)
      .filter((r) => { if (fa.filter.marhalah === 'all' && fa.filter.jenis === 'all') return true; const hx = mine.find((h) => Number(h.id) === Number(r.halaqah_id)); return !!hx && fa.cocokHalaqah(hx); })
      .filter((r) => { if (fa.filter.kelas === 'all' && fa.filter.marhalah === 'all') return true; const sx = allSantri.find((s) => Number(s.id) === r.santri_id); return !!sx && fa.cocokSantri(sx); })
      .filter((r) => jenis === 'all' || r.kind === jenis)
      .filter((r) => !hanyaUlang || r.is_repeat)
      .filter((r) => { const sx = allSantri.find((s) => Number(s.id) === r.santri_id); return !sx || santriAktif(sx); })
      .filter((r) => !q || (allSantri.find((s) => Number(s.id) === r.santri_id)?.nama || '').toLowerCase().includes(q))
      .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));
  }, [setoranHarian, dari, sampai, isAdmin, mineIds, halaqahId, jenis, hanyaUlang, cari, allSantri, fa.filter, mine]);

  const totalHal = rows.reduce((n, r) => n + (Number(r.jumlah_halaman) || 0), 0);
  const totalZiyadah = rows.filter((r) => r.adds_memorization).reduce((n, r) => n + (Number(r.jumlah_halaman) || 0), 0);

  // Paket 32: jumlah filter tersembunyi yang aktif ditampilkan di tombol "Filter lain"
  const jumlahFilterLain = (fa.filter.jenis !== 'all' ? 1 : 0) + (tab === 'daftar' && hanyaUlang ? 1 : 0);
  const tombolFilterLain = (
    <button type="button" onClick={() => setFilterLanjut((v) => !v)} aria-expanded={filterLanjut}
      className={`btn w-full ${jumlahFilterLain ? 'btn-secondary border-blue-300 bg-blue-50 text-blue-800' : 'btn-secondary'}`}>
      <SlidersHorizontal size={16} /> Filter lain{jumlahFilterLain ? ` · ${jumlahFilterLain}` : ''}
    </button>
  );

  if (role === 'musammi' && !lihatRiwayatMusammi) {
    return <MusammiSetoran />;
  }

  if (loading) return <LoadingState label="Memuat setoran…" />;

  return (
    <div className="space-y-4 pb-24">
      {isMusammi ? (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate('/app/dashboard?menu=lainnya')} className="btn-icon -ml-2" aria-label="Kembali ke Lainnya">
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-semibold text-slate-900">Riwayat & rekap setoran</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Setoran santri halaqah Anda per periode</p>
          </div>
        </div>
      ) : (
      <PageHeader
        title="Setoran & Murojaah"
        description="Setoran langsung sah saat dicatat. Koreksi dan pembatalan oleh Admin dengan alasan."
        actions={
          <div className="flex items-center gap-2">
            {mine.length > 0 && (
              <button type="button" onClick={() => setCatat(true)} className="btn btn-primary">
                <Plus size={16} /> Catat setoran
              </button>
            )}
          </div>
        }
      />
      )}

      <div className="tabs">
        {([['daftar', 'Daftar setoran'], ['rekap', 'Rekap per santri']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`tab ${tab === id ? 'tab-aktif' : ''}`}>{label}</button>
        ))}
      </div>

      {/* UI v2 · 2 baris × 4 kontrol, tanpa celah */}
      {isMusammi ? (
      <div className="panel-filter">
        <div className="grid-filter">
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama santri…" className="kontrol kontrol-cari" />
          {isMusammi ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:col-span-2">
              <label className="kontrol-label"><span>Dari</span><input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="kontrol-dalam" aria-label="Dari tanggal" /></label>
              <label className="kontrol-label"><span>Sampai</span><input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className="kontrol-dalam" aria-label="Sampai tanggal" /></label>
            </div>
          ) : (
          <label className="kontrol-label"><span>Periode</span>
            <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="kontrol-dalam pr-1" aria-label="Dari tanggal" />
            <span className="text-slate-400">–</span>
            <input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className="kontrol-dalam" aria-label="Sampai tanggal" />
          </label>
          )}
          <select value={jenis} onChange={(e) => setJenis(e.target.value)} className="kontrol">
            <option value="all">Semua jenis setoran</option>
            {recitationKinds.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
          </select>
          {isMusammi && (
            <button type="button" onClick={() => setFilterLanjut((v) => !v)} className="btn btn-secondary w-full">
              {filterLanjut ? 'Sembunyikan filter' : 'Filter lainnya'}
            </button>
          )}
          {(!isMusammi || filterLanjut) && <>
          {tab === 'daftar' ? (
            <label className="kontrol-label cursor-pointer gap-2.5">
              <input type="checkbox" checked={hanyaUlang} onChange={(e) => setHanyaUlang(e.target.checked)} className="sakelar" />
              <span className="text-sm text-slate-900">Hanya yang diulang (Rasib)</span>
            </label>
          ) : (
            <button type="button" onClick={() => rekapRef.current?.exportData()} className="btn btn-secondary w-full">
              <Download size={16} /> Ekspor Excel
            </button>
          )}
          {!isMusammi && fa.kontrol}
          {(!isMusammi || halaqahMine.length > 1) && <label className="kontrol-label"><span>Halaqah</span>
            <select value={halaqahId} onChange={(e) => setHalaqahId(e.target.value)} className="kontrol-dalam">
              <option value="all">Semua</option>
              {halaqahMine.map((h) => <option key={h.id} value={h.id}>{h.nama}</option>)}
            </select>
          </label>}
          </>}
        </div>
      </div>

      ) : (
      /* Paket 32: Cari dilebarkan, periode satu kotak sebaris, Jenis halaqah & Rasib di "Filter lain" */
      <div className="panel-filter">
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama santri…" className="kontrol kontrol-cari sm:col-span-2 lg:col-span-4" aria-label="Cari nama santri" />
          <div className={`min-w-0 sm:col-span-2 ${tab === 'daftar' ? 'lg:col-span-5' : 'lg:col-span-4'}`}>
            <div className="mb-1 text-xs font-medium text-slate-600">Periode</div>
            <div className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/20">
              <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" aria-label="Dari tanggal" />
              <span className="text-slate-400">–</span>
              <input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" aria-label="Sampai tanggal" />
            </div>
          </div>
          <SaringHp>
          <label className={`kontrol-label ${tab === 'daftar' ? 'lg:col-span-3' : 'lg:col-span-2'}`}><span>Jenis setoran</span>
            <select value={jenis} onChange={(e) => setJenis(e.target.value)} className="kontrol-dalam">
              <option value="all">Semua jenis</option>
              {recitationKinds.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
            </select>
          </label>
          {tab !== 'daftar' && <div className="lg:col-span-2">{(
            <button type="button" onClick={() => rekapRef.current?.exportData()} className="btn btn-secondary w-full"><Download size={16} /> Ekspor Excel</button>
          )}</div>}
          <div className="lg:col-span-3">{fa.bagian.marhalah}</div>
          <div className="lg:col-span-3">{fa.bagian.kelas}</div>
          <label className="kontrol-label lg:col-span-4"><span>Halaqah</span>
            <select value={halaqahId} onChange={(e) => setHalaqahId(e.target.value)} className="kontrol-dalam">
              <option value="all">Semua</option>
              {halaqahMine.map((h) => <option key={h.id} value={h.id}>{h.nama}</option>)}
            </select>
          </label>
          <div className="lg:col-span-2">{tombolFilterLain}</div>
          </SaringHp>
        </div>
        {filterLanjut && (
          <div className="mt-3 grid grid-cols-1 items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
            {fa.bagian.jenis}
            {tab === 'daftar' && (
              <label className="flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3">
                <input type="checkbox" checked={hanyaUlang} onChange={(e) => setHanyaUlang(e.target.checked)} className="sakelar" />
                <span className="text-sm text-slate-900">Hanya yang diulang (Rasib)</span>
              </label>
            )}
            <div className="hidden lg:block" />
            <button type="button" className="btn-tautan justify-self-end pb-2.5 text-sm font-medium text-blue-700"
              onClick={() => { fa.setJenis('all'); setHanyaUlang(false); }}>Atur ulang filter</button>
          </div>
        )}
      </div>
      )}

      {tab === 'daftar' ? (
        <div className="wadah-tabel">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <span className="text-sm text-slate-600">
              <span className="font-medium text-slate-900 tabular-nums">{rows.length}</span> setoran · {angkaId(totalHal)} halaman · ziyadah yang menambah hafalan: {angkaId(totalZiyadah)} halaman
            </span>
            {rows.length > 500 && <span className="text-xs text-slate-500">Menampilkan 500 terbaru. Persempit periode untuk melihat lainnya.</span>}
          </div>
          {rows.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500"><BookOpen size={20} /></div>
              <h3 className="judul-bagian">Belum ada setoran</h3>
              <p className="mt-1 text-sm text-slate-500">Tidak ada setoran pada periode dan filter ini. Ubah filter{mine.length > 0 ? ' atau catat setoran baru' : ''}.</p>
              {mine.length > 0 && (
                <button type="button" onClick={() => setCatat(true)} className="btn btn-primary mt-4"><Plus size={16} /> Catat setoran</button>
              )}
            </div>
          ) : (
            <DaftarSetoran rows={rows.slice(0, 500)} isAdmin={isAdmin} halaqahOptions={halaqah} santriList={allSantri} showDate tanpaBingkai emptyText="Tidak ada setoran pada filter ini." />
          )}
        </div>
      ) : (
        <SetoranHarianRekap
          ref={rekapRef}
          startDate={dari}
          endDate={sampai}
          filterMarhalah={fa.filter.marhalah}
          filterKelas={fa.filter.kelas}
          filterJenisHalaqah={fa.filter.jenis}
          filterHalaqah={halaqahId}
          filterSkema={jenis === 'all' ? 'all' : (recitationKinds.find((k) => k.code === jenis)?.name || jenis)}
          searchQuery={cari}
          batasHalaqah={isAdmin ? undefined : mine.map((h) => Number(h.id))}
        />
      )}

      <Modal isOpen={catat} onClose={() => setCatat(false)} title="Catat setoran" maxWidth="lg">
        <FormSetoranRingkas halaqahOptions={mine} initialHalaqahId={halaqahId === 'all' ? mine[0]?.id : Number(halaqahId)} />
      </Modal>
    </div>
  );
}

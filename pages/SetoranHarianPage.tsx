/**
 * Fase 3 · Setoran & Murojaah.
 *  - Daftar setoran (langsung sah) dengan filter; Admin bisa koreksi / batalkan dengan alasan.
 *  - "Catat setoran" membuka input ringkas yang sama dengan Sesi Halaqah.
 *  - Tab Rekap: ringkasan per santri.
 * Tidak ada lagi alur validasi (accepted/returned).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Download } from 'lucide-react';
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

const shiftHari = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

export default function SetoranHarianPage() {
  const { halaqah, setoranHarian, recitationKinds, musammi, allSantri, userProfile, loading } = useSupabaseData();
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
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

  if (loading) return <LoadingState label="Memuat setoran…" />;

  return (
    <div className="space-y-4 pb-24">
      <PageHeader
        title="Setoran & Murojaah"
        description="Setoran langsung sah saat dicatat. Koreksi dan pembatalan oleh Admin dengan alasan."
        actions={mine.length > 0 && (
          <button type="button" onClick={() => setCatat(true)} className="btn btn-primary">
            <Plus size={16} /> Catat setoran
          </button>
        )}
      />

      <div className="tabs">
        {([['daftar', 'Daftar setoran'], ['rekap', 'Rekap per santri']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`tab ${tab === id ? 'tab-aktif' : ''}`}>{label}</button>
        ))}
      </div>

      <div className="panel-filter">
        <div className="grid-filter">
          {fa.kontrol}
          <label className="kontrol-label"><span>Dari</span><input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="kontrol-dalam" /></label>
          <label className="kontrol-label"><span>Sampai</span><input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className="kontrol-dalam" /></label>
          <select value={halaqahId} onChange={(e) => setHalaqahId(e.target.value)} className="kontrol">
            <option value="all">Semua Halaqah</option>
            {halaqahMine.map((h) => <option key={h.id} value={h.id}>{h.nama}</option>)}
          </select>
          <select value={jenis} onChange={(e) => setJenis(e.target.value)} className="kontrol">
            <option value="all">Semua Jenis</option>
            {recitationKinds.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
          </select>
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama santri…" className="kontrol kontrol-cari sm:col-span-2 lg:col-span-2" />
          {tab === 'daftar' && (
            <label className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs cursor-pointer hover:border-slate-300 hover:bg-slate-50 transition-colors sm:col-span-2 lg:col-span-2">
              <input type="checkbox" checked={hanyaUlang} onChange={(e) => setHanyaUlang(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
              <span>Hanya yang diulang (Rasib)</span>
            </label>
          )}
          {tab === 'rekap' && (
            <button type="button" onClick={() => rekapRef.current?.exportData()} className="btn btn-secondary h-11 w-full sm:col-span-2 lg:col-span-2">
              <Download size={14} /> Ekspor Excel
            </button>
          )}
        </div>
      </div>

      {tab === 'daftar' ? (
        <>
          <p className="text-sm sm:text-xs text-slate-600">{rows.length} setoran · {totalHal} halaman (ziyadah yang menambah hafalan: {totalZiyadah} hal)</p>
          <DaftarSetoran rows={rows.slice(0, 500)} isAdmin={isAdmin} halaqahOptions={halaqah} santriList={allSantri} showDate emptyText="Tidak ada setoran pada filter ini." />
          {rows.length > 500 && <p className="text-sm sm:text-xs text-slate-500">Menampilkan 500 terbaru. Persempit rentang tanggal untuk melihat lainnya.</p>}
        </>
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
        />
      )}

      <Modal isOpen={catat} onClose={() => setCatat(false)} title="Catat setoran" maxWidth="lg">
        <FormSetoranRingkas halaqahOptions={mine} initialHalaqahId={halaqahId === 'all' ? mine[0]?.id : Number(halaqahId)} />
      </Modal>
    </div>
  );
}

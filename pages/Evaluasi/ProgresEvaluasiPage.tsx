/**
 * Fase 4 · Progres & Evaluasi (menggantikan PerkembanganMasterDataPage).
 *  - Pemantauan Periode : status pengisian form semua halaqah (Admin) / halaqahnya (Musammi').
 *  - Rekap Santri       : satu angka resmi per santri per periode (period_recaps) + ekspor Excel.
 *  - Pivot & Statistik  : analitik lama, kini membaca Rekap Periode lewat lib/rekapAdapter.
 * Tidak ada lagi input/ubah capaian di halaman ini: isi lewat Form Evaluasi Periode.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Calculator, Download, ExternalLink, RefreshCw, Search, Unlock } from 'lucide-react';
import { useSupabaseData, useRiwayat, useDataBerat } from '../../hooks/useSupabaseData';
import { rentangTanggal } from '../../lib/tampilanMusammi';
import { normalizeRole } from '../../lib/permissions';
import { PageHeader, LoadingState, EmptyState, StatCard } from '../../components/ui/SaaSPrimitives';
import { useMintaAlasan } from '../../components/ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { exportToExcel } from '../../lib/utils';
import { hariIni } from '../../lib/sesiHalaqah';
import { SantriDetailProgressView } from '../../components/SantriDetailProgressView';
import StudentProgressComponent from '../StudentProgress';
import StatistikPerkembangan from '../StatistikPerkembangan';
import {
  MODE_LABEL, STATUS_FORM_LABEL, labelIsianSistem, periodeBawaan, periodeTahunAjaran, teksPosisi,
  type EvaluationPeriod, type FormStatus, type RecordingMode,
} from '../../lib/rekapAdapter';
import { santriAktif, halaqahAktif } from '../../lib/statusAktif';
import { ringkasProgresHalaqah } from '../../lib/progresHalaqah';
import { ProgresHalaqahTab } from '../../components/evaluasi/ProgresHalaqahTab';

type Tab = 'pemantauan' | 'rekap' | 'halaqah' | 'pivot' | 'statistik';

interface StatusHalaqah {
  halaqah_id: number;
  halaqah_nama: string;
  marhalah: string | null;
  musammi_nama: string | null;
  recording_mode: RecordingMode;
  status: FormStatus;
  form_id: string | null;
  jumlah_santri: number;
  terisi: number;
  submitted_at: string | null;
  updated_at: string | null;
}

const selectCls = 'border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const badge: Record<FormStatus, string> = {
  belum_diisi: 'bg-slate-100 text-slate-600 border-slate-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  submitted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const ProgresEvaluasiPage: React.FC = () => {
  const {
    santri, allSantri, halaqah, halaqahSemua, attendance, setoranHarian, studentProgress, studentEvaluations, classTargets, appSettings,
    evaluationSettings, userProfile, loading, evaluationPeriods, periodeEvaluasi, periodRecaps, periodForms, periodFormFields,
    masterMarhalahs, selectedAcademicYear, statusPeriode, hitungRekapHarian, bukaKembaliFormPeriode,
  } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  useRiwayat(); // Fase 7: riwayat absensi/setoran dimuat saat halaman ini dibuka
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const isMusammi = role === 'musammi';
  const today = hariIni();

  const periods = useMemo(() => periodeTahunAjaran(evaluationPeriods, selectedAcademicYear?.id), [evaluationPeriods, selectedAcademicYear]);
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || (role === 'musammi' ? 'rekap' : 'pemantauan'));
  const [periodId, setPeriodId] = useState(params.get('period') || '');
  const [filterMarhalah, setFilterMarhalah] = useState('all');
  const [filterJenis, setFilterJenis] = useState('all');
  const [filterKelas, setFilterKelas] = useState('all');
  const [filterHalaqah, setFilterHalaqah] = useState('all');
  const [cari, setCari] = useState('');
  const [status, setStatus] = useState<StatusHalaqah[]>([]);
  const [memuatStatus, setMemuatStatus] = useState(false);
  const [menghitung, setMenghitung] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();

  useEffect(() => {
    if (periods.length === 0) return;
    if (!periodId || !periods.some((p) => p.id === periodId)) setPeriodId(periodeBawaan<EvaluationPeriod>(periods, today)?.id || '');
  }, [periods, periodId, today]);
  useEffect(() => {
    const p = new URLSearchParams(params);
    p.set('tab', tab);
    if (periodId) p.set('period', periodId);
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, periodId]);

  const periode = periods.find((p) => p.id === periodId);

  const muatStatus = useCallback(async () => {
    if (!periodId || periode?.needs_review) { setStatus([]); return; }
    setMemuatStatus(true);
    try {
      const rows = await statusPeriode(periodId);
      setStatus(rows.map((r) => ({ ...r, halaqah_id: Number(r.halaqah_id), jumlah_santri: Number(r.jumlah_santri) || 0, terisi: Number(r.terisi) || 0 })));
    } catch (e) {
      tampilkanError(e, 'Gagal memuat status periode');
    } finally {
      setMemuatStatus(false);
    }
  }, [periodId, periode?.needs_review, statusPeriode]);
  useEffect(() => { if (tab === 'pemantauan') muatStatus(); }, [tab, muatStatus]);

  const halaqahPeta = useMemo(() => new Map(halaqah.map((h) => [Number(h.id), h])), [halaqah]);
  const jenisOpsi = useMemo(
    () => Array.from<string>(new Set<string>(halaqah.filter((h) => !h.is_archived).map((h) => String(h.jenis || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id')),
    [halaqah]
  );
  // Pilihan halaqah mengikuti marhalah & jenis yang dipilih
  const halaqahOpsi = useMemo(
    () => halaqah
      .filter((h) => !h.is_archived
        && (filterMarhalah === 'all' || h.marhalah === filterMarhalah)
        && (filterJenis === 'all' || h.jenis === filterJenis))
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama)),
    [halaqah, filterMarhalah, filterJenis]
  );
  useEffect(() => {
    if (filterHalaqah !== 'all' && !halaqahOpsi.some((h) => String(h.id) === filterHalaqah)) setFilterHalaqah('all');
  }, [halaqahOpsi, filterHalaqah]);
  const statusTampil = useMemo(() => status.filter((s) => {
    const h = halaqahPeta.get(s.halaqah_id);
    return (filterMarhalah === 'all' || (s.marhalah || h?.marhalah) === filterMarhalah)
      && (filterJenis === 'all' || h?.jenis === filterJenis)
      && (filterHalaqah === 'all' || String(s.halaqah_id) === filterHalaqah);
  }), [status, halaqahPeta, filterMarhalah, filterJenis, filterHalaqah]);

  const ringkas = useMemo(() => ({
    total: statusTampil.length,
    terkirim: statusTampil.filter((s) => s.status === 'submitted').length,
    draft: statusTampil.filter((s) => s.status === 'draft').length,
    belum: statusTampil.filter((s) => s.status === 'belum_diisi').length,
  }), [statusTampil]);

  const hitungSemua = async () => {
    if (!periodId) return;
    setMenghitung(true);
    try {
      const r: any = await hitungRekapHarian(periodId, null);
      NotificationStore.addNotification(`Rekap dihitung untuk ${r?.halaqah_count ?? 0} halaqah (${r?.recap_count ?? 0} santri).`, 'success');
      await muatStatus();
    } catch (e) { tampilkanError(e, 'Gagal menghitung rekap'); } finally { setMenghitung(false); }
  };

  const bukaKembali = async (s: StatusHalaqah) => {
    if (!s.form_id) return;
    const alasan = await mintaAlasan({ title: `Buka kembali form ${s.halaqah_nama}`, description: 'Form kembali menjadi Draft.', confirmLabel: 'Buka kembali' });
    if (alasan === null) return;
    try {
      await bukaKembaliFormPeriode(s.form_id, alasan);
      NotificationStore.addNotification('Form dibuka kembali.', 'success');
      await muatStatus();
    } catch (e) { tampilkanError(e, 'Gagal membuka kembali form'); }
  };

  // ---------- Rekap santri ----------
  const label = labelIsianSistem(periodFormFields);
  const isianBebas = periodFormFields.filter((f) => f.scope === 'santri' && !f.system_key && f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const santriById = useMemo(() => new Map((allSantri || santri).map((s) => [Number(s.id), s])), [allSantri, santri]);
  const halaqahById = useMemo(() => new Map((halaqahSemua || halaqah).map((h) => [Number(h.id), h])), [halaqahSemua, halaqah]);
  const kelasList = useMemo(() => Array.from(new Set(santri.filter((s) => filterMarhalah === 'all' || s.marhalah === filterMarhalah).map((s) => s.kelas).filter(Boolean))).sort(), [santri, filterMarhalah]);

  const rekapRows = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return periodRecaps
      .filter((r) => r.period_id === periodId)
      .map((r) => ({ r, s: santriById.get(r.santri_id), h: r.halaqah_id ? halaqahById.get(r.halaqah_id) : undefined }))
      .filter(({ s, h }) => s
        && santriAktif(s) && (!h || halaqahAktif(h))
        && (filterMarhalah === 'all' || s.marhalah === filterMarhalah)
        && (filterKelas === 'all' || s.kelas === filterKelas)
        && (filterJenis === 'all' || h?.jenis === filterJenis)
        && (filterHalaqah === 'all' || String(h?.id) === filterHalaqah)
        && (!q || s.nama.toLowerCase().includes(q)))
      .sort((a, b) => (a.h?.nama || '').localeCompare(b.h?.nama || '') || a.s.nama.localeCompare(b.s.nama));
  }, [periodRecaps, periodId, santriById, halaqahById, filterMarhalah, filterJenis, filterKelas, filterHalaqah, cari]);

  const barisHalaqah = useMemo(() => ringkasProgresHalaqah({
    halaqah: halaqahOpsi as never, santri: (allSantri || santri) as never, recaps: periodRecaps, forms: periodForms || [],
    setoran: setoranHarian as never, periodId, mulai: periode?.start_date || '', selesai: periode?.end_date || '',
  }), [halaqahOpsi, allSantri, santri, periodRecaps, periodForms, setoranHarian, periodId, periode]);

  const nilaiBebas = (v: any) => (v === true ? 'Ya' : v === false ? 'Tidak' : v ?? '');

  const ekspor = () => {
    exportToExcel(rekapRows.map(({ r, s, h }, i) => {
      const row: Record<string, any> = {
        No: i + 1, NIS: s.kode || '', Nama: s.nama, Marhalah: s.marhalah, Kelas: s.kelas, Halaqah: h?.nama || '',
        Sumber: r.sumber === 'harian' ? 'Harian' : r.sumber === 'rekap' ? 'Rekap' : 'Data lama',
        [`${label.ziyadah}`]: r.ziyadah_pages ?? '', [`${label.murojaah}`]: r.murojaah_pages ?? '',
        [label.posisi]: teksPosisi(r), 'Total Hafalan (juz)': r.total_juz ?? '', 'Total Hafalan (halaman)': r.total_pages ?? '',
        [label.kelancaran]: r.kelancaran || '', [`${label.kehadiran} (%)`]: r.kehadiran_persen ?? '',
      };
      isianBebas.forEach((f) => { row[f.label] = nilaiBebas(r.free_answers?.[f.id]); });
      row.Catatan = r.notes || '';
      return row;
    }), `Rekap_Periode_${(periode?.name || 'periode').replace(/\s+/g, '_')}`);
  };

  // ---------- Detail santri (komponen lama) ----------
  const evalColors = useMemo(() => {
    const out: Record<string, string> = {};
    try { Object.assign(out, JSON.parse(appSettings.find((s) => s.key === 'EVALUATION_COLORS')?.value || '{}')); } catch { /* abaikan */ }
    (evaluationSettings || []).forEach((e) => { if (e.color) out[e.label] = e.color; });
    return out;
  }, [appSettings, evaluationSettings]);
  const allCategories = useMemo(() => Array.from(new Set((evaluationSettings || []).map((e) => e.category))) as string[], [evaluationSettings]);
  const getOptions = (category: string) => (evaluationSettings || [])
    .filter((e) => e.category === category)
    .map((e) => ({ label: e.label, color: evalColors[e.label], score: e.score ?? undefined }));

  if (loading) return <LoadingState label="Memuat progres & evaluasi…" />;

  if (detail) {
    return (
      <div className="pb-12">
        <SantriDetailProgressView
          santri={detail} selectedPeriod={periodId} onPeriodChange={setPeriodId} periods={[...periodeEvaluasi].reverse()}
          appSettings={appSettings} halaqahList={halaqah} studentProgress={studentProgress} localProgress={{}}
          studentEvaluations={studentEvaluations} attendance={attendance} setoranHarian={setoranHarian as any}
          allCategories={allCategories} getOptions={getOptions} evalColors={evalColors} classTargets={classTargets}
          onBack={() => setDetail(null)}
        />
      </div>
    );
  }

  const tabBtn = (t: Tab, teks: string) => (
    <button key={t} type="button" onClick={() => setTab(t)}
      className={`tab ${tab === t ? 'tab-aktif' : ''}`}>{teks}</button>
  );

  return (
    <div className="space-y-5 pb-12">
      {dialogAlasan}
      <PageHeader
        title="Progres Evaluasi"
        description={isMusammi ? 'Capaian santri halaqah Anda per periode.' : 'Rekap Periode: satu angka resmi per santri per periode. Laporan, target, dan raport membaca rekap ini.'}
        actions={isMusammi ? undefined : (
          <button type="button" onClick={() => navigate(`/app/evaluations?period=${periodId}`)}
            className="btn btn-primary">
            <ExternalLink size={15} /> Buka Form Periode
          </button>
        )}
      />

      <div className="panel-filter"><div className={`grid-filter ${tab === 'pemantauan' || tab === 'halaqah' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-6'}`}>
        <label className="kontrol-label"><span>Periode</span><select className="kontrol-dalam" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
            {periods.length === 0 && <option value="">Belum ada periode</option>}
            {periods.map((p) => <option key={p.id} value={p.id}>{p.name}{p.needs_review ? ' (tanggal perlu dicek)' : ''}</option>)}
          </select></label>
        {!isMusammi && <><label className="kontrol-label"><span>Marhalah</span><select className="kontrol-dalam" value={filterMarhalah} onChange={(e) => { setFilterMarhalah(e.target.value); setFilterKelas('all'); }}>
            <option value="all">Semua</option>
            {(masterMarhalahs || []).map((m) => <option key={m.id} value={m.nama}>{m.nama}</option>)}
          </select></label>
        <label className="kontrol-label"><span>Jenis halaqah</span><select className="kontrol-dalam" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)}>
            <option value="all">Semua</option>
            {jenisOpsi.map((j) => <option key={j} value={j}>{j}</option>)}
          </select></label></>}
        {!isMusammi && tab !== 'pemantauan' && tab !== 'halaqah' && (
          <label className="kontrol-label"><span>Kelas</span><select className="kontrol-dalam" value={filterKelas} onChange={(e) => setFilterKelas(e.target.value)}>
              <option value="all">Semua</option>
              {kelasList.map((k) => <option key={k} value={k}>{k}</option>)}
            </select></label>
        )}
        {(!isMusammi || halaqahOpsi.length > 1) && <label className="kontrol-label"><span>Halaqah</span><select className="kontrol-dalam" value={filterHalaqah} onChange={(e) => setFilterHalaqah(e.target.value)}>
            <option value="all">Semua</option>
            {halaqahOpsi.map((h) => <option key={h.id} value={String(h.id)}>{h.nama}</option>)}
          </select></label>}
        {tab !== 'pemantauan' && tab !== 'halaqah' && (
          <label className="kontrol-label sm:col-span-2 lg:col-span-1"><span>Cari santri</span><input className="kontrol-dalam" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Nama…" /></label>
        )}
      </div></div>
      {periode && <p className="text-xs text-slate-500">{rentangTanggal(periode.start_date, periode.end_date)}{periode.needs_review ? ' · tanggal periode hasil pemindahan data lama perlu dicek di Pengaturan Evaluasi' : ''}</p>}

      <div className="tabs">
        {!isMusammi && tabBtn('pemantauan', 'Pemantauan Periode')}
        {tabBtn('rekap', isMusammi ? 'Rekap santri' : 'Rekap Santri')}
        {tabBtn('halaqah', 'Progres Halaqah')}
        {!isMusammi && tabBtn('pivot', 'Pivot')}
        {tabBtn('statistik', 'Statistik')}
      </div>

      {periods.length === 0 && <EmptyState title="Belum ada periode evaluasi" description="Buat periode di Pengaturan Evaluasi." />}

      {tab === 'pemantauan' && periodId && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="Terkirim" value={ringkas.terkirim} tone="success" meta={`dari ${ringkas.total} halaqah`} />
            <StatCard label="Draft" value={ringkas.draft} tone="warning" />
            <StatCard label="Belum diisi" value={ringkas.belum} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={muatStatus} className="btn btn-secondary btn-sm">
              <RefreshCw size={13} /> Muat ulang
            </button>
            {isAdmin && (
              <button type="button" disabled={menghitung || periode?.needs_review} onClick={hitungSemua}
                className="btn btn-soft btn-sm">
                <Calculator size={13} /> {menghitung ? 'Menghitung…' : 'Hitung rekap semua halaqah'}
              </button>
            )}
          </div>
          {memuatStatus ? <LoadingState rows={4} /> : (
            <div className="wadah-tabel overflow-x-auto">
              <table className="tabel tabel-kartu">
                <thead>
                  <tr>
                    <th className="text-left">Halaqah</th>
                    <th className="text-left">Musammi'</th>
                    <th className="text-left">Mode</th>
                    <th className="text-left">Status</th>
                    <th className="text-right">Terisi</th>
                    <th className="text-left">Dikirim</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {statusTampil.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">Tidak ada halaqah.</td></tr>}
                  {statusTampil.map((s) => (
                    <tr key={s.halaqah_id}>
                      <td className="font-semibold text-slate-800">{s.halaqah_nama}<div className="text-xs font-normal text-slate-400">{s.marhalah || ''}</div></td>
                      <td data-label="Musammi'" className="text-slate-600">{s.musammi_nama || '-'}</td>
                      <td data-label="Mode" className="text-slate-600">{MODE_LABEL[s.recording_mode] || s.recording_mode}</td>
                      <td data-label="Status"><span className={`badge ${badge[s.status]}`}>{STATUS_FORM_LABEL[s.status]}</span></td>
                      <td data-label="Terisi" className="text-right tabular-nums">{s.terisi}/{s.jumlah_santri}</td>
                      <td data-label="Dikirim" className="text-xs text-slate-500">{s.submitted_at ? new Date(s.submitted_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-'}</td>
                      <td data-label="Aksi" className="text-right whitespace-nowrap">
                        <button type="button" className="text-xs font-semibold text-blue-700 mr-3" onClick={() => navigate(`/app/evaluations?period=${periodId}&halaqah=${s.halaqah_id}`)}>Buka form</button>
                        {isAdmin && s.status === 'submitted' && (
                          <button type="button" className="text-xs font-semibold text-amber-700 inline-flex items-center gap-1" onClick={() => bukaKembali(s)}><Unlock size={12} /> Buka kembali</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'halaqah' && periodId && (
        <ProgresHalaqahTab baris={barisHalaqah.filter((b) => filterHalaqah === 'all' || String(b.halaqahId) === filterHalaqah)}
          forms={periodForms || []} fields={periodFormFields} periodId={periodId} namaPeriode={periode?.name || 'periode'} />
      )}

      {tab === 'rekap' && periodId && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">{rekapRows.length} santri</span>
            <button type="button" onClick={ekspor} disabled={rekapRows.length === 0}
              className="btn btn-secondary btn-sm ml-auto">
              <Download size={13} /> Ekspor Excel
            </button>
          </div>
          <div className="wadah-tabel overflow-x-auto">
            <table className="tabel tabel-kartu">
              <thead>
                <tr>
                  <th className="text-left">Santri</th>
                  <th className="text-left">Halaqah</th>
                  <th className="text-right">{label.ziyadah}</th>
                  <th className="text-right">{label.murojaah}</th>
                  <th className="text-left">{label.posisi}</th>
                  <th className="text-right">Total (juz)</th>
                  <th className="text-left">{label.kelancaran}</th>
                  <th className="text-right">{label.kehadiran}</th>
                  {isianBebas.map((f) => <th key={f.id} className="text-left">{f.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rekapRows.length === 0 && (
                  <tr><td colSpan={8 + isianBebas.length} className="px-3 py-6 text-center text-slate-400">
                    Belum ada rekap untuk periode ini. {isAdmin ? 'Gunakan "Hitung rekap semua halaqah" di tab Pemantauan, atau minta musammi\' membuka form periode.' : 'Buka Form Periode untuk mengisi.'}
                  </td></tr>
                )}
                {rekapRows.map(({ r, s, h }) => (
                  <tr key={r.id}>
                    <td>
                      <button type="button" className="font-semibold text-blue-700 hover:underline text-left" onClick={() => setDetail(s)}>{s.nama}</button>
                      <div className="text-xs text-slate-400">{s.kelas} · {r.sumber === 'harian' ? 'harian' : r.sumber === 'rekap' ? 'rekap' : 'data lama'}{Object.keys(r.overrides || {}).length ? ' · dikoreksi' : ''}</div>
                    </td>
                    <td data-label="Halaqah" className="text-slate-600">{h?.nama || '-'}</td>
                    <td data-label={label.ziyadah} className="text-right tabular-nums">{r.ziyadah_pages ?? '-'}</td>
                    <td data-label={label.murojaah} className="text-right tabular-nums">{r.murojaah_pages ?? '-'}</td>
                    <td data-label={label.posisi} className="text-slate-600 whitespace-nowrap">{teksPosisi(r) || '-'}</td>
                    <td data-label="Total (juz)" className="text-right tabular-nums font-semibold">{r.total_juz ?? '-'}</td>
                    <td data-label={label.kelancaran}>{r.kelancaran || '-'}</td>
                    <td data-label={label.kehadiran} className="text-right tabular-nums">{r.kehadiran_persen !== null ? `${r.kehadiran_persen}%` : '-'}</td>
                    {isianBebas.map((f) => <td key={f.id} data-label={f.label} className="text-slate-600">{String(nilaiBebas(r.free_answers?.[f.id]) || '-')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400">{label.ziyadah} & {label.murojaah} dalam halaman. Total hafalan dihitung dari posisi hafalan (Mushaf Madinah 15 baris).</p>
        </div>
      )}

      {tab === 'pivot' && (
        <StudentProgressComponent
          globalFilterMonth={periodId}
          globalFilterMarhalah={filterMarhalah as any}
          globalFilterKelas={filterKelas}
          globalSearchName={cari}
          globalViewMode={'Data' as any}
          globalSelectedScheme={'All' as any}
        />
      )}

      {tab === 'statistik' && (
        <StatistikPerkembangan
          globalFilterMonth={periodId}
          globalFilterMarhalah={filterMarhalah}
          globalFilterKelas={filterKelas}
          globalFilterHalaqah={filterHalaqah}
          globalSearchName={cari}
          setPage={() => {}}
        />
      )}
    </div>
  );
};

export default ProgresEvaluasiPage;

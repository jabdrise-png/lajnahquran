/**
 * Fase 5 · Pengaturan Nilai (Admin).
 *  1. Rubrik penilaian: nilai awal per juz, pengurang khoto kabir/shoghir, nilai minimum, KKM, skala predikat.
 *     Disimpan berversi (rpc_save_rubric_version); nilai ujian lama tetap memakai rubrik saat itu.
 *  2. Raport: bobot 3 komponen (total 100%), nama/jabatan Ketua Lajnah, kota, tanda tangan digital.
 *  Paket 32: penguji ujian kini ditentukan oleh Jenis Halaqah (sakelar Ujian bulanan / Ujian semester di Data Master).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Upload, X } from 'lucide-react';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { LoadingState } from '../../components/ui/SaaSPrimitives';
import { HalamanBermenu } from '../../components/ui/HalamanBermenu';
import { cekBobot, nilaiJuz, predikatNilai, type Rubrik } from '../../lib/ujian';

const inputCls = 'field';
/** UI v2: tombol simpan di bilah bawah kartu (kanan), bukan di kepala. */
/** Paket 33 (UI/UX): di halaman bermenu judul kartu tidak diulang (nama bagian sudah tampil di menu/bilah atas). */
const Kartu: React.FC<{ judul: string; ket: string; children: React.ReactNode; aksi?: React.ReactNode; kaki?: React.ReactNode }> = ({ ket, children, aksi, kaki }) => (
  <section className="card overflow-hidden">
    <div className="card-header">
      <p className="text-xs text-slate-500">{ket}</p>
      {aksi}
    </div>
    <div className="space-y-5 p-5">{children}</div>
    {kaki && <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">{kaki}</div>}
  </section>
);

const PengaturanNilaiPage: React.FC = () => {
  const {
    loading, rubrikAktif, pengaturanRaport, selectedAcademicYear, getOrgId, fetchData,
    simpanPengaturanRaport,
  } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const semester: string = selectedAcademicYear?.active_semester || 'Ganjil';

  // ---------- Rubrik ----------
  const [rubrik, setRubrik] = useState<Rubrik>(rubrikAktif);
  const [catatanVersi, setCatatanVersi] = useState('');
  const [predBaru, setPredBaru] = useState({ label: '', min: '' });
  const [sim, setSim] = useState({ kabir: 1, shoghir: 2 });
  const [simpanRubrikBusy, setSimpanRubrikBusy] = useState(false);
  useEffect(() => { setRubrik(rubrikAktif); }, [rubrikAktif]);

  const simpanRubrik = async () => {
    if (rubrik.min_score > rubrik.initial_score) { NotificationStore.addNotification('Nilai minimum tidak boleh melebihi nilai awal.', 'error'); return; }
    if (!rubrik.predicates.length) { NotificationStore.addNotification('Skala predikat minimal satu.', 'error'); return; }
    setSimpanRubrikBusy(true);
    try {
      const orgId = await getOrgId();
      const { error } = await (supabase as any).rpc('rpc_save_rubric_version', {
        p_org_id: orgId, p_academic_year_id: selectedAcademicYear?.id || null, p_semester: semester,
        p_name: catatanVersi.trim() ? `Rubrik — ${catatanVersi.trim()}` : `Rubrik Penilaian (${selectedAcademicYear?.name || ''})`,
        p_initial_score: rubrik.initial_score, p_deduction_minor: rubrik.deduction_minor, p_deduction_major: rubrik.deduction_major,
        p_min_score: rubrik.min_score, p_passing_score: rubrik.passing_score,
        p_predicates: [...rubrik.predicates].sort((a, b) => b.minScore - a.minScore),
        p_reason: catatanVersi.trim() || 'Pembaruan rubrik penilaian',
      });
      if (error) throw error;
      setCatatanVersi('');
      await fetchData();
      NotificationStore.addNotification('Rubrik penilaian disimpan. Nilai ujian yang sudah ada tidak berubah.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal menyimpan rubrik'); } finally { setSimpanRubrikBusy(false); }
  };

  // ---------- Raport ----------
  const [raport, setRaport] = useState(pengaturanRaport);
  useEffect(() => { setRaport(pengaturanRaport); }, [pengaturanRaport]);
  const errBobot = cekBobot(raport);
  const [simpanRaportBusy, setSimpanRaportBusy] = useState(false);
  const simpanRaport = async () => {
    if (errBobot) { NotificationStore.addNotification(errBobot, 'error'); return; }
    setSimpanRaportBusy(true);
    try {
      await simpanPengaturanRaport({
        bobot_semester: Number(raport.bobot_semester), bobot_bulanan: Number(raport.bobot_bulanan), bobot_kehadiran: Number(raport.bobot_kehadiran),
        ketua_lajnah_nama: raport.ketua_lajnah_nama, ketua_lajnah_jabatan: raport.ketua_lajnah_jabatan || 'Ketua Lajnah',
        kota_terbit: raport.kota_terbit, ttd_image: raport.ttd_image,
      });
      NotificationStore.addNotification('Pengaturan raport disimpan.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal menyimpan pengaturan raport'); } finally { setSimpanRaportBusy(false); }
  };
  const unggahTtd = (file: File) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { NotificationStore.addNotification('Gunakan gambar PNG/JPG/WebP (PNG latar transparan disarankan).', 'error'); return; }
    if (file.size > 280 * 1024) { NotificationStore.addNotification('Ukuran gambar maksimal 280 KB.', 'error'); return; }
    const r = new FileReader();
    r.onload = () => setRaport((x) => ({ ...x, ttd_image: String(r.result) }));
    r.readAsDataURL(file);
  };

  if (loading) return <LoadingState label="Memuat pengaturan nilai…" />;
  const contohNilai = nilaiJuz(rubrik, sim.kabir, sim.shoghir);

  const kartuRubrik = (
      <Kartu judul="Rubrik Penilaian Ujian" ket={`Versi aktif: v${rubrikAktif.version_no ?? '-'} ${rubrikAktif.name ? `· ${rubrikAktif.name}` : ''}. Nilai juz = nilai awal − kabir × pengurang kabir − shoghir × pengurang shoghir (tidak di bawah nilai minimum).`}
        kaki={<button type="button" disabled={simpanRubrikBusy} onClick={simpanRubrik} className="btn btn-primary"><Save size={16} /> Simpan rubrik</button>}>
        <div className="divide-y divide-slate-200">
          {/* Aturan nilai */}
          <div className="space-y-3 pb-6">
            <h3 className="text-sm font-semibold text-slate-800">Aturan nilai</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {([['initial_score', 'Nilai awal / juz', ''], ['min_score', 'Nilai minimum / juz', ''], ['deduction_major', 'Pengurang kabir', 'per kesalahan'], ['deduction_minor', 'Pengurang shoghir', 'per kesalahan']] as const).map(([k, l, ket]) => (
                <label key={k} className="block"><span className="field-label">{l}</span>
                  <input type="number" step="any" min={0} max={100} className={inputCls} value={rubrik[k]} onChange={(e) => setRubrik({ ...rubrik, [k]: Number(e.target.value) })} />
                  {ket && <span className="mt-1 block text-xs text-slate-500">{ket}</span>}
                </label>
              ))}
              <label className="block"><span className="field-label">KKM (lulus)</span>
                <input type="number" step="any" min={0} max={100} className={inputCls} value={rubrik.passing_score} onChange={(e) => setRubrik({ ...rubrik, passing_score: Number(e.target.value) })} />
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* Skala predikat */}
          <div className="space-y-2 py-6 lg:pb-0 lg:pr-6">
            <h3 className="text-sm font-semibold text-slate-800">Skala predikat</h3>
            <div className="grid grid-cols-[1fr_6rem_2rem] gap-2 text-xs text-slate-500"><span>Predikat</span><span className="text-right">Nilai min.</span><span /></div>
            {[...rubrik.predicates].sort((a, b) => b.minScore - a.minScore).map((p) => (
              <div key={p.label} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2">
                <div className="field flex items-center">{p.label}</div>
                <div className="field flex items-center justify-end tabular-nums">≥ {p.minScore}</div>
                <button type="button" title={`Hapus ${p.label}`} aria-label={`Hapus predikat ${p.label}`} className="btn-icon btn-icon-bahaya justify-self-center"
                  onClick={() => setRubrik({ ...rubrik, predicates: rubrik.predicates.filter((x) => x.label !== p.label) })}><X size={14} /></button>
              </div>
            ))}
            <div className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2 pt-1">
              <input className={inputCls} placeholder="Predikat baru" value={predBaru.label} onChange={(e) => setPredBaru({ ...predBaru, label: e.target.value })} />
              <input type="number" className={`${inputCls} text-right`} placeholder="Min" value={predBaru.min} onChange={(e) => setPredBaru({ ...predBaru, min: e.target.value })} />
              <button type="button" aria-label="Tambah predikat" title="Tambah predikat" disabled={!predBaru.label.trim() || predBaru.min === ''} className="btn-icon justify-self-center"
                onClick={() => { setRubrik({ ...rubrik, predicates: [...rubrik.predicates.filter((x) => x.label !== predBaru.label.trim()), { label: predBaru.label.trim(), minScore: Number(predBaru.min) }] }); setPredBaru({ label: '', min: '' }); }}><Plus size={15} /></button>
            </div>
            <p className="text-xs text-slate-500">Dipakai di ujian bulanan, ujian semester, dan raport.</p>
          </div>
          {/* Simulasi */}
          <div className="space-y-3 pt-6 lg:pl-6">
            <h3 className="text-sm font-semibold text-slate-800">Simulasi</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="field-label">Kabir</span><input type="number" min={0} className={inputCls} value={sim.kabir} onChange={(e) => setSim({ ...sim, kabir: Number(e.target.value) || 0 })} /></label>
              <label className="block"><span className="field-label">Shoghir</span><input type="number" min={0} className={inputCls} value={sim.shoghir} onChange={(e) => setSim({ ...sim, shoghir: Number(e.target.value) || 0 })} /></label>
            </div>
            <div className={`rounded-lg border p-4 text-center ${contohNilai < rubrik.passing_score ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
              <div className="text-xs">Nilai per juz</div>
              <div className="text-xl font-semibold tabular-nums">{String(contohNilai).replace('.', ',')}</div>
              <div className="text-sm font-medium">{predikatNilai(rubrik, contohNilai)} · {contohNilai < rubrik.passing_score ? 'remedial' : 'lulus'}</div>
              <div className="mt-1 text-xs opacity-80">{rubrik.initial_score} − {sim.kabir}×{String(rubrik.deduction_major).replace('.', ',')} − {sim.shoghir}×{String(rubrik.deduction_minor).replace('.', ',')}</div>
            </div>
            <label className="block"><span className="field-label">Catatan versi (opsional)</span>
              <input className={inputCls} value={catatanVersi} onChange={(e) => setCatatanVersi(e.target.value)} placeholder="mis. Pengurang shoghir dinaikkan" />
            </label>
          </div>
          </div>
        </div>
      </Kartu>
  );

  const kartuRaport = (
      <Kartu judul="Raport" ket="Raport per semester terdiri dari 3 komponen dengan bobot total 100%. Raport tidak bisa terbit bila komponen berbobot > 0 masih kosong."
        kaki={<button type="button" disabled={simpanRaportBusy || Boolean(errBobot)} onClick={simpanRaport} className="btn btn-primary"><Save size={16} /> Simpan raport</button>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {([['bobot_semester', 'Ujian semester (%)'], ['bobot_bulanan', 'Rata-rata ujian bulanan (%)'], ['bobot_kehadiran', 'Kehadiran (%)']] as const).map(([k, l]) => (
            <label key={k} className="block"><span className="field-label">{l}</span>
              <input type="number" min={0} max={100} step="any" className={inputCls} value={raport[k]} onChange={(e) => setRaport({ ...raport, [k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <p className={`text-xs font-medium ${errBobot ? 'text-red-700' : 'text-emerald-700'}`}>{errBobot || `Total ${Number(raport.bobot_semester) + Number(raport.bobot_bulanan) + Number(raport.bobot_kehadiran)}% ✓`}</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="field-label">Nama Ketua Lajnah
            <input className={`${inputCls} mt-1.5`} value={raport.ketua_lajnah_nama || ''} onChange={(e) => setRaport({ ...raport, ketua_lajnah_nama: e.target.value })} />
          </label>
          <label className="field-label">Jabatan
            <input className={`${inputCls} mt-1.5`} value={raport.ketua_lajnah_jabatan || ''} onChange={(e) => setRaport({ ...raport, ketua_lajnah_jabatan: e.target.value })} />
          </label>
          <label className="field-label">Kota (di atas tanggal raport)
            <input className={`${inputCls} mt-1.5`} value={raport.kota_terbit || ''} onChange={(e) => setRaport({ ...raport, kota_terbit: e.target.value })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="h-24 w-56 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
            {raport.ttd_image ? <img src={raport.ttd_image} alt="Tanda tangan Ketua Lajnah" className="max-h-full max-w-full object-contain mix-blend-multiply" /> : <span className="text-xs text-slate-400">Belum ada tanda tangan</span>}
          </div>
          <div className="space-y-2">
            <label className="btn btn-secondary cursor-pointer">
              <Upload size={15} /> Unggah tanda tangan
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && unggahTtd(e.target.files[0])} />
            </label>
            {raport.ttd_image && <button type="button" className="btn-tautan block text-xs font-semibold text-red-600" onClick={() => setRaport({ ...raport, ttd_image: null })}>Hapus tanda tangan</button>}
            <p className="text-xs text-slate-400 max-w-xs">PNG latar transparan, maks. 280 KB. Tanda tangan tersimpan di server lembaga (bukan di perangkat ini) dan hanya tercetak pada raport yang sudah terbit.</p>
          </div>
        </div>
      </Kartu>
  );

  return (
    <HalamanBermenu
      dasar="/app/settings/rubrics"
      judul="Pengaturan Nilai"
      ket={`Rubrik ujian dan aturan raport · Semester ${semester} ${selectedAcademicYear?.name || ''}`}
      items={[
        { k: 'rubrik', t: 'Rubrik penilaian ujian', ket: 'Nilai awal, pengurang khoto, KKM, dan predikat', isi: () => kartuRubrik },
        { k: 'raport', t: 'Raport', ket: 'Bobot komponen dan tanda tangan Ketua Lajnah', isi: () => kartuRaport },
      ]}
    />
  );
};

export default PengaturanNilaiPage;

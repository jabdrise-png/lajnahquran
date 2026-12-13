/**
 * Kelola Periode Evaluasi (tabel evaluation_periods).
 *  - Fase 4: periode tidak boleh tumpang tindih (dijaga database); periode data lama yang tanggalnya meragukan ditandai "perlu dicek".
 *  - Paket 16: daftar per tahun ajaran (dikelompokkan per semester, jeda/libur ditampilkan), nama otomatis dari tanggal
 *    (judul berupa tanggal saja & judul kembar ditolak), pembuat periode satu semester (bulanan / dua pekanan / pekanan,
 *    bulan libur bisa dilewati), rapikan nama periode lama, catatan lunak (di luar semester, panjang jauh berbeda).
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { useRentangSemester } from '../../hooks/useRentangSemester';
import { useMintaAlasan } from '../ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { periodeBentrok, type EvaluationPeriod } from '../../lib/rekapAdapter';
import { hari, judulHanyaTanggal, periodeTahun, type Rentang } from '../../lib/cakupanLaporan';
import { buatPola, cekNama, namaOtomatis, periksaPeriode, tambahHari, type CalonPeriode, type Jeda, type Pola } from '../../lib/periodeAlat';
import { konfirmasiHapus } from '../ui/Konfirmasi';

const inputCls = 'w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tg = (d: string) => { const t = new Date(`${d}T12:00:00`); return `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`; };

interface Draf { id?: string; name: string; start_date: string; end_date: string; academic_year_id: number | null; namaManual: boolean }

const akhirBulan = (d: string) => {
  const t = new Date(d + 'T00:00:00Z');
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

const PeriodeEvaluasiPanel: React.FC = () => {
  const { evaluationPeriods, periodRecaps, selectedAcademicYear, simpanPeriode, simpanBanyakPeriode, ubahNamaPeriode, hapusPeriode, userProfile } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const { ganjil, genap, tahun } = useRentangSemester();
  const isAdmin = ['admin', 'superadmin', 'super_admin'].includes(String(userProfile?.role || '').toLowerCase());
  const [draf, setDraf] = useState<Draf | null>(null);
  const [pembuat, setPembuat] = useState<{ semester: 'Ganjil' | 'Genap'; pola: Pola; calon: CalonPeriode[] } | null>(null);
  const [rapikan, setRapikan] = useState<{ id: string; lama: string; baru: string; pakai: boolean }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();

  const semua = evaluationPeriods as unknown as EvaluationPeriod[];
  // Periode tahun ajaran yang dilihat (+ periode "perlu dicek" yang tanggalnya beririsan)
  const list: EvaluationPeriod[] = useMemo(() => {
    const th = periodeTahun(semua, selectedAcademicYear?.id, tahun);
    const cek = semua.filter((p) => p.needs_review && (String(p.academic_year_id) === String(selectedAcademicYear?.id) || p.academic_year_id === null));
    return [...th, ...cek].sort((a, b) => b.start_date.localeCompare(a.start_date));
  }, [semua, selectedAcademicYear?.id, tahun]);
  const jumlahRekap = useMemo(() => {
    const m = new Map<string, number>();
    periodRecaps.forEach((r) => m.set(r.period_id, (m.get(r.period_id) || 0) + 1));
    return m;
  }, [periodRecaps]);
  const perluCek = list.filter((p) => p.needs_review);
  const periksa = useMemo(() => periksaPeriode(list, [ganjil, genap]), [list, ganjil, genap]);
  const judulTanggal = list.filter((p) => !p.needs_review && judulHanyaTanggal(p.name));
  const semesterDari = (p: Pick<EvaluationPeriod, 'start_date'>) => (genap.mulai && p.start_date >= genap.mulai ? 'Genap' : ganjil.mulai && p.start_date >= ganjil.mulai ? 'Ganjil' : null);

  // ------------------------------------------------------------------ periode satuan
  const ubahTanggal = (d: Draf, k: 'start_date' | 'end_date', v: string): Draf => {
    const x = { ...d, [k]: v };
    return x.namaManual || !x.start_date || !x.end_date || x.end_date < x.start_date ? x : { ...x, name: namaOtomatis(x.start_date, x.end_date) };
  };
  const baru = () => {
    setPembuat(null); setRapikan(null);
    const terakhir = list.filter((p) => !p.needs_review).sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
    const mulai = terakhir ? tambahHari(terakhir.end_date, 1) : (ganjil.mulai || new Date().toISOString().slice(0, 8) + '01');
    const selesai = akhirBulan(mulai);
    setDraf({ name: namaOtomatis(mulai, selesai), start_date: mulai, end_date: selesai, academic_year_id: selectedAcademicYear?.id ?? null, namaManual: false });
  };
  const bentrok = draf && draf.start_date && draf.end_date ? periodeBentrok(semua, draf) : undefined;
  const galatNama = draf ? cekNama(draf.name, list, draf.id) : null;

  const simpan = async () => {
    if (!draf) return;
    if (galatNama) { NotificationStore.addNotification(galatNama, 'error'); return; }
    if (draf.end_date < draf.start_date) { NotificationStore.addNotification('Tanggal selesai tidak boleh sebelum tanggal mulai.', 'error'); return; }
    setBusy(true);
    try {
      await simpanPeriode(draf);
      NotificationStore.addNotification(`Periode "${draf.name.trim()}" disimpan.`, 'success');
      setDraf(null);
    } catch (e) { tampilkanError(e, 'Gagal menyimpan periode'); } finally { setBusy(false); }
  };

  // ------------------------------------------------------------------ pembuat periode semester
  const rentangSem = (s: 'Ganjil' | 'Genap'): Rentang => (s === 'Ganjil' ? ganjil : genap);
  const bukaPembuat = () => {
    setDraf(null); setRapikan(null);
    const s: 'Ganjil' | 'Genap' = selectedAcademicYear?.active_semester === 'Genap' ? 'Genap' : 'Ganjil';
    setPembuat({ semester: s, pola: 'bulanan', calon: buatPola(rentangSem(s), 'bulanan', semua) });
  };
  const ubahPembuat = (x: Partial<{ semester: 'Ganjil' | 'Genap'; pola: Pola }>) => {
    if (!pembuat) return;
    const semester = x.semester ?? pembuat.semester; const pola = x.pola ?? pembuat.pola;
    setPembuat({ semester, pola, calon: buatPola(rentangSem(semester), pola, semua) });
  };
  const dipakai = pembuat ? pembuat.calon.filter((c) => c.pakai && !c.bentrok) : [];
  const simpanPembuat = async () => {
    if (!pembuat || !dipakai.length) return;
    const g = dipakai.map((c) => cekNama(c.name, [...list, ...dipakai.filter((x) => x !== c).map((x, i) => ({ id: `calon${i}`, name: x.name }))])).find(Boolean);
    if (g) { NotificationStore.addNotification(g, 'error'); return; }
    setBusy(true);
    try {
      await simpanBanyakPeriode(dipakai.map((c) => ({ name: c.name, start_date: c.start_date, end_date: c.end_date, academic_year_id: selectedAcademicYear?.id ?? null })));
      NotificationStore.addNotification(`${dipakai.length} periode semester ${pembuat.semester} dibuat.`, 'success');
      setPembuat(null);
    } catch (e) { tampilkanError(e, 'Gagal membuat periode'); } finally { setBusy(false); }
  };

  // ------------------------------------------------------------------ rapikan nama
  const bukaRapikan = () => {
    setDraf(null); setPembuat(null);
    setRapikan(judulTanggal.map((p) => ({ id: p.id, lama: p.name, baru: namaOtomatis(p.start_date, p.end_date), pakai: true })));
  };
  const simpanRapikan = async () => {
    if (!rapikan) return;
    const rows = rapikan.filter((r) => r.pakai && r.baru.trim() && r.baru.trim() !== r.lama);
    const sisa = list.filter((p) => !rows.some((r) => r.id === p.id)).map((p) => ({ id: p.id, name: p.name }));
    const g = rows.map((r) => cekNama(r.baru, [...sisa, ...rows.filter((x) => x !== r).map((x) => ({ id: x.id, name: x.baru }))], r.id)).find(Boolean);
    if (g) { NotificationStore.addNotification(g, 'error'); return; }
    setBusy(true);
    try {
      await ubahNamaPeriode(rows.map((r) => ({ id: r.id, name: r.baru })));
      NotificationStore.addNotification(`${rows.length} nama periode dirapikan.`, 'success');
      setRapikan(null);
    } catch (e) { tampilkanError(e, 'Gagal merapikan nama'); } finally { setBusy(false); }
  };

  const hapus = async (p: EvaluationPeriod) => {
    const n = jumlahRekap.get(p.id) || 0;
    let alasan: string | null = null;
    if (n > 0) {
      alasan = await mintaAlasan({ title: `Hapus periode "${p.name}"`, description: `Periode ini berisi ${n} rekap santri yang ikut terhapus permanen.`, danger: true, confirmLabel: 'Hapus' });
      if (alasan === null) return;
    } else if (!(await konfirmasiHapus(`periode "${p.name}"`))) return;
    try {
      await hapusPeriode(p.id, alasan);
      NotificationStore.addNotification(`Periode "${p.name}" dihapus.`, 'success');
    } catch (e) { tampilkanError(e, 'Gagal menghapus periode'); }
  };

  // baris tabel: periode + jeda (libur) di antaranya, terbaru di atas, dengan judul semester
  type Baris = { jenis: 'periode'; p: EvaluationPeriod } | { jenis: 'jeda'; mulai: string; selesai: string; hari: number } | { jenis: 'judul'; teks: string };
  const baris: Baris[] = useMemo(() => {
    const out: Baris[] = []; let semLalu: string | null | undefined;
    const jedaSetelah = new Map<string, Jeda>(periksa.jeda.map((j: Jeda): [string, Jeda] => [tambahHari(j.selesai, 1), j]));
    for (const p of list) {
      const s = p.needs_review ? 'Perlu dicek' : semesterDari(p) ? `Semester ${semesterDari(p)}` : 'Di luar tanggal semester';
      if (s !== semLalu) { out.push({ jenis: 'judul', teks: s }); semLalu = s; }
      out.push({ jenis: 'periode', p });
      const j = jedaSetelah.get(p.start_date);
      if (j && !p.needs_review) out.push({ jenis: 'jeda', mulai: j.mulai, selesai: j.selesai, hari: j.hari });
    }
    return out;
  }, [list, periksa.jeda, ganjil.mulai, genap.mulai]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="space-y-3">
      {dialogAlasan}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="judul-bagian">Periode Evaluasi</h2>
          <p className="text-xs sm:text-sm text-slate-500">Rentang waktu rekap santri, biasanya satu bulan. Bulan libur tidak perlu dibuatkan periode.</p>
        </div>
        {isAdmin && !draf && !pembuat && (
          <button type="button" onClick={baru} className="btn btn-primary"><Plus size={15} /> Tambah periode</button>
        )}
      </div>

      {perluCek.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex gap-2">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{perluCek.length} periode hasil pemindahan data lama perlu dicek tanggalnya (tidak lengkap atau tumpang tindih). Form periode tersebut belum bisa dibuka sampai tanggalnya diperbaiki.</span>
        </div>
      )}
      {isAdmin && judulTanggal.length > 0 && !rapikan && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex flex-wrap items-center justify-between gap-2">
          <span className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{judulTanggal.length} nama periode masih berupa tanggal (mis. &quot;{judulTanggal[0].name}&quot;). Ganti otomatis jadi nama bulan?</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={bukaRapikan}><Wand2 size={14} /> Ganti nama otomatis</button>
        </div>
      )}

      {draf && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="field-label">Mulai
            <input type="date" className={`${inputCls} mt-1`} value={draf.start_date} onChange={(e) => setDraf(ubahTanggal(draf, 'start_date', e.target.value))} />
          </label>
          <label className="field-label">Selesai
            <input type="date" className={`${inputCls} mt-1`} value={draf.end_date} min={draf.start_date} onChange={(e) => setDraf(ubahTanggal(draf, 'end_date', e.target.value))} />
          </label>
          <label className="field-label sm:col-span-2">Nama periode {draf.namaManual ? '' : <span className="font-normal text-slate-500">(otomatis)</span>}
            <input className={`${inputCls} mt-1`} value={draf.name} onChange={(e) => setDraf({ ...draf, name: e.target.value, namaManual: true })} />
          </label>
          <p className="sm:col-span-4 text-xs text-slate-500">
            {draf.start_date && draf.end_date && draf.end_date >= draf.start_date ? `${hari(draf.start_date, draf.end_date)} hari` : ''}
            {draf.namaManual && <button type="button" className="ml-2 underline" onClick={() => setDraf({ ...draf, name: namaOtomatis(draf.start_date, draf.end_date), namaManual: false })}>pakai nama otomatis</button>}
          </p>
          {bentrok && <p className="sm:col-span-4 text-xs text-red-700">Tumpang tindih dengan &quot;{bentrok.name}&quot; ({tg(bentrok.start_date)} – {tg(bentrok.end_date)}).</p>}
          {!bentrok && galatNama && draf.name.trim() && <p className="sm:col-span-4 text-xs text-red-700">{galatNama}</p>}
          <div className="sm:col-span-4 flex flex-wrap items-center justify-end gap-2">
            {!draf.id && <button type="button" className="mr-auto text-sm text-blue-700 underline" onClick={bukaPembuat}>Buat sekaligus untuk satu semester</button>}
            <button type="button" onClick={() => setDraf(null)} className="btn btn-secondary btn-sm">Batal</button>
            <button type="button" disabled={busy || Boolean(bentrok) || Boolean(galatNama)} onClick={simpan} className="btn btn-primary btn-sm">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          </div>
        </div>
      )}

      {pembuat && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="kontrol-label w-auto">
              <span>Semester</span>
              <select className="kontrol-dalam" value={pembuat.semester} onChange={(e) => ubahPembuat({ semester: e.target.value as 'Ganjil' | 'Genap' })}>
                <option value="Ganjil">Ganjil{ganjil.mulai ? ` (${tg(ganjil.mulai)} – ${tg(ganjil.selesai!)})` : ''}</option>
                <option value="Genap">Genap{genap.mulai ? ` (${tg(genap.mulai)} – ${tg(genap.selesai!)})` : ''}</option>
              </select>
            </label>
          </div>
          {!rentangSem(pembuat.semester).mulai ? (
            <p className="text-sm text-amber-800">Tanggal semester {pembuat.semester} belum diatur di Data Master › Tahun Ajaran.</p>
          ) : (
            <>
              <p className="text-sm text-slate-700">Satu periode per bulan. Hapus centang bulan libur.</p>
              <div className="wadah-tabel overflow-x-auto">
                <table className="tabel tabel-kartu">
                  <thead><tr><th className="w-10" /><th className="text-left">Bulan</th><th className="text-left">Tanggal</th></tr></thead>
                  <tbody>
                    {pembuat.calon.map((c, i) => (
                      <tr key={c.start_date} className={c.bentrok ? 'text-slate-400' : ''}>
                        <td><input type="checkbox" className="h-4 w-4" disabled={!!c.bentrok} checked={c.pakai && !c.bentrok} aria-label={`Pakai ${c.name}`}
                          onChange={(e) => setPembuat({ ...pembuat, calon: pembuat.calon.map((x, j) => (j === i ? { ...x, pakai: e.target.checked } : x)) })} /></td>
                        <td className="font-medium">{c.name}{c.bentrok && <span className="ml-2 text-xs font-normal">sudah ada</span>}</td>
                        <td data-label="Tanggal" className="whitespace-nowrap text-slate-600">{tg(c.start_date)} – {tg(c.end_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => setPembuat(null)} className="btn btn-secondary btn-sm">Batal</button>
            <button type="button" disabled={busy || !dipakai.length} onClick={simpanPembuat} className="btn btn-primary btn-sm">{busy ? 'Menyimpan…' : `Buat ${dipakai.length} periode`}</button>
          </div>
        </div>
      )}

      {rapikan && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <p className="text-sm text-slate-700">Nama berikut akan diganti. Tanggal dan rekap tidak berubah.</p>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {rapikan.map((r) => <li key={r.id}><span className="text-slate-500">{r.lama}</span> → <span className="font-medium text-slate-900">{r.baru}</span></li>)}
          </ul>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRapikan(null)} className="btn btn-secondary btn-sm">Batal</button>
            <button type="button" disabled={busy || !rapikan.some((r) => r.pakai)} onClick={simpanRapikan} className="btn btn-primary btn-sm">{busy ? 'Menyimpan…' : `Ganti ${rapikan.length} nama`}</button>
          </div>
        </div>
      )}

      <div className="wadah-tabel overflow-x-auto">
        <table className="tabel tabel-kartu">
          <thead>
            <tr>
              <th className="text-left">Periode</th>
              <th className="text-left">Tanggal</th>
              <th className="text-right">Rekap santri</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Belum ada periode pada tahun ajaran ini. Klik &quot;Tambah periode&quot;.</td></tr>}
            {baris.map((b) => {
              if (b.jenis === 'judul') return <tr key={`j-${b.teks}`}><td colSpan={4} className="bg-slate-50 text-xs font-semibold text-slate-600">{b.teks}</td></tr>;
              if (b.jenis === 'jeda') return (
                <tr key={`g-${b.mulai}`}>
                  <td colSpan={4} className="text-xs italic text-slate-400">Tanpa periode (libur): {tg(b.mulai)} – {tg(b.selesai)}</td>
                </tr>
              );
              const p = b.p; const cat = periksa.catatan.get(p.id) || [];
              return (
                <tr key={p.id} className={p.needs_review ? 'bg-amber-50/50' : ''}>
                  <td className="font-semibold text-slate-800">
                    {p.name}
                    {p.needs_review && <span className="ml-2 text-xs font-semibold text-amber-700">perlu dicek</span>}
                    {p.legacy_key && <div className="text-xs font-normal text-slate-400">dari aplikasi lama ({p.legacy_key})</div>}
                    {cat.some((c) => c.jenis === 'judul_kembar') && <div className="text-xs font-normal text-amber-700">Nama sama dengan periode lain</div>}
                  </td>
                  <td data-label="Tanggal" className="text-slate-600 whitespace-nowrap">{tg(p.start_date)} – {tg(p.end_date)}</td>
                  <td data-label="Rekap santri" className="text-right tabular-nums">{jumlahRekap.get(p.id) ?? '-'}</td>
                  <td className="text-right whitespace-nowrap">
                    {isAdmin && (
                      <>
                        <button type="button" title="Ubah" className="text-slate-500 hover:text-blue-600 mr-3"
                          onClick={() => { setPembuat(null); setRapikan(null); setDraf({ id: p.id, name: judulHanyaTanggal(p.name) ? namaOtomatis(p.start_date, p.end_date) : p.name, start_date: p.start_date, end_date: p.end_date, academic_year_id: p.academic_year_id, namaManual: !judulHanyaTanggal(p.name) }); }}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" title="Hapus" className="text-slate-500 hover:text-red-600" onClick={() => hapus(p)}><Trash2 size={14} /></button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default PeriodeEvaluasiPanel;

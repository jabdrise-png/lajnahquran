/**
 * Fase 5 · Ujian Semester & Remedial (spesifikasi 8).
 *  - Input khoto kabir & shoghir PER JUZ; nilai juz & nilai akhir dihitung otomatis dari rubrik
 *    lembaga (nilai awal − khoto, tidak di bawah nilai minimum) — server menghitung ulang.
 *  - Remedial = percobaan baru; nilai lama tetap tercatat. Raport memakai nilai tertinggi.
 *  - Koreksi salah input = Admin + alasan. Catatan raport per santri.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, History, Pencil, RotateCcw, Save, Search, Upload } from 'lucide-react';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { normalizeRole } from '../../lib/permissions';
import { PageHeader, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import Modal from '../../components/Modal';
import { useMintaAlasan } from '../../components/ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { supabase } from '../../lib/supabaseClient';
import { tampilkanError, pesanErrorRamah } from '../../lib/pesanError';
import { exportToExcel, parseSpreadsheet } from '../../lib/utils';
import {
  halaqahPenguji, nilaiJuzInput, nilaiSemester, percobaanTerakhir, parseDaftarJuz, percobaanRaport, predikatNilai, riwayatPercobaan,
  ringkasDaftarJuz, tampilNilai, percobaanSemesterIni, type JuzKhoto,
} from '../../lib/ujian';
import { useFilterAkademik } from '../../components/FilterAkademik';
import { BilahHalaman, TombolUrut, useTabelData } from '../../components/ui/TabelData';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import { teksSel } from '../../lib/excel';
import { type BarisImpor, type HasilSimpanBaris } from '../../lib/pratinjauImpor';
import PilihJenisUjian from '../../components/musammi/PilihJenisUjian';

type Mode = 'baru' | 'remedial' | 'koreksi';
type Tab = 'nilai' | 'remedial' | 'catatan';
const inputCls = 'w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 sm:py-1.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:bg-slate-50';

const UjianSemesterPage: React.FC = () => {
  const {
    halaqah, musammi, userProfile, loading, selectedAcademicYear, examAttempts, rubrikAktif, pengujiUjian, catatanRaport,
    simpanUjian, simpanCatatanRaport, segarkanUjian,
  } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const isMusammi = role === 'musammi';
  const khususLayarLebar = isMusammi ? 'hidden sm:inline-flex' : '';
  const semester: string = selectedAcademicYear?.active_semester || 'Ganjil';
  const [tab, setTab] = useState<Tab>('nilai');
  const [filterHalaqah, setFilterHalaqah] = useState('all');
  const fa = useFilterAkademik('keduanya');
  const [cari, setCari] = useState('');

  const myMusammiIds = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id).map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );
  const boleh = useMemo(() => halaqahPenguji(halaqah, {
    isAdmin, userId: userProfile?.id, myMusammiIds, penguji: pengujiUjian, semester, jenis: 'semester',
  }), [halaqah, isAdmin, userProfile?.id, myMusammiIds, pengujiUjian, semester]);
  const halaqahDiuji = useMemo(() => halaqah.filter((h) => boleh.has(Number(h.id)) && !h.is_archived && fa.cocokHalaqah(h)), [halaqah, boleh, fa]);
  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const out: { s: any; h: any }[] = [];
    halaqah.filter((h) => boleh.has(Number(h.id)) && !h.is_archived && fa.cocokHalaqah(h) && (filterHalaqah === 'all' || String(h.id) === filterHalaqah))
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama))
      .forEach((h) => [...(h.santri || [])].sort((a, b) => a.nama.localeCompare(b.nama))
        .forEach((s) => { if (fa.cocokSantri(s) && (!q || s.nama.toLowerCase().includes(q))) out.push({ s, h }); }));
    return out;
  }, [halaqah, boleh, filterHalaqah, cari, fa.filter]);

  // Indeks percobaan semester & catatan raport per santri (O(1) saat render baris).
  // Hanya semester aktif: nilai semester lain di tahun ajaran yang sama tidak ikut tampil.
  const petaPercobaanSemester = useMemo(() => {
    const m = new Map<number, typeof examAttempts>();
    for (const a of examAttempts) {
      if (a.exam_type !== 'semester' || !percobaanSemesterIni(a, semester)) continue;
      const sid = Number(a.santri_id);
      const list = m.get(sid);
      if (list) list.push(a);
      else m.set(sid, [a]);
    }
    return m;
  }, [examAttempts, semester]);
  const petaCatatanSantri = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of catatanRaport) {
      if (c.semester === semester) m.set(Number(c.santri_id), c.catatan || '');
    }
    return m;
  }, [catatanRaport, semester]);

  // Paket 25: materi yang disimpan sebelum nilai (semester_exam_materi), per tahun ajaran & semester aktif
  const tahunId = selectedAcademicYear?.id ?? null;
  const [materiTersimpan, setMateriTersimpan] = useState<Map<number, string>>(new Map());
  const [muatMateriKe, setMuatMateriKe] = useState(0);
  useEffect(() => {
    setMateriTersimpan(new Map());
    if (!tahunId) return;
    let batal = false;
    (supabase as any).from('semester_exam_materi').select('santri_id, materi_juz').eq('academic_year_id', tahunId).eq('semester', semester).limit(5000)
      .then(({ data, error }: { data: { santri_id: number; materi_juz: string }[] | null; error: unknown }) => {
        if (batal) return;
        if (error) { tampilkanError(error, 'Gagal memuat materi ujian'); return; }
        setMateriTersimpan(new Map((data || []).map((r) => [Number(r.santri_id), r.materi_juz])));
      });
    return () => { batal = true; };
  }, [tahunId, semester, muatMateriKe]);

  // Nilai yang masuk raport = percobaan dengan nilai tertinggi (sama dengan server)
  const nilaiRaport = (sid: number) => percobaanRaport(petaPercobaanSemester.get(sid) || [], sid, 'semester', null);
  const jumlahSah = (sid: number) => (petaPercobaanSemester.get(sid) || []).filter((a) => a.status === 'valid').length;
  const catatanDari = (sid: number) => petaCatatanSantri.get(sid) || '';
  const tampil = tab === 'remedial' ? baris.filter(({ s }) => { const t = nilaiRaport(s.id); return t && t.passed === false; }) : baris;
  // Paket 23: urut A–Z bawaan, sortir per kolom, 50 baris per halaman
  const tabel = useTabelData(tampil, {
    kolom: {
      nama: ({ s }) => s.nama, halaqah: ({ h }) => h.nama, kelas: ({ s }) => s.kelas,
      materi: ({ s }) => nilaiRaport(s.id)?.materi_juz ?? materiTersimpan.get(Number(s.id)), nilai: ({ s }) => nilaiRaport(s.id)?.final_score ?? null,
      predikat: ({ s }) => nilaiRaport(s.id)?.predikat,
    },
    cadangan: ['nama', 'halaqah'],
    reset: [tab, cari, filterHalaqah, fa.filter.marhalah, fa.filter.kelas, fa.filter.jenis],
  });
  // Catatan raport per santri: satu santri cukup sekali walau ada di dua halaqah
  const barisCatatan = useMemo(() => {
    const lihat = new Set<number>();
    return [...baris].sort((a, b) => a.s.nama.localeCompare(b.s.nama, 'id')).filter(({ s }) => (lihat.has(Number(s.id)) ? false : (lihat.add(Number(s.id)), true)));
  }, [baris]);

  // ---------- Modal input nilai ----------
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();
  type IsianJuz = { kabir: string; shoghir: string; custom: string };
  const [form, setForm] = useState<{ s: any; mode: Mode; materi: string; juz: Record<number, IsianJuz>; catatan: string } | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const buka = (s: any, mode: Mode) => {
    // Koreksi mengganti percobaan TERAKHIR (sama dengan server); remedial memakai materi nilai raport
    const t = mode === 'koreksi' ? percobaanTerakhir(petaPercobaanSemester.get(s.id) || [], s.id, 'semester', null) : nilaiRaport(s.id);
    const juz: Record<number, IsianJuz> = {};
    const sumber = mode === 'koreksi' || mode === 'remedial' ? t?.juz_scores || [] : [];
    sumber.forEach((j) => {
      juz[j.juz] = mode === 'koreksi'
        ? { kabir: String(j.kabir), shoghir: String(j.shoghir), custom: j.custom && j.nilai !== undefined ? String(j.nilai) : '' }
        : { kabir: '', shoghir: '', custom: '' };
    });
    setForm({ s, mode, materi: t?.materi_juz || ringkasDaftarJuz(sumber.map((j) => j.juz)) || (mode === 'baru' ? materiTersimpan.get(Number(s.id)) || '' : ''), juz, catatan: catatanDari(s.id) });
  };
  const daftarJuz = form ? parseDaftarJuz(form.materi) : [];
  const juzIsi: JuzKhoto[] = form ? daftarJuz.map((j) => ({ juz: j, kabir: Number(form.juz[j]?.kabir || 0), shoghir: Number(form.juz[j]?.shoghir || 0),
    nilai_custom: (form.juz[j]?.custom ?? '').trim() === '' ? null : Number(form.juz[j].custom.replace(',', '.')) })) : [];
  // Juz dianggap lengkap bila kabir & shoghir terisi (0 boleh) atau nilai custom diisi
  const juzLengkap = (j: number) => Boolean(form) && ((form!.juz[j]?.custom ?? '').trim() !== '' || ((form!.juz[j]?.kabir ?? '').trim() !== '' && (form!.juz[j]?.shoghir ?? '').trim() !== ''));
  const preview = daftarJuz.length > 0 && daftarJuz.every(juzLengkap) ? nilaiSemester(rubrikAktif, juzIsi) : null;

  const simpan = async () => {
    if (!form) return;
    if (daftarJuz.length === 0) { NotificationStore.addNotification('Isi materi juz dulu (mis. 1-5 atau 30).', 'error'); return; }
    if (juzIsi.some((j) => !Number.isInteger(j.kabir) || !Number.isInteger(j.shoghir) || j.kabir < 0 || j.shoghir < 0)) {
      NotificationStore.addNotification('Jumlah khoto harus bilangan bulat ≥ 0.', 'error'); return;
    }
    // Paket 25: khoto kosong BUKAN 0 (dulu kosong = 0 kesalahan → nilai penuh tanpa disadari)
    const belumIsi = daftarJuz.filter((j) => (form.juz[j]?.custom ?? '').trim() === '' && ((form.juz[j]?.kabir ?? '').trim() === '' || (form.juz[j]?.shoghir ?? '').trim() === ''));
    if (belumIsi.length) {
      NotificationStore.addNotification(`Isi khoto kabir & shoghir juz ${belumIsi.join(', ')} dulu (tulis 0 bila tidak ada kesalahan). Untuk menyimpan materi saja, pakai "Simpan materi saja".`, 'error'); return;
    }
    if (juzIsi.some((j) => j.nilai_custom !== null && j.nilai_custom !== undefined && !(Number.isFinite(j.nilai_custom) && j.nilai_custom >= 0 && j.nilai_custom <= 100))) {
      NotificationStore.addNotification('Nilai custom harus 0–100.', 'error'); return;
    }
    let alasan: string | null = null;
    if (form.mode === 'koreksi') {
      alasan = await mintaAlasan({ title: 'Alasan koreksi nilai semester', description: 'Nilai lama dibatalkan (tetap tercatat) dan diganti.' });
      if (alasan === null) return;
    }
    setMenyimpan(true);
    try {
      const r: any = await simpanUjian({ santriId: form.s.id, jenis: 'semester', juz: juzIsi, materiJuz: ringkasDaftarJuz(daftarJuz), mode: form.mode, alasan }, { refresh: false });
      if (form.catatan !== catatanDari(form.s.id)) await simpanCatatanRaport(form.s.id, form.catatan, { refresh: false });
      await segarkanUjian();
      NotificationStore.addNotification(`${form.s.nama}: ${tampilNilai(r?.final_score)} (${r?.predikat})${form.mode === 'remedial' ? ' — remedial tersimpan, nilai lama tetap di riwayat' : ''}.`, 'success');
      setForm(null);
    } catch (e) { tampilkanError(e, 'Gagal menyimpan nilai semester'); } finally { setMenyimpan(false); }
  };

  // Paket 25: simpan materi tanpa nilai (hanya untuk santri yang belum bernilai)
  const simpanMateriSaja = async () => {
    if (!form || !tahunId) return;
    setMenyimpan(true);
    try {
      const materi = form.materi.trim();
      const { error } = await (supabase as any).rpc('rpc_simpan_materi_semester', {
        p_academic_year_id: tahunId, p_semester: semester, p_items: [{ santri_id: Number(form.s.id), materi }],
      });
      if (error) throw error;
      if (form.catatan !== catatanDari(form.s.id)) await simpanCatatanRaport(form.s.id, form.catatan, { refresh: true });
      setMateriTersimpan((m) => { const b = new Map(m); if (materi) b.set(Number(form.s.id), materi); else b.delete(Number(form.s.id)); return b; });
      setMuatMateriKe((k) => k + 1);
      NotificationStore.addNotification(materi ? `${form.s.nama}: materi juz ${materi} tersimpan, nilai menyusul.` : `${form.s.nama}: materi dihapus.`, 'success');
      setForm(null);
    } catch (e) { tampilkanError(e, 'Gagal menyimpan materi'); } finally { setMenyimpan(false); }
  };

  // ---------- Catatan raport massal ----------
  const [catatanDraf, setCatatanDraf] = useState<Record<number, string>>({});
  const simpanCatatanMassal = async () => {
    const isi = Object.entries(catatanDraf);
    let ok = 0; const gagal: string[] = [];
    const ukuranBatch = 10;
    for (let i = 0; i < isi.length; i += ukuranBatch) {
      const potong = isi.slice(i, i + ukuranBatch);
      await Promise.all(potong.map(async ([sid, c]) => {
        try { await simpanCatatanRaport(Number(sid), c, { refresh: false }); ok++; }
        catch (e) { gagal.push(pesanErrorRamah(e)); }
      }));
    }
    await segarkanUjian();
    setCatatanDraf({});
    if (ok) NotificationStore.addNotification(`${ok} catatan raport tersimpan.`, 'success');
    if (gagal.length) NotificationStore.addNotification(`${gagal.length} gagal: ${gagal[0]}`, 'error');
  };

  // ---------- Riwayat ----------
  const [riwayatSid, setRiwayatSid] = useState<number | null>(null);
  const riwayat = riwayatSid ? riwayatPercobaan(petaPercobaanSemester.get(riwayatSid) || [], riwayatSid, 'semester', null) : [];

  // ---------- Ekspor / impor ----------
  const ekspor = () => exportToExcel(baris.flatMap(({ s, h }) => {
    const t = nilaiRaport(s.id);
    const dasar = { ID: s.id, NIS: s.kode || '', Nama: s.nama, Kelas: s.kelas, Halaqah: h.nama };
    if (!t || !t.juz_scores.length) return [{ ...dasar, Juz: '', Kabir: '', Shoghir: '', 'Nilai Custom': '', 'Nilai Juz': '', 'Nilai Akhir': '', Predikat: '' }];
    return t.juz_scores.map((j) => ({ ...dasar, Juz: j.juz, Kabir: j.kabir, Shoghir: j.shoghir, 'Nilai Custom': j.custom ? j.nilai ?? '' : '', 'Nilai Juz': j.nilai ?? '', 'Nilai Akhir': t.final_score ?? '', Predikat: t.predikat || '' }));
  }), `Ujian_Semester_${semester}_${selectedAcademicYear?.name || ''}`.replace(/[\s/]+/g, '_'));
  const fileRef = useRef<HTMLInputElement>(null);
  // Paket 10 · pratinjau per baris (satu baris = satu juz); disimpan per santri setelah dipilih.
  type DataJuz = { sid: number; juz: JuzKhoto };
  const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<DataJuz>[] | null>(null);
  const impor = async (file: File) => {
    try {
      const data: any[] = await parseSpreadsheet(file);
      const ambil = (row: any, k: string) => teksSel(row[Object.keys(row).find((x) => x.toLowerCase().trim() === k) || '']);
      const hasil: BarisImpor<DataJuz>[] = data.map((row, i) => {
        const idTeks = ambil(row, 'id'); const nis = ambil(row, 'nis');
        const juzT = ambil(row, 'juz'); const kabirT = ambil(row, 'kabir'); const shoghirT = ambil(row, 'shoghir'); const custT = ambil(row, 'nilai custom').replace(',', '.');
        const cocok = baris.find(({ s }) => (idTeks && String(s.id) === idTeks) || (nis && s.kode && String(s.kode) === nis));
        const tampil = { NIS: nis || idTeks, Nama: cocok?.s.nama || ambil(row, 'nama'), Juz: juzT, Kabir: kabirT, Shoghir: shoghirT, 'Nilai Custom': custT };
        const pesan: string[] = [];
        if (!cocok) pesan.push('Santri tidak ada di daftar ujian semester ini');
        const juz = Number(juzT);
        if (!(Number.isInteger(juz) && juz >= 1 && juz <= 30)) pesan.push(`Juz "${juzT}" harus 1–30`);
        const kabir = kabirT ? Number(kabirT) : 0; const shoghir = shoghirT ? Number(shoghirT) : 0;
        if (!(Number.isFinite(kabir) && kabir >= 0)) pesan.push(`Kabir "${kabirT}" harus angka ≥ 0`);
        if (!(Number.isFinite(shoghir) && shoghir >= 0)) pesan.push(`Shoghir "${shoghirT}" harus angka ≥ 0`);
        const cust = custT === '' ? null : Number(custT);
        if (cust !== null && !(Number.isFinite(cust) && cust >= 0 && cust <= 100)) pesan.push(`Nilai custom "${custT}" harus 0–100`);
        if (pesan.length || !cocok) return { no: i + 2, status: 'galat', tampil, pesan };
        const ada = nilaiRaport(cocok.s.id);
        return { no: i + 2, status: ada ? 'perbarui' : 'baru', tampil, pesan: ada ? ['Sudah bernilai: disimpan sebagai remedial'] : [],
          data: { sid: cocok.s.id, juz: { juz, kabir, shoghir, nilai_custom: cust } as JuzKhoto } };
      });
      // Juz yang sama untuk santri yang sama di dua baris = galat.
      const lihat = new Map<string, number>();
      setPratinjauImpor(hasil.map((b) => {
        if (!b.data) return b;
        const k = `${b.data.sid}|${b.data.juz.juz}`;
        if (lihat.has(k)) return { ...b, status: 'galat', data: undefined, pesan: [`Juz ${b.data.juz.juz} santri ini sudah ada di baris ${lihat.get(k)}`] };
        lihat.set(k, b.no);
        return b;
      }));
    } catch (e) { tampilkanError(e, 'Gagal membaca file'); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };
  const simpanImpor = async (dipilih: BarisImpor[], lapor: (n: number) => void): Promise<HasilSimpanBaris[]> => {
    const per = new Map<number, BarisImpor<DataJuz>[]>();
    (dipilih as BarisImpor<DataJuz>[]).forEach((b) => per.set(b.data!.sid, [...(per.get(b.data!.sid) || []), b]));
    const kelompok = [...per.entries()];
    const hasil: HasilSimpanBaris[] = [];
    for (let i = 0; i < kelompok.length; i += 5) {
      const potong = await Promise.all(kelompok.slice(i, i + 5).map(async ([sid, daftar]) => {
        try {
          await simpanUjian({ santriId: sid, jenis: 'semester', juz: daftar.map((b) => b.data!.juz), mode: nilaiRaport(sid) ? 'remedial' : 'baru' }, { refresh: false });
          return daftar.map((b) => ({ no: b.no, ok: true }));
        } catch (e) {
          const pesan = pesanErrorRamah(e);
          return daftar.map((b) => ({ no: b.no, ok: false, pesan }));
        }
      }));
      hasil.push(...potong.flat());
      lapor(hasil.length);
    }
    await segarkanUjian();
    return hasil;
  };

  if (loading) return <LoadingState label="Memuat ujian semester…" />;

  const tabBtn = (t: Tab, teks: string) => (
    <button type="button" onClick={() => setTab(t)} className={`tab ${tab === t ? 'tab-aktif' : ''}`}>{teks}</button>
  );

  return (
    <div className="space-y-5 pb-12">
      {dialogAlasan}
      {isMusammi && <PilihJenisUjian aktif="semester" />}
      <PageHeader
        title="Ujian Semester"
        description={isMusammi ? `Isi khoto kabir & shoghir per juz; nilai dihitung otomatis · KKM ${rubrikAktif.passing_score}` : `Khoto per juz → nilai otomatis (nilai awal ${rubrikAktif.initial_score} − kabir×${rubrikAktif.deduction_major} − shoghir×${rubrikAktif.deduction_minor}, minimum ${rubrikAktif.min_score}) · KKM ${rubrikAktif.passing_score} · Semester ${semester}`}
        actions={
          <div className="flex gap-2">
            <button type="button" onClick={ekspor} className={`btn btn-secondary ${khususLayarLebar}`}><Download size={15} /> Ekspor</button>
            <button type="button" onClick={() => fileRef.current?.click()} className={`btn btn-secondary ${khususLayarLebar}`}><Upload size={15} /> Impor</button>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && impor(e.target.files[0])} />
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor nilai ujian semester" kolom={['NIS', 'Nama', 'Juz', 'Kabir', 'Shoghir', 'Nilai Custom']}
              baris={pratinjauImpor || []} labelAksi="Simpan" satuan="baris" onImpor={simpanImpor} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_ujian_semester"
              keterangan="Gunakan file hasil Ekspor sebagai template (satu baris per juz: ID/NIS, Juz, Kabir, Shoghir, Nilai Custom opsional)." />
          </div>
        }
      />
      {(!isMusammi || halaqahDiuji.length > 1) && <div className="panel-filter"><div className="grid-filter">
        {!isMusammi && fa.kontrol}
        <label className="kontrol-label"><span>Halaqah</span><select className="kontrol-dalam" value={filterHalaqah} onChange={(e) => setFilterHalaqah(e.target.value)}>
            <option value="all">Semua yang saya uji</option>
            {halaqahDiuji.map((h) => <option key={h.id} value={String(h.id)}>{h.nama}</option>)}
          </select></label>
      </div></div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="tabs">
          {tabBtn('nilai', 'Nilai')}
          {tabBtn('remedial', `Perlu remedial (${baris.filter(({ s }) => nilaiRaport(s.id)?.passed === false).length})`)}
          {tabBtn('catatan', 'Catatan raport')}
        </div>
        <input className="kontrol kontrol-cari w-full sm:w-72" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama santri…" />
      </div>

      {tampil.length === 0 && <EmptyState title={tab === 'remedial' ? 'Tidak ada santri di bawah KKM' : 'Tidak ada santri'} description={tab === 'remedial' ? 'Semua nilai semester sudah memenuhi KKM.' : 'Anda belum menjadi penguji halaqah mana pun pada semester ini.'} />}

      {tab !== 'catatan' && tampil.length > 0 && (
        <div className="wadah-tabel overflow-x-auto">
          <table className="tabel tabel-kartu">
            <thead>
              <tr>
                <th className="text-left"><TombolUrut t={tabel} kunci="nama">Santri</TombolUrut> <span className="font-normal text-slate-400">·</span> <TombolUrut t={tabel} kunci="halaqah">Halaqah</TombolUrut> <span className="font-normal text-slate-400">·</span> <TombolUrut t={tabel} kunci="kelas">Kelas</TombolUrut></th>
                <th className="text-left"><TombolUrut t={tabel} kunci="materi">Materi (juz)</TombolUrut></th>
                <th className="text-right"><TombolUrut t={tabel} kunci="nilai">Nilai</TombolUrut></th>
                <th className="text-left"><TombolUrut t={tabel} kunci="predikat">Predikat</TombolUrut></th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {tabel.isi.map(({ s, h }) => {
                const t = nilaiRaport(s.id);
                return (
                  <tr key={`${h.id}-${s.id}`}>
                    <td><div className="font-semibold text-slate-800">{s.nama}</div>
                      <div className="text-xs text-slate-400">{h.nama} · {s.kelas || '-'}{t ? ` · percobaan ${t.attempt_no}${t.is_remedial ? ' (remedial)' : ''}${jumlahSah(s.id) > 1 ? ` · tertinggi dari ${jumlahSah(s.id)} percobaan` : ''}` : ''}{t?.source === 'migrasi' ? ' · data lama' : ''}</div></td>
                    <td data-label="Materi (juz)" className="text-slate-600">{t?.materi_juz || materiTersimpan.get(Number(s.id)) || '-'}{!t && materiTersimpan.has(Number(s.id)) && <span className="ml-1.5 text-xs text-amber-700">belum dinilai</span>}</td>
                    <td data-label="Nilai" className="text-right font-semibold tabular-nums">{tampilNilai(t?.final_score)}</td>
                    <td data-label="Predikat">{t ? <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${t.passed === false ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{t.predikat}{t.passed === false ? ' · perlu remedial' : ''}</span> : <span className="text-slate-300">-</span>}</td>
                    <td data-label="Aksi" className="text-right whitespace-nowrap">
                      {!t && <button type="button" className="text-xs font-semibold text-blue-700" onClick={() => buka(s, 'baru')}>Input nilai</button>}
                      {t && <button type="button" className="text-xs font-semibold text-blue-700 mr-3 inline-flex items-center gap-1" onClick={() => buka(s, 'remedial')}><RotateCcw size={12} /> Remedial</button>}
                      {t && isAdmin && <button type="button" className="text-xs font-semibold text-amber-700 mr-3 inline-flex items-center gap-1" onClick={() => buka(s, 'koreksi')}><Pencil size={12} /> Koreksi</button>}
                      {t && <button type="button" title="Riwayat" className="text-slate-400 hover:text-slate-700" onClick={() => setRiwayatSid(s.id)}><History size={14} /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <BilahHalaman t={tabel} />
        </div>
      )}

      {tab === 'catatan' && baris.length > 0 && (
        <div className="space-y-2">
          {barisCatatan.map(({ s, h }) => (
            <label key={`${h.id}-${s.id}`} className="card block p-3 text-xs font-semibold text-slate-600">
              {s.nama} <span className="font-normal text-slate-400">· {h.nama}</span>
              <textarea rows={2} className={`${inputCls} mt-1`} value={catatanDraf[s.id] ?? catatanDari(s.id)} placeholder="Catatan untuk raport…"
                onChange={(e) => setCatatanDraf((d) => ({ ...d, [s.id]: e.target.value }))} />
            </label>
          ))}
          <div className="flex justify-end">
            <button type="button" disabled={Object.keys(catatanDraf).length === 0} onClick={simpanCatatanMassal} className="btn btn-primary"><Save size={15} /> Simpan catatan</button>
          </div>
        </div>
      )}

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form ? `${form.mode === 'remedial' ? 'Remedial' : form.mode === 'koreksi' ? 'Koreksi nilai' : 'Nilai ujian semester'} · ${form.s.nama}` : ''} maxWidth="lg">
        {form && (
          <div className="space-y-3 text-sm">
            <label className="field-label">Materi juz (mis. 1-5, 30)
              <input className={`${inputCls} mt-1`} value={form.materi} onChange={(e) => setForm({ ...form, materi: e.target.value })} />
            </label>
            {daftarJuz.length > 0 && (
              <div className="wadah-tabel">
                <table className="tabel tabel-kartu">
                  <thead><tr><th className="text-left">Juz</th><th className="text-left">Kabir</th><th className="text-left">Shoghir</th><th className="text-left" title="Kosongkan untuk memakai hitungan rubrik">Nilai custom</th><th className="text-right">Nilai</th></tr></thead>
                  <tbody>
                    {daftarJuz.map((j) => (
                      <tr key={j}>
                        <td className="font-semibold">Juz {j}</td>
                        {(['kabir', 'shoghir'] as const).map((k) => (
                          <td key={k} data-label={k === 'kabir' ? 'Kabir' : 'Shoghir'}><input type="number" min={0} step={1} inputMode="numeric" className={`${inputCls.replace('w-full', 'w-20')}`}
                            value={form.juz[j]?.[k] ?? ''} placeholder="isi"
                            onChange={(e) => setForm({ ...form, juz: { ...form.juz, [j]: { kabir: form.juz[j]?.kabir ?? '', shoghir: form.juz[j]?.shoghir ?? '', custom: form.juz[j]?.custom ?? '', [k]: e.target.value } } })} /></td>
                        ))}
                        <td data-label="Nilai custom"><input type="number" min={0} max={100} step="any" inputMode="decimal" className={`${inputCls.replace('w-full', 'w-24')}`}
                          value={form.juz[j]?.custom ?? ''} placeholder="otomatis"
                          onChange={(e) => setForm({ ...form, juz: { ...form.juz, [j]: { kabir: form.juz[j]?.kabir ?? '', shoghir: form.juz[j]?.shoghir ?? '', custom: e.target.value } } })} /></td>
                        <td data-label="Nilai" className="text-right tabular-nums">{juzLengkap(j) ? tampilNilai(nilaiJuzInput(rubrikAktif, juzIsi.find((x) => x.juz === j) || { juz: j, kabir: 0, shoghir: 0 })) : '-'}{(form.juz[j]?.custom ?? '').trim() !== '' && <span className="ml-1 text-xs text-amber-700">custom</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-600">Nilai akhir (rata-rata juz)</span>
              <b>{tampilNilai(preview)} {preview !== null ? `· ${predikatNilai(rubrikAktif, preview)}` : ''}</b>
            </div>
            <label className="field-label">Catatan raport
              <textarea rows={2} className={`${inputCls} mt-1`} value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn btn-secondary">Batal</button>
              {form.mode === 'baru' && !nilaiRaport(form.s.id) && (
                <button type="button" disabled={menyimpan} onClick={simpanMateriSaja} className="btn btn-secondary" title="Simpan materi juz sekarang, nilai diisi nanti">Simpan materi saja</button>
              )}
              <button type="button" disabled={menyimpan} onClick={simpan} className="btn btn-primary">{menyimpan ? 'Menyimpan…' : 'Simpan nilai'}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={riwayatSid !== null} onClose={() => setRiwayatSid(null)} title="Riwayat nilai semester" maxWidth="md">
        <div className="space-y-2 text-sm">
          {riwayat.map((a) => (
            <div key={a.id} className={`rounded-lg border p-2.5 ${a.status === 'voided' ? 'bg-slate-50 text-slate-400' : 'border-slate-200'}`}>
              <div className="flex justify-between"><b className={a.status === 'voided' ? 'line-through' : ''}>Percobaan {a.attempt_no}{a.is_remedial ? ' · remedial' : ''}</b><span>{tampilNilai(a.final_score)} · {a.predikat}</span></div>
              <div className="text-xs">{a.created_at ? new Date(a.created_at).toLocaleString('id-ID') : ''} · juz {a.materi_juz || '-'}{a.source === 'migrasi' ? ' · data lama' : ''}</div>
              {a.juz_scores.length > 0 && <div className="text-xs text-slate-500">{a.juz_scores.map((j) => `J${j.juz}: ${j.kabir}/${j.shoghir} → ${tampilNilai(j.nilai)}${j.custom ? " (custom)" : ""}`).join(' · ')}</div>}
              {a.status === 'voided' && <div className="text-xs">Dibatalkan: {a.void_reason}</div>}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};

export default UjianSemesterPage;

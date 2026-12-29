/**
 * Fase 5 · Ujian Bulanan (spesifikasi 8).
 *  - Input: nilai akhir 0–100 + materi juz, per "Ujian Bulanan ke-n" pada semester aktif.
 *  - Penguji: Admin, musammi' halaqah santri, atau musammi' penguji yang ditugaskan.
 *  - Remedial = percobaan baru (nilai lama tetap tercatat). Koreksi salah input = Admin + alasan.
 *  - Predikat & lulus (KKM) dari rubrik penilaian lembaga; server menghitung ulang.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, History, Pencil, Plus, RotateCcw, Save, Search, Send, Settings2, Trash2, Upload } from 'lucide-react';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { normalizeRole } from '../../lib/permissions';
import { PageHeader, LoadingState, EmptyState } from '../../components/ui/SaaSPrimitives';
import Modal from '../../components/Modal';
import { useMintaAlasan } from '../../components/ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { supabase } from '../../lib/supabaseClient';
import { tampilkanError, pesanErrorRamah } from '../../lib/pesanError';
import { exportToExcel, parseSpreadsheet } from '../../lib/utils';
import { kirimAntrianSekarang } from '../../lib/antrianPesan';
import {
  halaqahPenguji, percobaanRaport, percobaanTerakhir, predikatNilai, riwayatPercobaan, tampilNilai, type PercobaanUjian,
} from '../../lib/ujian';
import { useFilterAkademik } from '../../components/FilterAkademik';
import SantriTanpaHalaqahUjian from '../../components/ujian/SantriTanpaHalaqahUjian';
import { BilahHalaman, TombolUrut, useTabelData } from '../../components/ui/TabelData';
import { konfirmasiHapus } from '../../components/ui/Konfirmasi';
import PratinjauImpor from '../../components/ui/PratinjauImpor';
import { teksSel } from '../../lib/excel';
import { tandaiGanda, type BarisImpor, type HasilSimpanBaris } from '../../lib/pratinjauImpor';
import { cocokSantri, unikSantri } from '../../lib/cocokSantri';
import { useBilahAksi } from '../../lib/penjagaPerubahan';
import PilihJenisUjian from '../../components/musammi/PilihJenisUjian';

type Mode = 'baru' | 'remedial' | 'koreksi';
interface Draf { nilai: string; materi: string; mode: Mode }

const TEMPLATE_BAWAAN = `LAPORAN HASIL UJIAN BULANAN

Nama Santri: {{nama}}
Kelas: {{kelas}}
Ujian: {{periode}}
Materi (Juz): {{materi}}
Nilai: {{nilai}}
Predikat: {{predikat}}

Semoga pencapaian ananda terus meningkat dan membawa keberkahan.`;

const inputCls = 'w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 sm:py-1.5 text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500';

const UjianBulananPage: React.FC = () => {
  const {
    santri, halaqah, musammi, userProfile, loading, selectedAcademicYear, appSettings, saveAppSetting,
    examAttempts, periodeUjianBulanan, rubrikAktif, halaqahTypes,
    simpanUjian, simpanPeriodeUjian, hapusPeriodeUjian, segarkanUjian,
  } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const isMusammi = role === 'musammi';
  // Musammi' di HP: alat admin (ekspor/impor/kirim) disembunyikan agar daftar santri langsung terlihat
  const khususLayarLebar = isMusammi ? 'hidden sm:inline-flex' : '';
  const semester: string = selectedAcademicYear?.active_semester || 'Ganjil';

  const periodeList = useMemo(
    () => periodeUjianBulanan.filter((p) => p.semester === semester).sort((a, b) => a.ke - b.ke),
    [periodeUjianBulanan, semester]
  );
  const [periodId, setPeriodId] = useState('');
  useEffect(() => {
    if (periodeList.length && !periodeList.some((p) => p.id === periodId)) setPeriodId(periodeList[periodeList.length - 1].id);
  }, [periodeList, periodId]);
  const periode = periodeList.find((p) => p.id === periodId);
  useBilahAksi(Boolean(periodId) && !loading, 64);

  const myMusammiIds = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id).map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );
  const boleh = useMemo(() => halaqahPenguji(halaqah, {
    isAdmin, userId: userProfile?.id, myMusammiIds, jenisHalaqah: halaqahTypes, jenis: 'bulanan',
  }), [halaqah, isAdmin, userProfile?.id, myMusammiIds, halaqahTypes]);

  const [filterHalaqah, setFilterHalaqah] = useState('all');
  const fa = useFilterAkademik('keduanya');
  const halaqahDiuji = useMemo(() => halaqah.filter((h) => boleh.has(Number(h.id)) && !h.is_archived && fa.cocokHalaqah(h)), [halaqah, boleh, fa]);
  const [cari, setCari] = useState('');
  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const out: { s: any; h: any }[] = [];
    halaqah.filter((h) => boleh.has(Number(h.id)) && !h.is_archived && fa.cocokHalaqah(h) && (filterHalaqah === 'all' || String(h.id) === filterHalaqah))
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama))
      .forEach((h) => [...(h.santri || [])].sort((a, b) => a.nama.localeCompare(b.nama))
        .forEach((s) => { if (fa.cocokSantri(s) && (!q || s.nama.toLowerCase().includes(q))) out.push({ s, h }); }));
    return out;
  }, [halaqah, boleh, filterHalaqah, cari, fa.filter]);

  const [draf, setDraf] = useState<Record<number, Draf>>({});
  useEffect(() => { setDraf({}); }, [periodId]);

  // Paket 24: materi yang sudah disimpan tanpa nilai (monthly_exam_materi), dimuat per ujian bulanan
  const [materiTersimpan, setMateriTersimpan] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    setMateriTersimpan(new Map());
    if (!periodId) return;
    let batal = false;
    (supabase as any).from('monthly_exam_materi').select('santri_id, materi_juz').eq('period_id', periodId).limit(5000)
      .then(({ data, error }: { data: { santri_id: number; materi_juz: string }[] | null; error: unknown }) => {
        if (batal) return;
        if (error) { tampilkanError(error, 'Gagal memuat materi ujian'); return; }
        setMateriTersimpan(new Map((data || []).map((r) => [Number(r.santri_id), r.materi_juz])));
      });
    return () => { batal = true; };
  }, [periodId]);


  // Indeks percobaan bulanan per santri (O(1) saat render baris)
  const petaPercobaanSantri = useMemo(() => {
    const m = new Map<number, PercobaanUjian[]>();
    for (const a of examAttempts) {
      if (a.exam_type !== 'monthly' || (a.period_id || null) !== (periodId || null)) continue;
      const sid = Number(a.santri_id);
      const list = m.get(sid);
      if (list) list.push(a);
      else m.set(sid, [a]);
    }
    return m;
  }, [examAttempts, periodId]);

  // Nilai yang masuk raport = percobaan dengan nilai tertinggi (sama dengan server)
  const nilaiRaport = (sid: number) => percobaanRaport(petaPercobaanSantri.get(sid) || [], sid, 'monthly', periodId || null);
  const jumlahSah = (sid: number) => (petaPercobaanSantri.get(sid) || []).filter((a) => a.status === 'valid').length;
  // Paket 23: urut A–Z bawaan, sortir per kolom, 50 baris per halaman. Isian (draf) per santri tetap
  // tersimpan saat pindah halaman, dan "Simpan semua" menyimpan isian dari semua halaman.
  const tabel = useTabelData(baris, {
    kolom: {
      nama: ({ s }) => s.nama, halaqah: ({ h }) => h.nama, kelas: ({ s }) => s.kelas,
      materi: ({ s }) => nilaiRaport(s.id)?.materi_juz ?? materiTersimpan.get(Number(s.id)), nilai: ({ s }) => nilaiRaport(s.id)?.final_score ?? null,
      predikat: ({ s }) => nilaiRaport(s.id)?.predikat,
    },
    cadangan: ['nama', 'halaqah'],
    reset: [periodId, cari, filterHalaqah, fa.filter.marhalah, fa.filter.kelas, fa.filter.jenis],
  });
  const ubah = (sid: number, patch: Partial<Draf>) =>
    setDraf((d) => ({ ...d, [sid]: { nilai: d[sid]?.nilai ?? '', materi: d[sid]?.materi ?? (nilaiRaport(sid)?.materi_juz || materiTersimpan.get(sid) || ''), mode: d[sid]?.mode ?? 'baru', ...patch } }));
  const mulai = (sid: number, mode: Mode) => {
    // Koreksi mengganti percobaan TERAKHIR (sama dengan server)
    const t = mode === 'koreksi' ? percobaanTerakhir(petaPercobaanSantri.get(sid) || [], sid, 'monthly', periodId || null) : nilaiRaport(sid);
    setDraf((d) => ({ ...d, [sid]: { nilai: mode === 'koreksi' ? String(t?.final_score ?? '') : '', materi: t?.materi_juz || '', mode } }));
  };

  const [dialogAlasan, mintaAlasan] = useMintaAlasan();
  const [menyimpan, setMenyimpan] = useState(false);
  const isiDraf = (Object.entries(draf) as [string, Draf][]).filter(([, d]) => d.nilai.trim() !== '');
  // Materi saja (nilai belum diisi) untuk santri yang belum punya nilai di ujian ini: disimpan terpisah
  const isiMateri = (Object.entries(draf) as [string, Draf][]).filter(([sid, d]) => d.nilai.trim() === '' && d.mode === 'baru'
    && !nilaiRaport(Number(sid)) && d.materi.trim() !== (materiTersimpan.get(Number(sid)) || ''));

  const simpanMateri = async (): Promise<{ ok: number; gagal: number[]; pesan: string[] }> => {
    const hasil = { ok: 0, gagal: [] as number[], pesan: [] as string[] };
    if (!periodId || !isiMateri.length) return hasil;
    for (let i = 0; i < isiMateri.length; i += 200) {
      const potong = isiMateri.slice(i, i + 200);
      const { error } = await (supabase as any).rpc('rpc_simpan_materi_bulanan', {
        p_period_id: periodId, p_items: potong.map(([sid, d]) => ({ santri_id: Number(sid), materi: d.materi.trim() })),
      });
      if (error) { hasil.gagal.push(...potong.map(([sid]) => Number(sid))); hasil.pesan.push(pesanErrorRamah(error)); continue; }
      hasil.ok += potong.length;
      setMateriTersimpan((m) => {
        const n = new Map(m);
        potong.forEach(([sid, d]) => { if (d.materi.trim()) n.set(Number(sid), d.materi.trim()); else n.delete(Number(sid)); });
        return n;
      });
    }
    return hasil;
  };

  const simpan = async () => {
    if (!periodId) { NotificationStore.addNotification('Pilih ujian bulanan dulu.', 'error'); return; }
    const salah = isiDraf.find(([, d]) => !(Number(d.nilai.replace(',', '.')) >= 0 && Number(d.nilai.replace(',', '.')) <= 100));
    if (salah) { NotificationStore.addNotification('Nilai harus angka 0–100.', 'error'); return; }
    let alasan: string | null = null;
    if (isiDraf.some(([, d]) => d.mode === 'koreksi')) {
      alasan = await mintaAlasan({ title: 'Alasan koreksi nilai', description: 'Nilai lama dibatalkan (tetap tercatat) dan diganti nilai baru.' });
      if (alasan === null) return;
    }
    setMenyimpan(true);
    let ok = 0;
    const hasilMateri = await simpanMateri();
    const gagal: number[] = [...hasilMateri.gagal];
    const pesan: string[] = [...hasilMateri.pesan];
    const petaNama = new Map<number, string>(santri.map((s) => [Number(s.id), s.nama]));
    const ukuranBatch = 10;
    for (let i = 0; i < isiDraf.length; i += ukuranBatch) {
      const potong = isiDraf.slice(i, i + ukuranBatch);
      await Promise.all(potong.map(async ([sid, d]) => {
        const numSid = Number(sid);
        try {
          await simpanUjian({ santriId: numSid, jenis: 'bulanan', periodId, nilai: Number(d.nilai.replace(',', '.')),
            materiJuz: d.materi.trim() || null, mode: d.mode, alasan }, { refresh: false });
          ok++;
        } catch (e) {
          gagal.push(numSid);
          pesan.push(`${petaNama.get(numSid) || sid}: ${pesanErrorRamah(e)}`);
        }
      }));
    }
    await segarkanUjian();
    setMenyimpan(false);
    // Baris yang gagal tetap di draf agar bisa diperbaiki
    setDraf((x) => Object.fromEntries(Object.entries(x).filter(([sid]) => gagal.includes(Number(sid)))));
    if (ok || hasilMateri.ok) NotificationStore.addNotification([ok ? `${ok} nilai` : '', hasilMateri.ok ? `${hasilMateri.ok} materi` : ''].filter(Boolean).join(' dan ') + ' ujian bulanan tersimpan.', 'success');
    if (pesan.length) NotificationStore.addNotification(`${pesan.length} gagal disimpan — ${pesan.slice(0, 3).join(' · ')}`, 'error');
  };

  // ---------- Riwayat ----------
  const [riwayatSid, setRiwayatSid] = useState<number | null>(null);
  const riwayat: PercobaanUjian[] = riwayatSid ? riwayatPercobaan(petaPercobaanSantri.get(riwayatSid) || [], riwayatSid, 'monthly', periodId || null) : [];

  // ---------- Kelola ujian bulanan (Admin) ----------
  const [kelola, setKelola] = useState(false);
  const [labelBaru, setLabelBaru] = useState('');
  const tambahPeriode = async () => {
    try {
      const ke = Math.max(0, ...periodeList.map((p) => p.ke)) + 1;
      await simpanPeriodeUjian({ ke, label: labelBaru.trim() || `Ujian Bulanan ke-${ke}` });
      setLabelBaru('');
      NotificationStore.addNotification('Ujian bulanan ditambahkan.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal menambah ujian bulanan'); }
  };

  // ---------- Ekspor / impor ----------
  const ekspor = () => exportToExcel(baris.map(({ s, h }, i) => {
    const t = nilaiRaport(s.id);
    return { No: i + 1, ID: s.id, NIS: s.kode || '', Nama: s.nama, Kelas: s.kelas, Halaqah: h.nama, 'Materi (Juz)': t?.materi_juz || materiTersimpan.get(Number(s.id)) || '',
      Nilai: t?.final_score ?? '', Predikat: t?.predikat || '', Percobaan: t?.attempt_no ?? '' };
  }), `Ujian_Bulanan_${(periode?.label || 'periode').replace(/\s+/g, '_')}`);
  const fileRef = useRef<HTMLInputElement>(null);
  // Paket 10 · pratinjau impor: baris valid dimuat ke draf, lalu disimpan dengan tombol Simpan seperti biasa.
  const [pratinjauImpor, setPratinjauImpor] = useState<BarisImpor<{ id: number; nilai: string; materi: string; remedial: boolean }>[] | null>(null);
  const [imporDilewati, setImporDilewati] = useState('');
  const impor = async (file: File) => {
    try {
      const data: any[] = await parseSpreadsheet(file);
      const kunciAda = (row: any, k: string) => teksSel(row[Object.keys(row).find((x) => x.toLowerCase().trim() === k) || '']);
      // Paket 26: santri dikenali lewat ID atau NIS; baris kosong / tidak berubah dilewati; materi saja boleh
      const daftar = unikSantri<any>(baris.map(({ s }) => s));
      let kosong = 0; let sama = 0;
      const hasil: BarisImpor<{ id: number; nilai: string; materi: string; remedial: boolean }>[] = [];
      data.forEach((row, i) => {
        const nis = kunciAda(row, 'nis');
        const idTeks = kunciAda(row, 'id');
        const nilai = kunciAda(row, 'nilai').replace(',', '.');
        const materiFile = kunciAda(row, 'materi (juz)') || kunciAda(row, 'materi');
        if (!nilai && !materiFile) { kosong++; return; }
        const c = cocokSantri(daftar, { id: idTeks, nis }, { konteks: 'di daftar ujian ini (periksa halaqah atau filter)' });
        const cocok = c.santri;
        const tampil = { ID: idTeks, NIS: nis, Nama: cocok?.nama || kunciAda(row, 'nama'), 'Materi (Juz)': materiFile, Nilai: nilai };
        const pesan: string[] = [];
        if (!cocok) pesan.push(c.galat || 'Isi ID atau NIS santri');
        if (nilai && (!Number.isFinite(Number(nilai)) || Number(nilai) < 0 || Number(nilai) > 100)) pesan.push(`Nilai "${nilai}" harus angka 0–100`);
        if (pesan.length || !cocok) { hasil.push({ no: i + 2, status: 'galat', tampil, pesan }); return; }
        const sid = Number(cocok.id);
        const t = nilaiRaport(sid);
        if (!nilai) {
          // Materi saja (nilai menyusul)
          if (t) {
            if ((t.materi_juz || '').trim() === materiFile.trim()) { sama++; return; }
            hasil.push({ no: i + 2, status: 'galat', tampil, pesan: [`Sudah bernilai ${t.final_score ?? '-'}: materi mengikuti nilai. Isi kolom Nilai bila ini remedial`] });
            return;
          }
          if ((materiTersimpan.get(sid) || '').trim() === materiFile.trim()) { sama++; return; }
          hasil.push({ no: i + 2, status: 'baru', tampil, pesan: ['Materi saja, nilai menyusul'], data: { id: sid, nilai: '', materi: materiFile, remedial: false } });
          return;
        }
        if (t && Number(t.final_score) === Number(nilai) && (!materiFile || (t.materi_juz || '').trim() === materiFile.trim())) { sama++; return; }
        hasil.push({
          no: i + 2, status: t ? 'perbarui' : 'baru', tampil,
          pesan: t ? [`Sudah bernilai ${t.final_score ?? '-'}: dimuat sebagai remedial`] : [],
          data: { id: sid, nilai, materi: materiFile || String(t?.materi_juz ?? materiTersimpan.get(sid) ?? ''), remedial: Boolean(t) },
        });
      });
      setImporDilewati([kosong ? `${kosong} baris kosong` : '', sama ? `${sama} baris tidak berubah` : ''].filter(Boolean).join(' dan ') + (kosong || sama ? ' dilewati' : ''));
      setPratinjauImpor(tandaiGanda(hasil, (b) => (b.data ? String(b.data.id) : ''), 'Santri yang sama'));
    } catch (e) { tampilkanError(e, 'Gagal membaca file'); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };
  const muatImporKeDraf = async (dipilih: BarisImpor[]): Promise<HasilSimpanBaris[]> => {
    const next = { ...draf };
    (dipilih as BarisImpor<{ id: number; nilai: string; materi: string; remedial: boolean }>[]).forEach((b) => {
      const d = b.data!;
      next[d.id] = { nilai: d.nilai, materi: d.materi, mode: d.remedial ? 'remedial' : 'baru' };
    });
    setDraf(next);
    NotificationStore.addNotification(`${dipilih.length} baris dimuat ke tabel. Periksa lalu klik Simpan.`, 'info');
    return dipilih.map((b) => ({ no: b.no, ok: true }));
  };

  // ---------- Telegram ke wali ----------
  const templateKey = `UB_TELEGRAM_TEMPLATE_${selectedAcademicYear?.id}_${semester}`;
  const template = appSettings.find((s) => s.key === templateKey)?.value || TEMPLATE_BAWAAN;
  const [kirimBuka, setKirimBuka] = useState(false);
  const [templateDraf, setTemplateDraf] = useState(template);
  const [mengirim, setMengirim] = useState(false);
  const siapKirim = baris.filter(({ s }) => s.telegram_chat_id && nilaiRaport(s.id));
  const kirim = async () => {
    setMengirim(true);
    let ok = 0;
    try {
      if (templateDraf !== template) await saveAppSetting(templateKey, templateDraf);
      // Paket 27 (S1): pesan masuk antrian Telegram (dikirim bertahap oleh pengirim antrian, ada riwayat & kirim ulang)
      const items = siapKirim.map(({ s }) => {
        const t = nilaiRaport(s.id)!;
        const pesan = templateDraf.replace(/{{nama}}/g, s.nama).replace(/{{kelas}}/g, s.kelas || '-').replace(/{{periode}}/g, periode?.label || '-')
          .replace(/{{materi}}/g, t.materi_juz || '-').replace(/{{nilai}}/g, tampilNilai(t.final_score)).replace(/{{predikat}}/g, t.predikat || '-');
        return { santri_id: Number(s.id), pesan };
      });
      for (let i = 0; i < items.length; i += 500) {
        const { data, error } = await (supabase as any).rpc('rpc_kirim_pesan_santri', { p_items: items.slice(i, i + 500), p_sumber: 'ujian_bulanan' });
        if (error) throw error;
        ok += Number(data?.antri || 0);
      }
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${ok} dari ${siapKirim.length} pesan masuk antrian Telegram dan terkirim dalam beberapa detik. Pantau di Notifikasi Telegram › Riwayat.`, ok ? 'success' : 'error');
      setKirimBuka(false);
    } catch (e) { tampilkanError(e, 'Gagal mengirim pesan'); } finally { setMengirim(false); }
  };

  if (loading) return <LoadingState label="Memuat ujian bulanan…" />;

  return (
    <div className="space-y-5" style={{ paddingBottom: 'calc(6rem + var(--tinggi-nav-bawah, 0px))' }}>
      {dialogAlasan}
      {isMusammi && <PilihJenisUjian aktif="bulanan" />}
      <PageHeader
        title="Ujian Bulanan"
        description={`Nilai akhir 0–100 dan materi juz · Semester ${semester} ${selectedAcademicYear?.name || ''} · KKM ${rubrikAktif.passing_score}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {isAdmin && <button type="button" onClick={() => setKelola(true)} className="btn btn-secondary"><Settings2 size={15} /> Kelola ujian</button>}
            <button type="button" onClick={ekspor} disabled={!periodId} className={`btn btn-secondary ${khususLayarLebar}`}><Download size={15} /> Ekspor</button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!periodId} className={`btn btn-secondary ${khususLayarLebar}`}><Upload size={15} /> Impor</button>
            <button type="button" onClick={() => { setTemplateDraf(template); setKirimBuka(true); }} disabled={!periodId} className={`btn btn-secondary ${khususLayarLebar}`}><Send size={15} /> Kirim ke wali</button>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && impor(e.target.files[0])} />
            <PratinjauImpor buka={Boolean(pratinjauImpor)} judul="Pratinjau impor nilai ujian bulanan" kolom={['ID', 'NIS', 'Nama', 'Materi (Juz)', 'Nilai']}
              baris={pratinjauImpor || []} labelAksi="Muat" satuan="nilai" onImpor={muatImporKeDraf} onTutup={() => setPratinjauImpor(null)} namaBerkasGalat="Galat_impor_ujian_bulanan" dilewati={imporDilewati}
              keterangan="Gunakan file hasil Ekspor sebagai template. Santri dikenali lewat ID atau NIS (cukup salah satu). Kolom Nilai boleh kosong untuk menyimpan materi saja. Data dimuat ke tabel; klik Simpan untuk menyimpan." />
          </div>
        }
      />
      {isAdmin && <SantriTanpaHalaqahUjian jenis="bulanan" santri={santri} halaqah={halaqah} jenisHalaqah={halaqahTypes} />}

      {/* UI v2 · filter 4 dimensi satu baris; pilihan ujian & cari di bilah atas tabel */}
      {(!isMusammi || halaqahDiuji.length > 1) && <div className="panel-filter"><div className="grid-filter">
        {!isMusammi && fa.kontrol}
        <label className="kontrol-label"><span>Halaqah</span><select className="kontrol-dalam" value={filterHalaqah} onChange={(e) => setFilterHalaqah(e.target.value)}>
            <option value="all">Semua yang saya uji</option>
            {halaqahDiuji.map((h) => <option key={h.id} value={String(h.id)}>{h.nama}</option>)}
          </select></label>
      </div></div>}

      <div className="wadah-tabel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {periodeList.length > 0 ? (
              <div className="tabs">
                {periodeList.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPeriodId(p.id)} className={`tab ${periodId === p.id ? 'tab-aktif' : ''}`} title={p.label}>Ujian ke-{p.ke}</button>
                ))}
              </div>
            ) : <span className="text-sm text-slate-500">Belum ada ujian bulanan</span>}
            {periodId && <span className="text-sm text-slate-500"><span className="font-medium text-slate-900 tabular-nums">{baris.length}</span> santri</span>}
          </div>
          <input className="kontrol kontrol-cari w-full sm:w-72" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama santri…" />
        </div>

      {periodeList.length === 0 && (
        <div className="px-6 py-14 text-center">
          <h3 className="judul-bagian">Belum ada ujian bulanan</h3>
          <p className="mt-1 text-sm text-slate-500">{isAdmin ? 'Tambahkan Ujian Bulanan ke-1 untuk mulai mencatat nilai.' : 'Minta Admin menambah ujian bulanan untuk semester ini.'}</p>
          {isAdmin && <button type="button" onClick={() => setKelola(true)} className="btn btn-primary mt-4"><Settings2 size={16} /> Kelola ujian</button>}
        </div>
      )}
      {periodId && baris.length === 0 && (
        <div className="px-6 py-14 text-center">
          <h3 className="judul-bagian">Tidak ada santri</h3>
          <p className="mt-1 text-sm text-slate-500">Tidak ada santri pada filter ini, atau Anda belum menjadi penguji halaqah mana pun semester ini.</p>
        </div>
      )}

      {periodId && baris.length > 0 && (
        <div className="overflow-x-auto">
          <table className="tabel tabel-kartu">
            <thead>
              <tr>
                <th className="text-left"><TombolUrut t={tabel} kunci="nama">Santri</TombolUrut> <span className="font-normal text-slate-400">·</span> <TombolUrut t={tabel} kunci="halaqah">Halaqah</TombolUrut> <span className="font-normal text-slate-400">·</span> <TombolUrut t={tabel} kunci="kelas">Kelas</TombolUrut></th>
                <th className="text-left w-40"><TombolUrut t={tabel} kunci="materi">Materi (juz)</TombolUrut></th>
                <th className="text-left w-28"><TombolUrut t={tabel} kunci="nilai">Nilai</TombolUrut></th>
                <th className="text-left"><TombolUrut t={tabel} kunci="predikat">Predikat</TombolUrut></th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {tabel.isi.map(({ s, h }) => {
                const t = nilaiRaport(s.id);
                const d = draf[s.id];
                const edit = !t || Boolean(d && d.mode !== 'baru');
                const nilaiPrev = d && d.nilai !== '' ? Number(d.nilai.replace(',', '.')) : null;
                const pred = nilaiPrev !== null ? predikatNilai(rubrikAktif, nilaiPrev) : t?.predikat;
                const lulus = (nilaiPrev ?? t?.final_score ?? null) === null ? null : (nilaiPrev ?? t!.final_score!) >= rubrikAktif.passing_score;
                return (
                  <tr key={`${h.id}-${s.id}`} className={d ? 'bg-blue-50/30' : ''}>
                    <td>
                      <div className="font-semibold text-slate-800">{s.nama}</div>
                      <div className="text-xs text-slate-400">{h.nama} · {s.kelas || '-'}{t ? ` · percobaan ${t.attempt_no}${t.is_remedial ? ' (remedial)' : ''}${jumlahSah(s.id) > 1 ? ` · tertinggi dari ${jumlahSah(s.id)} percobaan` : ''}` : ''}</div>
                    </td>
                    <td data-label="Materi (juz)">
                      {edit ? <input className={inputCls} value={d?.materi ?? t?.materi_juz ?? materiTersimpan.get(Number(s.id)) ?? ''} placeholder="mis. 30" onChange={(e) => ubah(s.id, { materi: e.target.value })} />
                        : <span className="text-slate-600">{t?.materi_juz || '-'}</span>}
                    </td>
                    <td data-label="Nilai">
                      {edit ? <input className={inputCls} inputMode="decimal" value={d?.nilai ?? ''} placeholder={d?.mode === 'remedial' ? 'remedial' : '0–100'} onChange={(e) => ubah(s.id, { nilai: e.target.value })} />
                        : <span className="font-semibold text-slate-800">{tampilNilai(t?.final_score)}</span>}
                    </td>
                    <td data-label="Predikat">
                      {pred ? <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${lulus ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{pred}{lulus === false ? ' · perlu remedial' : ''}</span> : <span className="text-slate-300">-</span>}
                    </td>
                    <td data-label="Aksi" className="text-right whitespace-nowrap">
                      {t && !d && (
                        <>
                          <button type="button" className="btn-tautan text-xs font-semibold text-blue-700 mr-3 inline-flex items-center gap-1" onClick={() => mulai(s.id, 'remedial')}><RotateCcw size={12} /> Remedial</button>
                          {isAdmin && <button type="button" className="btn-tautan text-xs font-semibold text-amber-700 mr-3 inline-flex items-center gap-1" onClick={() => mulai(s.id, 'koreksi')}><Pencil size={12} /> Koreksi</button>}
                        </>
                      )}
                      {d && t && <button type="button" className="btn-tautan text-xs font-semibold text-slate-500 mr-3" onClick={() => setDraf((x) => { const y = { ...x }; delete y[s.id]; return y; })}>Batal</button>}
                      {t && <button type="button" title="Riwayat" className="btn-icon" onClick={() => setRiwayatSid(s.id)}><History size={14} /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <BilahHalaman t={tabel} />
        </div>
      )}
      </div>

      {periodId && (
        <div className={`fixed left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-4 sm:pr-20 py-3 flex items-center justify-end gap-2 ${isMusammi ? '' : 'lg:pl-72'}`}
          style={{ bottom: 'var(--tinggi-nav-bawah, 0px)' }}>
          <span className="mr-auto min-w-0 truncate text-xs text-slate-500">{isiDraf.length || isiMateri.length
            ? `${[isiDraf.length ? `${isiDraf.length} nilai` : '', isiMateri.length ? `${isiMateri.length} materi` : ''].filter(Boolean).join(' · ')} belum disimpan`
            : 'Isi materi atau nilai lalu Simpan'}</span>
          <button type="button" disabled={menyimpan || (isiDraf.length === 0 && isiMateri.length === 0)} onClick={simpan}
            className="btn btn-primary whitespace-nowrap">
            <Save size={15} /> {menyimpan ? 'Menyimpan…' : 'Simpan'}
          </button>
        </div>
      )}

      <Modal isOpen={riwayatSid !== null} onClose={() => setRiwayatSid(null)} title="Riwayat nilai" maxWidth="md">
        <div className="space-y-2 text-sm">
          {riwayat.map((a) => (
            <div key={a.id} className={`rounded-lg border p-2.5 ${a.status === 'voided' ? 'border-slate-200 bg-slate-50 text-slate-400 line-through' : 'border-slate-200'}`}>
              <div className="flex justify-between"><b>Percobaan {a.attempt_no}{a.is_remedial ? ' · remedial' : ''}</b><span>{tampilNilai(a.final_score)} · {a.predikat}</span></div>
              <div className="text-xs">{a.created_at ? new Date(a.created_at).toLocaleString('id-ID') : ''} · materi {a.materi_juz || '-'}{a.source === 'migrasi' ? ' · data lama' : ''}</div>
              {a.status === 'voided' && <div className="text-xs no-underline">Dibatalkan: {a.void_reason}</div>}
            </div>
          ))}
        </div>
      </Modal>

      <Modal isOpen={kelola} onClose={() => setKelola(false)} title={`Ujian bulanan · Semester ${semester}`} maxWidth="md">
        <div className="space-y-3">
          {periodeList.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 w-12">Ke-{p.ke}</span>
              <input className={inputCls} defaultValue={p.label}
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.label && simpanPeriodeUjian({ id: p.id, ke: p.ke, label: e.target.value }).catch((er) => tampilkanError(er, 'Gagal menyimpan'))} />
              <button type="button" title="Hapus" className="btn-icon btn-icon-bahaya" onClick={async () => {
                if (await konfirmasiHapus(p.label, 'Nilai ujian bulanan pada periode ini ikut terhapus.')) hapusPeriodeUjian(p.id).catch((er) => tampilkanError(er, 'Gagal menghapus'));
              }}><Trash2 size={14} /></button>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <input className={inputCls} placeholder={`Ujian Bulanan ke-${Math.max(0, ...periodeList.map((p) => p.ke)) + 1} (mis. Agustus)`} value={labelBaru} onChange={(e) => setLabelBaru(e.target.value)} />
            <button type="button" onClick={tambahPeriode} className="btn btn-primary"><Plus size={14} /> Tambah</button>
          </div>
          <p className="text-xs text-slate-400">Ujian bulanan yang sudah berisi nilai tidak bisa dihapus.</p>
        </div>
      </Modal>

      <Modal isOpen={kirimBuka} onClose={() => setKirimBuka(false)} title="Kirim hasil ke wali (Telegram)" maxWidth="lg">
        <div className="space-y-3 text-sm">
          <p className="text-slate-600">{siapKirim.length} santri punya nilai dan Telegram wali. Placeholder: {'{{nama}} {{kelas}} {{periode}} {{materi}} {{nilai}} {{predikat}}'}</p>
          <textarea rows={9} className={`${inputCls} font-mono text-xs`} value={templateDraf} onChange={(e) => setTemplateDraf(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setKirimBuka(false)} className="btn btn-secondary">Batal</button>
            <button type="button" disabled={mengirim || siapKirim.length === 0} onClick={kirim} className="btn btn-primary">{mengirim ? 'Mengirim…' : `Kirim ${siapKirim.length} pesan`}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default UjianBulananPage;

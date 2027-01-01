/**
 * Fase 5 · Buku Nilai & Raport (spesifikasi 8).
 *  - Raport per semester, 3 komponen: ujian semester, rata-rata ujian bulanan, kehadiran;
 *    bobot lembaga total 100% (Pengaturan Nilai). Silabus Hafalan dihapus.
 *  - Komponen & nilai akhir dihitung SERVER (rpc_komponen_raport); raport TIDAK bisa terbit bila
 *    ada komponen kurang — daftar kekurangan ditampilkan per santri.
 *  - Terbit = snapshot immutable + kode verifikasi; revisi lewat amandemen beralasan (dijaga server).
 *  - Cetak: tanda tangan digital Ketua Lajnah + ruang tanda tangan wali; raport terbit dicetak dari snapshot.
 */
import SaringHp from '../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Download, Eye, FileCheck2, Printer, RefreshCw } from 'lucide-react';
import RaportDocument, { type DataRaport } from '../../components/RaportDocument';
import { useSupabaseData, useRiwayat, useDataBerat } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { normalizeRole } from '../../lib/permissions';
import { NotificationStore } from '../../lib/NotificationStore';
import { MenuLainnya } from '../../components/ActionDropdown';
import { tampilkanError, pesanErrorRamah } from '../../lib/pesanError';
import { exportToExcel } from '../../lib/utils';
import { PageHeader, LoadingState, EmptyState, StatCard } from '../../components/ui/SaaSPrimitives';
import AnalitikNilai from '../../components/ujian/AnalitikNilai';
import { hitungAnalitikNilai } from '../../lib/analitikNilai';
import { SpinnerRing } from '../../components/ui/IndikatorMuat';
import { useMintaAlasan } from '../../components/ui/AlasanDialog';
import { tampilNilai, hitungKomponenRaportLokal, halaqahPenguji, type KomponenRaport } from '../../lib/ujian';
import { useFilterAkademik } from '../../components/FilterAkademik';
import { BilahHalaman, TombolUrut, useTabelData } from '../../components/ui/TabelData';
import { konfirmasi } from '../../components/ui/Konfirmasi';

interface RaportTerbit {
  id: string; santri_id: number; version_no: number; status: string; final_score: number | null; predikat: string | null;
  verification_code: string; published_at: string; snapshot_json: Record<string, unknown>;
}

const RekapNilaiPage: React.FC = () => {
  const {
    santri, musammi, halaqah, studentProgress, periodeEvaluasi, classTargets, selectedAcademicYear, userProfile, loading, orgName,
    pengaturanRaport, rubrikAktif, periodeUjianBulanan, halaqahTypes, catatanRaport, attendanceSantri, attendanceStatuses,
    activeSemesterDates, komponenRaport, terbitkanRaport, getOrgId, examAttempts, memuatDataBerat, segarkanEvaluasi, segarkanUjian,
  } = useSupabaseData();
  useDataBerat(); // rekap evaluasi/ujian/raport dimuat saat halaman ini dibuka (hemat egress)
  useRiwayat({ tunda: 150 });
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const semester: string = selectedAcademicYear?.active_semester || 'Ganjil';

  useEffect(() => {
    if (role === 'musammi') {
      if (studentProgress.length === 0) segarkanEvaluasi();
      if (examAttempts.length === 0 && catatanRaport.length === 0) segarkanUjian();
    }
  }, [role, studentProgress.length, examAttempts.length, catatanRaport.length, segarkanEvaluasi, segarkanUjian]);

  const [komponenServer, setKomponenServer] = useState<Record<number, KomponenRaport>>({});
  const [terbit, setTerbit] = useState<Record<number, RaportTerbit>>({});
  const [memuat, setMemuat] = useState(false);
  const sedangMuatRpcRef = useRef(false);
  const fa = useFilterAkademik('santri');
  const [filterStatus, setFilterStatus] = useState<'semua' | 'lengkap' | 'kurang' | 'terbit' | 'berubah'>('semua');
  const [cari, setCari] = useState('');
  const [pilih, setPilih] = useState<Set<number>>(new Set<number>());
  const [proses, setProses] = useState<string | null>(null);
  const [pratinjau, setPratinjau] = useState(false);
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();
  const [tab, setTab] = useState<'buku' | 'analitik'>('buku');

  // Daftar ID santri yang berhak diuji pengguna pada semester ini (cermin fn_bisa_menguji)
  const santriPengujiIds = useMemo(() => {
    if (isAdmin) return santri.map((s) => Number(s.id));
    const myMusammiIds = musammi
      .filter((m) => (userProfile?.id && m.user_id === userProfile.id) || (userProfile?.name && m.nama === userProfile.name))
      .map((m) => Number(m.id));
    const setHalaqah = halaqahPenguji(halaqah, {
      isAdmin,
      userId: userProfile?.id,
      myMusammiIds,
      jenisHalaqah: halaqahTypes,
      jenis: 'semester',
    });
    const setSantri = new Set<number>();
    for (const h of halaqah) {
      if (setHalaqah.has(Number(h.id))) {
        for (const s of h.santri || []) setSantri.add(Number(s.id));
      }
    }
    return santri.filter((s) => setSantri.has(Number(s.id))).map((s) => Number(s.id));
  }, [isAdmin, santri, musammi, userProfile?.id, userProfile?.name, halaqah, halaqahTypes]);

  // Kalkulasi instan O(N) dari data memori agar tabel langsung tampil 0ms tanpa menunggu RPC selesai
  const komponenLokal = useMemo(
    () =>
      hitungKomponenRaportLokal({
        santriIds: santriPengujiIds,
        academicYearId: selectedAcademicYear?.id,
        semester,
        pengaturanRaport,
        rubrik: rubrikAktif,
        examAttempts,
        periodeUjianBulanan,
        catatanRaport: catatanRaport as { santri_id: number; academic_year_id?: number; semester?: string; catatan?: string | null }[],
        attendanceSantri,
        attendanceStatuses,
        activeSemesterDates,
      }),
    [
      santriPengujiIds,
      selectedAcademicYear?.id,
      semester,
      pengaturanRaport,
      rubrikAktif,
      examAttempts,
      periodeUjianBulanan,
      catatanRaport,
      attendanceSantri,
      attendanceStatuses,
      activeSemesterDates,
    ]
  );

  // Gabungkan kalkulasi lokal dengan hasil server (hasil server menimpa lokal begitu setiap batch tiba)
  const komponen = useMemo(
    () => ({ ...komponenLokal, ...komponenServer }),
    [komponenLokal, komponenServer]
  );

  // Reset cache server ketika berganti tahun ajaran atau semester
  useEffect(() => {
    setKomponenServer({});
  }, [selectedAcademicYear?.id, semester]);

  const muat = useCallback(async (manual = false) => {
    if (!selectedAcademicYear?.id) return;
    if (sedangMuatRpcRef.current && !manual) return;
    sedangMuatRpcRef.current = true;
    setMemuat(true);
    try {
      const orgIdPromise = getOrgId();
      const rcPromise = (async () => {
        const orgId = await orgIdPromise;
        const { data, error } = await supabase
          .from('report_cards' as never)
          .select('*')
          .eq('organization_id', orgId)
          .eq('academic_year_id', selectedAcademicYear.id)
          .eq('semester_name', semester)
          .eq('status', 'published');
        if (error) throw error;
        return (data as unknown as RaportTerbit[]) || [];
      })();

      const [k, rc] = await Promise.all([
        komponenRaport(santriPengujiIds, {
          perBatch: (batchHasil) => {
            if (!batchHasil.length) return;
            setKomponenServer((prev) => {
              const next = { ...prev };
              for (const item of batchHasil) next[item.santri_id] = item;
              return next;
            });
          },
        }),
        rcPromise,
      ]);
      if (k.length) {
        setKomponenServer(Object.fromEntries(k.map((x: KomponenRaport) => [x.santri_id, x])));
      }
      setTerbit(
        Object.fromEntries(
          rc.map((r) => [
            Number(r.santri_id),
            { ...r, santri_id: Number(r.santri_id), final_score: r.final_score === null ? null : Number(r.final_score) },
          ])
        )
      );
    } catch (e) {
      if (manual || Object.keys(komponenLokal).length === 0) {
        tampilkanError(e, 'Gagal memuat komponen raport');
      }
    } finally {
      sedangMuatRpcRef.current = false;
      setMemuat(false);
    }
  }, [selectedAcademicYear?.id, semester, komponenRaport, getOrgId, santriPengujiIds, komponenLokal]);

  // Muat dari server setelah gelombang data berat selesai atau saat nilai ujian berubah
  useEffect(() => {
    if (memuatDataBerat) return;
    muat(false);
  }, [muat, examAttempts, memuatDataBerat]);

  // ---------- Info hafalan (dari Rekap Periode, indeks O(1) per santri) & target ----------
  const petaProgresSantri = useMemo(() => {
    const urutan = new Map<string, number>(periodeEvaluasi.map((p, i: number) => [p.id, i] as [string, number]));
    const perSantri = new Map<number, typeof studentProgress>();
    for (const p of studentProgress) {
      const sid = Number(p.santri_id);
      const list = perSantri.get(sid);
      if (list) list.push(p);
      else perSantri.set(sid, [p]);
    }
    const hasil = new Map<number, Record<string, string>>();
    for (const [sid, list] of perSantri.entries()) {
      const sorted = [...list].sort((a, b) => (urutan.get(b.month_key) ?? -1) - (urutan.get(a.month_key) ?? -1));
      const mapTipe: Record<string, string> = {};
      for (const item of sorted) {
        if (mapTipe[item.progress_type] === undefined && item.value !== undefined) {
          mapTipe[item.progress_type] = item.value;
        }
      }
      hasil.set(sid, mapTipe);
    }
    return hasil;
  }, [studentProgress, periodeEvaluasi]);

  const infoHafalan = useCallback((s: any) => {
    if (!s) return {};
    const mapTipe = petaProgresSantri.get(Number(s.id)) || {};
    const terbaru = (type: string) => mapTipe[type];
    const juz = (v?: string) => (v === undefined || v === '' ? undefined : `${Number(v)} juz`);
    const depan = juz(terbaru('Hafalan Depan'));
    const belakang = juz(terbaru('Hafalan Belakang'));
    const target = (classTargets || []).find((t) => (t.semester === semester || !t.semester) && t.marhalah === s.marhalah && t.kelas === s.kelas);
    return {
      target_hafalan: target?.target_hafalan ? `${target.target_hafalan} juz` : undefined,
      hafalan_depan: depan ? `${depan}${terbaru('Surat Ayat Depan') ? ` (${terbaru('Surat Ayat Depan')})` : ''}` : undefined,
      hafalan_belakang: belakang ? `${belakang}${terbaru('Surat Ayat Belakang') ? ` (${terbaru('Surat Ayat Belakang')})` : ''}` : undefined,
      total_hafalan: juz(terbaru('Total Hafalan')),
    };
  }, [petaProgresSantri, classTargets, semester]);

  // ---------- Baris ----------
  const halaqahSantri = useMemo(() => {
    const m = new Map<number, string>();
    halaqah.forEach((h) => (h.santri || []).forEach((s) => m.set(Number(s.id), h.nama)));
    return m;
  }, [halaqah]);
  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return santri
      .filter((s) => komponen[s.id])
      .filter((s) => fa.cocokSantri(s))
      .filter((s) => !q || s.nama.toLowerCase().includes(q))
      .map((s) => {
        const k = komponen[s.id];
        const rc = terbit[s.id];
        const berubah = Boolean(rc && k.lengkap && Number(rc.final_score) !== Number(k.nilai_akhir));
        return { s, k, rc, berubah };
      })
      .filter(({ k, rc, berubah }) => filterStatus === 'semua'
        || (filterStatus === 'lengkap' && k.lengkap && !rc) || (filterStatus === 'kurang' && !k.lengkap)
        || (filterStatus === 'terbit' && rc) || (filterStatus === 'berubah' && berubah))
      .sort((a, b) => (a.s.kelas || '').localeCompare(b.s.kelas || '') || a.s.nama.localeCompare(b.s.nama));
  }, [santri, komponen, terbit, fa.filter, filterStatus, cari]);
  // Paket 23: urut A–Z bawaan (dulu per kelas), sortir per kolom, 50 baris per halaman
  const tabel = useTabelData(baris, {
    kolom: {
      nama: ({ s }) => s.nama, kelas: ({ s }) => s.kelas, halaqah: ({ s }) => halaqahSantri.get(s.id),
      semester: ({ k }) => k.semester?.nilai ?? null, bulanan: ({ k }) => (k.bobot.bulanan > 0 ? k.bulanan.rata_rata ?? null : null),
      hadir: ({ k }) => k.kehadiran.persen, akhir: ({ k }) => k.nilai_akhir ?? null, lengkap: ({ k }) => (k.lengkap ? 0 : 1),
      raport: ({ rc, berubah }) => (rc ? (berubah ? 1 : 2) : 0),
    },
    reset: [fa.filter.marhalah, fa.filter.kelas, fa.filter.jenis, filterStatus, cari],
  });
  const ringkas = useMemo(() => {
    const semua = santri.filter((s) => komponen[s.id]);
    return {
      total: semua.length,
      lengkap: semua.filter((s) => komponen[s.id].lengkap).length,
      terbit: semua.filter((s) => terbit[s.id]).length,
      berubah: semua.filter((s) => {
        const rc = terbit[s.id]; const k = komponen[s.id];
        return Boolean(rc && k.lengkap && Number(rc.final_score) !== Number(k.nilai_akhir));
      }).length,
    };
  }, [santri, komponen, terbit]);

  // ---------- Terbit & amandemen ----------
  const terbitkan = async (target: number[], alasan: string | null) => {
    let ok = 0;
    let selesai = 0;
    const gagal: string[] = [];
    const petaSantri = new Map<number, typeof santri[number]>(santri.map((x) => [Number(x.id), x]));
    setProses(`Menerbitkan 0/${target.length}…`);
    const ukuranBatch = 8;
    for (let i = 0; i < target.length; i += ukuranBatch) {
      const potong = target.slice(i, i + ukuranBatch);
      await Promise.all(potong.map(async (sid) => {
        const s = petaSantri.get(Number(sid));
        try {
          const r: any = await terbitkanRaport(sid, infoHafalan(s), alasan);
          if (!r?.is_duplicate_prevented) ok++;
        } catch (e) {
          gagal.push(`${s?.nama || sid}: ${pesanErrorRamah(e)}`);
        } finally {
          selesai++;
          setProses(`Menerbitkan ${selesai}/${target.length}…`);
        }
      }));
    }
    setProses(null);
    await muat();
    if (ok) NotificationStore.addNotification(`${ok} raport diterbitkan.`, 'success');
    if (!ok && !gagal.length) NotificationStore.addNotification('Tidak ada perubahan: raport sudah terbit dengan nilai yang sama.', 'info');
    if (gagal.length) NotificationStore.addNotification(`${gagal.length} gagal — ${gagal.slice(0, 2).join(' · ')}`, 'error');
  };
  const terbitkanPilihan = async () => {
    const target = Array.from<number>(pilih).filter((sid) => komponen[sid]?.lengkap && !terbit[sid]);
    const kurang = Array.from<number>(pilih).filter((sid) => !komponen[sid]?.lengkap).length;
    if (!target.length) {
      NotificationStore.addNotification(kurang ? `${kurang} santri terpilih belum lengkap komponennya.` : 'Pilih santri yang lengkap dan belum terbit. Raport terbit yang berubah memakai Amandemen.', 'info');
      return;
    }
    if (!(await konfirmasi({ title: `Terbitkan ${target.length} raport?`, description: `Raport terbit tidak bisa diubah kecuali lewat amandemen.${kurang ? ` ${kurang} santri yang belum lengkap dilewati.` : ''}`, confirmLabel: 'Terbitkan', tone: 'primary' }))) return;
    await terbitkan(target, null);
    setPilih(new Set());
  };
  const amandemen = async (sid: number) => {
    const s = santri.find((x) => x.id === sid);
    const alasan = await mintaAlasan({ title: `Amandemen raport ${s?.nama || ''}`, description: `Raport v${terbit[sid]?.version_no} tetap tersimpan; versi baru diterbitkan dengan nilai terkini.`, confirmLabel: 'Terbitkan amandemen' });
    if (alasan === null) return;
    await terbitkan([sid], alasan);
  };

  // ---------- Data cetak ----------
  const dataCetak = (sid: number): DataRaport | null => {
    const s = santri.find((x) => x.id === sid);
    const rc = terbit[sid];
    const snap = rc?.snapshot_json as { komponen?: KomponenRaport; santri_nama?: string; info?: DataRaport['info'] } | undefined;
    const k: KomponenRaport | undefined = snap?.komponen ?? komponen[sid];
    if (!s || !k) return null;
    const sExt = s as unknown as { marhalah_id?: string | null; kelas_id?: string | null };
    return {
      santri: { id: s.id, nama: snap?.santri_nama || s.nama, marhalah: s.marhalah, kelas: s.kelas, marhalah_id: sExt.marhalah_id, kelas_id: sExt.kelas_id },
      juz: (k.semester?.juz || []).map((j) => ({ juz: Number(j.juz), kabir: Number(j.kabir), shoghir: Number(j.shoghir), nilai: j.nilai === undefined ? null : Number(j.nilai) })),
      bulanan: (k.bulanan?.daftar || []).map((b) => ({ ke: Number(b.ke), label: b.label, nilai: b.nilai === null ? null : Number(b.nilai) })),
      nilaiSemester: k.semester?.nilai ?? null,
      rataBulanan: k.bulanan?.rata_rata ?? null,
      kehadiran: k.kehadiran?.persen ?? null,
      bobot: { semester: Number(k.bobot?.semester), bulanan: Number(k.bobot?.bulanan), kehadiran: Number(k.bobot?.kehadiran) },
      nilaiAkhir: rc ? rc.final_score : k.nilai_akhir,
      predikat: rc ? rc.predikat : k.predikat,
      catatan: k.catatan,
      info: snap?.info ?? infoHafalan(s),
      terbit: rc ? { versi: rc.version_no, kode: rc.verification_code, tanggal: rc.published_at } : null,
    };
  };
  const cetakList = Array.from<number>(pilih).map(dataCetak).filter(Boolean) as DataRaport[];
  const ttd = {
    nama: pengaturanRaport.ketua_lajnah_nama, jabatan: pengaturanRaport.ketua_lajnah_jabatan,
    kota: pengaturanRaport.kota_terbit, gambar: pengaturanRaport.ttd_image,
  };
  const verifyUrl = typeof window !== 'undefined' ? `${window.location.origin}/verify` : undefined;
  const cetak = () => {
    if (!cetakList.length) { NotificationStore.addNotification('Pilih santri yang akan dicetak.', 'info'); return; }
    window.print();
  };

  const ekspor = () => exportToExcel(baris.map(({ s, k, rc }, i) => ({
    No: i + 1, ID: s.id, NIS: s.kode || '', Nama: s.nama, Kelas: s.kelas, Halaqah: halaqahSantri.get(s.id) || '',
    'Ujian Semester': k.semester?.nilai ?? '', 'Rata-rata Ujian Bulanan': k.bulanan.rata_rata ?? '', 'Kehadiran (%)': k.kehadiran.persen ?? '',
    'Nilai Akhir': k.nilai_akhir ?? '', Predikat: k.predikat || '', Kekurangan: k.kekurangan.join('; '),
    'Status Raport': rc ? `Terbit v${rc.version_no}` : 'Belum terbit', 'Kode Verifikasi': rc?.verification_code || '',
  })), `Buku_Nilai_${semester}_${selectedAcademicYear?.name || ''}`.replace(/[\s/]+/g, '_'));

  // Paket 30: analitik nilai (santri sesuai hak penguji + filter akademik)
  const analitik = useMemo(() => {
    if (tab !== 'analitik') return null;
    const daftar = santri.filter((s) => santriPengujiIds.includes(Number(s.id)) && fa.cocokSantri(s));
    const nilaiAkhir = new Map<number, { nilai: number | null; predikat: string | null }>();
    let jumlahTerbit = 0;
    for (const s of daftar) {
      const rc = terbit[s.id]; const k = komponen[s.id];
      if (rc) jumlahTerbit++;
      if (rc) nilaiAkhir.set(s.id, { nilai: rc.final_score, predikat: rc.predikat });
      else if (k && k.nilai_akhir !== null && k.nilai_akhir !== undefined) nilaiAkhir.set(s.id, { nilai: Number(k.nilai_akhir), predikat: k.predikat || null });
    }
    return hitungAnalitikNilai({
      santri: daftar.map((s) => ({ id: Number(s.id), nama: s.nama, kelas: s.kelas, marhalah: s.marhalah as string })),
      halaqahSantri,
      periode: periodeUjianBulanan.filter((p) => Number(p.academic_year_id) === Number(selectedAcademicYear?.id) && p.semester === semester),
      percobaan: examAttempts.filter((a) => Number(a.academic_year_id) === Number(selectedAcademicYear?.id) && a.semester_name === semester),
      kkm: Number(rubrikAktif.passing_score), nilaiAkhir, jumlahTerbit,
    });
  }, [tab, santri, santriPengujiIds, fa.filter, terbit, komponen, halaqahSantri, periodeUjianBulanan, examAttempts, selectedAcademicYear?.id, semester, rubrikAktif.passing_score]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <LoadingState label="Memuat buku nilai…" />;

  const semuaTerpilih = baris.length > 0 && baris.every(({ s }) => pilih.has(s.id));
  const bobot = pengaturanRaport;

  return (
    <div className="space-y-5 pb-12 print:p-0 print:space-y-0">
      {dialogAlasan}
      <div className="print:hidden space-y-5">
        <PageHeader
          title="Nilai & Raport"
          description={`Semester ${semester} ${selectedAcademicYear?.name || ''} · Bobot: ujian semester ${bobot.bobot_semester}% · ujian bulanan ${bobot.bobot_bulanan}% · kehadiran ${bobot.bobot_kehadiran}%`}
          actions={
            <>
            {/* Paket 27 (U4): di HP satu tombol utama + menu ⋮; di layar lebar semua tombol tetap tampil */}
            <div className="flex w-full items-center gap-2 lg:hidden">
              {isAdmin
                ? <button type="button" onClick={terbitkanPilihan} disabled={!pilih.size || Boolean(proses)} className="btn btn-primary flex-1 justify-center"><FileCheck2 size={15} /> Terbitkan ({pilih.size})</button>
                : <button type="button" onClick={cetak} disabled={!pilih.size} className="btn btn-primary flex-1 justify-center"><Printer size={15} /> Cetak ({pilih.size})</button>}
              <MenuLainnya label="Tindakan lain" items={[
                { label: memuat ? 'Menyinkronkan…' : 'Muat ulang', ikon: <RefreshCw size={15} />, onClick: () => { if (!memuat) muat(true); } },
                { label: 'Ekspor Excel', ikon: <Download size={15} />, onClick: ekspor },
                { label: `Pratinjau raport (${pilih.size})`, ikon: <Eye size={15} />, onClick: () => (pilih.size ? setPratinjau(true) : NotificationStore.addNotification('Pilih santri dulu di tabel.', 'info')) },
                ...(isAdmin ? [{ label: `Cetak (${pilih.size})`, ikon: <Printer size={15} />, onClick: () => (pilih.size ? cetak() : NotificationStore.addNotification('Pilih santri dulu di tabel.', 'info')) }] : []),
              ]} />
            </div>
            <div className="hidden flex-wrap gap-2 lg:flex">
              <button type="button" onClick={() => muat(true)} disabled={memuat} className="btn btn-secondary">
                {memuat ? <SpinnerRing ukuran="xs" warna="netral" /> : <RefreshCw size={15} />}
                {memuat ? 'Menyinkronkan…' : 'Muat ulang'}
              </button>
              <button type="button" onClick={ekspor} className="btn btn-secondary"><Download size={15} /> Ekspor</button>
              <button type="button" onClick={() => setPratinjau(true)} disabled={!pilih.size} className="btn btn-secondary"><Eye size={15} /> Pratinjau ({pilih.size})</button>
              <button type="button" onClick={cetak} disabled={!pilih.size} className="btn btn-secondary"><Printer size={15} /> Cetak ({pilih.size})</button>
              {isAdmin && <button type="button" onClick={terbitkanPilihan} disabled={!pilih.size || Boolean(proses)} className="btn btn-primary"><FileCheck2 size={15} /> Terbitkan ({pilih.size})</button>}
            </div>
            </>
          }
        />

        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'buku'} className={`tab ${tab === 'buku' ? 'tab-aktif' : ''}`} onClick={() => setTab('buku')}>Buku nilai</button>
          <button type="button" role="tab" aria-selected={tab === 'analitik'} className={`tab ${tab === 'analitik' ? 'tab-aktif' : ''}`} onClick={() => setTab('analitik')}>Analitik nilai</button>
        </div>

        {tab === 'analitik' ? (
          <>
            <div className="panel-filter"><div className="grid-filter sm:grid-cols-3 lg:grid-cols-4"><SaringHp>{fa.kontrol}</SaringHp></div></div>
            {analitik && <AnalitikNilai h={analitik} kkm={Number(rubrikAktif.passing_score)} />}
          </>
        ) : (<>
        {!pengaturanRaport.ketua_lajnah_nama && isAdmin && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" /> Nama & tanda tangan Ketua Lajnah belum diatur. Atur di Ujian &amp; Raport &gt; Pengaturan Nilai agar tercetak di raport.
          </div>
        )}

        {ringkas.berubah > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            <AlertTriangle size={18} className="shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1"><b>{ringkas.berubah} raport terbit</b> nilainya sudah berubah sejak diterbitkan. Raport yang dipegang wali masih memakai nilai lama.</div>
            {filterStatus !== 'berubah'
              ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFilterStatus('berubah')}>Tampilkan saja</button>
              : <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilterStatus('semua')}>Tampilkan semua</button>}
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Total santri" value={ringkas.total} />
          <StatCard label="Siap terbit" value={ringkas.lengkap} tone="success" />
          <StatCard label="Sudah terbit" value={ringkas.terbit} tone="primary" meta={proses || undefined} />
        </div>

        <div className="panel-filter"><div className="grid-filter sm:grid-cols-3 lg:grid-cols-4">
          <label className="kontrol-label"><span>Cari</span><input className="kontrol-dalam" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Nama santri…" /></label>
          <SaringHp>{fa.kontrol}
          <label className="kontrol-label"><span>Status</span><select className="kontrol-dalam" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as any)}>
              <option value="semua">Semua</option>
              <option value="kurang">Belum lengkap</option>
              <option value="lengkap">Siap terbit</option>
              <option value="terbit">Sudah terbit</option>
              <option value="berubah">Terbit tapi nilai berubah</option>
            </select></label></SaringHp>
        </div></div>

        {memuat && !Object.keys(komponen).length ? <LoadingState rows={4} label="Menghitung komponen raport…" /> : baris.length === 0 ? (
          <EmptyState title="Tidak ada santri" description="Tidak ada santri yang cocok dengan filter, atau Anda belum menjadi penguji pada semester ini." />
        ) : (
          <div className="wadah-tabel overflow-x-auto">
            <table className="tabel tabel-kartu">
              <thead>
                <tr>
                  <th className="w-8"><input type="checkbox" checked={semuaTerpilih} onChange={() => setPilih(semuaTerpilih ? new Set() : new Set(baris.map(({ s }) => s.id)))} /></th>
                  <th className="text-left"><TombolUrut t={tabel} kunci="nama">Santri</TombolUrut> <span className="font-normal text-slate-400">·</span> <TombolUrut t={tabel} kunci="kelas">Kelas</TombolUrut></th>
                  <th className="text-right"><TombolUrut t={tabel} kunci="semester">Semester</TombolUrut></th>
                  <th className="text-right"><TombolUrut t={tabel} kunci="bulanan">Bulanan</TombolUrut></th>
                  <th className="text-right"><TombolUrut t={tabel} kunci="hadir">Hadir</TombolUrut></th>
                  <th className="text-right"><TombolUrut t={tabel} kunci="akhir">Nilai akhir</TombolUrut></th>
                  <th className="text-left"><TombolUrut t={tabel} kunci="lengkap">Kelengkapan</TombolUrut></th>
                  <th className="text-left"><TombolUrut t={tabel} kunci="raport">Raport</TombolUrut></th>
                </tr>
              </thead>
              <tbody>
                {tabel.isi.map(({ s, k, rc, berubah }) => (
                  <tr key={s.id} className={pilih.has(s.id) ? 'bg-blue-50/40' : berubah ? 'bg-amber-50/60' : ''}
                    style={berubah ? { boxShadow: 'inset 3px 0 0 #f59e0b' } : undefined}>
                    <td><input type="checkbox" checked={pilih.has(s.id)} onChange={() => setPilih((p) => { const n = new Set(p); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n; })} /></td>
                    <td><div className="font-semibold text-slate-800">{s.nama}</div><div className="text-xs text-slate-400">{s.kelas || '-'} · {halaqahSantri.get(s.id) || '-'}</div></td>
                    <td data-label="Semester" className="text-right tabular-nums">{tampilNilai(k.semester?.nilai)}{k.semester?.is_remedial ? <span className="text-xs text-slate-400"> R</span> : null}</td>
                    <td data-label="Bulanan" className="text-right tabular-nums">{k.bobot.bulanan > 0 ? tampilNilai(k.bulanan.rata_rata) : '-'}<div className="text-xs text-slate-400">{k.bulanan.jumlah_nilai}/{k.bulanan.jumlah_ujian}</div></td>
                    <td data-label="Hadir" className="text-right tabular-nums">{k.kehadiran.persen !== null ? `${tampilNilai(k.kehadiran.persen)}%` : '-'}</td>
                    <td data-label="Nilai akhir" className="text-right"><b className="tabular-nums">{tampilNilai(k.nilai_akhir)}</b>{k.predikat && <div className="text-xs text-slate-500">{k.predikat}</div>}</td>
                    <td data-label="Kelengkapan" className="text-xs">
                      {k.lengkap ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={13} /> Lengkap</span>
                        : <ul className="list-disc pl-4 text-slate-600 marker:text-red-400">{k.kekurangan.map((x) => <li key={x}>{x}</li>)}</ul>}
                      {k.peringatan.length > 0 && <div className="text-amber-700 mt-0.5">{k.peringatan.join('; ')}</div>}
                    </td>
                    <td data-label="Raport" className="text-xs whitespace-nowrap">
                      {rc ? (berubah ? (
                        <div className="space-y-1.5">
                          <span className="badge badge-kuning"><AlertTriangle size={12} /> Nilai berubah</span>
                          <div className="text-slate-600">Di raport v{rc.version_no}: <b className="tabular-nums">{tampilNilai(rc.final_score)}</b> → sekarang <b className="tabular-nums">{tampilNilai(k.nilai_akhir)}</b></div>
                          {isAdmin && <button type="button" className="btn btn-secondary btn-sm" onClick={() => amandemen(s.id)}><RefreshCw size={13} /> Terbitkan amandemen</button>}
                        </div>
                      ) : (
                        <div>
                          <span className="badge badge-biru">Terbit v{rc.version_no}</span>
                          <div className="mt-1 text-slate-400">{rc.verification_code}</div>
                        </div>
                      )) : <span className="text-slate-400">Belum terbit</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <BilahHalaman t={tabel} />
          </div>
        )}
        </>)}
      </div>

      {/* Tampilan cetak */}
      <div className="hidden print:block">
        {cetakList.map((d, i) => (
          <div key={d.santri.id} className="raport-print-wrapper" style={{ pageBreakAfter: i === cetakList.length - 1 ? 'auto' : 'always' }}>
            <RaportDocument d={d} semester={semester} tahunAjaran={selectedAcademicYear?.name || ''} orgName={orgName} ttd={ttd} verifyUrl={verifyUrl} />
          </div>
        ))}
      </div>

      {pratinjau && createPortal(
        <div className="fixed inset-0 z-[999999] bg-slate-800/90 overflow-y-auto p-4 sm:p-8 print:hidden">
          <div className="fixed top-4 right-4 z-[1000000] flex gap-2">
            <button type="button" onClick={() => { setPratinjau(false); setTimeout(cetak, 100); }} className="btn btn-primary"><Printer size={16} /> Cetak</button>
            <button type="button" onClick={() => setPratinjau(false)} className="btn btn-secondary">Tutup</button>
          </div>
          <div className="flex flex-col gap-8 items-center mt-12">
            {cetakList.map((d) => (
              <div key={d.santri.id} className="shadow-xl bg-white">
                <RaportDocument d={d} semester={semester} tahunAjaran={selectedAcademicYear?.name || ''} orgName={orgName} ttd={ttd} verifyUrl={verifyUrl} />
              </div>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default RekapNilaiPage;

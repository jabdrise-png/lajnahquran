/**
 * Fase 5 · Ujian & Raport — tipe data & hitungan layar.
 * Aturan sama dengan fungsi database (fn_nilai_juz, fn_predikat_nilai); server tetap menghitung
 * ulang saat menyimpan. Fungsi di sini untuk pratinjau dan tampilan.
 */

export interface Rubrik {
  id?: string;
  version_no?: number;
  name?: string;
  initial_score: number;
  deduction_minor: number;
  deduction_major: number;
  min_score: number;
  passing_score: number;
  predicates: { label: string; minScore: number }[];
}

export const RUBRIK_BAWAAN: Rubrik = {
  initial_score: 100,
  deduction_minor: 1.25,
  deduction_major: 5,
  min_score: 50,
  passing_score: 70,
  predicates: [
    { label: 'Mumtaz', minScore: 90 },
    { label: 'Jayyid Jiddan', minScore: 80 },
    { label: 'Jayyid', minScore: 70 },
    { label: 'Maqbul', minScore: 60 },
    { label: 'Rasib', minScore: 0 },
  ],
};

export interface JuzKhoto {
  juz: number;
  kabir: number;
  shoghir: number;
  nilai?: number;
  /** Nilai juz ditetapkan penguji (bukan hitungan rubrik). */
  custom?: boolean;
  /** Saat input: nilai custom 0–100 (kosong = hitung dari rubrik). */
  nilai_custom?: number | null;
}

export interface PeriodeUjianBulanan {
  id: string;
  academic_year_id: number;
  semester: 'Ganjil' | 'Genap';
  ke: number;
  label: string;
  legacy_key?: string | null;
}

export interface PercobaanUjian {
  id: string;
  santri_id: number;
  exam_type: 'monthly' | 'semester';
  academic_year_id: number;
  semester_name: string;
  period_id: string | null;
  attempt_no: number;
  is_remedial: boolean;
  materi_juz: string | null;
  juz_scores: JuzKhoto[];
  final_score: number | null;
  predikat: string | null;
  passed: boolean | null;
  notes: string | null;
  status: 'valid' | 'voided';
  void_reason?: string | null;
  source?: string;
  created_at?: string;
  examiner_id?: string | null;
}

export interface PengaturanRaport {
  organization_id?: string;
  bobot_semester: number;
  bobot_bulanan: number;
  bobot_kehadiran: number;
  ketua_lajnah_nama: string | null;
  ketua_lajnah_jabatan: string;
  ttd_image: string | null;
  kota_terbit: string | null;
}

export const PENGATURAN_RAPORT_BAWAAN: PengaturanRaport = {
  bobot_semester: 50, bobot_bulanan: 30, bobot_kehadiran: 20,
  ketua_lajnah_nama: null, ketua_lajnah_jabatan: 'Ketua Lajnah', ttd_image: null, kota_terbit: null,
};

/** Komponen raport dari server (fn_komponen_raport). */
export interface KomponenRaport {
  santri_id: number;
  bobot: { semester: number; bulanan: number; kehadiran: number };
  semester: null | { attempt_id: string; attempt_no: number; is_remedial: boolean; nilai: number; predikat: string;
    materi_juz: string | null; juz: JuzKhoto[] };
  bulanan: { rata_rata: number | null; jumlah_ujian: number; jumlah_nilai: number;
    daftar: { period_id: string; ke: number; label: string; nilai: number | null; attempt_no: number | null; is_remedial: boolean | null }[] };
  kehadiran: { persen: number | null; hadir: number | null; total: number | null; mulai: string | null; selesai: string | null };
  catatan: string | null;
  nilai_akhir: number | null;
  predikat: string | null;
  kekurangan: string[];
  peringatan: string[];
  lengkap: boolean;
}

const n = (v: unknown, d: number) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : d;
};
const bulat2 = (x: number) => Math.round(x * 100) / 100;

export function normalisasiRubrik(r: Partial<Rubrik> | Record<string, unknown> | null | undefined): Rubrik {
  if (!r) return RUBRIK_BAWAAN;
  const rawPreds = (r as { predicates?: { label?: unknown; minScore?: unknown }[] }).predicates;
  const preds = Array.isArray(rawPreds) && rawPreds.length
    ? rawPreds.map((p) => ({ label: String(p.label), minScore: n(p.minScore, 0) }))
    : RUBRIK_BAWAAN.predicates;
  return {
    id: r.id as string | undefined, version_no: r.version_no as number | undefined, name: r.name as string | undefined,
    initial_score: n(r.initial_score, 100), deduction_minor: n(r.deduction_minor, 1.25), deduction_major: n(r.deduction_major, 5),
    min_score: n(r.min_score, 50), passing_score: n(r.passing_score, 70),
    predicates: [...preds].sort((a, b) => b.minScore - a.minScore),
  };
}

/** Nilai satu juz = nilai awal − kabir×pengurang kabir − shoghir×pengurang shoghir, tidak di bawah minimum. */
export function nilaiJuz(rubrik: Rubrik, kabir: number, shoghir: number): number {
  const v = rubrik.initial_score - Math.max(0, n(kabir, 0)) * rubrik.deduction_major - Math.max(0, n(shoghir, 0)) * rubrik.deduction_minor;
  return bulat2(Math.max(rubrik.min_score, v));
}

/** Nilai satu juz saat input: nilai custom bila diisi, selain itu hitungan rubrik (sama dengan server). */
export function nilaiJuzInput(rubrik: Rubrik, j: JuzKhoto): number {
  return j.nilai_custom !== null && j.nilai_custom !== undefined && Number.isFinite(Number(j.nilai_custom))
    ? bulat2(Number(j.nilai_custom))
    : nilaiJuz(rubrik, j.kabir, j.shoghir);
}

/** Nilai ujian semester = rata-rata nilai per juz. */
export function nilaiSemester(rubrik: Rubrik, juz: JuzKhoto[]): number | null {
  if (!juz.length) return null;
  const total = juz.reduce((s, j) => s + nilaiJuzInput(rubrik, j), 0);
  return bulat2(total / juz.length);
}

export function predikatNilai(rubrik: Rubrik, nilai: number | null | undefined): string | null {
  if (nilai === null || nilai === undefined || !Number.isFinite(Number(nilai))) return null;
  const p = [...rubrik.predicates].sort((a, b) => b.minScore - a.minScore).find((x) => Number(nilai) >= x.minScore);
  return p?.label ?? rubrik.predicates[rubrik.predicates.length - 1]?.label ?? null;
}

/** "1-5, 30" → [1,2,3,4,5,30] (juz 1–30). */
export function parseDaftarJuz(materi: string | null | undefined): number[] {
  const hasil = new Set<number>();
  for (const bagian of String(materi || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const m = bagian.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      const a = Math.min(Number(m[1]), Number(m[2])), b = Math.max(Number(m[1]), Number(m[2]));
      for (let i = Math.max(1, a); i <= Math.min(30, b); i++) hasil.add(i);
    } else if (/^\d+$/.test(bagian)) {
      const v = Number(bagian);
      if (v >= 1 && v <= 30) hasil.add(v);
    }
  }
  return Array.from(hasil).sort((a, b) => a - b);
}

/** [1,2,3,5,30] → "1-3,5,30" */
export function ringkasDaftarJuz(juz: number[]): string {
  const s = [...new Set(juz)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(',');
}

/** Percobaan terakhir yang sah untuk satu santri & ujian (periode bulanan tertentu atau semester). */
/** Nama semester baku (sama dengan server f5_semester): "Genap" bila genap, selain itu "Ganjil". */
export const bakuSemester = (s?: string | null): 'Ganjil' | 'Genap' =>
  String(s ?? '').trim().toLowerCase() === 'genap' ? 'Genap' : 'Ganjil';

/** Percobaan ujian ini milik semester `sem`? */
export const percobaanSemesterIni = (a: { semester_name?: string | null }, sem?: string | null): boolean =>
  bakuSemester(a.semester_name) === bakuSemester(sem);

export function percobaanTerakhir(list: PercobaanUjian[], santriId: number, examType: 'monthly' | 'semester', periodId: string | null = null) {
  return list
    .filter((a) => a.status === 'valid' && a.santri_id === santriId && a.exam_type === examType && (a.period_id ?? null) === periodId)
    .sort((a, b) => b.attempt_no - a.attempt_no)[0];
}

/**
 * Percobaan yang masuk raport: nilai TERTINGGI di antara percobaan sah (sama dengan server
 * fn_komponen_raport); bila sama tinggi, percobaan yang lebih baru.
 */
export function percobaanRaport(list: PercobaanUjian[], santriId: number, examType: 'monthly' | 'semester', periodId: string | null = null) {
  return list
    .filter((a) => a.status === 'valid' && a.santri_id === santriId && a.exam_type === examType && (a.period_id ?? null) === periodId)
    .sort((a, b) => (Number(b.final_score ?? -1) - Number(a.final_score ?? -1)) || (b.attempt_no - a.attempt_no))[0];
}

export function riwayatPercobaan(list: PercobaanUjian[], santriId: number, examType: 'monthly' | 'semester', periodId: string | null = null) {
  return list
    .filter((a) => a.santri_id === santriId && a.exam_type === examType && (a.period_id ?? null) === periodId)
    .sort((a, b) => a.attempt_no - b.attempt_no);
}

export function normalisasiPercobaan(raw: unknown): PercobaanUjian {
  const a = (raw || {}) as Record<string, unknown>;
  const angka = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const rawJuz = Array.isArray(a.juz_scores) ? (a.juz_scores as Record<string, unknown>[]) : [];
  return {
    ...(a as unknown as PercobaanUjian),
    santri_id: Number(a.santri_id),
    academic_year_id: Number(a.academic_year_id),
    attempt_no: Number(a.attempt_no) || 1,
    final_score: angka(a.final_score),
    juz_scores: rawJuz.map((j) => ({
      juz: Number(j.juz),
      kabir: Number(j.kabir) || 0,
      shoghir: Number(j.shoghir) || 0,
      nilai: angka(j.nilai) ?? undefined,
      custom: j.custom === true || j.custom === 'true',
    })),
    status: a.status === 'voided' ? 'voided' : 'valid',
  };
}

/** Bobot raport valid bila total 100 dan ujian semester > 0 (aturan sama dengan constraint database). */
export function cekBobot(b: { bobot_semester: number; bobot_bulanan: number; bobot_kehadiran: number }): string | null {
  const s = Number(b.bobot_semester), bl = Number(b.bobot_bulanan), k = Number(b.bobot_kehadiran);
  if ([s, bl, k].some((x) => !Number.isFinite(x) || x < 0 || x > 100)) return 'Bobot harus 0–100.';
  if (s <= 0) return 'Bobot ujian semester harus lebih dari 0.';
  if (Math.round((s + bl + k) * 100) !== 10000) return `Total bobot harus 100% (sekarang ${bulat2(s + bl + k)}%).`;
  return null;
}

/** Nilai untuk tampilan: 87 / 87.5 / 87.25 */
/** Paket 30: tampilan nilai berformat Indonesia (koma desimal): 87,5 · 90. Hanya untuk tampilan, bukan isian. */
export const tampilNilai = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(Number(v)) ? '-' : String(bulat2(Number(v))).replace('.', ',');

/** Paket 32: jenis halaqah yang dipakai untuk ujian ini (sakelar Ujian bulanan / Ujian semester di Jenis Halaqah). */
export function jenisUntukUjian(jenisHalaqah: { id?: string | null; ujian_bulanan?: boolean; ujian_semester?: boolean }[], jenis: 'bulanan' | 'semester'): Set<string> {
  return new Set(jenisHalaqah.filter((t) => (jenis === 'bulanan' ? t.ujian_bulanan : t.ujian_semester) === true && t.id).map((t) => String(t.id)));
}

/**
 * Halaqah yang santrinya boleh diuji pengguna (cermin fn_bisa_menguji di server, Paket 32):
 *  - musammi' = halaqah yang ia pegang DAN jenisnya dicentang untuk jenis ujian ini;
 *  - Admin = semua halaqah ujian jenis itu; bila belum ada jenis yang dicentang, halaqah utama (agar tetap bisa bekerja).
 */
export function halaqahPenguji(
  halaqahList: { id: number; jenis_id?: string | null; is_archived?: boolean; musammi?: { id?: number; user_id?: string | null } | null; musammi_assignments?: { is_active?: boolean; valid_to?: string | null; musammi_user_id?: string | null; musammi_id?: number }[] }[],
  opts: { isAdmin: boolean; userId?: string | null; myMusammiIds: number[]; jenisHalaqah: { id?: string | null; is_utama?: boolean; ujian_bulanan?: boolean; ujian_semester?: boolean }[];
    jenis: 'bulanan' | 'semester' }
): Set<number> {
  const ujian = jenisUntukUjian(opts.jenisHalaqah, opts.jenis);
  const cocokJenis = (h: { jenis_id?: string | null }) => Boolean(h.jenis_id) && ujian.has(String(h.jenis_id));
  if (opts.isAdmin) {
    if (ujian.size) return new Set(halaqahList.filter(cocokJenis).map((h) => Number(h.id)));
    const bukanUtama = new Set(opts.jenisHalaqah.filter((t) => t.is_utama === false && t.id).map((t) => String(t.id)));
    return new Set(halaqahList.filter((h) => !h.jenis_id || !bukanUtama.has(String(h.jenis_id))).map((h) => Number(h.id)));
  }
  const mine = new Set(opts.myMusammiIds.map(Number));
  const hasil = new Set<number>();
  for (const h of halaqahList) {
    if (!cocokJenis(h)) continue;
    const pegang = (opts.userId && h.musammi?.user_id === opts.userId) || mine.has(Number(h.musammi?.id))
      || (h.musammi_assignments || []).some((a) => a.is_active && !a.valid_to && ((opts.userId && a.musammi_user_id === opts.userId) || mine.has(Number(a.musammi_id))));
    if (pegang) hasil.add(Number(h.id));
  }
  return hasil;
}

/** Paket 32: santri aktif yang belum masuk halaqah ujian jenis ini (tidak ada yang bisa mengujinya). */
export function santriTanpaHalaqahUjian<S extends { id: number }>(
  santri: S[], halaqahList: { id: number; jenis_id?: string | null; is_archived?: boolean; santri?: { id: number }[] }[],
  jenisHalaqah: { id?: string | null; ujian_bulanan?: boolean; ujian_semester?: boolean }[], jenis: 'bulanan' | 'semester',
): S[] {
  const ujian = jenisUntukUjian(jenisHalaqah, jenis);
  if (!ujian.size) return [];
  const ada = new Set<number>();
  for (const h of halaqahList) {
    if (h.is_archived || !h.jenis_id || !ujian.has(String(h.jenis_id))) continue;
    for (const s of h.santri || []) ada.add(Number(s.id));
  }
  return santri.filter((s) => !ada.has(Number(s.id)));
}

/** Pecah daftar ID santri ke batch berukuran tetap agar RPC rpc_komponen_raport tidak pernah timeout (statement timeout 8s). */
export function pecahBatchIds(ids: number[], ukuranBatch = 40): number[][] {
  const unik = Array.from(new Set(ids.map(Number).filter((x) => Number.isFinite(x) && x > 0)));
  const ukuran = Math.max(1, Math.floor(ukuranBatch));
  const hasil: number[][] = [];
  for (let i = 0; i < unik.length; i += ukuran) {
    hasil.push(unik.slice(i, i + ukuran));
  }
  return hasil;
}

export interface InputKomponenRaportLokal {
  santriIds: number[];
  academicYearId?: number | null;
  semester: string;
  pengaturanRaport?: Partial<PengaturanRaport> | null;
  rubrik?: Rubrik | null;
  examAttempts: PercobaanUjian[];
  periodeUjianBulanan: PeriodeUjianBulanan[];
  catatanRaport?: { santri_id: number; academic_year_id?: number; semester?: string; catatan?: string | null }[];
  attendanceSantri?: { personId?: number; santri_id?: number; date?: string; attendance_date?: string; status?: string; statusCode?: string }[];
  attendanceStatuses?: { code: string; name?: string; counts_as_present?: boolean }[];
  activeSemesterDates?: { startDate?: string | null; endDate?: string | null } | null;
}

/**
 * Hitung komponen raport secara instan di memori dengan indeks O(N),
 * mencerminkan logika `public.fn_komponen_raport` 1:1 agar halaman Nilai & Rapor
 * langsung tampil tanpa menunggu RPC lambat dan tetap tampil penuh jika jaringan lambat.
 */
export function hitungKomponenRaportLokal(input: InputKomponenRaportLokal): Record<number, KomponenRaport> {
  const sem = input.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const ayId = input.academicYearId ? Number(input.academicYearId) : null;
  const bs = n(input.pengaturanRaport?.bobot_semester, PENGATURAN_RAPORT_BAWAAN.bobot_semester);
  const bb = n(input.pengaturanRaport?.bobot_bulanan, PENGATURAN_RAPORT_BAWAAN.bobot_bulanan);
  const bk = n(input.pengaturanRaport?.bobot_kehadiran, PENGATURAN_RAPORT_BAWAAN.bobot_kehadiran);
  const rubrik = input.rubrik ? normalisasiRubrik(input.rubrik) : RUBRIK_BAWAAN;

  // 1. Periode ujian bulanan semester aktif (urut ke ASC)
  const periodeSem = (input.periodeUjianBulanan || [])
    .filter((p) => p.semester === sem && (!ayId || Number(p.academic_year_id) === ayId))
    .sort((a, b) => Number(a.ke) - Number(b.ke));
  const nPeriode = periodeSem.length;
  const setPeriodeIds = new Set(periodeSem.map((p) => p.id));

  // 2. Indeks O(1) percobaan terbaik untuk ujian semester & bulanan
  const terbaikSemester = new Map<number, PercobaanUjian>();
  const terbaikBulanan = new Map<string, PercobaanUjian>();

  const lebihBaik = (baru: PercobaanUjian, lama: PercobaanUjian | undefined): boolean => {
    if (!lama) return true;
    const skorBaru = baru.final_score === null || baru.final_score === undefined ? -1 : Number(baru.final_score);
    const skorLama = lama.final_score === null || lama.final_score === undefined ? -1 : Number(lama.final_score);
    if (skorBaru !== skorLama) return skorBaru > skorLama;
    return Number(baru.attempt_no) > Number(lama.attempt_no);
  };

  for (const a of input.examAttempts || []) {
    if (a.status !== 'valid') continue;
    if (ayId && Number(a.academic_year_id) !== ayId) continue;
    const sid = Number(a.santri_id);
    if (a.exam_type === 'semester' && a.semester_name === sem) {
      if (lebihBaik(a, terbaikSemester.get(sid))) {
        terbaikSemester.set(sid, a);
      }
    } else if (a.exam_type === 'monthly' && a.period_id && setPeriodeIds.has(a.period_id)) {
      const key = `${sid}:${a.period_id}`;
      if (lebihBaik(a, terbaikBulanan.get(key))) {
        terbaikBulanan.set(key, a);
      }
    }
  }

  // 3. Indeks O(1) kehadiran dalam rentang tanggal semester aktif
  const mulai = input.activeSemesterDates?.startDate ? String(input.activeSemesterDates.startDate).slice(0, 10) : null;
  const selesai = input.activeSemesterDates?.endDate ? String(input.activeSemesterDates.endDate).slice(0, 10) : null;
  const statusHadirSet = new Set<string>();
  const daftarStatus = input.attendanceStatuses?.length
    ? input.attendanceStatuses
    : [
        { code: 'hadir', name: 'Hadir', counts_as_present: true },
        { code: 'terlambat', name: 'Terlambat', counts_as_present: true },
      ];
  for (const st of daftarStatus) {
    if (st.counts_as_present) {
      if (st.code) statusHadirSet.add(String(st.code).toLowerCase());
      if (st.name) statusHadirSet.add(String(st.name).toLowerCase());
    }
  }

  const rekapAbsen = new Map<number, { hadir: number; total: number }>();
  if (mulai && selesai) {
    for (const r of input.attendanceSantri || []) {
      const tgl = String(r.date ?? r.attendance_date ?? '').slice(0, 10);
      if (!tgl || tgl < mulai || tgl > selesai) continue;
      const sid = Number(r.personId ?? r.santri_id);
      if (!Number.isFinite(sid)) continue;
      const kode = String(r.statusCode ?? r.status ?? '').toLowerCase();
      const namaStatus = String(r.status ?? '').toLowerCase();
      const dihitungHadir = statusHadirSet.has(kode) || statusHadirSet.has(namaStatus);
      const stat = rekapAbsen.get(sid) || { hadir: 0, total: 0 };
      stat.total += 1;
      if (dihitungHadir) stat.hadir += 1;
      rekapAbsen.set(sid, stat);
    }
  }

  // 4. Indeks O(1) catatan raport
  const petaCatatan = new Map<number, string | null>();
  for (const c of input.catatanRaport || []) {
    if (c.semester && c.semester !== sem) continue;
    if (ayId && c.academic_year_id && Number(c.academic_year_id) !== ayId) continue;
    petaCatatan.set(Number(c.santri_id), c.catatan ?? null);
  }

  // 5. Susun KomponenRaport per santri
  const hasil: Record<number, KomponenRaport> = {};
  for (const rawId of input.santriIds) {
    const sid = Number(rawId);
    if (!Number.isFinite(sid)) continue;
    const kekurangan: string[] = [];
    const peringatan: string[] = [];

    const semAttempt = terbaikSemester.get(sid);
    if (!semAttempt) {
      kekurangan.push('Nilai ujian semester belum ada');
    }

    let totalBulanan = 0;
    let nNilaiBulanan = 0;
    const daftarBulanan = periodeSem.map((p) => {
      const a = terbaikBulanan.get(`${sid}:${p.id}`);
      const nilai = a && a.final_score !== null && a.final_score !== undefined ? Number(a.final_score) : null;
      if (nilai !== null && Number.isFinite(nilai)) {
        totalBulanan += nilai;
        nNilaiBulanan += 1;
      }
      return {
        period_id: p.id,
        ke: Number(p.ke),
        label: p.label,
        nilai,
        attempt_no: a ? Number(a.attempt_no) : null,
        is_remedial: a ? Boolean(a.is_remedial) : null,
      };
    });
    const rataBulanan = nNilaiBulanan > 0 ? bulat2(totalBulanan / nNilaiBulanan) : null;

    if (bb > 0) {
      if (nPeriode === 0) {
        kekurangan.push('Ujian bulanan semester ini belum dibuat');
      } else if (nNilaiBulanan === 0) {
        kekurangan.push('Nilai ujian bulanan belum ada');
      } else if (nNilaiBulanan < nPeriode) {
        for (const item of daftarBulanan) {
          if (item.nilai === null) {
            peringatan.push(`Ujian bulanan ke-${item.ke} belum ada nilai`);
          }
        }
      }
    }

    let hadir: number | null = null;
    let totalAbsen: number | null = null;
    let persenHadir: number | null = null;
    if (mulai && selesai) {
      const stat = rekapAbsen.get(sid);
      hadir = stat ? stat.hadir : 0;
      totalAbsen = stat ? stat.total : 0;
      persenHadir = totalAbsen > 0 ? bulat2((100 * hadir) / totalAbsen) : null;
    }

    if (bk > 0) {
      if (!mulai || !selesai) {
        kekurangan.push('Tanggal semester belum diatur (dibutuhkan untuk kehadiran)');
      } else if (persenHadir === null) {
        kekurangan.push('Belum ada absensi pada semester ini');
      }
    }

    const lengkap = kekurangan.length === 0;
    const nilaiAkhir = lengkap && semAttempt && semAttempt.final_score !== null
      ? bulat2((
          bs * Number(semAttempt.final_score)
          + (bb > 0 ? bb * Number(rataBulanan ?? 0) : 0)
          + (bk > 0 ? bk * Number(persenHadir ?? 0) : 0)
        ) / 100)
      : null;

    hasil[sid] = {
      santri_id: sid,
      bobot: { semester: bs, bulanan: bb, kehadiran: bk },
      semester: semAttempt && semAttempt.final_score !== null
        ? {
            attempt_id: semAttempt.id,
            attempt_no: Number(semAttempt.attempt_no),
            is_remedial: Boolean(semAttempt.is_remedial),
            nilai: Number(semAttempt.final_score),
            predikat: semAttempt.predikat || predikatNilai(rubrik, semAttempt.final_score) || '',
            materi_juz: semAttempt.materi_juz ?? null,
            juz: Array.isArray(semAttempt.juz_scores) ? semAttempt.juz_scores : [],
          }
        : null,
      bulanan: {
        rata_rata: rataBulanan,
        jumlah_ujian: nPeriode,
        jumlah_nilai: nNilaiBulanan,
        daftar: daftarBulanan,
      },
      kehadiran: {
        persen: persenHadir,
        hadir,
        total: totalAbsen,
        mulai,
        selesai,
      },
      catatan: petaCatatan.get(sid) ?? null,
      nilai_akhir: nilaiAkhir,
      predikat: nilaiAkhir !== null ? predikatNilai(rubrik, nilaiAkhir) : null,
      kekurangan,
      peringatan,
      lengkap,
    };
  }

  return hasil;
}

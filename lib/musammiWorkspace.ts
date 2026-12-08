import type { AttendanceRecord, Halaqah } from '../types';
import type { AttendanceStatusRef, RecitationKind, SessionSlotRef, SetoranRow } from './v2Adapter';
import { findStatus } from './v2Adapter';

const STORAGE_HALAQAH_KEY = 'lq_musammi_halaqah_id';

export function simpanHalaqahMusammi(id: number): void {
  try {
    window.localStorage.setItem(STORAGE_HALAQAH_KEY, String(id));
  } catch {
    // abaikan bila localStorage tidak tersedia
  }
}

export function bacaHalaqahMusammi(): number | null {
  try {
    const v = window.localStorage.getItem(STORAGE_HALAQAH_KEY);
    return v ? Number(v) || null : null;
  } catch {
    return null;
  }
}

/** Buat kode singkat halaqah (misal "HUL001") dan nama bersih tanpa pengulangan kode. */
export function identitasHalaqah(h: Halaqah | null | undefined): {
  kode: string;
  nama: string;
  labelLengkap: string;
} {
  if (!h) return { kode: 'HLQ', nama: 'Halaqah', labelLengkap: 'Halaqah' };
  const raw = (h.nama || '').trim();
  const namaMusammi = String((h as { musammi?: { nama?: string } }).musammi?.nama || '').trim();
  // Nama berupa kode saja ("HUL002") → kode utuh, nama = musammi'.
  const hanyaKode = raw.match(/^([A-Z]{2,5}\s*-?\s*\d{1,4})$/i);
  if (hanyaKode) {
    const kode = hanyaKode[1].replace(/\s+/g, '').toUpperCase();
    const nama = namaMusammi || kode;
    return { kode, nama, labelLengkap: nama === kode ? kode : `${kode} · ${nama}` };
  }
  // Kode + pemisah/spasi + nama ("HUL002 · Al-Fatih", "HUL-2 Al-Fatih"). Angka kode tidak dipotong.
  const matchKode = raw.match(/^([A-Z]{2,5}\s*-?\s*\d{1,4})(?:\s*[·:\-]\s*|\s+)(.+)$/i);
  if (matchKode) {
    const kode = matchKode[1].replace(/\s+/g, '').toUpperCase();
    const nama = matchKode[2].trim() || raw;
    return { kode, nama, labelLengkap: `${kode} · ${nama}` };
  }
  const mar = (h.marhalah || '').trim();
  const hurufMar = mar ? mar[0].toUpperCase() : 'U';
  const nomor = String(h.no_urut || h.id || 1).padStart(3, '0');
  const kode = `H${hurufMar}L${nomor}`;
  return { kode, nama: raw || `Halaqah ${nomor}`, labelLengkap: `${kode} · ${raw || `Halaqah ${nomor}`}` };
}

/** Sapaan ringkas Ustadz/Ustadzah dari nama lengkap profil. */
export function sapaanMusammi(namaLengkap?: string | null, pilihan?: 'Ustadz' | 'Ustadzah' | '' | null): string {
  const asli = (namaLengkap || '').trim();
  // Paket 11: sapaan pilihan di Profil (null = belum memilih → tebak dari nama).
  const sebutan = pilihan !== undefined && pilihan !== null ? pilihan : /^(ustadzah|ustazah|ust\.?ah)\b/i.test(asli) ? 'Ustadzah' : 'Ustadz';
  const bersih = asli.replace(/^(ustadzah|ustazah|ustadz|ustaz|ust\.?(?:ah)?)\s+/i, '').trim();
  if (!bersih) return sebutan || 'Ahlan';
  const kata = bersih.split(/\s+/);
  const depan = kata[0].charAt(0).toUpperCase() + kata[0].slice(1).toLowerCase();
  return sebutan ? `${sebutan} ${depan}` : depan;
}

/** Inisial 2 huruf untuk avatar profil. */
export function inisialNama(namaLengkap?: string | null): string {
  const bersih = (namaLengkap || '').replace(/^(ustadz|ustadzah|ust\.?)\s+/i, '').trim();
  if (!bersih) return 'M';
  const kata = bersih.split(/\s+/).filter(Boolean);
  if (kata.length === 1) return kata[0].slice(0, 2).toUpperCase();
  return `${kata[0][0] || ''}${kata[1][0] || ''}`.toUpperCase();
}

/** Format tanggal Masehi panjang: "Kamis, 3 Desember 2026" atau pendek: "Kamis, 3 Des 2026". */
export function formatTanggalMasehi(dateStr: string, pendek = false): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: pendek ? 'short' : 'long',
    year: 'numeric',
  });
}

/** Format tanggal Hijriah: "21 Jumadal Akhirah" (tanpa tahun agar ringkas di HP). */
export function formatTanggalHijriah(dateStr: string): string {
  try {
    const d = new Date(`${dateStr}T00:00:00`);
    if (isNaN(d.getTime())) return '';
    const parts = new Intl.DateTimeFormat('id-ID-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
    }).formatToParts(d);
    const day = parts.find((p) => p.type === 'day')?.value || '';
    const month = parts.find((p) => p.type === 'month')?.value || '';
    return [day, month].filter(Boolean).join(' ');
  } catch {
    return '';
  }
}

/** Keterangan waktu relatif untuk setoran terakhir ("hari ini", "kemarin", "3 hari lalu"). */
export function labelHariRelatif(tanggal: string, today: string): string {
  if (!tanggal) return '';
  if (tanggal === today) return 'hari ini';
  const t1 = new Date(`${tanggal}T00:00:00Z`).getTime();
  const t2 = new Date(`${today}T00:00:00Z`).getTime();
  if (isNaN(t1) || isNaN(t2)) return tanggal;
  const selisih = Math.round((t2 - t1) / 86400000);
  if (selisih === 1) return 'kemarin';
  if (selisih > 1 && selisih <= 30) return `${selisih} hari lalu`;
  return new Date(`${tanggal}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

export interface InfoSlotSesi {
  code: string;
  name: string;
  jamMulai: string;
  rentangJam: string;
  defaultKindCode: string;
  defaultKindName: string;
  urutanJam: number;
  /** Jam selesai sesi (desimal), dari rentang jam. */
  urutanJamSelesai: number;
}

const JAM_BAWAAN: Record<string, { mulai: string; rentang: string; jam: number; kind: string }> = {
  shubuh: { mulai: '04.30', rentang: '04.30–06.00', jam: 4.5, kind: 'Ziyadah' },
  subuh: { mulai: '04.30', rentang: '04.30–06.00', jam: 4.5, kind: 'Ziyadah' },
  dhuha: { mulai: '08.00', rentang: '08.00–09.30', jam: 8, kind: 'Ziyadah' },
  pagi: { mulai: '08.00', rentang: '08.00–09.30', jam: 8, kind: 'Ziyadah' },
  dzuhur: { mulai: '12.30', rentang: '12.30–13.45', jam: 12.5, kind: 'Murojaah' },
  siang: { mulai: '13.00', rentang: '13.00–14.15', jam: 13, kind: 'Murojaah' },
  ashar: { mulai: '15.30', rentang: '15.30–17.00', jam: 15.5, kind: 'Murojaah' },
  asar: { mulai: '15.30', rentang: '15.30–17.00', jam: 15.5, kind: 'Murojaah' },
  sore: { mulai: '15.45', rentang: '15.45–17.00', jam: 15.75, kind: 'Murojaah' },
  maghrib: { mulai: '18.15', rentang: '18.15–19.15', jam: 18.25, kind: 'Murojaah' },
  isya: { mulai: '19.30', rentang: '19.30–21.00', jam: 19.5, kind: 'Murojaah' },
  malam: { mulai: '19.30', rentang: '19.30–21.00', jam: 19.5, kind: 'Murojaah' },
};

/** Dapatkan detail jam, nama tampil, dan jenis setoran bawaan untuk satu slot waktu. */
export function detailSlotSesi(
  slotCode: string,
  sessionSlots: SessionSlotRef[],
  recitationKinds: RecitationKind[],
  index = 0
): InfoSlotSesi {
  const ref = sessionSlots.find(
    (s) => s.code.toLowerCase() === slotCode.toLowerCase() || s.name.toLowerCase() === slotCode.toLowerCase()
  );
  const key = (ref?.code || slotCode).toLowerCase().replace(/[^a-z0-9]/g, '');
  const preset = JAM_BAWAAN[key];

  let jamMulai = preset?.mulai || '';
  let rentangJam = preset?.rentang || '';
  let urutanJam = preset?.jam ?? (6 + index * 4);

  if (ref?.start_time) {
    const hm = String(ref.start_time).slice(0, 5).replace(':', '.');
    jamMulai = hm;
    const [hStr, mStr] = hm.split('.');
    const hNum = Number(hStr);
    const mNum = Number(mStr) || 0;
    if (!isNaN(hNum)) {
      urutanJam = hNum + mNum / 60;
      const endTotal = hNum * 60 + mNum + 90;
      const endH = String(Math.floor(endTotal / 60) % 24).padStart(2, '0');
      const endM = String(endTotal % 60).padStart(2, '0');
      rentangJam = `${hm}–${endH}.${endM}`;
    }
  }

  const kindCode = ref?.default_kind_code || (urutanJam < 12 ? 'ziyadah' : 'murojaah');
  const kindObj = recitationKinds.find((k) => k.code.toLowerCase() === kindCode.toLowerCase());
  const defaultKindName = kindObj?.name || preset?.kind || (urutanJam < 12 ? 'Ziyadah' : 'Murojaah');

  const akhir = String(rentangJam || '').split('–')[1] || '';
  const [ah, am] = akhir.split('.').map(Number);
  let urutanJamSelesai = !isNaN(ah) && akhir ? ah + (Number(am) || 0) / 60 : urutanJam + 1.5;
  if (urutanJamSelesai <= urutanJam) urutanJamSelesai = urutanJam + 1.5;

  return {
    code: ref?.code || slotCode,
    name: ref?.name || slotCode,
    jamMulai: jamMulai || '04.30',
    rentangJam: rentangJam || '04.30–06.00',
    urutanJamSelesai,
    defaultKindCode: kindObj?.code || kindCode,
    defaultKindName,
    urutanJam,
  };
}

export interface RingkasanSesiHariIni {
  info: InfoSlotSesi;
  terisiAbsen: number;
  hadirAbsen: number;
  sudahSetor: number;
  halamanHariIni: number;
  totalSantri: number;
  /**
   * Selesai = absensi lengkap · Berjalan = jam sesi sedang berlangsung · Terlewat = jam sudah lewat
   * tetapi absensi belum lengkap · Berikutnya = sesi terdekat yang belum dimulai · Nanti = sesi berikutnya lagi.
   */
  statusJadwal: StatusJadwal;
}

export type StatusJadwal = 'Selesai' | 'Berjalan' | 'Terlewat' | 'Berikutnya' | 'Nanti';

export const LABEL_STATUS_JADWAL: Record<StatusJadwal, { label: string; badge: string; judulKartu: string }> = {
  Selesai: { label: 'Selesai', badge: 'badge-hijau', judulKartu: 'Selesai' },
  Berjalan: { label: 'Berjalan', badge: 'badge-biru', judulKartu: 'Sedang berjalan' },
  Terlewat: { label: 'Belum selesai', badge: 'badge-kuning', judulKartu: 'Belum selesai' },
  Berikutnya: { label: 'Berikutnya', badge: 'badge-biru', judulKartu: 'Berikutnya' },
  Nanti: { label: 'Nanti', badge: 'badge-netral', judulKartu: 'Nanti' },
};

/** "3 jam 36 menit lagi" / "15 menit lagi" menuju jam desimal tertentu. */
export function sisaWaktuMenuju(jamDesimal: number, now = new Date()): string {
  const menit = Math.round((jamDesimal - (now.getHours() + now.getMinutes() / 60)) * 60);
  if (menit <= 0) return '';
  const j = Math.floor(menit / 60);
  const m = menit % 60;
  return `${j > 0 ? `${j} jam ` : ''}${m > 0 || j === 0 ? `${m} menit ` : ''}lagi`.replace(/\s+lagi$/, ' lagi');
}

/** Hitung ringkasan seluruh sesi halaqah pada hari ini dan tentukan sesi yang sedang berjalan. */
export function hitungSesiHariIni(opts: {
  halaqah: Halaqah | null;
  rosterIds: number[];
  date: string;
  sessionSlots: SessionSlotRef[];
  recitationKinds: RecitationKind[];
  attendance: AttendanceRecord[];
  attendanceStatuses: AttendanceStatusRef[];
  setoranHarian: SetoranRow[];
  now?: Date;
}): {
  daftarSesi: RingkasanSesiHariIni[];
  sesiBerjalan: RingkasanSesiHariIni | null;
} {
  const {
    halaqah,
    rosterIds,
    date,
    sessionSlots,
    recitationKinds,
    attendance,
    attendanceStatuses,
    setoranHarian,
    now = new Date(),
  } = opts;

  if (!halaqah) return { daftarSesi: [], sesiBerjalan: null };

  const rawSlots = (halaqah.waktu || []).map(String).filter(Boolean);
  const activeSlotCodes = rawSlots.length > 0
    ? rawSlots
    : sessionSlots.filter((s) => s.is_active).map((s) => s.code);

  const jamSekarang = now.getHours() + now.getMinutes() / 60;
  const hariIniLokal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rosterSet = new Set(rosterIds);
  const totalSantri = rosterIds.length;

  const daftarSesi: RingkasanSesiHariIni[] = activeSlotCodes.map((slotCode, idx) => {
    const info = detailSlotSesi(slotCode, sessionSlots, recitationKinds, idx);
    const absenSesi = attendance.filter(
      (a) =>
        Number(a.halaqahId) === Number(halaqah.id) &&
        a.date === date &&
        (a.waktu === slotCode || a.waktu === info.code || a.waktu === info.name) &&
        a.peran === 'Santri' &&
        rosterSet.has(Number(a.personId))
    );
    const terisiAbsen = absenSesi.length;
    const hadirAbsen = absenSesi.filter(
      (a) => findStatus(attendanceStatuses, a.status as string)?.counts_as_present
    ).length;

    const setoranSesi = setoranHarian.filter(
      (r) =>
        Number(r.halaqah_id) === Number(halaqah.id) &&
        r.tanggal === date &&
        (r.waktu === slotCode || r.waktu === info.code || r.waktu === info.name) &&
        rosterSet.has(Number(r.santri_id))
    );
    const sudahSetor = new Set(setoranSesi.map((r) => Number(r.santri_id))).size;
    const halamanHariIni = Math.round(
      setoranSesi.reduce((acc, r) => acc + (Number(r.jumlah_halaman) || 0), 0) * 10
    ) / 10;

    const selesai = totalSantri > 0 && terisiAbsen >= totalSantri;
    let statusJadwal: StatusJadwal = 'Nanti';
    if (selesai) statusJadwal = 'Selesai';
    else if (date < hariIniLokal) statusJadwal = 'Terlewat';
    else if (date > hariIniLokal) statusJadwal = 'Nanti';
    else if (jamSekarang >= info.urutanJam - 0.25 && jamSekarang < info.urutanJamSelesai) statusJadwal = 'Berjalan';
    else if (jamSekarang >= info.urutanJamSelesai) statusJadwal = 'Terlewat';

    return {
      info,
      terisiAbsen,
      hadirAbsen,
      sudahSetor,
      halamanHariIni,
      totalSantri,
      statusJadwal,
    };
  });

  // Urutkan menurut jam, lalu tandai satu sesi "Berikutnya" (sesi terdekat yang belum dimulai).
  daftarSesi.sort((a, b) => a.info.urutanJam - b.info.urutanJam);
  const pertamaNanti = daftarSesi.find((s) => s.statusJadwal === 'Nanti');
  if (pertamaNanti && date >= hariIniLokal) pertamaNanti.statusJadwal = 'Berikutnya';

  // Sesi yang ditonjolkan: berjalan › belum selesai (paling akhir) › berikutnya › terakhir.
  const terlewat = daftarSesi.filter((s) => s.statusJadwal === 'Terlewat');
  const sesiBerjalan =
    daftarSesi.find((s) => s.statusJadwal === 'Berjalan') ||
    terlewat[terlewat.length - 1] ||
    daftarSesi.find((s) => s.statusJadwal === 'Berikutnya') ||
    daftarSesi[daftarSesi.length - 1] ||
    null;

  return { daftarSesi, sesiBerjalan };
}

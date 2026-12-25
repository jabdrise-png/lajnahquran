/**
 * Paket 10 · pemeriksaan baris impor Data Master (tanpa akses database, mudah diuji).
 * Setiap fungsi menerima baris file (judul kolom huruf kecil, lihat barisKeObjek) dan data referensi,
 * lalu mengembalikan BarisImpor dengan status baru / perbarui / galat dan alasan yang jelas.
 */
import { ambilKolom, hpSel, teksSel } from './excel';
import { tandaiGanda, type BarisImpor } from './pratinjauImpor';
import { angkaId, cocokSantri, normNis } from './cocokSantri';
import { statusSantriAktif } from './statusAktif';

export interface RefMarhalah { id: string; nama: string }
export interface RefKelas { id: string; nama_kelas: string; marhalah_id?: string | null }

/** Terima tanggal "2012-05-01", "01/05/2012", atau angka tanggal Excel. */
export const normalTanggal = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  const t = String(v).trim();
  let y: number, mo: number, d: number;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
  else if (dmy) { y = +dmy[3]; mo = +dmy[2]; d = +dmy[1]; }
  else return null;
  // Paket 30: tolak tanggal mustahil (bulan 13, 31 Februari) — dulu lolos lalu gagal di server.
  const cek = new Date(Date.UTC(y, mo - 1, d));
  if (cek.getUTCFullYear() !== y || cek.getUTCMonth() !== mo - 1 || cek.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const sama = (a?: string | null, b?: string | null) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

export function cariMarhalah(daftar: RefMarhalah[], nilai: string): RefMarhalah | undefined {
  if (!nilai) return undefined;
  return daftar.find((m) => String(m.id) === nilai) || daftar.find((m) => sama(m.nama, nilai));
}

export function cariKelas(daftar: RefKelas[], nilai: string, marhalahId?: string | null): RefKelas | undefined {
  if (!nilai) return undefined;
  const cocok = (k: RefKelas) => !marhalahId || !k.marhalah_id || k.marhalah_id === marhalahId;
  return daftar.find((k) => String(k.id) === nilai && cocok(k)) || daftar.find((k) => sama(k.nama_kelas, nilai) && cocok(k));
}

/** Nomor HP wajar: angka, spasi, +, -, titik; 8–16 digit. Kosong dianggap sah. */
export const hpSah = (hp: string) => !hp || (/^[+\d][\d\s.-]*$/.test(hp) && hp.replace(/\D/g, '').length >= 8 && hp.replace(/\D/g, '').length <= 16);

const daftarNama = (xs: string[]) => (xs.length ? xs.slice(0, 6).join(', ') + (xs.length > 6 ? ', …' : '') : '(belum ada)');

// ------------------------------------------------------------------ santri
export const KOLOM_SANTRI = ['ID', 'Nama Santri', 'NIS', 'Marhalah', 'Kelas', 'Tanggal Lahir', 'Asal', 'Nama Wali', 'No HP Wali'];

export interface DataSantriImpor {
  id?: number;
  /** null = NIS tidak diisi (lembaga belum memakai NIS) atau NIS lama dipertahankan. */
  nama: string; kode: string | null; marhalah: RefMarhalah; kelas: RefKelas;
  tanggal_lahir: string | null; asal: string | null; nama_wali: string | null; no_hp_wali: string | null;
}

/** Data santri yang sudah ada (untuk mencocokkan ID/NIS dan mendeteksi baris yang tidak berubah). */
export interface SantriAda {
  id: number; kode?: string | null; nama?: string; status?: string | null;
  marhalah_id?: string | null; kelas_id?: string | null; kelas?: string | null;
  tanggal_lahir?: string | null; asal?: string | null; nama_wali?: string | null; no_hp_wali?: string | null;
}

/**
 * Paket 26: santri dikenali lewat ID atau NIS (cukup salah satu).
 *  - ID → santri itu diperbarui; NIS boleh diisi/diubah selama belum dipakai santri lain.
 *  - NIS saja → santri ber-NIS itu diperbarui.
 *  - Tanpa ID & NIS → santri baru (NIS wajib hanya bila lembaga mewajibkan).
 *  - Santri nonaktif tidak diperbarui lewat impor; baris yang datanya sama persis dilewati.
 */
export function periksaSantri(
  rows: Record<string, unknown>[],
  ref: { marhalah: RefMarhalah[]; kelas: RefKelas[]; santriAda: SantriAda[]; wajibNis?: boolean },
  hitung?: { tidakBerubah: number },
): BarisImpor<DataSantriImpor>[] {
  const hasil: BarisImpor<DataSantriImpor>[] = [];
  rows.forEach((row, i) => {
    const idTeks = ambilKolom(row, 'id', 'id santri', 'id_santri');
    const nama = ambilKolom(row, 'nama santri', 'nama');
    const kode = ambilKolom(row, 'nis', 'nis / kode', 'kode');
    const mTeks = ambilKolom(row, 'marhalah', 'nama marhalah', 'id marhalah', 'marhalah_id');
    const kTeks = ambilKolom(row, 'kelas', 'nama kelas', 'id kelas', 'kelas_id');
    const tglMentah = row['tanggal lahir'] ?? row.tanggal_lahir;
    const tgl = normalTanggal(tglMentah);
    const asal = ambilKolom(row, 'asal');
    const wali = ambilKolom(row, 'nama wali', 'nama_wali');
    const hp = hpSel(row['no hp wali'] ?? row.no_hp_wali);
    const tampil = { ID: idTeks, 'Nama Santri': nama, NIS: kode, Marhalah: mTeks, Kelas: kTeks, 'Tanggal Lahir': tgl || teksSel(tglMentah), Asal: asal, 'Nama Wali': wali, 'No HP Wali': hp };
    const pesan: string[] = [];
    const catatan: string[] = [];
    if (!nama) pesan.push('Nama santri kosong');

    // Santri yang dituju
    let ada: SantriAda | undefined;
    if (idTeks) {
      const id = angkaId(idTeks);
      ada = id === null ? undefined : ref.santriAda.find((s) => Number(s.id) === id);
      if (id === null) pesan.push(`ID "${idTeks}" bukan angka`);
      else if (!ada) pesan.push(`Santri ID ${id} tidak ditemukan. Kosongkan kolom ID untuk santri baru`);
    }
    const pemilikNis = kode ? ref.santriAda.find((s) => s.kode && normNis(s.kode) === normNis(kode)) : undefined;
    if (ada) {
      if (pemilikNis && Number(pemilikNis.id) !== Number(ada.id)) pesan.push(`NIS "${kode}" sudah dipakai ${pemilikNis.nama || 'santri lain'} (ID ${pemilikNis.id})`);
      else if (kode && ada.kode && normNis(ada.kode) !== normNis(kode)) catatan.push(`NIS diubah dari ${ada.kode} ke ${kode}`);
      else if (kode && !ada.kode) catatan.push('NIS baru diisi');
    } else if (!idTeks && pemilikNis) {
      ada = pemilikNis;
    }
    if (!idTeks && !kode && ref.wajibNis) pesan.push('NIS kosong (lembaga mewajibkan NIS untuk santri baru). Isi NIS, atau ID bila memperbarui santri lama');
    if (ada && !statusSantriAktif(ada.status)) pesan.push(`Santri ${ada.nama || ''} (ID ${ada.id}) nonaktif. Aktifkan dulu di Data Santri bila ingin diperbarui`);

    const m = cariMarhalah(ref.marhalah, mTeks);
    if (!mTeks) pesan.push('Marhalah kosong');
    else if (!m) pesan.push(`Marhalah "${mTeks}" tidak ada. Pilihan: ${daftarNama(ref.marhalah.map((x) => x.nama))}`);
    const k = m ? cariKelas(ref.kelas, kTeks, m.id) : undefined;
    if (!kTeks) pesan.push('Kelas kosong');
    else if (m && !k) pesan.push(`Kelas "${kTeks}" tidak ada di marhalah ${m.nama}. Pilihan: ${daftarNama(ref.kelas.filter((x) => !x.marhalah_id || x.marhalah_id === m.id).map((x) => x.nama_kelas))}`);
    if (teksSel(tglMentah) && !tgl) pesan.push('Tanggal lahir tidak dikenali (pakai 2012-05-01 atau 01/05/2012)');
    if (tgl && tgl > new Date().toISOString().slice(0, 10)) pesan.push('Tanggal lahir di masa depan');
    if (!hpSah(hp)) pesan.push(`No HP wali "${hp}" tidak valid`);
    if (pesan.length || !m || !k) { hasil.push({ no: i + 2, status: 'galat', tampil, pesan }); return; }

    const data: DataSantriImpor = {
      id: ada?.id, nama, kode: kode || (ada?.kode ?? null) || null, marhalah: m, kelas: k,
      tanggal_lahir: tgl, asal: asal || null, nama_wali: wali || null, no_hp_wali: hp || null,
    };
    if (ada) {
      const tetap = sama(ada.nama, nama) && sama(ada.kode, data.kode) && String(ada.kelas_id ?? '') === String(k.id)
        && String(ada.marhalah_id ?? '') === String(m.id) && (ada.tanggal_lahir || null) === tgl && sama(ada.asal, asal)
        && sama(ada.nama_wali, wali) && sama(ada.no_hp_wali, hp);
      if (tetap) { if (hitung) hitung.tidakBerubah++; return; }
      hasil.push({ no: i + 2, status: 'perbarui', tampil, pesan: [`Diperbarui (lewat ${idTeks ? 'ID' : 'NIS'})`, ...catatan], data });
      return;
    }
    const kembar = ref.santriAda.filter((s) => statusSantriAktif(s.status) && sama(s.nama, nama) && (String(s.kelas_id ?? '') === String(k.id) || sama(s.kelas, k.nama_kelas)));
    if (kembar.length) catatan.push(`Sudah ada santri bernama ${nama} di kelas ${k.nama_kelas} (ID ${kembar.map((x) => x.id).join(', ')}): kemungkinan data ganda. Isi kolom ID bila maksudnya memperbarui`);
    hasil.push({ no: i + 2, status: 'baru', tampil, pesan: catatan, data });
  });
  // Satu santri/NIS hanya boleh muncul sekali di file
  const perId = tandaiGanda(hasil, (b) => (b.data?.id ? `id:${b.data.id}` : ''), 'Santri yang sama');
  return tandaiGanda(perId, (b) => (b.tampil.NIS ? `nis:${normNis(b.tampil.NIS)}` : ''), 'NIS');
}

// ------------------------------------------------------------------ musammi'
export const KOLOM_MUSAMMI = ['Nama Lengkap', 'Kode', 'ID Santri', 'NIS Santri', 'Marhalah', 'Kelas', 'No HP'];

export interface DataMusammiImpor {
  id?: number; nama: string; kode: string | null; santri_id: number | null;
  marhalah: RefMarhalah | null; kelas: RefKelas | null; no_hp: string | null;
}

export function periksaMusammi(
  rows: Record<string, unknown>[],
  ref: { marhalah: RefMarhalah[]; kelas: RefKelas[]; santri: { id: number; kode?: string | null; nama: string; no_hp_wali?: string | null }[]; musammiAda: { id: number; kode?: string | null; nama: string }[] },
): BarisImpor<DataMusammiImpor>[] {
  const hasil = rows.map((row, i): BarisImpor<DataMusammiImpor> => {
    const nisSantri = ambilKolom(row, 'nis santri');
    const idSantri = ambilKolom(row, 'id santri', 'id_santri');
    // Paket 26: musammi' yang juga santri dikenali lewat ID atau NIS santri
    const cs = cocokSantri(ref.santri, { id: idSantri, nis: nisSantri });
    const s = cs.santri;
    const nama = ambilKolom(row, 'nama lengkap', 'nama') || s?.nama || '';
    const kode = ambilKolom(row, 'kode');
    const mTeks = ambilKolom(row, 'marhalah');
    const kTeks = ambilKolom(row, 'kelas');
    const hp = hpSel(row['no hp'] ?? row.no_hp);
    const tampil = { 'Nama Lengkap': nama, Kode: kode, 'ID Santri': idSantri, 'NIS Santri': nisSantri, Marhalah: mTeks, Kelas: kTeks, 'No HP': hp };
    const pesan: string[] = [];
    if (!nama) pesan.push('Nama kosong');
    if (cs.galat) pesan.push(cs.galat);
    const m = mTeks ? cariMarhalah(ref.marhalah, mTeks) : null;
    if (mTeks && !m) pesan.push(`Marhalah "${mTeks}" tidak ada. Pilihan: ${daftarNama(ref.marhalah.map((x) => x.nama))}`);
    const k = kTeks ? cariKelas(ref.kelas, kTeks, m?.id) : null;
    if (kTeks && !k) pesan.push(`Kelas "${kTeks}" tidak dikenali${m ? ` di marhalah ${m.nama}` : ''}`);
    if (!hpSah(hp)) pesan.push(`No HP "${hp}" tidak valid`);
    if (pesan.length) return { no: i + 2, status: 'galat', tampil, pesan };
    const ada = (kode && ref.musammiAda.find((x) => x.kode && sama(x.kode, kode))) || ref.musammiAda.find((x) => sama(x.nama, nama));
    return {
      no: i + 2, status: ada ? 'perbarui' : 'baru', tampil,
      pesan: ada ? [`Sudah terdaftar (${ada.nama}): data diperbarui`] : [],
      data: { id: ada ? ada.id : undefined, nama, kode: kode || null, santri_id: s?.id ?? null, marhalah: m || null, kelas: k || null, no_hp: hp || s?.no_hp_wali || null },
    };
  });
  return tandaiGanda(hasil, (b) => b.tampil.Kode || b.tampil['Nama Lengkap'], 'Kode/nama');
}

// ------------------------------------------------------------------ musyrif
export const KOLOM_MUSYRIF = ['Nama', 'Marhalah', 'No HP'];
export interface DataMusyrifImpor { id?: number; nama: string; marhalah: RefMarhalah; no_hp: string | null }

export function periksaMusyrif(
  rows: Record<string, unknown>[],
  ref: { marhalah: RefMarhalah[]; musyrifAda: { id: number; nama: string }[] },
): BarisImpor<DataMusyrifImpor>[] {
  const hasil = rows.map((row, i): BarisImpor<DataMusyrifImpor> => {
    const nama = ambilKolom(row, 'nama');
    const mTeks = ambilKolom(row, 'marhalah');
    const hp = hpSel(row['no hp'] ?? row.no_hp);
    const tampil = { Nama: nama, Marhalah: mTeks, 'No HP': hp };
    const pesan: string[] = [];
    if (!nama) pesan.push('Nama kosong');
    const m = cariMarhalah(ref.marhalah, mTeks);
    if (!mTeks) pesan.push('Marhalah kosong');
    else if (!m) pesan.push(`Marhalah "${mTeks}" tidak ada. Pilihan: ${daftarNama(ref.marhalah.map((x) => x.nama))}`);
    if (!hpSah(hp)) pesan.push(`No HP "${hp}" tidak valid`);
    if (pesan.length || !m) return { no: i + 2, status: 'galat', tampil, pesan };
    const ada = ref.musyrifAda.find((x) => sama(x.nama, nama));
    return { no: i + 2, status: ada ? 'perbarui' : 'baru', tampil, pesan: ada ? ['Nama sudah terdaftar: data diperbarui'] : [],
      data: { id: ada?.id, nama, marhalah: m, no_hp: hp || null } };
  });
  return tandaiGanda(hasil, (b) => b.tampil.Nama, 'Nama');
}

// ------------------------------------------------------------------ wali kelas
export const KOLOM_WALI = ['Nama', 'Marhalah', 'Kelas', 'No HP'];
export interface DataWaliImpor { id?: number; nama: string; marhalah: RefMarhalah; kelas: RefKelas; no_hp: string | null }

export function periksaWali(
  rows: Record<string, unknown>[],
  ref: { marhalah: RefMarhalah[]; kelas: RefKelas[]; waliAda: { id: number; nama: string; kelas?: string | null; kelas_id?: string | null }[] },
): BarisImpor<DataWaliImpor>[] {
  const hasil = rows.map((row, i): BarisImpor<DataWaliImpor> => {
    const nama = ambilKolom(row, 'nama');
    const mTeks = ambilKolom(row, 'marhalah');
    const kTeks = ambilKolom(row, 'kelas');
    const hp = hpSel(row['no hp'] ?? row.no_hp);
    const tampil = { Nama: nama, Marhalah: mTeks, Kelas: kTeks, 'No HP': hp };
    const pesan: string[] = [];
    if (!nama) pesan.push('Nama kosong');
    const m = cariMarhalah(ref.marhalah, mTeks);
    if (!mTeks) pesan.push('Marhalah kosong');
    else if (!m) pesan.push(`Marhalah "${mTeks}" tidak ada. Pilihan: ${daftarNama(ref.marhalah.map((x) => x.nama))}`);
    const k = m ? cariKelas(ref.kelas, kTeks, m.id) : undefined;
    if (!kTeks) pesan.push('Kelas kosong');
    else if (m && !k) pesan.push(`Kelas "${kTeks}" tidak ada di marhalah ${m.nama}. Pilihan: ${daftarNama(ref.kelas.filter((x) => !x.marhalah_id || x.marhalah_id === m.id).map((x) => x.nama_kelas))}`);
    if (!hpSah(hp)) pesan.push(`No HP "${hp}" tidak valid`);
    if (pesan.length || !m || !k) return { no: i + 2, status: 'galat', tampil, pesan };
    const ada = ref.waliAda.find((w) => sama(w.nama, nama) && (w.kelas_id ? w.kelas_id === k.id : sama(w.kelas, k.nama_kelas)));
    return { no: i + 2, status: ada ? 'perbarui' : 'baru', tampil, pesan: ada ? ['Sudah terdaftar di kelas ini: data diperbarui'] : [],
      data: { id: ada?.id, nama, marhalah: m, kelas: k, no_hp: hp || null } };
  });
  return tandaiGanda(hasil, (b) => `${b.tampil.Nama}|${b.tampil.Kelas}`, 'Nama & kelas');
}

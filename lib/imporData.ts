/**
 * Paket 10 · pemeriksaan baris impor Data Master (tanpa akses database, mudah diuji).
 * Setiap fungsi menerima baris file (judul kolom huruf kecil, lihat barisKeObjek) dan data referensi,
 * lalu mengembalikan BarisImpor dengan status baru / perbarui / galat dan alasan yang jelas.
 */
import { ambilKolom, hpSel, teksSel } from './excel';
import { tandaiGanda, type BarisImpor } from './pratinjauImpor';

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
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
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
export const KOLOM_SANTRI = ['Nama Santri', 'NIS', 'Marhalah', 'Kelas', 'Tanggal Lahir', 'Asal', 'Nama Wali', 'No HP Wali'];

export interface DataSantriImpor {
  id?: number;
  nama: string; kode: string; marhalah: RefMarhalah; kelas: RefKelas;
  tanggal_lahir: string | null; asal: string | null; nama_wali: string | null; no_hp_wali: string | null;
}

export function periksaSantri(
  rows: Record<string, unknown>[],
  ref: { marhalah: RefMarhalah[]; kelas: RefKelas[]; santriAda: { id: number; kode?: string | null }[] },
): BarisImpor<DataSantriImpor>[] {
  const hasil = rows.map((row, i): BarisImpor<DataSantriImpor> => {
    const nama = ambilKolom(row, 'nama santri', 'nama');
    const kode = ambilKolom(row, 'nis', 'nis / kode', 'kode');
    const mTeks = ambilKolom(row, 'marhalah', 'nama marhalah', 'id marhalah', 'marhalah_id');
    const kTeks = ambilKolom(row, 'kelas', 'nama kelas', 'id kelas', 'kelas_id');
    const tglMentah = row['tanggal lahir'] ?? row.tanggal_lahir;
    const tgl = normalTanggal(tglMentah);
    const asal = ambilKolom(row, 'asal');
    const wali = ambilKolom(row, 'nama wali', 'nama_wali');
    const hp = hpSel(row['no hp wali'] ?? row.no_hp_wali);
    const tampil = { 'Nama Santri': nama, NIS: kode, Marhalah: mTeks, Kelas: kTeks, 'Tanggal Lahir': tgl || teksSel(tglMentah), Asal: asal, 'Nama Wali': wali, 'No HP Wali': hp };
    const pesan: string[] = [];
    if (!nama) pesan.push('Nama santri kosong');
    if (!kode) pesan.push('NIS kosong');
    const m = cariMarhalah(ref.marhalah, mTeks);
    if (!mTeks) pesan.push('Marhalah kosong');
    else if (!m) pesan.push(`Marhalah "${mTeks}" tidak ada. Pilihan: ${daftarNama(ref.marhalah.map((x) => x.nama))}`);
    const k = m ? cariKelas(ref.kelas, kTeks, m.id) : undefined;
    if (!kTeks) pesan.push('Kelas kosong');
    else if (m && !k) pesan.push(`Kelas "${kTeks}" tidak ada di marhalah ${m.nama}. Pilihan: ${daftarNama(ref.kelas.filter((x) => !x.marhalah_id || x.marhalah_id === m.id).map((x) => x.nama_kelas))}`);
    if (teksSel(tglMentah) && !tgl) pesan.push('Tanggal lahir tidak dikenali (pakai 2012-05-01 atau 01/05/2012)');
    if (tgl && tgl > new Date().toISOString().slice(0, 10)) pesan.push('Tanggal lahir di masa depan');
    if (!hpSah(hp)) pesan.push(`No HP wali "${hp}" tidak valid`);
    if (pesan.length || !m || !k) return { no: i + 2, status: 'galat', tampil, pesan };
    const ada = ref.santriAda.find((s) => s.kode && sama(s.kode, kode));
    return {
      no: i + 2, status: ada ? 'perbarui' : 'baru', tampil,
      pesan: ada ? ['NIS sudah terdaftar: data santri diperbarui'] : [],
      data: { id: ada?.id, nama, kode, marhalah: m, kelas: k, tanggal_lahir: tgl, asal: asal || null, nama_wali: wali || null, no_hp_wali: hp || null },
    };
  });
  return tandaiGanda(hasil, (b) => b.tampil.NIS, 'NIS');
}

// ------------------------------------------------------------------ musammi'
export const KOLOM_MUSAMMI = ['Nama Lengkap', 'Kode', 'NIS Santri', 'Marhalah', 'Kelas', 'No HP'];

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
    const idSantriLama = ambilKolom(row, 'id santri', 'id_santri');
    const s = nisSantri ? ref.santri.find((x) => x.kode && sama(x.kode, nisSantri))
      : idSantriLama ? ref.santri.find((x) => String(x.id) === idSantriLama) : undefined;
    const nama = ambilKolom(row, 'nama lengkap', 'nama') || s?.nama || '';
    const kode = ambilKolom(row, 'kode');
    const mTeks = ambilKolom(row, 'marhalah');
    const kTeks = ambilKolom(row, 'kelas');
    const hp = hpSel(row['no hp'] ?? row.no_hp);
    const tampil = { 'Nama Lengkap': nama, Kode: kode, 'NIS Santri': nisSantri || idSantriLama, Marhalah: mTeks, Kelas: kTeks, 'No HP': hp };
    const pesan: string[] = [];
    if (!nama) pesan.push('Nama kosong');
    if ((nisSantri || idSantriLama) && !s) pesan.push(`Santri dengan NIS "${nisSantri || idSantriLama}" tidak ditemukan`);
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

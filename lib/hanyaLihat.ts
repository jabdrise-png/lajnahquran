/**
 * Paket 35 · sesi bantuan "Hanya lihat".
 * Superadmin yang membuka lembaga dalam mode Hanya lihat tidak bisa mengubah data (dijaga database).
 * Modul ini menyembunyikan tombol yang mengubah data dan memberi pesan yang jelas bila tetap ditolak.
 * Sengaja tidak mengimpor modul lain (dipakai juga oleh ramahkanError).
 */

const KUNCI_SESI = 'lajnah_active_support_session_v2';

export const PESAN_HANYA_LIHAT = 'Sesi bantuan ini hanya untuk melihat. Perubahan tidak disimpan.';

/** Apakah perangkat ini sedang dalam sesi bantuan mode Hanya lihat yang masih berlaku? */
export function sesiHanyaLihatAktif(): boolean {
  try {
    const raw = sessionStorage.getItem(KUNCI_SESI);
    if (!raw) return false;
    const s = JSON.parse(raw);
    return s?.mode !== 'read_write' && new Date(s?.expiresAt).getTime() > Date.now();
  } catch {
    return false;
  }
}

// Kata awal tombol yang mengubah data
const KATA_TULIS = [
  'tambah', 'simpan', 'hapus', 'ubah', 'edit', 'impor', 'import', 'unggah', 'arsipkan', 'pulihkan',
  'terbitkan', 'catat', 'naikkan', 'luluskan', 'pindahkan', 'pindah', 'undang', 'cabut', 'tangguhkan',
  'kirim', 'setel', 'aktifkan', 'nonaktifkan', 'jadikan', 'ganti', 'reset', 'hitung', 'buat', 'isi',
  'input', 'tetapkan', 'proses', 'setujui', 'tolak', 'koreksi', 'perbaiki', 'salin ke',
  'tandai', 'kelola', 'buka kembali', 'tutup tahun', 'tutup semester', 'tutup sesi', 'mulai sesi', 'buka sesi', 'akhiri sesi halaqah', 'batalkan setoran', 'putuskan', 'lepas', 'sambungkan', 'remedial',
  'atur format', 'batalkan undangan',
];
// Tombol yang hanya membaca/mengekspor walau diawali kata di atas
const KATA_BACA = /\b(pdf|excel|xlsx|csv|unduh|ekspor|export|cetak|pratinjau|lihat|gambar|png|filter|tampilan|salin tautan|dibaca)\b/i;

/** Apakah label tombol menandakan aksi yang mengubah data? */
export function apakahAksiTulis(label: string | null | undefined): boolean {
  const t = String(label || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (t.startsWith('impor dari')) return true; // "Impor dari Excel/CSV" mengubah data walau memuat kata Excel
  if (!t || KATA_BACA.test(t)) return false;
  return KATA_TULIS.some((k) => t === k || t.startsWith(k + ' '));
}

const TANDA = 'data-disembunyikan-hanya-lihat';
const PEMILIH = 'button, a.btn, [role="button"], [role="menuitem"]';

function labelElemen(el: Element): string {
  return el.getAttribute('aria-label') || (el.textContent || '').trim() || el.getAttribute('title') || '';
}

/** Sembunyikan tombol tulis di dalam `akar`. Mengembalikan jumlah tombol yang baru disembunyikan. */
export function sembunyikanAksiTulis(akar: ParentNode): number {
  let n = 0;
  akar.querySelectorAll(PEMILIH).forEach((el) => {
    if (el.hasAttribute(TANDA) || el.closest('[data-tetap-tampil]')) return;
    if (!apakahAksiTulis(labelElemen(el))) return;
    el.setAttribute(TANDA, '1');
    // Atribut hidden kalah oleh kelas .btn (display:inline-flex), jadi pakai gaya langsung
    (el as HTMLElement).style.setProperty('display', 'none', 'important');
    n += 1;
  });
  return n;
}

/** Kembalikan tombol yang disembunyikan (saat sesi berakhir). */
export function tampilkanKembaliAksiTulis(akar: ParentNode) {
  akar.querySelectorAll(`[${TANDA}]`).forEach((el) => {
    el.removeAttribute(TANDA);
    (el as HTMLElement).style.removeProperty('display');
  });
}

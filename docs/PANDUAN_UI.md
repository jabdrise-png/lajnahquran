# Panduan Tampilan (UI) Lajnah Quran

Satu sumber aturan desain untuk semua layar aplikasi (`/app/*`). Dijaga test `tests/v2/f7b-ui.test.ts`.
Halaman publik (Landing, Editor Website), konsol Superadmin, dan dokumen cetak (raport, buku absensi cetak) punya gaya sendiri.

## 1. Warna

| Peran | Kelas | Nilai |
| --- | --- | --- |
| Merek / tombol utama / tautan | `blue-600` (hover `blue-700`), latar lembut `blue-50` | `#1557D5` |
| Teks utama / sekunder / keterangan | `slate-900` / `slate-600` / `slate-500` | |
| Garis & latar | garis `slate-200` (input `slate-300`), latar halaman `slate-50`, kartu putih | |
| Berhasil / Hadir | `emerald` | |
| Peringatan / Sakit | `amber` | |
| Bahaya / Alpa | `red` | |
| Info / Izin | `blue` | |
| Terlambat | `yellow` (khusus status absensi) | |

Palet `blue` di `tailwind.config.js` sudah diganti ke biru merek, jadi cukup tulis `bg-blue-600`.
**Dilarang:** warna hex di kelas (`bg-[#...]`), `indigo`, `sky`, `green`, `rose`, `gray`.

## 2. Ukuran (UI v2 · aturan baku, dijaga tes)

- **Teks, hanya 4 ukuran:** `text-xs` 12 px (keterangan, badge, kepala tabel), `text-sm` 14 px (isi, tabel, tombol, isian), `text-base` 16 px (judul bagian), `text-xl` 20 px (judul halaman). **Dilarang** `text-2xs`, `text-lg`, `text-2xl` ke atas, `text-[..px]`.
- **Ketebalan:** normal untuk isi, `font-medium` untuk label & tombol, `font-semibold` untuk judul. **Dilarang** `font-bold`, `font-extrabold`, `font-black`.
- **Tinggi kontrol:** tombol, isian, pilihan, filter = 40 px (`btn`, `field`, `kontrol`). Kecil 32 px (`btn-sm`), besar 48 px (`btn-lg`). Pilihan status absensi 44 px.
- **Sudut:** kontrol `rounded-lg` (8 px), kartu/modal/tabel `rounded-xl` (12 px), badge/avatar `rounded-full`. **Dilarang** `rounded-md`, `rounded-2xl`, `rounded-3xl`, `rounded-[..]`.
- **Bayangan:** kartu tanpa bayangan (cukup garis `slate-200`). Hanya yang melayang (menu tarik-turun, modal) memakai `shadow-lg`/`shadow-xl`. **Dilarang** `shadow-xs/sm/md/2xl`, `shadow-[...]`.
- **Ornamen dilarang:** huruf kapital + `tracking-*` untuk label, gradasi, efek melompat/membesar saat disentuh, gelembung ikon berwarna di kartu statistik.
- **Jarak:** kelipatan 4 px. Tepi halaman 24 px (HP 16 px), antarbagian 24 px (`space-y-6`), isi kartu 16–20 px.
- **Ikon:** 16 px di tombol (otomatis lewat `.btn svg`), 20 px di menu samping.
- **Huruf:** Inter. `font-mono` hanya untuk kode.

## 3. Komponen (kelas di `index.css`)

| Kebutuhan | Pakai |
| --- | --- |
| Tombol | `btn btn-primary` (satu per layar/area), `btn btn-secondary` (termasuk "Batal"), `btn btn-soft`, `btn btn-ghost`, `btn btn-danger`, `btn btn-danger-soft`; ukuran `btn-sm` / `btn-lg`; ikon saja `btn-icon` (+ `btn-icon-bahaya` untuk hapus) + `aria-label` |
| Item menu tarik-turun | `menu-item` di dalam wadah `absolute … rounded-xl border bg-white shadow-lg` |
| Input / pilihan / teks panjang | `field` (+ `field-label` untuk label, `field-bantuan` untuk keterangan) |
| Kartu | `card` (+ `card-header` untuk judul, `card-body` untuk isi) |
| Judul | `judul-halaman` (20 px), `deskripsi-halaman`, `judul-bagian` (16 px), `keterangan` (12 px) |
| Label status | `badge badge-hijau / badge-kuning / badge-merah / badge-biru / badge-netral` |
| Tab | wadah `tabs`, tombol `tab` + `tab-aktif` |
| Tabel | `tabel`; agar terbaca di HP tambah `tabel-kartu` dan `data-label="…"` di setiap `<td>` |
| Komponen React | `components/ui/SaaSPrimitives.tsx`: `PageHeader`, `Button`, `Input`, `Select`, `Card`, `StatCard`, `StatusBadge`, `EmptyState`, `LoadingState`, `Modal`, `ConfirmDialog` |

## 3a. Pola "Buku Absensi" untuk filter & tabel (wajib di semua halaman)

**Filter** — satu kartu di atas tabel, tanpa judul kolom:

```tsx
<div className="panel-filter">
  <div className="grid-filter">                                  {/* 1 / 2 / 4 kolom */}
    <label className="kontrol-label"><span>Dari</span><input type="date" className="kontrol-dalam" … /></label>
    <select className="kontrol">…<option value="all">Semua Marhalah</option>…</select>
    <input className="kontrol kontrol-cari" placeholder="Cari nama…" />   {/* ikon cari otomatis */}
  </div>
</div>
```

- Tinggi kontrol 40 px, sudut `rounded-lg`, panah pilihan & ikon cari dari CSS (jangan menambah ikon `absolute`).
- Pilihan "Semua …" menggantikan label; bila nilai tidak jelas tanpa label, pakai `kontrol-label` (label kecil di dalam kotak, mis. "Ujian:", "Dari:").

**Tabel** — kartu putih, kepala abu muda, garis baris halus (tanpa garis kolom):

```tsx
<div className="wadah-tabel">                       {/* + overflow-x-auto bila lebar */}
  <table className="tabel tabel-kartu">            {/* tabel-kartu = jadi kartu di HP; isi data-label di <td> */}
    <thead><tr><th>Nama</th><th className="text-center">Hadir</th></tr></thead>
    <tbody><tr><td>…</td></tr></tbody>
  </table>
</div>
```

- Jangan memberi padding/warna/ukuran huruf pada `th`/`td`/`thead`; cukup perataan (`text-center`/`text-right`) dan lebar (`w-*`, `min-w-*`).
- Toolbar tabel (jumlah data + tombol Ekspor) boleh di dalam `wadah-tabel` di atas tabel.
- Tab halaman selalu `tabs` + `tab`/`tab-aktif` (bukan garis bawah).

## 4. Pola halaman

1. **Judul:** `PageHeader` (judul + deskripsi satu kalimat, tombol di kanan). Tanpa label kapital di atas judul.
2. **Filter** di bawah judul dalam satu baris yang membungkus.
3. **Isi:** kartu / tabel (kartu di HP).
4. **Simpan:** tombol utama di kanan; bilah simpan melayang memakai `pr-20` agar tidak tertutup tombol obrolan.
5. **Memuat:** `LoadingState` ("Memuat data…"); **kosong:** `EmptyState` dengan langkah berikutnya.
6. **Konfirmasi:** hapus/pindah/arsip/terbitkan selalu lewat `konfirmasi()` / `konfirmasiHapus()` (`components/ui/Konfirmasi.tsx`), tidak pernah `window.confirm`.

## 5. Bahasa

- Semua teks bahasa Indonesia: Ekspor/Impor, Unduh, Pratinjau, Memuat…, Simpan, Batal, Hapus.
- Jangan menampilkan nama tabel/kolom/istilah teknis (`student_enrollments`, `snapshot`, `tenant`, `RLS`, `enrollment`). Pakai istilah pengguna: *kelas*, *arsip raport*, *lembaga*.
- Label normal (bukan HURUF KAPITAL), kecuali singkatan.

## 6. Aksesibilitas & HP

- Fokus keyboard terlihat (cincin biru, otomatis dari `index.css`).
- Target sentuh ≥ 40 px (tombol `btn`), tombol status absensi ≥ 44 px.
- Tidak ada geser horizontal di 375 px untuk layar operasional, ujian, dan data master.
- Modal di HP muncul dari bawah (lembar bawah) dan bisa ditutup dengan tombol ✕ atau Escape.

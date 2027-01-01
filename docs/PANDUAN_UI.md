# Panduan Tampilan (UI) Lajnah Quran

Satu sumber aturan desain untuk semua layar aplikasi (`/app/*`). Dijaga test `tests/v2/f7b-ui.test.ts`.
Halaman publik (Landing, Editor Website), konsol Superadmin, dan dokumen cetak (raport, buku absensi cetak) punya gaya sendiri.

## 1. Warna

| Peran | Kelas | Nilai |
| --- | --- | --- |
| Merek / tombol utama / tautan | `blue-600` (hover `blue-700`), latar lembut `blue-50` | `#2F6FE4` |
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

- **Angka utama kartu:** 24 px (`text-2xl font-semibold tabular-nums`), hanya untuk angka di kartu ringkasan (Paket 37).
- **Teks, hanya 4 ukuran:** `text-xs` 12 px (keterangan, badge, kepala tabel), `text-sm` 14 px (isi, tabel, tombol, isian), `text-base` 16 px (judul bagian), `text-xl` 20 px (judul halaman). **Dilarang** `text-2xs`, `text-lg`, `text-3xl` ke atas, `text-[..px]`; `text-2xl` selain untuk angka kartu.
- **Ketebalan:** normal untuk isi, `font-medium` untuk label & tombol, `font-semibold` untuk judul. **Dilarang** `font-bold`, `font-extrabold`, `font-black`.
- **Tinggi kontrol:** tombol, isian, pilihan, filter = 36 px di laptop dan 40 px di HP (`btn`, `field`, `kontrol`). Kecil 32 px (`btn-sm`), besar 48 px (`btn-lg`). Pilihan status absensi 44 px.
- **Sudut:** kontrol `rounded-lg` (10 px), kartu/modal/tabel `rounded-xl` (14 px), bagian dalam tab & menu `rounded-md` (8 px), badge/avatar `rounded-full`. **Dilarang** `rounded-md`, `rounded-2xl`, `rounded-3xl`, `rounded-[..]`.
- **Bayangan:** kartu, isian, tombol sekunder: garis `slate-200` dan bayangan sangat tipis dari kelas bersama (`card`, `btn-secondary`). Hanya yang melayang (menu tarik-turun, modal) memakai `shadow-lg`/`shadow-xl`. **Dilarang** `shadow-xs/sm/md/2xl`, `shadow-[...]`.
- **Ornamen dilarang:** huruf kapital + `tracking-*` untuk label, gradasi, efek melompat/membesar saat disentuh, gelembung ikon berwarna di kartu statistik.
- **Jarak:** kelipatan 4 px. Tepi halaman 24 px (HP 16 px), antarbagian 24 px (`space-y-6`), isi kartu 16–20 px.
- **Ikon:** 16 px di tombol (otomatis lewat `.btn svg`), 16 px di menu samping.
- **Huruf:** Geist (berkas `public/fonts/geist.woff2`); Inter hanya cadangan & dokumen cetak. `font-mono` hanya untuk kode.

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

- Tinggi kontrol 36 px (HP 40 px), sudut `rounded-lg`, panah pilihan & ikon cari dari CSS (jangan menambah ikon `absolute`).
- Pilihan "Semua …" menggantikan label; bila nilai tidak jelas tanpa label, pakai `kontrol-label` (label kecil di dalam kotak, mis. "Ujian:", "Dari:").

**Tabel** — kartu putih, kepala putih berhuruf gelap, garis baris halus (tanpa garis kolom):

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

## 7. Tampilan baru (Paket 37)

- **Warna hemat:** menu, tab, dan bagian aktif memakai abu (`slate`), bukan biru. Biru hanya untuk tombol utama dan tautan. Status yang normal (Aktif, lengkap) cukup teks atau tanpa label; badge berwarna hanya untuk yang perlu diperhatikan.
- **Menu samping:** lebar 272 px, latar `slate-50`, ikon 16 px, tinggi baris 36 px (HP 40 px), `leading-5` agar ekor huruf tidak terpotong.
- **Status Hadir:** hijau sangat tipis (`st-hadir`), tetap berbeda dari yang belum diisi. Terlambat, Izin, Sakit, Alpa lebih menonjol.
- **Filter di HP:** pencarian selalu tampak, filter lain dibungkus `SaringHp` (`components/ui/SaringHp.tsx`) sehingga terlipat di balik tombol "Filter". Laptop tidak berubah.
- **Daftar di HP:** baris ringkas (nama, satu baris keterangan, satu nilai) dalam satu kartu `divide-y`, tabel hanya tampil mulai `md`.
- **Tindakan per baris:** satu menu ⋮ (`MenuLainnya`). Label diawali kata kerja yang dikenal `lib/hanyaLihat.ts` (Ubah, Hapus, Pindah, …) agar tersembunyi pada sesi bantuan "Hanya lihat".
- **Laporan Lembaga:** blok 2-3 kolom di layar lebar (`xl`), satu kolom di bawahnya. Grafik "Kehadiran per kelas" mulai dari 60% dan turun sendiri bila ada kelas di bawahnya. Kualitas hafalan hanya di bagian Kelancaran, di layar dan di PDF.
- **Formulir:** isian bersusun ke bawah; berdampingan hanya untuk pasangan pendek (mis. tanggal mulai dan selesai).

## 8. Gaya shadcn (Paket 37b)

- **Satu tempat pengaturan:** sudut, abu, dan huruf di `tailwind.config.js`; tombol, isian, kartu, tabel, tab di `index.css`. `slate` sudah menjadi abu netral. Jangan menulis hex abu kebiruan (`#64748b`, `#94a3b8`, `#e2e8f0`); pakai `#737373`, `#a1a1a1`, `#e5e5e5`.
- **Fokus:** cincin abu lembut 3 px, bukan biru. Tombol utama tetap biru merek.
- **Kaki dialog:** tombol Batal/Simpan di dalam `Modal` bersama dibungkus `<div className="kaki-dialog">` sebagai elemen terakhir.
- **Isian:** selalu `field` atau `kontrol`; jangan `border-slate-200` tanpa `border`.
- **Daftar pilihan:** tetap `<select>` biasa. Di laptop, peramban yang mendukung menampilkan daftar bersudut bulat (`appearance: base-select`); yang lain dan HP memakai bawaan.
- **Sakelar:** pilihan aktif/nonaktif memakai `<input type="checkbox" className="sakelar">`; kotak centang untuk memilih banyak.
- **Nomor halaman:** `BilahHalaman` atau `NomorHalaman` (`components/ui/TabelData.tsx`).
- **Baris ringkas HP:** `<tr className="baris-ringkas">` dan `data-hp` di tiap `<td>` (a, b, c, d, menu, bawah, sembunyi).

## 9. Paket 38

- **Asisten (chat):** dibuka lewat `bukaAsisten()` dari bilah atas (laptop) atau menu (HP). Tidak ada lagi tombol mengambang, jadi bilah simpan tidak perlu `pr-20`.
- **`tabel-kartu` di HP = baris ringkas:** sel pertama menjadi judul baris, sel lain mengalir kecil di bawahnya dengan `data-label` sebagai keterangan, `data-label="Aksi"` berisi menu ⋮ menempel di kanan. `baris-ringkas` + `data-hp` (Paket 37b) tetap berlaku untuk tata letak khusus.
- **Kepala halaman:** data master memakai satu `ActionDropdown` "Impor / Ekspor", satu tombol utama "Tambah", sisanya di `MenuLainnya`.
- **Kaki dialog:** `kaki-dialog`, Batal di kiri dan tombol utama di kanan. Formulir panjang juga memakainya agar Simpan selalu tampak.
- **Tanggal:** selalu `tanggalId()` (`lib/bisnis.ts`), mis. "31 Des 2026". Jangan menampilkan `2026-12-31`.
- **Kata:** "Ubah" (bukan Edit), "templat" (bukan template), "musammi' utama / pengganti". Judul dialog pendek, huruf besar hanya di awal.
- **Konfirmasi:** ganti semester dan tutup semester lewat `konfirmasi()`.

## 10. Paket 38b

- **Lebar penuh:** isi halaman pengaturan mengikuti lebar kartu, tanpa `max-w-*`. Isian pendek disusun berdampingan dengan grid.
- **Baris pengaturan:** `baris-atur` = judul di kiri (220px), isian di kanan; di HP bertumpuk. Dipakai di Laporan Wali Kelas dan Pengaturan platform.
- **Tombol di dalam tabel:** tetap tulis `btn btn-secondary btn-sm`. Di laptop otomatis tampil tenang (tanpa bingkai), di HP tetap berbingkai.
- **Centang dan pilihan bulat:** biru kalem `#5580C6` dari `index.css`. Tombol utama dan sakelar tetap `#2F6FE4`.
- **Filter:** `panel-filter` + `grid-filter` + `SaringHp`. Tanggal sebaris memakai `kontrol-label kontrol-sebaris`. "Atur ulang" hanya muncul saat ada filter aktif. `FilterBar` sudah dihapus.
- **Merek dan Bantuan:** ada di menu profil, bukan di bawah sidebar.
- **Landing page:** ukuran memakai kelas `lq-*` yang mengikuti lebar wadah (`@container`), bukan jendela, supaya pratinjau HP di Editor Website tetap benar. Jangan memakai `md:`/`lg:` di dalam blok.

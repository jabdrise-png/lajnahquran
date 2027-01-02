# Migrasi Database

Mulai Fase 1, **setiap** perubahan database (tabel, kolom, constraint, fungsi, policy) ditulis sebagai file SQL di folder ini. Jangan mengubah struktur langsung di dashboard Supabase tanpa menyimpan SQL-nya di sini.

## Aturan penamaan

```
YYYY_MM_DD_NN_deskripsi_singkat.sql
contoh: 2026_12_01_01_fix_recitation_revisions_action_check.sql
```

## Isi setiap file

> Mulai Paket 11: **baris terakhir sebelum `commit;` wajib** `select public.catat_migrasi('<nama file>.sql');` dan nama file ditambahkan ke `lib/daftarMigrasi.ts`. Status semua migrasi terlihat di Konsol Superadmin › Audit & kesehatan › Migrasi database (kolom "Dijalankan" di tabel ini tidak perlu diisi lagi).

1. Komentar di baris atas: tujuan, ID bug/fase terkait, dan cara rollback.
2. Bungkus dalam `begin; … commit;`.
3. Buat **idempoten** bila memungkinkan (`if exists`, `if not exists`, `create or replace`).

## Urutan menjalankan

1. Untuk migrasi besar, simpan cadangan struktur (`scripts/dump-production-schema.sh`).
2. Jalankan ke Supabase proyek ini (SQL Editor, atau `psql "$DB_URL" -f database/migrations/<file>.sql`).
3. Uji aplikasi sesuai checklist fase.
4. Catat di tabel di bawah. File yang sama nanti dipakai saat memindahkan v2 ke produksi.

## Riwayat

| File | Fase | Dijalankan |
| --- | --- | --- |
| `2026_11_26_01_fix_recitation_revisions_action_check.sql` | F1 (BUG-01/02) | belum |
| `2026_11_26_02_platform_tenant_stats_rpc.sql` | F1 (BUG-03) | belum |
| `2026_11_26_03_guard_access_grants.sql` | F1 (BUG-04/05) | belum |
| `2026_11_26_04_reason_validation.sql` | F1 (BUG-07/08) | belum |
| `2026_11_27_01_fix_publish_report_card_version.sql` | F1 (temuan test: amandemen raport) | belum |
| `2026_11_27_02_f2_tabel_referensi.sql` | F2 (referensi & peran) | belum |
| `2026_11_27_03_f2_multi_peran.sql` | F2 (multi peran) | belum |
| `2026_11_27_04_f2_santri_dan_nama_marhalah.sql` | F2 (santri, BUG-10) | belum |
| `2026_11_27_05_f2_tabel_v2_pendukung.sql` | F2 (absensi musammi', validasi) | belum |
| `2026_11_27_06_f2_migrasi_data_lama.sql` | F2 (migrasi data lama) | belum |
| `2026_11_27_07_f2_rpc_hanya_v2.sql` | F2 (fungsi hanya V2) | belum |
| `2026_11_27_08_f2_hapus_kolom_kembar.sql` | F2 (kolom kembar) | belum |
| `2026_11_27_09_f2_cabut_akses_tabel_lama.sql` | F2 (cabut akses tabel lama) | belum |
| `2026_11_28_01_f3_mushaf_kelancaran_arah.sql` | F3 (mushaf, Tabel Kelancaran, arah hafalan) | belum |
| `2026_11_28_02_f3_setoran_langsung_sah.sql` | F3 (setoran langsung sah, BUG-12/13) | belum |
| `2026_11_28_03_f3_absensi_tanpa_kunci.sql` | F3 (absensi tanpa kunci, badal, koreksi) | belum |
| `2026_11_29_01_f4_periode_dan_rekap.sql` | F4 (periode, mode halaqah, form & Rekap Periode, total hafalan) | belum |
| `2026_11_29_02_f4_hitung_rekap.sql` | F4 (hitung rekap harian, form evaluasi, pemantauan) | belum |
| `2026_11_29_03_f4_migrasi_evaluasi_lama.sql` | F4 (pindah data evaluasi lama, nilai Silabus Hafalan → `silabus_scores`, cabut akses tabel lama) | belum |
| `2026_11_30_01_f5_ujian_struktur.sql` | F5 (pengaturan raport, rubrik aktif, ujian bulanan, kolom exam_attempts, penguji, catatan raport) | belum |
| `2026_11_30_02_f5_rpc_ujian_raport.sql` | F5 (simpan ujian, komponen raport, terbit raport dijaga server) | belum |
| `2026_11_30_03_f5_migrasi_ujian_lama.sql` | F5 (pindah nilai ujian lama ke exam_attempts, cabut akses tabel lama) | belum |
| `2026_11_30_04_keputusan_f3_f4.sql` | Keputusan 26-11-2026: arah bawaan maju + dua arah, kehadiran rekap selalu dari absensi, koreksi setoran oleh musammi' | belum |
| `2026_12_01_01_f6_telegram_struktur.sql` | F6 (kode Telegram santri, telegram_settings + template, notification_queue, render template) | belum |
| `2026_12_01_02_f6_telegram_fungsi.sql` | F6 (penautan wali, antrian + retry, pesan setoran / progres periode / kehadiran mingguan terjadwal, RPC Admin) | belum |
| `2026_12_02_01_f7_kinerja.sql` | F7 (rpc_setoran_terakhir untuk muat awal 14 hari, indeks setoran terakhir & keanggotaan halaqah) | belum |
| `2026_12_02_02_f7_login_google.sql` | F7 (handle_new_user: pengguna Google/OAuth yang belum diundang tidak lagi membuat lembaga "Ma'had Baru") | belum |
| `2026_12_03_01_f8_bisnis.sql` | F8 (paket & harga diatur Superadmin, pembayaran transfer manual + status langganan, antrean pendaftaran lembaga) | belum |
| `2026_12_03_02_f8_tahun_ditutup.sql` | F8 (tahun ajaran Ditutup = data operasional terkunci; Admin bisa membuka kembali) | belum |
| `2026_12_04_01_t1_jenis_waktu_referensi.sql` | Tahap 1 (jenis halaqah per tahun ajaran + ID referensi, jenis kembar disatukan, jenis tak terpakai dihapus, waktu & jenis selalu dari referensi lembaga, salin jenis dari tahun lalu) | belum |
| `2026_12_04_02_t2_nonaktif_tersembunyi.sql` | Tahap 2 (santri non-aktif otomatis keluar dari keanggotaan halaqah; jadwal bentrok abaikan santri non-aktif) | belum |
| `2026_12_04_03_t5_predikat_per_halaman.sql` | Cek ulang (batas khoto Tabel Kelancaran berlaku per halaman setoran) | belum |
| `2026_12_04_04_cek_ulang_mutasi_kenaikan.sql` | Cek ulang (kenaikan kelas menyimpan nama marhalah apa adanya & status non-aktif; mutasi hanya ke halaqah aktif, tanpa hari ganda) | belum |
| `2026_12_05_01_rpc_dashboard_modular.sql` | Dashboard modular: KPI, kehadiran, dan akademik per bagian | belum |
| `2026_12_06_01_sisi_hafalan.sql` | Posisi hafalan dua ujung: kolom sisi, posisi dari seluruh setoran, belakang lintas surat sesuai urutan baca | belum |
| `2026_12_06_02_bentrok_jenis_dan_raport.sql` | Bentrok santri hanya untuk halaqah sejenis; search_path extensions untuk terbit raport | belum |
| `2026_12_06_03_telegram_tab.sql` | Notifikasi Telegram per tab: ringkasan harian ke grup, kirim terpilih dengan isi yang bisa diubah, progres periode rinci & manual, pesan bebas | belum |
| `2026_12_07_01_halaqah_utama.sql` | Jenis halaqah utama/bukan utama; santri & musammi' di halaqah beda jenis tidak bentrok; halaqah utama dipakai untuk rekap periode, raport & laporan wali | belum |
| `2026_12_07_02_wali_kelas_telegram.sql` | Wali kelas tersambung ke Telegram (kode WK); laporan harian otomatis ke wali kelas (per sesi / sekali sehari) & laporan periode rentang bebas; RPC tren absensi | belum |
| `2026_12_07_03_cms_riwayat.sql` | Editor Website v2: riwayat terbit landing page (pulihkan versi lama), terbit satu transaksi, bucket Storage `landing` (opsional) | belum |
| `2026_12_08_01_hapus_lembaga_kosong.sql` | Konsol Platform: Superadmin menghapus lembaga yang benar-benar kosong (tanpa santri, halaqah, musammi, absensi, setoran, akun aktif); rujukan ikut dibersihkan, profil dilepas | sudah |
| `2026_12_09_01_kinerja_absensi.sql` | Paket 9 (kinerja absensi: policy cepat + indeks) | belum |
| `2026_12_09_02_kesiapan_produksi.sql` | Paket 11 (quran_juz dikunci, riwayat migrasi, galat aplikasi, pemakaian AI, profil) | belum |
| `2026_12_10_01_laporan_mudir.sql` | Paket 13 (Laporan Mudir: kehadiran musammi' per halaqah, rpc_kehadiran_musammi) | belum |
| `2026_12_12_01_kop_laporan.sql` | Paket 14 (kop surat & tanda tangan Laporan Lembaga: tabel kop_laporan + rpc baca/simpan) | belum |
| `2026_12_13_01_pindah_kelas_wali_kelas.sql` | Paket 16 (pindah kelas bertanggal: riwayat_kelas_santri + rpc_pindah_kelas; peran Wali Kelas aktif + rpc_kelas_saya) | belum |
| `2026_12_13_02_undangan_pgcrypto.sql` | Paket 18 (tautan undangan: fungsi pgcrypto ditemukan di skema extensions) | belum |
| `2026_12_13_03_kelas_saya_tanggal_semester.sql` | Paket 19 (Kelas Saya: tanggal semester dari tabel/pengaturan lama/tahun ajaran; periode lama tanpa tahun; awal riwayat kelas) | belum |
| `2026_12_14_01_halaqah_arsip_anggota.sql` | Paket 20 (Kelas Saya hanya santri aktif; arsip halaqah mengeluarkan santri; pulihkan; atur anggota satu jenis satu halaqah) | belum |
| `2026_12_23_01_bentrok_per_tahun_ajaran.sql` | Paket 20a (jadwal bentrok hanya memeriksa halaqah tahun ajaran aktif; halaqah tahun lalu tidak lagi memicu peringatan palsu) | belum |
| `2026_12_23_02_analitik_sesi.sql` | Paket 21 (Analitik: filter jenis halaqah, riwayat absensi per sesi tiga tingkat) | belum |
| `2026_12_23_03_materi_ujian_bulanan.sql` | Paket 24 (materi Ujian Bulanan tersimpan tanpa nilai; pemulihan materi tanpa nilai dari v1) | belum |
| `2026_12_23_04_materi_ujian_semester.sql` | Paket 25 (materi Ujian Semester tersimpan tanpa nilai; khoto kosong tidak lagi dianggap 0; pemulihan dari v1) | belum |
| `2026_12_24_01_nis_opsional_dan_merek.sql` | Paket 26 (NIS opsional kecuali lembaga mewajibkan; organizations.tampilkan_merek; penjaga kolom paket/status/langganan/merek) | belum |
| `2026_12_24_02_paket27_audit.sql` | Paket 27 (audit: antrian pesan per santri, analitik absensi lebih cepat, absensi ringkas, draf website tertutup, rubrik per lembaga, kode verifikasi raport lebih panjang, hapus fungsi rusak) | belum |
| `2026_12_24_03_paket28_nama_singkat.sql` | Paket 28 (UI: kolom `organizations.nama_singkat` untuk judul tab, diisi di Pengaturan › Data Lembaga). Jalankan setelah Paket 27. |
| `2026_12_24_04_paket29_kelas_analitik_predikat.sql` | Paket 29 (kelas santri ikut tahun ajaran aktif + cadangan, analitik: satu santri sekali per sesi & kelengkapan per jenis halaqah, predikat setoran manual). Jalankan setelah Paket 28. |
| `2026_12_25_01_paket30_audit_lanjutan.sql` | Paket 30 (hari halaqah per rekap periode → setara bulan memakai hari, bukan sesi; Beranda: santri di halaqah aktif). Jalankan setelah Paket 29. |
| `2026_12_27_01_paket31_tugas_harian.sql` | Paket 31 (urutan rantai rekap + hitung ulang, anti-ganda setoran, kode Telegram sekali pakai, tugas otomatis harian 06.00 WIB lewat pg_cron/pg_net: mingguan otomatis, rekap pagi wali kelas, sapu antrian, bersih log). Aktifkan pg_cron & pg_net dulu; isi Vault `lq_url_kirim_telegram` & `lq_rahasia_webhook`. Jalankan setelah Paket 30. |
| `2026_12_29_01_paket32_ujian_isian.sql` | Paket 32 (penguji ujian lewat sakelar Ujian bulanan/Ujian semester di Jenis Halaqah; Pemantauan Periode hanya halaqah utama tahun ajaran periode itu; isian bebas yang sudah dijawab tidak bisa dihapus, diarsipkan). Jalankan setelah Paket 31. |
| `2026_12_29_02_paket32_form_setoran.sql` | Paket 32 lanjutan (sisi Depan/Belakang dipilih di form dan dipakai server; ziyadah "mengulang" bila ayat Sampai sebelum Mulai: tidak menambah hafalan/posisi/murojaah; jenis setoran tanpa rentang Al-Qur'an, catatan wajib). Jalankan setelah 2026_12_29_01. |
| `2026_12_30_01_paket33_laporan_lembaga.sql` | Paket 33: `rpc_kehadiran_bulanan` (absensi santri per status & kehadiran musammi' per bulan) untuk Laporan Lembaga satu halaman. Jalankan setelah Paket 32. |
| `2026_12_31_01_paket35_keamanan.sql` | Paket 35: keamanan undangan & hak akses (aktivasi menghapus batas waktu, peran grant tetap, undangan belum diterima tidak bisa dipulihkan), lembaga ditangguhkan benar-benar diblokir (`fn_lembaga_beroperasi`, `rpc_ubah_status_lembaga`, `rpc_ubah_paket_lembaga`), hapus lembaga kosong lebih ketat, sesi bantuan & log audit tidak bisa dipalsukan, `rpc_simpan_pengaturan_platform`, tabel chat, email profil, batas unggah gambar, `fn_cari_user_email`. Jalankan setelah Paket 33. |
| `2027_01_01_01_paket39_landing_publik.sql` | Paket 39: pengunjung yang belum login bisa membaca isi landing page dari Editor Website (kebijakan baca `cms_landing_page` tidak lagi memanggil `is_super_admin()`). Draf tetap hanya untuk Superadmin. |
| `2027_01_02_01_paket40_penilaian_setoran.sql` | 40 | Komponen penilaian setoran yang diatur Admin, satu kelancaran per periode, hubungkan isian lama, variabel pesan {penilaian} |

## Pemeriksaan sebelum migrasi

Folder `database/checks/` berisi kueri **baca-saja** untuk dijalankan sebelum migrasi besar,
mis. `database/checks/f2_preflight.sql` sebelum Fase 2. Semua baris harus `OK`/`INFO`.

## Test otomatis

`npm run test:v2` membangun PostgreSQL di memori dari skema repo lalu menjalankan **semua** file di folder ini
(dua kali, untuk memastikan aman diulang). File baru otomatis ikut diuji dan wajib dicatat di tabel Riwayat.

## Titik awal

- `database/baseline_2026-11.sql` — struktur produksi per November 2026 (dibuat di Fase 0 dengan `scripts/dump-production-schema.sh`).
- File lama (`supabase_saas_v2_migration.sql`, `supabase_v2_1_production_hardening.sql`, dll.) disimpan sebagai arsip; jangan dijalankan ulang ke database yang sudah berjalan.

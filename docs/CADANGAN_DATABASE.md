# Cadangan database (GitHub Actions)

Supabase paket gratis tidak memiliki cadangan otomatis. Workflow `.github/workflows/cadangan-database.yml`
mengambil cadangan **setiap Ahad pukul 22.00 WIB** dan bisa dijalankan **manual kapan saja** (mis. sebelum migrasi).

- Isi: seluruh skema & data `public` (kecuali data yang bisa dibuat ulang: teks Al-Qur'an, antrian Telegram, log galat) + akun login (`auth.users`, `auth.identities`).
- Keamanan: repo ini publik, jadi file cadangan **selalu dienkripsi** (AES-256). Tanpa kata sandi cadangan, file tidak bisa dibaca.
- Masa simpan: 35 hari (± 5 cadangan mingguan).
- Egress: satu kali cadangan ≈ ukuran data (lihat Supabase › Settings › Usage › Database size). Mingguan ≈ 4–5× ukuran data per bulan.

## Menyalakan (sekali saja)

1. Supabase › Project Settings › Database › **Connection string** › pilih **Session pooler** › salin URI, ganti `[YOUR-PASSWORD]` dengan kata sandi database.
2. GitHub › repo › **Settings › Secrets and variables › Actions › New repository secret**:
   - `SUPABASE_DB_URL` = URI dari langkah 1.
   - `BACKUP_PASSPHRASE` = kata sandi panjang buatan Anda. **Simpan juga di pengelola kata sandi**; tanpanya cadangan tidak bisa dibuka.
3. GitHub › tab **Actions › Cadangan database › Run workflow** untuk mencoba. Bila hijau, unduh hasilnya di bagian *Artifacts*.

## Cadangan manual sebelum migrasi

GitHub › Actions › Cadangan database › **Run workflow**. Tunggu hijau (± 1–3 menit), baru jalankan migrasi.

## Membuka & memulihkan

```bash
gpg --decrypt lajnahquran-cadangan-YYYY-MM-DD.tar.gz.gpg | tar -xzf -
# Pulihkan ke proyek Supabase BARU/kosong (jangan ke database yang sedang dipakai):
pg_restore --no-owner --no-privileges -d "<URI database tujuan>" public-YYYY-MM-DD.dump
pg_restore --data-only --no-owner -d "<URI database tujuan>" auth-YYYY-MM-DD.dump
# Lalu jalankan ulang migrasi teks Al-Qur'an (2026_11_27_02, 2026_11_28_01, 2026_11_29_01) bila tabelnya kosong.
```

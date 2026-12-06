# Pengiriman Telegram lewat Supabase Edge Function

Pesan Telegram (setoran, ringkasan harian ke grup, kehadiran mingguan, progres periode, pesan bebas) dibuat
database ke tabel `notification_queue`, lalu dikirim Edge Function **kirim-telegram**. Tidak ada cron dan
tidak terikat hosting aplikasi.

## Pasang sekali

1. **Migrasi**: jalankan `database/migrations/2026_12_06_03_telegram_tab.sql` di SQL Editor.
2. **Edge Function**: Supabase › Edge Functions › *Deploy a new function* › *Via Editor*.
   - Nama: `kirim-telegram`
   - Tempel isi `supabase/functions/kirim-telegram/index.ts`, lalu *Deploy*.
   - Biarkan *Verify JWT* menyala.
3. **Database Webhook**: Supabase › Database › Webhooks › *Create a new hook*.
   - Table: `notification_queue`, Events: **Insert** saja
   - Type: *Supabase Edge Functions* › pilih `kirim-telegram`, Method `POST`
   - Pada HTTP Headers, tambahkan *Authorization* dengan kunci service role (tombol "Add auth header with service key").
4. Token bot tetap diatur di **Pengaturan › Integrasi** (tersimpan di server).

## Cara kerja

- Pesan baru masuk antrian → webhook memanggil fungsi → fungsi mengirim pesan siap milik lembaga itu
  (paling banyak 15 per panggilan, ±25 pesan/detik, mengikuti batas Telegram).
- Gagal sementara (jaringan, 429, 5xx) dicoba lagi di tempat; galat permanen (diblokir wali, bot bukan
  anggota grup) langsung ditandai *Gagal* dan bisa dikirim ulang dari tab Riwayat atau tab terkait.
- Aplikasi juga memanggil fungsi setelah Admin/musammi' mengirim atau menyimpan absensi, sebagai cadangan
  bila webhook belum dipasang.

## Ringkasan harian ke grup

Tab **Ringkasan harian**: isi Chat ID grup (diawali `-100`), tekan *Kirim pesan uji*, lalu nyalakan
*Kirim otomatis*. Ringkasan satu sesi masuk antrian saat absensi **semua halaqah** pada sesi itu (per marhalah
atau gabungan) sudah disimpan. Bila absensi diubah setelah terkirim, barisnya ditandai dan bisa dikirim ulang.

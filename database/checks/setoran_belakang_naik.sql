-- Baca-saja. Jalankan SETELAH 2026_12_06_01_sisi_hafalan.sql.
-- Setoran ziyadah sisi BELAKANG yang lintas surat tetapi tersimpan naik (format lama, sebagian besar
-- hasil migrasi v1). Bentuk ini tidak jelas ayat mana yang disetor di surat paling depan, sehingga
-- halaman/posisi bisa terhitung lebih. Admin cukup mengoreksi setiap baris di daftar setoran:
-- isi ulang sesuai urutan baca (mis. An-Naml 64 sampai Asy-Syu'ara' 39 -> mulai An-Naml 64, sampai Asy-Syu'ara' 39).
select o.name as lembaga, s.nama as santri, e.recitation_date as tanggal,
       public.fn_teks_surat(e.surah_start_no, e.ayah_start, e.surah_end_no, e.ayah_end) as tersimpan,
       e.calculated_pages as halaman, e.id
from public.recitation_entries e
join public.santri s on s.id = e.santri_id
left join public.organizations o on o.id = e.organization_id
where e.status = 'accepted' and e.sisi = 'belakang' and e.surah_start_no < e.surah_end_no
order by o.name, s.nama, e.recitation_date;

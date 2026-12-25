/**
 * Fase 8 · halaman kebijakan privasi singkat (publik, /privasi).
 * Isi mengikuti SPESIFIKASI_V2 bagian 10: isolasi data per lembaga, persetujuan wali oleh lembaga,
 * audit log, backup. Ubah teks di sini bila kebijakan berubah, lalu perbarui TANGGAL_BERLAKU.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export const TANGGAL_BERLAKU = '25 Desember 2026';
/** Paket 30: kontak pengelola & masa simpan — ubah di sini bila berubah (dipakai juga di Syarat Layanan). */
export const KONTAK_WA = '0821-3434-2089';
export const TAUTAN_WA = 'https://wa.me/6282134342089';
export const MASA_SIMPAN_HARI = 90;

const Bagian: React.FC<{ judul: string; children: React.ReactNode }> = ({ judul, children }) => (
  <section className="space-y-2">
    <h2 className="judul-bagian">{judul}</h2>
    <div className="space-y-2 text-base leading-relaxed text-slate-700">{children}</div>
  </section>
);

const KebijakanPrivasiPage: React.FC = () => (
  <div className="min-h-screen bg-slate-100 py-8 px-4">
    <article className="card mx-auto max-w-2xl p-6 sm:p-8 space-y-6">
      <header className="space-y-2">
        <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center"><ShieldCheck className="text-blue-600" /></div>
        <h1 className="text-xl font-semibold text-slate-900">Kebijakan Privasi Lajnah Quran</h1>
        <p className="text-sm text-slate-500">Berlaku sejak {TANGGAL_BERLAKU}</p>
      </header>

      <Bagian judul="1. Data yang kami simpan">
        <p>Lajnah Quran menyimpan data yang dimasukkan lembaga: identitas lembaga, akun pengguna (nama, email, peran), data santri (nama, kelas, NIS, kontak wali), absensi, setoran hafalan, nilai ujian, raport, serta kode penautan Telegram wali.</p>
      </Bagian>

      <Bagian judul="2. Untuk apa data dipakai">
        <p>Hanya untuk menjalankan layanan: mencatat dan melaporkan kegiatan tahfidz, mengirim pesan Telegram kepada wali yang menautkan akunnya, membuat raport dan laporan untuk lembaga. Data tidak dijual dan tidak dipakai untuk iklan.</p>
      </Bagian>

      <Bagian judul="3. Siapa yang bisa melihat">
        <p>Data setiap lembaga terpisah: pengguna satu lembaga tidak bisa melihat data lembaga lain. Di dalam lembaga, akses mengikuti peran (Admin, Musammi', Wali Kelas). Pengelola aplikasi hanya membuka data lembaga lewat sesi bantuan beralasan yang tercatat di log audit.</p>
      </Bagian>

      <Bagian judul="4. Tanggung jawab lembaga">
        <p>Lembaga memastikan sudah memperoleh persetujuan orang tua/wali sebelum mengunggah data santri, dan menjaga kerahasiaan akun penggunanya.</p>
      </Bagian>

      <Bagian judul="5. Keamanan & jejak perubahan">
        <p>Koneksi terenkripsi (HTTPS). Koreksi data, sesi bantuan, dan perubahan pengaturan tercatat di log audit. Cadangan data tersedia atas permintaan lembaga.</p>
      </Bagian>

      <Bagian judul="6. Wali santri & Telegram">
        <p>Wali menerima pesan hanya setelah mengirim kode santri ke bot lembaga, dan bisa berhenti kapan saja dengan mengirim <b>/berhenti</b>.</p>
      </Bagian>

      <Bagian judul="7. Penghapusan data & masa simpan">
        <p>Lembaga dapat meminta ekspor atau penghapusan seluruh datanya kapan saja dengan menghubungi pengelola aplikasi.</p>
        <p>Selama berlangganan, data disimpan selama lembaga memakainya. Setelah berhenti berlangganan, data disimpan paling lama {MASA_SIMPAN_HARI} hari agar bisa diaktifkan kembali, lalu dihapus permanen. Salinan cadangan harian ikut terhapus dalam 7 hari berikutnya.</p>
      </Bagian>

      <Bagian judul="8. Lokasi server">
        <p>Basis data disimpan di server Supabase wilayah Singapura. Fungsi server aplikasi (pengiriman pesan, asisten) dijalankan di Vercel wilayah Singapura; berkas tampilan aplikasi dikirim lewat jaringan Vercel terdekat dengan pengguna. Semua lalu lintas data terenkripsi.</p>
      </Bagian>

      <Bagian judul="9. Asisten AI">
        <p>Fitur bantuan (chat) mengirim pertanyaan yang Anda ketik ke layanan AI Google Gemini untuk dijawab. Data santri, absensi, dan nilai tidak ikut dikirim. Jangan menulis data pribadi santri di kotak chat.</p>
      </Bagian>

      <Bagian judul="10. Bila terjadi kebocoran data">
        <p>Bila terjadi kebocoran data, pengelola memberi tahu Admin lembaga yang terdampak paling lambat 3 × 24 jam sejak diketahui, beserta data apa yang terdampak dan langkah yang diambil, sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.</p>
      </Bagian>

      <Bagian judul="11. Kontak pengelola">
        <p>WhatsApp: <a href={TAUTAN_WA} target="_blank" rel="noopener" className="font-semibold text-blue-700 underline">{KONTAK_WA}</a>. Ketentuan pemakaian layanan untuk lembaga ada di <Link to="/syarat" className="font-semibold text-blue-700 underline">Syarat Layanan</Link>.</p>
      </Bagian>

      <footer className="pt-2 border-t border-slate-200 flex flex-wrap gap-3 justify-between text-sm">
        <span className="text-slate-500">Pertanyaan? WhatsApp pengelola: <a href={TAUTAN_WA} target="_blank" rel="noopener" className="font-medium text-blue-700">{KONTAK_WA}</a></span>
        <Link to="/login" className="font-semibold text-blue-700">Kembali ke halaman masuk</Link>
      </footer>
    </article>
  </div>
);

export default KebijakanPrivasiPage;

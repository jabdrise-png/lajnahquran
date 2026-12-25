/**
 * Paket 30 · Syarat Layanan Lajnah Quran (publik, /syarat): perjanjian antara pengelola aplikasi dan lembaga.
 * Lembaga = pengendali data pribadi; Lajnah Quran = pemroses data (UU No. 27 Tahun 2022).
 * Ubah teks di sini bila ketentuan berubah, lalu perbarui TANGGAL_SYARAT.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { KONTAK_WA, MASA_SIMPAN_HARI, TAUTAN_WA } from './KebijakanPrivasiPage';

export const TANGGAL_SYARAT = '25 Desember 2026';

const Bagian: React.FC<{ judul: string; children: React.ReactNode }> = ({ judul, children }) => (
  <section className="space-y-2">
    <h2 className="judul-bagian">{judul}</h2>
    <div className="space-y-2 text-base leading-relaxed text-slate-700">{children}</div>
  </section>
);

const SyaratLayananPage: React.FC = () => (
  <div className="min-h-screen bg-slate-100 py-8 px-4">
    <article className="card mx-auto max-w-2xl p-6 sm:p-8 space-y-6">
      <header className="space-y-2">
        <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center"><FileText className="text-blue-600" /></div>
        <h1 className="text-xl font-semibold text-slate-900">Syarat Layanan Lajnah Quran</h1>
        <p className="text-sm text-slate-500">Berlaku sejak {TANGGAL_SYARAT}. Dengan mendaftarkan lembaga, Admin lembaga menyetujui syarat berikut atas nama lembaganya.</p>
      </header>

      <Bagian judul="1. Para pihak">
        <p><b>Pengelola</b> adalah pengelola aplikasi Lajnah Quran. <b>Lembaga</b> adalah pondok, ma'had, sekolah, atau rumah tahfidz yang mendaftar dan memakai layanan, diwakili Admin lembaganya.</p>
      </Bagian>

      <Bagian judul="2. Layanan">
        <p>Pengelola menyediakan aplikasi web untuk mencatat absensi halaqah, setoran hafalan, evaluasi, ujian, raport, laporan, dan pesan Telegram kepada wali. Pengelola berusaha menjaga layanan tetap berjalan, tetapi tidak menjamin layanan bebas gangguan; pemeliharaan terjadwal diumumkan lebih dulu bila memungkinkan.</p>
      </Bagian>

      <Bagian judul="3. Peran atas data pribadi">
        <p>Lembaga adalah <b>pengendali data</b>: lembaga yang menentukan data apa yang dimasukkan dan untuk apa. Pengelola adalah <b>pemroses data</b>: pengelola hanya memproses data untuk menjalankan layanan sesuai <Link to="/privasi" className="font-semibold text-blue-700 underline">Kebijakan Privasi</Link>, tidak menjual data, dan tidak memakainya untuk iklan.</p>
      </Bagian>

      <Bagian judul="4. Kewajiban lembaga">
        <ul className="list-disc space-y-1 pl-5">
          <li>Memperoleh persetujuan orang tua atau wali sebelum memasukkan data santri yang masih anak-anak.</li>
          <li>Memasukkan data yang benar dan memperbaikinya bila keliru.</li>
          <li>Menjaga kerahasiaan akun, tidak berbagi kata sandi, dan mencabut akses pengguna yang sudah tidak bertugas.</li>
          <li>Tidak memakai layanan untuk hal yang melanggar hukum.</li>
        </ul>
      </Bagian>

      <Bagian judul="5. Kewajiban pengelola">
        <ul className="list-disc space-y-1 pl-5">
          <li>Memisahkan data setiap lembaga sehingga tidak bisa dilihat lembaga lain.</li>
          <li>Hanya membuka data lembaga lewat sesi bantuan beralasan yang tercatat di log audit.</li>
          <li>Memberi tahu Admin lembaga paling lambat 3 × 24 jam bila terjadi kebocoran data yang menyangkut lembaganya.</li>
          <li>Menyediakan ekspor data atas permintaan lembaga.</li>
        </ul>
      </Bagian>

      <Bagian judul="6. Paket, batas santri, dan pembayaran">
        <p>Harga dan batas jumlah santri aktif mengikuti paket yang dipilih lembaga. Bila jumlah santri aktif melewati batas paket, Admin lembaga mendapat pemberitahuan dan diminta menaikkan paket; layanan tidak dihentikan tiba-tiba. Perubahan harga diberitahukan paling lambat 30 hari sebelum berlaku.</p>
      </Bagian>

      <Bagian judul="7. Berhenti berlangganan">
        <p>Lembaga dapat berhenti kapan saja. Setelah berhenti, data disimpan paling lama {MASA_SIMPAN_HARI} hari agar bisa diaktifkan kembali, lalu dihapus permanen. Lembaga dapat meminta ekspor sebelum penghapusan.</p>
      </Bagian>

      <Bagian judul="8. Batas tanggung jawab">
        <p>Pengelola tidak bertanggung jawab atas kerugian akibat data yang salah dimasukkan lembaga, akun yang dipinjamkan, atau gangguan layanan pihak ketiga (penyedia server, Telegram). Tanggung jawab pengelola paling banyak sebesar biaya langganan tiga bulan terakhir.</p>
      </Bagian>

      <Bagian judul="9. Perubahan syarat">
        <p>Perubahan syarat diumumkan di aplikasi paling lambat 14 hari sebelum berlaku. Memakai layanan sesudah tanggal itu berarti menyetujui perubahan.</p>
      </Bagian>

      <Bagian judul="10. Kontak">
        <p>WhatsApp pengelola: <a href={TAUTAN_WA} target="_blank" rel="noopener" className="font-semibold text-blue-700 underline">{KONTAK_WA}</a>.</p>
      </Bagian>

      <footer className="pt-2 border-t border-slate-200 flex flex-wrap gap-3 justify-between text-sm">
        <Link to="/privasi" className="font-semibold text-blue-700">Kebijakan Privasi</Link>
        <Link to="/login" className="font-semibold text-blue-700">Kembali ke halaman masuk</Link>
      </footer>
    </article>
  </div>
);

export default SyaratLayananPage;

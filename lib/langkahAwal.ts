/**
 * Paket 30 · Langkah awal Admin lembaga baru: 9 langkah persiapan, status dihitung dari data (bukan dicentang manual).
 * Langkah opsional (Telegram) tidak menghalangi "selesai". Kartu hilang bila semua langkah wajib selesai.
 */
export interface DataLangkah {
  orgName?: string | null;
  orgLogo?: string | null;
  tahunAktif?: { id?: number | string; name?: string } | null;
  jumlahKelas: number;
  jumlahSantri: number;
  musammi: { id: number | string; user_id?: string | null }[];
  halaqah: { musammiId?: number | string | null; jumlahAnggota: number; jumlahWaktu: number }[];
  jumlahPeriode: number;
  jumlahTarget: number;
  telegramTersambung: boolean;
  adaAbsensi: boolean;
}

export interface Langkah {
  id: string;
  judul: string;
  ket: string;
  tujuan: string;
  lokasi: string;
  selesai: boolean;
  opsional?: boolean;
  info?: string;
  cara: string[];
  syarat: string;
}

export function hitungLangkah(d: DataLangkah): Langkah[] {
  const pemegang = new Set(d.halaqah.map((h) => (h.musammiId === null || h.musammiId === undefined ? '' : String(h.musammiId))).filter(Boolean));
  const musammiPegang = d.musammi.filter((m) => pemegang.has(String(m.id)));
  const tanpaAkun = (musammiPegang.length ? musammiPegang : d.musammi).filter((m) => !m.user_id).length;
  // Paket 33: cukup minimal satu musammi' punya akun (musammi' lain bisa dibuatkan kapan saja)
  const punyaAkun = d.musammi.filter((m) => m.user_id).length;
  const halaqahSiap = d.halaqah.filter((h) => h.jumlahAnggota > 0 && h.jumlahWaktu > 0 && h.musammiId !== null && h.musammiId !== undefined).length;
  return [
    {
      id: 'profil', judul: 'Profil lembaga & logo', ket: 'Nama, alamat, logo dan kop untuk raport & laporan.',
      tujuan: '/app/settings/profil', lokasi: 'Pengaturan › Profil lembaga',
      selesai: !!(d.orgName && d.orgLogo),
      cara: ['Buka Pengaturan › Profil lembaga.', 'Isi nama resmi, lalu tempel tautan logo (PNG/JPG).', 'Atur Pengaturan › Kop & tanda tangan bila ingin tampil di PDF.'],
      syarat: 'Selesai bila nama dan logo lembaga sudah terisi.',
    },
    {
      id: 'tahun', judul: 'Tahun ajaran & semester', ket: 'Tentukan tahun ajaran aktif dan tanggal semester Ganjil/Genap.',
      tujuan: '/app/academic-years', lokasi: 'Data Master › Tahun Ajaran',
      selesai: !!d.tahunAktif, info: d.tahunAktif?.name || undefined,
      cara: ['Klik Tambah, isi nama (mis. 2026/2027).', 'Isi tanggal mulai dan selesai semester Ganjil dan Genap.', 'Jadikan aktif.'],
      syarat: 'Selesai bila ada tahun ajaran aktif.',
    },
    {
      id: 'kelas', judul: 'Marhalah & kelas', ket: 'Susun jenjang (mis. Wustho, Ulya) dan kelas di tiap jenjang.',
      tujuan: '/app/structure/marhalah', lokasi: 'Data Master › Marhalah & Kelas',
      selesai: d.jumlahKelas > 0, info: d.jumlahKelas ? `${d.jumlahKelas} kelas` : undefined,
      cara: ['Tambahkan marhalah lebih dulu.', 'Tambahkan kelas dan pilih marhalahnya.', 'Nama kelas dipakai saat impor santri, jadi samakan penulisannya.'],
      syarat: 'Selesai bila minimal satu kelas sudah dibuat.',
    },
    {
      id: 'santri', judul: 'Data santri', ket: 'Impor dari Excel: unduh templat, isi, unggah. Bisa ditambah satu per satu.',
      tujuan: '/app/students', lokasi: 'Data Master › Santri',
      selesai: d.jumlahSantri > 0, info: d.jumlahSantri ? `${d.jumlahSantri} santri` : undefined,
      cara: ['Klik Impor, unduh templat Excel.', 'Isi NIS, nama, marhalah, kelas, dan nomor HP wali bila ada.', 'Unggah kembali; periksa baris yang ditandai sebelum menyimpan.'],
      syarat: 'Selesai bila minimal satu santri aktif.',
    },
    {
      id: 'musammi', judul: "Musammi' & akun", ket: "Tambahkan musammi', lalu kirim undangan agar mereka bisa masuk di HP.",
      tujuan: '/app/musammi', lokasi: "Data Master › Musammi'",
      selesai: punyaAkun > 0,
      info: d.musammi.length ? `${d.musammi.length} musammi' · ${punyaAkun} punya akun${tanpaAkun ? ` · ${tanpaAkun} belum` : ''}` : undefined,
      cara: ["Klik Tambah, isi nama dan nomor HP musammi'.", "Klik Buat akun di baris musammi' → tautan undangan tersalin otomatis.", "Kirim tautan lewat WhatsApp; musammi' membuat kata sandi sendiri."],
      syarat: "Selesai bila minimal satu musammi' sudah punya akun. Musammi' lain bisa dibuatkan akun kapan saja.",
    },
    {
      id: 'halaqah', judul: 'Halaqah & anggota', ket: "Buat halaqah, pilih musammi', jadwal waktu (Shubuh, Ashar…), lalu masukkan santri.",
      tujuan: '/app/halaqah', lokasi: 'Data Master › Halaqah',
      selesai: halaqahSiap > 0, info: d.halaqah.length ? `${halaqahSiap} dari ${d.halaqah.length} halaqah siap` : undefined,
      cara: ["Klik Tambah, isi nama, marhalah, jenis, dan waktu halaqah.", "Tugaskan musammi' utama.", 'Tambahkan santri anggota (bisa impor dari Excel).'],
      syarat: "Selesai bila minimal satu halaqah punya musammi', waktu, dan anggota.",
    },
    {
      id: 'target', judul: 'Target & periode evaluasi', ket: 'Target hafalan per kelas dan periode rekap bulanan.',
      tujuan: '/app/targets', lokasi: 'Evaluasi › Target & Periode',
      selesai: d.jumlahPeriode > 0 && d.jumlahTarget > 0,
      info: [d.jumlahPeriode ? `${d.jumlahPeriode} periode` : '', d.jumlahTarget ? `${d.jumlahTarget} target` : ''].filter(Boolean).join(' · ') || undefined,
      cara: ['Buat periode (mis. per bulan) sesuai kalender semester.', 'Isi target hafalan dan murojaah per kelas.', 'Rekap periode terisi otomatis dari setoran harian.'],
      syarat: 'Selesai bila ada periode dan target.',
    },
    {
      id: 'telegram', judul: 'Telegram wali', ket: 'Hubungkan bot agar wali menerima laporan setoran dan rekap.',
      tujuan: '/app/telegram', lokasi: 'Notifikasi Telegram', opsional: true,
      selesai: d.telegramTersambung,
      cara: ['Ikuti panduan di halaman Notifikasi Telegram.', 'Bagikan tautan bot ke wali agar mereka menekan Mulai.', 'Coba kirim satu laporan.'],
      syarat: 'Selesai bila bot Telegram sudah tersambung. Langkah ini boleh dilewati.',
    },
    {
      id: 'absensi', judul: 'Coba absensi pertama', ket: 'Isi satu sesi absensi untuk memastikan semuanya sudah siap.',
      tujuan: '/app/attendance', lokasi: 'Absensi',
      selesai: d.adaAbsensi,
      cara: ['Pilih tanggal dan waktu halaqah.', 'Tandai hadir/izin/sakit/alpa, lalu Simpan.', "Mulai sekarang musammi' bisa mengisinya sendiri dari HP."],
      syarat: 'Selesai bila sudah ada absensi tercatat.',
    },
  ];
}

export const ringkasLangkah = (l: Langkah[]) => {
  const wajib = l.filter((x) => !x.opsional);
  return {
    selesai: l.filter((x) => x.selesai).length,
    total: l.length,
    semuaWajibSelesai: wajib.every((x) => x.selesai),
    berikutnya: l.find((x) => !x.selesai && !x.opsional) || l.find((x) => !x.selesai) || null,
  };
};

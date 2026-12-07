export interface CustomPageSection {
  id: string;
  title?: string;
  subtitle?: string;
  content: string;
  mediaUrl?: string; // Image or youtube link
}

export interface CustomPage {
  id: string;
  slug: string;
  menuTitle: string; // Used in navigation
  title: string;     // Main page title
  subtitle?: string; // Main page subtitle
  sections: CustomPageSection[];
}

export interface LandingPageConfig {
  theme: {
    primaryColor: string;
    logoUrl: string;
    appName: string;
    /** Teks tombol utama di menu atas (tautan sama dengan tombol utama Hero). */
    navCta?: string;
  };
  seo: {
    title: string;
    description: string;
    ogImage: string;
    /** false = halaman depan tidak diindeks Google */
    indeks?: boolean;
  };
  sections: SectionConfig[];
  customPages?: CustomPage[];
  loginPage?: {
    systemStatusText: string;
    quoteText: string;
    authorName: string;
    authorRole: string;
    authorAvatarUrl: string;
    stats: { value: string; label: string }[];
  };
  footer: {

    description: string;
    whatsapp: string;
    instagram: string;
    email?: string;
    /** Nomor yang ditampilkan di footer, mis. 0812-0000-0000 */
    teleponTampil?: string;
  };
}

export interface SectionConfig {
  id: string;
  type: string;
  isVisible: boolean;
  data: any;
}

export const defaultLandingPageConfig: LandingPageConfig = {
  theme: {
    primaryColor: '#1557D5',
    logoUrl: '/logo-lajnah.png',
    appName: 'Lajnah Quran',
    navCta: 'Jadwalkan demo',
  },
  seo: {
    title: 'Lajnah Quran — Aplikasi Setoran Hafalan & Absensi Tahfidz untuk Pondok',
    description:
      "Catat setoran hafalan dan absensi halaqah di HP. Rekap periode, raport, dan laporan wali lewat Telegram tersusun otomatis. Untuk pondok, ma'had & rumah Qur'an.",
    ogImage: '/og-image.png',
  },
  loginPage: {
    systemStatusText: 'Sistem Berjalan Normal',
    quoteText: '"Platform ini mengubah total cara kami mengelola progres hafalan santri. Sangat intuitif, cepat, dan laporannya luar biasa rapi. Benar-benar memangkas jam kerja admin."',
    authorName: 'Ust. Ahmad Fatih',
    authorRole: 'Kepala Tahfidz, PPTQ Al-Ikhlas',
    authorAvatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=UstadzBudi',
    stats: [
      { value: '99.9%', label: 'Uptime Keandalan' },
      { value: '50k+', label: 'Santri Aktif' },
      { value: '120+', label: 'Mitra Pesantren' }
    ]
  },
  sections: [
    {
      id: 'hero',
      type: 'hero',
      isVisible: true,
      data: {
        badgeText: 'Aplikasi manajemen tahfidz · dibuat oleh pengurus lajnah',
        headline: "Musammi' fokus menyimak.\nRekap jadi sendiri.\nWali ikut tenang.",
        subheadline:
          "Lajnah Quran mengganti buku setoran dan Excel rekap dengan satu aplikasi. Musammi' mencatat dalam hitungan detik di HP. Rekap periode, raport, dan laporan wali tersusun otomatis.",
        buttonText: 'Jadwalkan demo gratis',
        buttonLink: 'https://wa.me/6281200000000?text=Assalamu%27alaikum%2C%20saya%20ingin%20jadwalkan%20demo%20Lajnah%20Quran',
        secondaryButtonText: 'Lihat cara kerjanya',
        secondaryButtonLink: '#steps',
        sorotBarisAkhir: true,
        trustPoints: ['Tanpa instal', 'Lancar di HP', 'Dibantu pindah data'],
        visual: 'mockup',
        gambar: '/landing/hero.webp',
      },
    },
    {
      id: 'stats',
      type: 'stats',
      // Angka contoh. Ganti dengan angka asli di Editor Website, lalu tampilkan.
      isVisible: false,
      data: {
        title: 'Sudah dipakai sehari-hari di halaqah sungguhan, bukan sekadar contoh.',
        items: [
          { value: '1.200+', label: 'santri tercatat' },
          { value: '85', label: 'halaqah aktif' },
          { value: '25.000+', label: 'setoran per bulan' },
          { value: '12', label: 'lembaga pengguna' },
        ],
      },
    },
    {
      id: 'features',
      type: 'features',
      isVisible: true,
      data: {
        eyebrow: 'Masalahnya',
        title: 'Halaqah berjalan rapi. Administrasinya yang menguras tenaga.',
        description:
          'Hampir setiap lembaga tahfidz mengalami hal yang sama. Bukan karena kurang semangat, tapi karena alatnya tidak dibuat untuk halaqah.',
        features: [
          { id: '1', icon: 'FileText', title: 'Rekap dikerjakan dua kali', description: 'Setoran ditulis di buku, lalu diketik ulang ke Excel tiap akhir bulan. Salah ketik, salah hitung halaman, lembar hilang.' },
          { id: '2', icon: 'MessageCircle', title: 'Wali menunggu kabar', description: "Wali bertanya lewat WhatsApp pribadi musammi'. Laporan periode datang terlambat dan isinya berbeda-beda." },
          { id: '3', icon: 'Clock', title: "Musammi' kehabisan waktu", description: 'Waktu yang seharusnya untuk menyimak habis untuk mencatat, menghitung, dan menyusun laporan.' },
          { id: '4', icon: 'LineChart', title: 'Pimpinan tidak melihat gambaran', description: 'Halaqah yang tertinggal baru ketahuan saat ujian. Keputusan diambil dari perkiraan, bukan data.' },
        ],
      },
    },
    {
      id: 'comparison',
      type: 'comparison',
      isVisible: true,
      data: {
        eyebrow: 'Sebelum & sesudah',
        title: 'Bedanya terasa sejak pekan pertama',
        beforeLabel: 'Buku setoran & Excel',
        afterLabel: 'Dengan Lajnah Quran',
        rows: [
          { before: 'Ditulis di buku, diketik ulang ke Excel', after: 'Dicatat sekali di HP, langsung tersimpan' },
          { before: 'Jumlah halaman dihitung manual', after: 'Halaman & predikat terhitung otomatis' },
          { before: 'Posisi hafalan sering tertukar', after: 'Posisi depan & belakang tercatat terpisah' },
          { before: 'Rekap bulanan begadang di akhir periode', after: 'Rekap periode terisi sendiri dari setoran harian' },
          { before: 'Wali bertanya satu per satu', after: 'Wali menerima kabar lewat Telegram' },
          { before: 'Data tersebar di banyak berkas', after: 'Satu tempat untuk santri, halaqah, dan riwayat' },
        ],
      },
    },
    {
      id: 'steps',
      type: 'steps',
      isVisible: true,
      data: {
        eyebrow: 'Cara kerja',
        menu: 'Cara kerja',
        title: 'Tiga langkah, setiap hari',
        description: "Tidak ada yang perlu dipelajari lama. Musammi' biasanya sudah lancar setelah satu sesi halaqah.",
        items: [
          { title: 'Absen & catat setoran', description: 'Buka halaqah, tandai kehadiran sekali ketuk, lalu catat setoran tiap santri: jenis, ayat, khoto. Selesai.' },
          { title: 'Rekap terisi sendiri', description: 'Jumlah halaman, predikat, posisi hafalan, dan persentase kehadiran terhitung otomatis menjadi rekap periode.' },
          { title: 'Laporan sampai ke wali', description: 'Setoran, rekap kehadiran, dan laporan periode terkirim ke Telegram wali. Pengurus menerima ringkasan harian di grup.' },
        ],
      },
    },
    {
      id: 'details',
      type: 'details',
      isVisible: true,
      data: {
        eyebrow: 'Fitur',
        menu: 'Fitur',
        title: 'Dibuat untuk cara halaqah benar-benar berjalan',
        description:
          "Bukan aplikasi sekolah umum yang ditambal. Setiap layar mengikuti istilah dan kebiasaan halaqah: ziyadah, murojaah, talqin, khoto kabir & shoghir, badal musammi'.",
        items: [
          {
            id: '1', label: 'Lembar setoran', title: 'Satu setoran, kurang dari 10 detik',
            description: "Ayat mulai sudah terisi dari setoran terakhir. Musammi' cukup menentukan sampai ayat berapa dan jumlah khoto. Halaman dan predikat dihitung server, jadi tidak ada salah hitung.",
            bullets: ['Ziyadah, murojaah, talqin, dan jenis setoran lain sesuai lembaga', 'Lintas surat otomatis, misalnya An-Nas sampai Al-Kafirun', 'Koreksi tercatat lengkap dengan alasannya'],
            visual: 'setoran', imageUrl: '/landing/fitur-setoran.webp',
          },
          {
            id: '2', label: 'Posisi hafalan', title: 'Dua ujung hafalan, tercatat terpisah',
            description: 'Santri yang menghafal dari belakang (An-Nas ke atas) dan dari depan tidak lagi tertukar. Setiap santri punya posisi depan dan belakang sendiri, lengkap dengan total juz.',
            bullets: ['Mendukung urutan surat mundur, ayat tetap naik', 'Total hafalan per santri selalu terbaru', 'Riwayat setoran per santri bisa dilihat kapan saja'],
            visual: 'posisi', imageUrl: '/landing/fitur-posisi.webp',
          },
          {
            id: '3', label: 'Laporan wali', title: 'Wali tahu perkembangan tanpa harus bertanya',
            description: "Bot Telegram lembaga mengirim kabar setoran, rekap kehadiran mingguan, dan laporan periode lengkap dengan penilaian dan catatan musammi'. Admin bisa memilih santri, melihat pratinjau, dan mengubah isi pesan sebelum dikirim.",
            bullets: ['Wali cukup mengirim kode santri ke bot, tanpa membuat akun', 'Ringkasan kehadiran harian ke grup pengurus', 'Riwayat pesan terkirim, gagal, dan dibatalkan'],
            visual: 'telegram', imageUrl: '/landing/fitur-harian.webp',
          },
          {
            id: '4', label: 'Rekap & raport', title: 'Akhir periode tanpa begadang',
            description: "Halaqah mode harian mengisi rekap periode langsung dari setoran dan absensi. Musammi' tinggal menambahkan penilaian dan catatan, lalu raport siap diterbitkan.",
            bullets: ['Penilaian tambahan bisa diatur sendiri oleh lembaga', 'Ekspor ke Excel untuk arsip', 'Draf tersimpan, bisa dilanjutkan kapan saja'],
            visual: 'rekap', imageUrl: '/landing/fitur-laporan.webp',
          },
          {
            id: '5', label: 'Beranda pimpinan', title: 'Gambaran seluruh halaqah dalam satu layar',
            description: 'Kehadiran hari ini, setoran pekan ini, dan halaqah yang perlu perhatian langsung terlihat. Statistik perkembangan per kelas dan per periode tersedia saat dibutuhkan.',
            bullets: ["Absensi santri dan musammi', termasuk badal", 'Filter per marhalah, kelas, dan tahun ajaran', 'Laporan siap cetak untuk rapat'],
            visual: 'beranda', imageUrl: '',
          },
        ],
      },
    },
    {
      id: 'audience',
      type: 'audience',
      isVisible: true,
      data: {
        eyebrow: 'Untuk siapa',
        menu: 'Untuk siapa',
        title: 'Setiap orang di lembaga merasakan manfaatnya',
        items: [
          { title: 'Mudir & pimpinan', description: 'Keputusan berdasarkan data, bukan perkiraan.', bullets: ['Capaian seluruh halaqah sekilas', 'Laporan untuk rapat & yayasan', 'Nilai tambah di mata wali'] },
          { title: 'Koordinator lajnah', description: 'Tidak lagi mengumpulkan rekap dari banyak tangan.', bullets: ['Rekap periode otomatis', "Jadwal & badal musammi'", 'Kirim laporan wali sekaligus'] },
          { title: "Musammi'", description: 'Lebih banyak waktu untuk menyimak.', bullets: ['Catat setoran dalam detik', 'Absensi sekali ketuk', 'Riwayat santri selalu di tangan'] },
          { title: 'Wali santri', description: 'Ikut mendampingi hafalan anak dari rumah.', bullets: ['Kabar setoran lewat Telegram', 'Rekap kehadiran mingguan', 'Laporan periode yang lengkap'] },
        ],
      },
    },
    {
      id: 'security',
      type: 'security',
      isVisible: true,
      data: {
        eyebrow: 'Keamanan data',
        title: 'Data santri adalah amanah. Kami menjaganya.',
        description: 'Setiap lembaga punya ruang data sendiri. Hanya orang yang Anda beri akses yang bisa melihat dan mengubahnya.',
        items: [
          { title: 'Terpisah per lembaga', description: 'Data lembaga Anda tidak bercampur dengan lembaga lain.' },
          { title: 'Akses per peran', description: "Admin, musammi', dan pimpinan melihat sesuai tugasnya." },
          { title: 'Jejak perubahan', description: 'Koreksi setoran dan absensi tercatat beserta alasannya.' },
          { title: 'Token di server', description: 'Kunci bot Telegram tidak pernah tampil di browser.' },
        ],
      },
    },
    {
      id: 'testimonials',
      type: 'testimonials',
      // Testimoni contoh. Ganti dengan kutipan asli (dengan izin), lalu tampilkan.
      isVisible: false,
      data: {
        eyebrow: 'Kata pengguna',
        title: 'Dari pengurus, untuk pengurus',
        testimonials: [
          { id: '1', quote: 'Contoh testimoni: rekap akhir bulan yang dulu dua hari sekarang tinggal diperiksa.', name: 'Nama Pengguna', role: 'Koordinator Lajnah, Nama Lembaga' },
          { id: '2', quote: 'Contoh testimoni: wali jadi jarang bertanya karena kabar setoran sudah sampai sendiri.', name: 'Nama Pengguna', role: "Musammi', Nama Lembaga" },
          { id: '3', quote: 'Contoh testimoni: kami bisa melihat halaqah yang tertinggal sebelum ujian.', name: 'Nama Pengguna', role: 'Mudir, Nama Lembaga' },
        ],
      },
    },
    {
      id: 'pricing',
      type: 'pricing',
      isVisible: true,
      data: {
        eyebrow: 'Harga',
        menu: 'Harga',
        title: 'Lebih murah dari waktu yang terbuang untuk rekap',
        description: "Satu harga per bulan untuk seluruh lembaga. Tidak dihitung per musammi', tidak ada biaya tersembunyi.",
        plans: [
          {
            id: '1',
            name: 'Standar',
            description: '',
            currency: 'Rp',
            price: '200.000',
            period: '/bulan',
            yearlyText: 'atau Rp2.000.000 / tahun, gratis 2 bulan',
            capacityLabel: 'Sampai 300 santri',
            features: ["Semua fitur Admin, musammi' & wali", "Musammi' dan halaqah tanpa batas", 'Bot Telegram lembaga', 'Bantuan pindah data dari Excel', "Pelatihan musammi' (1 sesi online)"],
            buttonText: 'Jadwalkan demo',
            buttonLink: 'https://wa.me/6281200000000?text=Assalamu%27alaikum%2C%20saya%20tertarik%20paket%20Standar',
            isRecommended: false,
          },
          {
            id: '2',
            name: 'Lembaga Besar',
            description: '',
            currency: 'Rp',
            price: '375.000',
            period: '/bulan',
            yearlyText: 'atau Rp3.750.000 / tahun, gratis 2 bulan',
            capacityLabel: 'Tanpa batas santri',
            features: ['Semua yang ada di Standar', 'Banyak marhalah & tahun ajaran', 'Ringkasan harian ke grup pengurus', 'Pendampingan 30 hari pertama', 'Prioritas bantuan'],
            buttonText: 'Jadwalkan demo',
            buttonLink: 'https://wa.me/6281200000000?text=Assalamu%27alaikum%2C%20saya%20tertarik%20paket%20Lembaga%20Besar',
            isRecommended: true,
            recommendedLabel: 'Pondok besar',
          },
        ],
      },
    },
    {
      id: 'guarantee',
      type: 'guarantee',
      // Garansi contoh. Isi syarat yang benar-benar berlaku, lalu tampilkan.
      isVisible: false,
      data: {
        title: 'Garansi 30 hari uang kembali (contoh)',
        description: 'Contoh: jika dalam 30 hari pertama aplikasi tidak cocok, biaya langganan dikembalikan penuh.',
      },
    },
    {
      id: 'onboarding',
      type: 'onboarding',
      isVisible: true,
      data: {
        eyebrow: 'Mulai',
        title: 'Siap dipakai dalam sepekan, kami dampingi',
        description: 'Anda tidak perlu menyiapkan apa pun selain data santri yang sudah ada.',
        items: [
          { when: 'Hari 1', title: 'Demo & diskusi', description: 'Kami tunjukkan alurnya dan menyesuaikan dengan cara halaqah Anda.' },
          { when: 'Hari 2–3', title: 'Pindah data', description: 'Kirim berkas Excel santri dan halaqah, kami bantu memasukkannya tanpa biaya tambahan.' },
          { when: 'Hari 4', title: "Pelatihan musammi'", description: 'Satu sesi online, langsung praktik di halaqah.' },
          { when: 'Pekan 1', title: 'Berjalan penuh', description: 'Setoran harian, laporan wali, dan rekap mulai berjalan. Kami dampingi 30 hari pertama.' },
        ],
      },
    },
    {
      id: 'faq',
      type: 'faq',
      isVisible: true,
      data: {
        eyebrow: 'Tanya jawab',
        menu: 'Tanya jawab',
        title: 'Yang sering ditanyakan sebelum mulai',
        items: [
          { question: 'Perlu memasang aplikasi?', answer: 'Tidak. Buka lewat browser di HP atau laptop. Bisa juga ditambahkan ke layar utama HP agar terasa seperti aplikasi.' },
          { question: "Musammi' kami tidak terbiasa dengan teknologi. Apakah sulit?", answer: 'Lembar setoran dibuat sesederhana mungkin: pilih santri, tentukan ayat, simpan. Satu sesi pelatihan biasanya cukup.' },
          { question: 'Bagaimana memindahkan data lama dari Excel?', answer: 'Kirim berkas Excel santri dan halaqah Anda. Tim kami membantu memasukkannya tanpa biaya tambahan.' },
          { question: 'Wali harus punya akun?', answer: 'Tidak. Wali cukup mengirim kode santri ke bot Telegram lembaga satu kali, lalu menerima laporan otomatis.' },
          { question: 'Bisakah disesuaikan dengan jenis setoran dan penilaian lembaga kami?', answer: 'Bisa. Jenis setoran, tabel kelancaran, waktu halaqah, dan isian penilaian periode diatur sendiri oleh Admin.' },
          { question: 'Bagaimana kalau santri melewati batas paket?', answer: 'Hubungi kami lewat WhatsApp. Kami bantu pindah ke paket yang sesuai.' },
          { question: 'Bagaimana cara bayar?', answer: 'Hubungi kami lewat WhatsApp untuk rincian pembayaran.' },
          { question: 'Kalau kami berhenti berlangganan, datanya bagaimana?', answer: 'Hubungi kami lewat WhatsApp untuk pengaturan langganan dan data Anda.' },
        ],
      },
    },
    {
      id: 'cta',
      type: 'cta',
      isVisible: true,
      data: {
        title: 'Lihat langsung bagaimana halaqah Anda akan berjalan',
        description:
          "Demo 30 menit memakai data contoh. Kami tunjukkan alur musammi', Admin, dan laporan wali, lalu menjawab pertanyaan Anda. Gratis, tanpa kewajiban berlangganan.",
        buttonText: 'Jadwalkan demo via WhatsApp',
        buttonLink: 'https://wa.me/6281200000000?text=Assalamu%27alaikum%2C%20saya%20ingin%20jadwalkan%20demo%20Lajnah%20Quran',
        secondaryButtonText: '',
        secondaryButtonLink: '',
        note: '0812-0000-0000 · biasanya dibalas di hari yang sama',
      },
    },
  ],
  footer: {
    description: "Aplikasi manajemen tahfidz untuk pondok, ma'had, dan lembaga Al-Qur'an.",
    whatsapp: 'https://wa.me/6281200000000',
    instagram: 'https://instagram.com/',
    email: 'halo@lajnahquran.web.id',
    teleponTampil: '0812-0000-0000',
  },
};

/** Nama bagian untuk Editor Website. */
export const NAMA_BAGIAN: Record<string, string> = {
  hero: 'Hero',
  stats: 'Angka pengguna',
  features: 'Masalah',
  comparison: 'Sebelum & sesudah',
  steps: 'Cara kerja',
  details: 'Fitur',
  audience: 'Untuk siapa',
  security: 'Keamanan data',
  testimonials: 'Testimoni',
  pricing: 'Harga',
  guarantee: 'Garansi',
  onboarding: 'Langkah mulai',
  faq: 'Tanya jawab',
  cta: 'Ajakan penutup',
};

/** Isi contoh bawaan satu bagian (untuk tombol "Pakai isi contoh"). */
export const isiContohBagian = (id: string): SectionConfig | undefined => {
  const s = defaultLandingPageConfig.sections.find((x) => x.id === id);
  return s ? JSON.parse(JSON.stringify(s)) : undefined;
};

/** Logo bawaan lama (gambar luar) yang masih tersimpan di CMS diganti logo Lajnah Quran yang baru. */
const LOGO_LAMA = ['i.ibb.co.com/KcYyzZRz/', 'i.pinimg.com/736x/a9/ce/9e/'];
export const logoAplikasi = (url?: string | null): string =>
  !url || LOGO_LAMA.some((l) => url.includes(l)) ? '/logo-lajnah.png' : url;

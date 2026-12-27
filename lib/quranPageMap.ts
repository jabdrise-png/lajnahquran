/**
 * Master Data & Coordinate Engine Mushaf Standar Madinah (604 Halaman, 15 Baris)
 * 114 Surat, 6.236 Ayat, 30 Juz
 *
 * Digunakan untuk:
 * 1. Menentukan posisi presisi (Halaman, Juz, Baris Awal, Baris Akhir) setiap ayat
 * 2. Menghitung akumulasi hafalan rute mundur (An-Nas s.d Target Surat & Ayat) dengan akurasi 100%
 * 3. Menghitung akumulasi hafalan rute maju (Al-Fatihah s.d Target Surat & Ayat)
 * 4. Rincian ketercapaian per juz (misal: Juz 30-23 FULL, Juz 22 70%, Juz 21 0.5 halaman)
 * 5. Menghitung setoran Ziyadah Bersih vs Pengulangan/Remidi/Murojaah tanpa duplikasi
 */

export interface QuranAyahCoordinate {
  surah: number;        // Nomor surat (1 - 114)
  ayah: number;         // Nomor ayat
  page: number;         // Nomor halaman mushaf (1 - 604)
  juz: number;          // Nomor Juz (1 - 30)
  startLine: number;    // Baris awal ayat pada halaman tersebut (1 - 15)
  endLine: number;      // Baris akhir ayat pada halaman tersebut (1 - 15)
  line: number;         // Alias posisi baris penanda ayat selesai (endLine)
}

export interface QuranSurahInfo {
  id: number;           // 1 - 114
  name: string;         // Nama latin (misal 'Al-Ahzab')
  arabic: string;       // Nama Arab (misal 'الأحزاب')
  totalAyah: number;    // Jumlah ayat
  startPage: number;    // Halaman awal surat
  endPage: number;      // Halaman akhir surat
  startJuz: number;     // Juz awal surat
  endJuz: number;       // Juz akhir surat
  startLine: number;    // Baris awal surat di halaman pertama (1 - 15)
  endLine: number;      // Baris akhir surat di halaman terakhir (1 - 15)
}

export interface QuranJuzInfo {
  juz: number;          // 1 - 30
  name: string;         // Nama Juz (misal 'Juz 21', 'Juz 30 (Amma)')
  startSurah: number;
  startAyah: number;
  startPage: number;
  endSurah: number;
  endAyah: number;
  endPage: number;
  totalPages: number;   // Total halaman fisik juz ini
}

export interface JuzBreakdownItem {
  juz: number;
  name: string;
  status: 'FULL' | 'PARTIAL' | 'EMPTY';
  pagesMemorized: number;
  totalPages: number;
  percentage: number;
  ayahRangeDescription: string;
}

export interface HafalanCalculationResult {
  direction: 'backward' | 'forward';
  targetSurah: number;
  targetSurahName: string;
  targetAyah: number;
  targetPage: number;
  targetLine: number;
  targetJuz: number;
  totalHalaman: number;        // Total halaman desimal presisi
  totalJuzDecimal: number;     // Total juz desimal presisi
  totalAyat: number;           // Jumlah ayat yang dihafal
  juzBreakdown: JuzBreakdownItem[];
  surahRangeDesc: string;
}

export interface HafalanRangeResult {
  startSurah: number;
  startAyah: number;
  endSurah: number;
  endAyah: number;
  startPage: number;
  startLine: number;
  endPage: number;
  endLine: number;
  totalHalaman: number;
  totalJuzDecimal: number;
  totalAyat: number;
}

// Master Data Surat (114 Surat)
export const SURAHS_DATA: QuranSurahInfo[] = [
  {
    "id": 1,
    "name": "Al-Fatihah",
    "arabic": "الفاتحة",
    "totalAyah": 7,
    "startPage": 1,
    "endPage": 1,
    "startJuz": 1,
    "endJuz": 1,
    "startLine": 2,
    "endLine": 8
  },
  {
    "id": 2,
    "name": "Al-Baqarah",
    "arabic": "البقرة",
    "totalAyah": 286,
    "startPage": 2,
    "endPage": 49,
    "startJuz": 1,
    "endJuz": 3,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 3,
    "name": "Ali 'Imran",
    "arabic": "آل عمران",
    "totalAyah": 200,
    "startPage": 50,
    "endPage": 76,
    "startJuz": 3,
    "endJuz": 4,
    "startLine": 3,
    "endLine": 14
  },
  {
    "id": 4,
    "name": "An-Nisa'",
    "arabic": "النساء",
    "totalAyah": 176,
    "startPage": 77,
    "endPage": 106,
    "startJuz": 4,
    "endJuz": 6,
    "startLine": 2,
    "endLine": 5
  },
  {
    "id": 5,
    "name": "Al-Ma'idah",
    "arabic": "المائدة",
    "totalAyah": 120,
    "startPage": 106,
    "endPage": 127,
    "startJuz": 6,
    "endJuz": 7,
    "startLine": 8,
    "endLine": 15
  },
  {
    "id": 6,
    "name": "Al-An'am",
    "arabic": "الأنعام",
    "totalAyah": 165,
    "startPage": 128,
    "endPage": 150,
    "startJuz": 7,
    "endJuz": 8,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 7,
    "name": "Al-A'raf",
    "arabic": "الأعراف",
    "totalAyah": 206,
    "startPage": 151,
    "endPage": 176,
    "startJuz": 8,
    "endJuz": 9,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 8,
    "name": "Al-Anfal",
    "arabic": "الأنفال",
    "totalAyah": 75,
    "startPage": 177,
    "endPage": 186,
    "startJuz": 9,
    "endJuz": 10,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 9,
    "name": "At-Taubah",
    "arabic": "التوبة",
    "totalAyah": 129,
    "startPage": 187,
    "endPage": 207,
    "startJuz": 10,
    "endJuz": 11,
    "startLine": 2,
    "endLine": 15
  },
  {
    "id": 10,
    "name": "Yunus",
    "arabic": "يونس",
    "totalAyah": 109,
    "startPage": 208,
    "endPage": 221,
    "startJuz": 11,
    "endJuz": 11,
    "startLine": 2,
    "endLine": 6
  },
  {
    "id": 11,
    "name": "Hud",
    "arabic": "هود",
    "totalAyah": 123,
    "startPage": 221,
    "endPage": 235,
    "startJuz": 11,
    "endJuz": 12,
    "startLine": 9,
    "endLine": 8
  },
  {
    "id": 12,
    "name": "Yusuf",
    "arabic": "يوسف",
    "totalAyah": 111,
    "startPage": 235,
    "endPage": 248,
    "startJuz": 12,
    "endJuz": 13,
    "startLine": 11,
    "endLine": 15
  },
  {
    "id": 13,
    "name": "Ar-Ra'd",
    "arabic": "الرعد",
    "totalAyah": 43,
    "startPage": 249,
    "endPage": 255,
    "startJuz": 13,
    "endJuz": 13,
    "startLine": 3,
    "endLine": 2
  },
  {
    "id": 14,
    "name": "Ibrahim",
    "arabic": "إبراهيم",
    "totalAyah": 52,
    "startPage": 255,
    "endPage": 261,
    "startJuz": 13,
    "endJuz": 13,
    "startLine": 5,
    "endLine": 15
  },
  {
    "id": 15,
    "name": "Al-Hijr",
    "arabic": "الحجر",
    "totalAyah": 99,
    "startPage": 262,
    "endPage": 267,
    "startJuz": 14,
    "endJuz": 14,
    "startLine": 3,
    "endLine": 6
  },
  {
    "id": 16,
    "name": "An-Nahl",
    "arabic": "النحل",
    "totalAyah": 128,
    "startPage": 267,
    "endPage": 281,
    "startJuz": 14,
    "endJuz": 14,
    "startLine": 9,
    "endLine": 15
  },
  {
    "id": 17,
    "name": "Al-Isra'",
    "arabic": "الإسراء",
    "totalAyah": 111,
    "startPage": 282,
    "endPage": 293,
    "startJuz": 15,
    "endJuz": 15,
    "startLine": 3,
    "endLine": 9
  },
  {
    "id": 18,
    "name": "Al-Kahf",
    "arabic": "الكهف",
    "totalAyah": 110,
    "startPage": 293,
    "endPage": 304,
    "startJuz": 15,
    "endJuz": 16,
    "startLine": 12,
    "endLine": 15
  },
  {
    "id": 19,
    "name": "Maryam",
    "arabic": "مريم",
    "totalAyah": 98,
    "startPage": 305,
    "endPage": 312,
    "startJuz": 16,
    "endJuz": 16,
    "startLine": 3,
    "endLine": 4
  },
  {
    "id": 20,
    "name": "Ta Ha",
    "arabic": "طه",
    "totalAyah": 135,
    "startPage": 312,
    "endPage": 321,
    "startJuz": 16,
    "endJuz": 16,
    "startLine": 7,
    "endLine": 15
  },
  {
    "id": 21,
    "name": "Al-Anbiya'",
    "arabic": "الأنبياء",
    "totalAyah": 112,
    "startPage": 322,
    "endPage": 331,
    "startJuz": 17,
    "endJuz": 17,
    "startLine": 3,
    "endLine": 14
  },
  {
    "id": 22,
    "name": "Al-Hajj",
    "arabic": "الحج",
    "totalAyah": 78,
    "startPage": 332,
    "endPage": 341,
    "startJuz": 17,
    "endJuz": 17,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 23,
    "name": "Al-Mu'minun",
    "arabic": "المؤمنون",
    "totalAyah": 118,
    "startPage": 342,
    "endPage": 349,
    "startJuz": 18,
    "endJuz": 18,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 24,
    "name": "An-Nur",
    "arabic": "النور",
    "totalAyah": 64,
    "startPage": 350,
    "endPage": 359,
    "startJuz": 18,
    "endJuz": 18,
    "startLine": 2,
    "endLine": 10
  },
  {
    "id": 25,
    "name": "Al-Furqan",
    "arabic": "الفرقان",
    "totalAyah": 77,
    "startPage": 359,
    "endPage": 366,
    "startJuz": 18,
    "endJuz": 19,
    "startLine": 13,
    "endLine": 14
  },
  {
    "id": 26,
    "name": "Asy-Syu'ara'",
    "arabic": "الشعراء",
    "totalAyah": 227,
    "startPage": 367,
    "endPage": 376,
    "startJuz": 19,
    "endJuz": 19,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 27,
    "name": "An-Naml",
    "arabic": "النمل",
    "totalAyah": 93,
    "startPage": 377,
    "endPage": 385,
    "startJuz": 19,
    "endJuz": 20,
    "startLine": 2,
    "endLine": 7
  },
  {
    "id": 28,
    "name": "Al-Qasas",
    "arabic": "القصص",
    "totalAyah": 88,
    "startPage": 385,
    "endPage": 396,
    "startJuz": 20,
    "endJuz": 20,
    "startLine": 10,
    "endLine": 7
  },
  {
    "id": 29,
    "name": "Al-'Ankabut",
    "arabic": "العنكبوت",
    "totalAyah": 69,
    "startPage": 396,
    "endPage": 404,
    "startJuz": 20,
    "endJuz": 21,
    "startLine": 10,
    "endLine": 9
  },
  {
    "id": 30,
    "name": "Ar-Rum",
    "arabic": "الروم",
    "totalAyah": 60,
    "startPage": 404,
    "endPage": 410,
    "startJuz": 21,
    "endJuz": 21,
    "startLine": 12,
    "endLine": 15
  },
  {
    "id": 31,
    "name": "Luqman",
    "arabic": "لقمان",
    "totalAyah": 34,
    "startPage": 411,
    "endPage": 414,
    "startJuz": 21,
    "endJuz": 21,
    "startLine": 3,
    "endLine": 14
  },
  {
    "id": 32,
    "name": "As-Sajdah",
    "arabic": "السجدة",
    "totalAyah": 30,
    "startPage": 415,
    "endPage": 417,
    "startJuz": 21,
    "endJuz": 21,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 33,
    "name": "Al-Ahzab",
    "arabic": "الأحزاب",
    "totalAyah": 73,
    "startPage": 418,
    "endPage": 427,
    "startJuz": 21,
    "endJuz": 22,
    "startLine": 2,
    "endLine": 15
  },
  {
    "id": 34,
    "name": "Saba'",
    "arabic": "سبإ",
    "totalAyah": 54,
    "startPage": 428,
    "endPage": 434,
    "startJuz": 22,
    "endJuz": 22,
    "startLine": 3,
    "endLine": 7
  },
  {
    "id": 35,
    "name": "Fatir",
    "arabic": "فاطر",
    "totalAyah": 45,
    "startPage": 434,
    "endPage": 440,
    "startJuz": 22,
    "endJuz": 22,
    "startLine": 10,
    "endLine": 3
  },
  {
    "id": 36,
    "name": "Ya Sin",
    "arabic": "يس",
    "totalAyah": 83,
    "startPage": 440,
    "endPage": 445,
    "startJuz": 22,
    "endJuz": 23,
    "startLine": 6,
    "endLine": 14
  },
  {
    "id": 37,
    "name": "As-Saffat",
    "arabic": "الصافات",
    "totalAyah": 182,
    "startPage": 446,
    "endPage": 452,
    "startJuz": 23,
    "endJuz": 23,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 38,
    "name": "Sad",
    "arabic": "ص",
    "totalAyah": 88,
    "startPage": 453,
    "endPage": 458,
    "startJuz": 23,
    "endJuz": 23,
    "startLine": 2,
    "endLine": 3
  },
  {
    "id": 39,
    "name": "Az-Zumar",
    "arabic": "الزمر",
    "totalAyah": 75,
    "startPage": 458,
    "endPage": 467,
    "startJuz": 23,
    "endJuz": 24,
    "startLine": 6,
    "endLine": 2
  },
  {
    "id": 40,
    "name": "Ghafir",
    "arabic": "غافر",
    "totalAyah": 85,
    "startPage": 467,
    "endPage": 476,
    "startJuz": 24,
    "endJuz": 24,
    "startLine": 5,
    "endLine": 15
  },
  {
    "id": 41,
    "name": "Fussilat",
    "arabic": "فصلت",
    "totalAyah": 54,
    "startPage": 477,
    "endPage": 482,
    "startJuz": 24,
    "endJuz": 25,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 42,
    "name": "Asy-Syura",
    "arabic": "الشورى",
    "totalAyah": 53,
    "startPage": 483,
    "endPage": 489,
    "startJuz": 25,
    "endJuz": 25,
    "startLine": 3,
    "endLine": 4
  },
  {
    "id": 43,
    "name": "Az-Zukhruf",
    "arabic": "الزخرف",
    "totalAyah": 89,
    "startPage": 489,
    "endPage": 495,
    "startJuz": 25,
    "endJuz": 25,
    "startLine": 7,
    "endLine": 15
  },
  {
    "id": 44,
    "name": "Ad-Dukhan",
    "arabic": "الدخان",
    "totalAyah": 59,
    "startPage": 496,
    "endPage": 498,
    "startJuz": 25,
    "endJuz": 25,
    "startLine": 3,
    "endLine": 14
  },
  {
    "id": 45,
    "name": "Al-Jasiyah",
    "arabic": "الجاثية",
    "totalAyah": 37,
    "startPage": 499,
    "endPage": 502,
    "startJuz": 25,
    "endJuz": 25,
    "startLine": 2,
    "endLine": 6
  },
  {
    "id": 46,
    "name": "Al-Ahqaf",
    "arabic": "الأحقاف",
    "totalAyah": 35,
    "startPage": 502,
    "endPage": 506,
    "startJuz": 26,
    "endJuz": 26,
    "startLine": 9,
    "endLine": 14
  },
  {
    "id": 47,
    "name": "Muhammad",
    "arabic": "محمد",
    "totalAyah": 38,
    "startPage": 507,
    "endPage": 510,
    "startJuz": 26,
    "endJuz": 26,
    "startLine": 2,
    "endLine": 15
  },
  {
    "id": 48,
    "name": "Al-Fath",
    "arabic": "الفتح",
    "totalAyah": 29,
    "startPage": 511,
    "endPage": 515,
    "startJuz": 26,
    "endJuz": 26,
    "startLine": 3,
    "endLine": 6
  },
  {
    "id": 49,
    "name": "Al-Hujurat",
    "arabic": "الحجرات",
    "totalAyah": 18,
    "startPage": 515,
    "endPage": 517,
    "startJuz": 26,
    "endJuz": 26,
    "startLine": 9,
    "endLine": 15
  },
  {
    "id": 50,
    "name": "Qaf",
    "arabic": "ق",
    "totalAyah": 45,
    "startPage": 518,
    "endPage": 520,
    "startJuz": 26,
    "endJuz": 26,
    "startLine": 3,
    "endLine": 11
  },
  {
    "id": 51,
    "name": "Az-Zariyat",
    "arabic": "الذاريات",
    "totalAyah": 60,
    "startPage": 520,
    "endPage": 523,
    "startJuz": 26,
    "endJuz": 27,
    "startLine": 14,
    "endLine": 7
  },
  {
    "id": 52,
    "name": "At-Tur",
    "arabic": "الطور",
    "totalAyah": 49,
    "startPage": 523,
    "endPage": 525,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 10,
    "endLine": 14
  },
  {
    "id": 53,
    "name": "An-Najm",
    "arabic": "النجم",
    "totalAyah": 62,
    "startPage": 526,
    "endPage": 528,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 2,
    "endLine": 8
  },
  {
    "id": 54,
    "name": "Al-Qamar",
    "arabic": "القمر",
    "totalAyah": 55,
    "startPage": 528,
    "endPage": 531,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 11,
    "endLine": 4
  },
  {
    "id": 55,
    "name": "Ar-Rahman",
    "arabic": "الرحمن",
    "totalAyah": 78,
    "startPage": 531,
    "endPage": 534,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 7,
    "endLine": 6
  },
  {
    "id": 56,
    "name": "Al-Waqi'ah",
    "arabic": "الواقعة",
    "totalAyah": 96,
    "startPage": 534,
    "endPage": 537,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 9,
    "endLine": 10
  },
  {
    "id": 57,
    "name": "Al-Hadid",
    "arabic": "الحديد",
    "totalAyah": 29,
    "startPage": 537,
    "endPage": 541,
    "startJuz": 27,
    "endJuz": 27,
    "startLine": 13,
    "endLine": 15
  },
  {
    "id": 58,
    "name": "Al-Mujadilah",
    "arabic": "المجادلة",
    "totalAyah": 22,
    "startPage": 542,
    "endPage": 545,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 3,
    "endLine": 6
  },
  {
    "id": 59,
    "name": "Al-Hasyr",
    "arabic": "الحشر",
    "totalAyah": 24,
    "startPage": 545,
    "endPage": 548,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 9,
    "endLine": 14
  },
  {
    "id": 60,
    "name": "Al-Mumtahanah",
    "arabic": "الممتحنة",
    "totalAyah": 13,
    "startPage": 549,
    "endPage": 551,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 2,
    "endLine": 6
  },
  {
    "id": 61,
    "name": "As-Saff",
    "arabic": "الصف",
    "totalAyah": 14,
    "startPage": 551,
    "endPage": 552,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 9,
    "endLine": 15
  },
  {
    "id": 62,
    "name": "Al-Jumu'ah",
    "arabic": "الجمعة",
    "totalAyah": 11,
    "startPage": 553,
    "endPage": 554,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 3,
    "endLine": 6
  },
  {
    "id": 63,
    "name": "Al-Munafiqun",
    "arabic": "المنافقون",
    "totalAyah": 11,
    "startPage": 554,
    "endPage": 555,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 9,
    "endLine": 14
  },
  {
    "id": 64,
    "name": "At-Tagabun",
    "arabic": "التغابن",
    "totalAyah": 18,
    "startPage": 556,
    "endPage": 557,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 2,
    "endLine": 14
  },
  {
    "id": 65,
    "name": "At-Talaq",
    "arabic": "الطلاق",
    "totalAyah": 12,
    "startPage": 558,
    "endPage": 559,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 2,
    "endLine": 15
  },
  {
    "id": 66,
    "name": "At-Tahrim",
    "arabic": "التحريم",
    "totalAyah": 12,
    "startPage": 560,
    "endPage": 561,
    "startJuz": 28,
    "endJuz": 28,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 67,
    "name": "Al-Mulk",
    "arabic": "الملك",
    "totalAyah": 30,
    "startPage": 562,
    "endPage": 564,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 3,
    "endLine": 5
  },
  {
    "id": 68,
    "name": "Al-Qalam",
    "arabic": "القلم",
    "totalAyah": 52,
    "startPage": 564,
    "endPage": 566,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 8,
    "endLine": 8
  },
  {
    "id": 69,
    "name": "Al-Haqqah",
    "arabic": "الحاقة",
    "totalAyah": 52,
    "startPage": 566,
    "endPage": 568,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 11,
    "endLine": 8
  },
  {
    "id": 70,
    "name": "Al-Ma'arij",
    "arabic": "المعارج",
    "totalAyah": 44,
    "startPage": 568,
    "endPage": 570,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 11,
    "endLine": 4
  },
  {
    "id": 71,
    "name": "Nuh",
    "arabic": "نوح",
    "totalAyah": 28,
    "startPage": 570,
    "endPage": 571,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 7,
    "endLine": 15
  },
  {
    "id": 72,
    "name": "Al-Jinn",
    "arabic": "الجن",
    "totalAyah": 28,
    "startPage": 572,
    "endPage": 573,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 3,
    "endLine": 15
  },
  {
    "id": 73,
    "name": "Al-Muzzammil",
    "arabic": "المزمل",
    "totalAyah": 20,
    "startPage": 574,
    "endPage": 575,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 3,
    "endLine": 7
  },
  {
    "id": 74,
    "name": "Al-Muddassir",
    "arabic": "المدثر",
    "totalAyah": 56,
    "startPage": 575,
    "endPage": 577,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 10,
    "endLine": 5
  },
  {
    "id": 75,
    "name": "Al-Qiyamah",
    "arabic": "القيامة",
    "totalAyah": 40,
    "startPage": 577,
    "endPage": 578,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 8,
    "endLine": 8
  },
  {
    "id": 76,
    "name": "Al-Insan",
    "arabic": "الإنسان",
    "totalAyah": 31,
    "startPage": 578,
    "endPage": 580,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 11,
    "endLine": 6
  },
  {
    "id": 77,
    "name": "Al-Mursalat",
    "arabic": "المرسلات",
    "totalAyah": 50,
    "startPage": 580,
    "endPage": 581,
    "startJuz": 29,
    "endJuz": 29,
    "startLine": 9,
    "endLine": 15
  },
  {
    "id": 78,
    "name": "An-Naba'",
    "arabic": "النبإ",
    "totalAyah": 40,
    "startPage": 582,
    "endPage": 583,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 7
  },
  {
    "id": 79,
    "name": "An-Nazi'at",
    "arabic": "النازعات",
    "totalAyah": 46,
    "startPage": 583,
    "endPage": 584,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 10,
    "endLine": 14
  },
  {
    "id": 80,
    "name": "'Abasa",
    "arabic": "عبس",
    "totalAyah": 42,
    "startPage": 585,
    "endPage": 585,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 2,
    "endLine": 15
  },
  {
    "id": 81,
    "name": "At-Takwir",
    "arabic": "التكوير",
    "totalAyah": 29,
    "startPage": 586,
    "endPage": 586,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 1,
    "endLine": 12
  },
  {
    "id": 82,
    "name": "Al-Infitar",
    "arabic": "الانفطار",
    "totalAyah": 19,
    "startPage": 587,
    "endPage": 587,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 2,
    "endLine": 10
  },
  {
    "id": 83,
    "name": "Al-Mutaffifin",
    "arabic": "المطففين",
    "totalAyah": 36,
    "startPage": 587,
    "endPage": 589,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 13,
    "endLine": 1
  },
  {
    "id": 84,
    "name": "Al-Insyiqaq",
    "arabic": "الانشقاق",
    "totalAyah": 25,
    "startPage": 589,
    "endPage": 589,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 4,
    "endLine": 15
  },
  {
    "id": 85,
    "name": "Al-Buruj",
    "arabic": "البروج",
    "totalAyah": 22,
    "startPage": 590,
    "endPage": 590,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 1,
    "endLine": 12
  },
  {
    "id": 86,
    "name": "At-Tariq",
    "arabic": "الطارق",
    "totalAyah": 17,
    "startPage": 591,
    "endPage": 591,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 2,
    "endLine": 7
  },
  {
    "id": 87,
    "name": "Al-A'la",
    "arabic": "الأعلى",
    "totalAyah": 19,
    "startPage": 591,
    "endPage": 592,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 10,
    "endLine": 2
  },
  {
    "id": 88,
    "name": "Al-Gasyiyah",
    "arabic": "الغاشية",
    "totalAyah": 26,
    "startPage": 592,
    "endPage": 592,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 5,
    "endLine": 15
  },
  {
    "id": 89,
    "name": "Al-Fajr",
    "arabic": "الفجر",
    "totalAyah": 30,
    "startPage": 593,
    "endPage": 594,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 3
  },
  {
    "id": 90,
    "name": "Al-Balad",
    "arabic": "البلد",
    "totalAyah": 20,
    "startPage": 594,
    "endPage": 594,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 6,
    "endLine": 14
  },
  {
    "id": 91,
    "name": "Asy-Syams",
    "arabic": "الشمس",
    "totalAyah": 15,
    "startPage": 595,
    "endPage": 595,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 2,
    "endLine": 8
  },
  {
    "id": 92,
    "name": "Al-Lail",
    "arabic": "الليل",
    "totalAyah": 21,
    "startPage": 595,
    "endPage": 596,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 11,
    "endLine": 3
  },
  {
    "id": 93,
    "name": "Ad-Duha",
    "arabic": "الضحى",
    "totalAyah": 11,
    "startPage": 596,
    "endPage": 596,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 6,
    "endLine": 10
  },
  {
    "id": 94,
    "name": "Asy-Syarh",
    "arabic": "الشرح",
    "totalAyah": 8,
    "startPage": 596,
    "endPage": 596,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 13,
    "endLine": 15
  },
  {
    "id": 95,
    "name": "At-Tin",
    "arabic": "التين",
    "totalAyah": 8,
    "startPage": 597,
    "endPage": 597,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 6
  },
  {
    "id": 96,
    "name": "Al-'Alaq",
    "arabic": "العلق",
    "totalAyah": 19,
    "startPage": 597,
    "endPage": 597,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 9,
    "endLine": 15
  },
  {
    "id": 97,
    "name": "Al-Qadr",
    "arabic": "القدر",
    "totalAyah": 5,
    "startPage": 598,
    "endPage": 598,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 5
  },
  {
    "id": 98,
    "name": "Al-Bayyinah",
    "arabic": "البينة",
    "totalAyah": 8,
    "startPage": 598,
    "endPage": 599,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 8,
    "endLine": 2
  },
  {
    "id": 99,
    "name": "Az-Zalzalah",
    "arabic": "الزلزلة",
    "totalAyah": 8,
    "startPage": 599,
    "endPage": 599,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 5,
    "endLine": 9
  },
  {
    "id": 100,
    "name": "Al-'Adiyat",
    "arabic": "العاديات",
    "totalAyah": 11,
    "startPage": 599,
    "endPage": 600,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 12,
    "endLine": 1
  },
  {
    "id": 101,
    "name": "Al-Qari'ah",
    "arabic": "القارعة",
    "totalAyah": 11,
    "startPage": 600,
    "endPage": 600,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 4,
    "endLine": 9
  },
  {
    "id": 102,
    "name": "At-Takasur",
    "arabic": "التكاثر",
    "totalAyah": 8,
    "startPage": 600,
    "endPage": 600,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 12,
    "endLine": 15
  },
  {
    "id": 103,
    "name": "Al-'Asr",
    "arabic": "العصر",
    "totalAyah": 3,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 4
  },
  {
    "id": 104,
    "name": "Al-Humazah",
    "arabic": "الهمزة",
    "totalAyah": 9,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 7,
    "endLine": 10
  },
  {
    "id": 105,
    "name": "Al-Fil",
    "arabic": "الفيل",
    "totalAyah": 5,
    "startPage": 601,
    "endPage": 601,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 13,
    "endLine": 15
  },
  {
    "id": 106,
    "name": "Quraisy",
    "arabic": "قريش",
    "totalAyah": 4,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 5
  },
  {
    "id": 107,
    "name": "Al-Ma'un",
    "arabic": "الماعون",
    "totalAyah": 7,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 8,
    "endLine": 11
  },
  {
    "id": 108,
    "name": "Al-Kausar",
    "arabic": "الكوثر",
    "totalAyah": 3,
    "startPage": 602,
    "endPage": 602,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 14,
    "endLine": 15
  },
  {
    "id": 109,
    "name": "Al-Kafirun",
    "arabic": "الكافرون",
    "totalAyah": 6,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 5
  },
  {
    "id": 110,
    "name": "An-Nasr",
    "arabic": "النصر",
    "totalAyah": 3,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 8,
    "endLine": 10
  },
  {
    "id": 111,
    "name": "Al-Lahab",
    "arabic": "اللهب",
    "totalAyah": 5,
    "startPage": 603,
    "endPage": 603,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 13,
    "endLine": 15
  },
  {
    "id": 112,
    "name": "Al-Ikhlas",
    "arabic": "الإخلاص",
    "totalAyah": 4,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 3,
    "endLine": 4
  },
  {
    "id": 113,
    "name": "Al-Falaq",
    "arabic": "الفلق",
    "totalAyah": 5,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 7,
    "endLine": 9
  },
  {
    "id": 114,
    "name": "An-Nas",
    "arabic": "الناس",
    "totalAyah": 6,
    "startPage": 604,
    "endPage": 604,
    "startJuz": 30,
    "endJuz": 30,
    "startLine": 12,
    "endLine": 15
  }
];

// Master Data Juz (30 Juz)
export const JUZ_DATA: QuranJuzInfo[] = [
  {
    "juz": 1,
    "name": "Juz 1",
    "startSurah": 1,
    "startAyah": 1,
    "startPage": 1,
    "endSurah": 2,
    "endAyah": 141,
    "endPage": 21,
    "totalPages": 21
  },
  {
    "juz": 2,
    "name": "Juz 2",
    "startSurah": 2,
    "startAyah": 142,
    "startPage": 22,
    "endSurah": 2,
    "endAyah": 252,
    "endPage": 41,
    "totalPages": 20
  },
  {
    "juz": 3,
    "name": "Juz 3",
    "startSurah": 2,
    "startAyah": 253,
    "startPage": 42,
    "endSurah": 3,
    "endAyah": 92,
    "endPage": 62,
    "totalPages": 21
  },
  {
    "juz": 4,
    "name": "Juz 4",
    "startSurah": 3,
    "startAyah": 93,
    "startPage": 62,
    "endSurah": 4,
    "endAyah": 23,
    "endPage": 81,
    "totalPages": 20
  },
  {
    "juz": 5,
    "name": "Juz 5",
    "startSurah": 4,
    "startAyah": 24,
    "startPage": 82,
    "endSurah": 4,
    "endAyah": 147,
    "endPage": 101,
    "totalPages": 20
  },
  {
    "juz": 6,
    "name": "Juz 6",
    "startSurah": 4,
    "startAyah": 148,
    "startPage": 102,
    "endSurah": 5,
    "endAyah": 81,
    "endPage": 121,
    "totalPages": 20
  },
  {
    "juz": 7,
    "name": "Juz 7",
    "startSurah": 5,
    "startAyah": 82,
    "startPage": 121,
    "endSurah": 6,
    "endAyah": 110,
    "endPage": 141,
    "totalPages": 21
  },
  {
    "juz": 8,
    "name": "Juz 8",
    "startSurah": 6,
    "startAyah": 111,
    "startPage": 142,
    "endSurah": 7,
    "endAyah": 87,
    "endPage": 161,
    "totalPages": 20
  },
  {
    "juz": 9,
    "name": "Juz 9",
    "startSurah": 7,
    "startAyah": 88,
    "startPage": 162,
    "endSurah": 8,
    "endAyah": 40,
    "endPage": 181,
    "totalPages": 20
  },
  {
    "juz": 10,
    "name": "Juz 10",
    "startSurah": 8,
    "startAyah": 41,
    "startPage": 182,
    "endSurah": 9,
    "endAyah": 92,
    "endPage": 201,
    "totalPages": 20
  },
  {
    "juz": 11,
    "name": "Juz 11",
    "startSurah": 9,
    "startAyah": 93,
    "startPage": 201,
    "endSurah": 11,
    "endAyah": 5,
    "endPage": 221,
    "totalPages": 21
  },
  {
    "juz": 12,
    "name": "Juz 12",
    "startSurah": 11,
    "startAyah": 6,
    "startPage": 222,
    "endSurah": 12,
    "endAyah": 52,
    "endPage": 241,
    "totalPages": 20
  },
  {
    "juz": 13,
    "name": "Juz 13",
    "startSurah": 12,
    "startAyah": 53,
    "startPage": 242,
    "endSurah": 14,
    "endAyah": 52,
    "endPage": 261,
    "totalPages": 20
  },
  {
    "juz": 14,
    "name": "Juz 14",
    "startSurah": 15,
    "startAyah": 1,
    "startPage": 262,
    "endSurah": 16,
    "endAyah": 128,
    "endPage": 281,
    "totalPages": 20
  },
  {
    "juz": 15,
    "name": "Juz 15",
    "startSurah": 17,
    "startAyah": 1,
    "startPage": 282,
    "endSurah": 18,
    "endAyah": 74,
    "endPage": 301,
    "totalPages": 20
  },
  {
    "juz": 16,
    "name": "Juz 16",
    "startSurah": 18,
    "startAyah": 75,
    "startPage": 302,
    "endSurah": 20,
    "endAyah": 135,
    "endPage": 321,
    "totalPages": 20
  },
  {
    "juz": 17,
    "name": "Juz 17",
    "startSurah": 21,
    "startAyah": 1,
    "startPage": 322,
    "endSurah": 22,
    "endAyah": 78,
    "endPage": 341,
    "totalPages": 20
  },
  {
    "juz": 18,
    "name": "Juz 18",
    "startSurah": 23,
    "startAyah": 1,
    "startPage": 342,
    "endSurah": 25,
    "endAyah": 20,
    "endPage": 361,
    "totalPages": 20
  },
  {
    "juz": 19,
    "name": "Juz 19",
    "startSurah": 25,
    "startAyah": 21,
    "startPage": 362,
    "endSurah": 27,
    "endAyah": 55,
    "endPage": 381,
    "totalPages": 20
  },
  {
    "juz": 20,
    "name": "Juz 20",
    "startSurah": 27,
    "startAyah": 56,
    "startPage": 382,
    "endSurah": 29,
    "endAyah": 45,
    "endPage": 401,
    "totalPages": 20
  },
  {
    "juz": 21,
    "name": "Juz 21",
    "startSurah": 29,
    "startAyah": 46,
    "startPage": 402,
    "endSurah": 33,
    "endAyah": 30,
    "endPage": 421,
    "totalPages": 20
  },
  {
    "juz": 22,
    "name": "Juz 22",
    "startSurah": 33,
    "startAyah": 31,
    "startPage": 422,
    "endSurah": 36,
    "endAyah": 27,
    "endPage": 441,
    "totalPages": 20
  },
  {
    "juz": 23,
    "name": "Juz 23",
    "startSurah": 36,
    "startAyah": 28,
    "startPage": 442,
    "endSurah": 39,
    "endAyah": 31,
    "endPage": 461,
    "totalPages": 20
  },
  {
    "juz": 24,
    "name": "Juz 24",
    "startSurah": 39,
    "startAyah": 32,
    "startPage": 462,
    "endSurah": 41,
    "endAyah": 46,
    "endPage": 481,
    "totalPages": 20
  },
  {
    "juz": 25,
    "name": "Juz 25",
    "startSurah": 41,
    "startAyah": 47,
    "startPage": 482,
    "endSurah": 45,
    "endAyah": 37,
    "endPage": 502,
    "totalPages": 21
  },
  {
    "juz": 26,
    "name": "Juz 26",
    "startSurah": 46,
    "startAyah": 1,
    "startPage": 502,
    "endSurah": 51,
    "endAyah": 30,
    "endPage": 521,
    "totalPages": 20
  },
  {
    "juz": 27,
    "name": "Juz 27",
    "startSurah": 51,
    "startAyah": 31,
    "startPage": 522,
    "endSurah": 57,
    "endAyah": 29,
    "endPage": 541,
    "totalPages": 20
  },
  {
    "juz": 28,
    "name": "Juz 28",
    "startSurah": 58,
    "startAyah": 1,
    "startPage": 542,
    "endSurah": 66,
    "endAyah": 12,
    "endPage": 561,
    "totalPages": 20
  },
  {
    "juz": 29,
    "name": "Juz 29 (Tabarak)",
    "startSurah": 67,
    "startAyah": 1,
    "startPage": 562,
    "endSurah": 77,
    "endAyah": 50,
    "endPage": 581,
    "totalPages": 20
  },
  {
    "juz": 30,
    "name": "Juz 30 ('Amma)",
    "startSurah": 78,
    "startAyah": 1,
    "startPage": 582,
    "endSurah": 114,
    "endAyah": 6,
    "endPage": 604,
    "totalPages": 23
  }
];

// Raw Coordinates: [surah, ayah, page, juz, startLine, endLine] (6.236 Ayat)
// Paket 27 (D5): koordinat 6.236 ayat disimpan ringkas (3 huruf per ayat: selisih halaman*2 + selisih juz,
// baris awal, baris akhir; surat/ayat berurutan) — ±100 kB lebih kecil di paket utama. Diuji sama persis
// dengan larik asli (tests/v2/paket27.test.ts, sha256 ac809ab2…).
const KOORDINAT_RINGKAS = '0bb0cc0dd0dd0ee0ef0fh2cc0cd0de0ef0gh2ab0bc0cd0ef0fg0gh0ii0ik0km0mn0no2ab0bc0ce0eh0hi0il0ln0no2ad0ei0ik0lm0mo2ac0de0ef0gi0ij0kl0mn0oo2ab0bc0de0eg0gh0hi0ij0kk0ll0mn0no2ac0cd0de0ff0gg0hj0kl0lm0mo2ac0ce0eh0io2ac0ce0eg0gh0hi0ik0km0no2ab0bd0de0fg0gj0km0mo2aa0bc0ce0fh0hj0jk0ko2ab0ci0ik0kn0no2ac0df0gj0jk0lo2ab0cc0df0fh0ij0jk0lm0mo2ai0ij0kl0mo2ab0bd0df0fi0jk0ln0no2ad0dg0gh0ij0jk0kn0no2ac0ce0ef0fh0hj0jm0mo2ab0bd0df0fh0hi0ik0kn0no2ab0be0fg0hi0ij0jn0no3ac0ch0hl0lo2ab0bc0ce0eg0gk0km0mn0no2ab0bc0dd0ef0fh0hj0kl0lm0nn0oo2ae0eh0ij0jl0mn0no2ac0cd0ef0fi0il0ln0no2ag0gk0kl0ln0no2ab0bd0dg0gm0mo2ah0hj0jn0no2ac0cd0de0eh0hi0io2ad0dh0hi0jm0mn0oo2ac0ce0eg0gh0hj0jl0lm0no2ab0bd0ej0jm0mo2ac0cj0jl0lo2ac0dh0hk0lm0no2ab0bc0cd0dh0hm0mo2ae0fi0io2ac0di0ik0lo2ab0bc0dg0gh0hi0il0mm0no2af0fk0lo2ag0hj0jn0no3af0fh0hm0mo2ad0dh0ho2ad0eg0gi0jk0ko2ad0dh0hk0lm0no2ab0be0eh0im0mo2ae0ef0gi0ij0jl0ln0no2ao2ad0dg0gj0jo2cc0cc0cd0df0fg0gh0hm0mn0no2ab0bd0de0ei0il0lo2ab0bc0ce0eh0hk0kn0no2ab0cd0df0fh0hj0km0mo2ac0cd0ef0fg0gh0hi0il0lo2ab0bd0df0fh0hj0jk0km0mo2aa0bc0dd0ei0jl0lm0mo2ab0bc0cf0fh0hi0jj0jl0ll0mo2ab0bb0cf0fh0hj0jk0km0mn0no2ab0bd0dg0gh0hk0ll0lo2ad0dg0gh0il0mm0no2ad0de0fh0hi0ij0jk0km0mo2ab1bd0ef0fg0gh0hj0kl0ln0no2ab0cd0dg0hi0ik0km0mn0no2aa0be0ef0fj0jl0ln0no2ab0ce0eh0ik0ln0no2ab0bc0ce0ef0gh0hi0ij0kl0ln0nn0oo2ab0bd0dg0gi0ij0kk0ll0mo2aa0ac0cd0dg0gj0jl0ln0no2ab0cc0cf0fk0lo2ah0hj0jn0no2aa0ad0df0fh0hi0jj0km0no2aa0be0eg0gh0hj0kl0lm0no2ab0bc0df0fg0gi0il0lo2ac0cd0dg0hi0il0lo2ac0ce0ef0fh0hj0kl0ln0no2ae0ff0fg0gi0im0mn2bd0df0fh0hj0jk0ko2ac0cd0ef0gh0ho2aj0km0no2ac0de0fh0hk0ko2ac0ce0eg0go3af0fm0no2ab0bc0cf0fh0hi0jm0mo2af0fh0im0mo2ac0cd0df0fg0gi0in0no2aa0bf0fi0ij0kl0lm0mo2aa0bb0bd0ee0fh0hj0jm0mo2ad0df0fh0hj0jm0mo2ac0cd0dd0eg0gh0hi0ik0km0mo2ad0df0fj0jn0no2ab0bd0ef0fi0jl0ln0no2ab0bd0dg0hk0lo2ah0hj0jo2ad0de0eh0hi0jj0km0mo2ah0ik0kn0no2aa0ac0ce0eg0gi0ij0jk0ko2ac0cf0fg0hi0ij0jm0nn0oo2ac0ce0eg0gi0ik0ko2ad0dg0gh0hk0ll0mn0no2ad0dh0hj0jj0jl0lo2ad0eg0gh0hj0jk0ln0no3ab0bc0cf0fg0gi0im0no2ac0cd0dg0gg0hi0ik0kl0lo2ad0df0fg0hi0ij0kl0lm0mo2af0fi0il0lm0no2ae0hj0jo2ag0hj0ko2ah0ik0kn0no2ab0be0ek0ko2ad0dh0hj0ko2ad0dg0gi0ik0km0mo2ab0bd0de0fh0hj0jk0kl0mo2ae0ei0jk0km0mo2ab0bc0de0eg0go2ad0df0fk0ko2ac0ce0ek0kn0no2ac0ce0fg0gk0kl0lm0mo2ab0bc0cf0fg0hi0ik0ko2ab0be0eg0gj0km0mo2ac0cf0gi0ij0kn0no2ac0ce0fg0gi0jk1lo2ac0cd0df0fg0gi0ij0jo2ab0bd0df0fh0ik0ko2ac0cf0fg0gh0hj0jl0lm0no2ac0ce0ej0jm0mo2ab0bj0jk0kn0no2ac0cd0eh0hk0kl0ln0oo2cd0df0fg0gh0hi0im0mn0no2ab0bc0de0eg0hh0ik0kl0lm0mo0oo2ad0de0ef0gh0hi0ij0jm0mn0no2ab0bc0cd0eg0gh0ij0jl0mo2ab0bc0ce0fg0gi0ij0jk0lm0mo2aa0bd0de0eg0gh0hk0kl0mo2ab0be0ff0gh0ik0kl0mo2ac0ce0ef0fh0hi0ik0ll0lm0mo2ab0bg0gk0kl0lo2ab0bc0de0eg0gh0ij0jm0mo2ab0bc0df0gg0hi0ij0jl0lm0no2ad0eg0gl0lo2ab0bd0de0fg0gl0ln0no2ab0bc0de0ef0gh0hi0il0ln0no3ac0ce0fg0gj0jk0km0mn0oo2ac0de0eg0hj0jl0lo2ad0de0ef0fj0jk0kn0no2ab0bd0de0eg0hl0lo2ad0dg0gi0im0no2ac0dh0hl0lo2ab0bf0fg0gj0jo2ad0eg0gi0ij0jk0lo2ad0de0fg0gi0ij0jj0km0mo2cc0cd0de0ff0gh0hi0ii0jk0kl0lm0no2ab0bc0cc0dd0de0ef0fh0hi0il0ll0mo2ab0bc0cd0df0fi0ik0km0mo2ab0be0eg0gh0ij0jl0lo2ad0ef0fi0ij0jl0lo2ac0cd0df0fg0gi0ij0km0mo2ab0be0fi0ij0jl0lo2ab0cd0ee0ef0gh0hi0ik0kl0mn0no2aa0ad0ef0gj0jk0lo2ad0dg0gh0hj0jk0kl0mn0no2ab0bc0cd0ei0jm0mo3ac0cf0fg0hh0ij0jl0lm0mo2ac0cd0de0ef0fh0ik0kl0mn0oo2ab0bc0cd0de0ef0ff0gg0gh0hi0ij0jk0kl0mn0nn0no0oo2aa0aa0ac0cd0ee0ef0gi0ik0kn0no2ac0cd0df0fi0ij0jk0lo2ac0cd0de0eh0hk0ko2ab0be0ei0ik0km0mo2ae0ef0fh0hi0jk0ko2ad0dj0jn0oo2af0fi0jl0lo2ab0cd0ee0fh0hj0jn0no2ab0ce0eg0gg0hi0im0mn0no2ac0de0ef0fg0gh0hi0ik0kl0lo2ac0cf0gh0hh0ii0jk0km0mo2aa0bc0cd0de0ef0fh0hi0ik0kl0ln0no2ce0eg0gh0hi0ij0kl0ln0oo2ab0bd0df0gi0ik0kl0lm0mo2ac0cd0df0fh0hi0ij0jk0kn0no2ac0cd0ef0fh0hj0jl0ln0no2ac0ce0eh0hj0jl0ln0no3ad0di0ik0kn0no2ab0bd0dh0hj0kl0lm0no2ab0bd0ee0fg0gh0hi0jj0kn0no2ab0bd0de0eh0hk0km0mn0no2ac0cd0di0ik0km0mo2bb0cd0dg0hj0jm0no2ac0df0fg0gh0ij0jl0mo2ab0bc0df0fh0ik0kn0no2ab0bc0ce0ej0jm0mo2ab0be0eh0il0lo2ab0bd0dh0hk0ko2ad0dg0hj0jo2ab0ce0fg0gi0ik0km0mo2ab0cd0eg0gh0ik0km0mo2ab0cd0de0eg0gi0il0lo2ab0bd0df0fh0hj0jm0mo2ae0ei0il0mo2ab0bg0gh0ii0jk0km0mo2ac0cf0fg0gj0jk0lm0mo2ab0bd0de0eg0hj0km1mo2ad0dg0gh0ij0jl0lo2ad0dg0gh0ij0jl0ln0no2ac0df0fi0ij0ko2ad0df0fh0ij0jl0lo2ad0de0ej0km0mo2bc0de0fg0gi0ik0ln0no2bb0be0eh0hk0kn0no2ab0bc0ce0eg0gi0il0ln0no2ad0df0fh0hk0km0no2ab0cg0gi0jn0no2ab0be0eg0gh0ij0jm0mn0no2ab0bd0ef0fh0hi0jk0lm0mn0no2ab0bc0ce0ef0fh0hh0ij0kl0lm0mn0no2ac0cd0de0ef0gh0hj0jl0lo2aa0bb0bd0de0eh0hj0jm0mn0no2ad0de0fg0hj0jk0ll0mn0no2aa0ab0bd0de0eg0gh0hi0ij0jl0lo2ab0be0ef0fg0hj0jl0lm0nn0oo2ac0cd0df0fg0hi0ij0km0mn0no2ac0ce0ef0ii0jj0jm0mm0mo3ab0bf0fh0ij0jk0lm0mo2ab0cd0de0fg0gk0kn0no2ac0cd0de0eg0gh0ii0jj0km0no2ac0cd0dg0gh0hi0ik0kl0mn0no2ab0cd0df0fg0gi0jl0ln0no2ab0cd0df0fh0hj0jk0ln0no2ab0bc0cd0ef0gh0hi0ik0km0no2ac0ce0ef0fh0hi0jk0kl0ln0no2ab0bc0cd0ee0ef0fh0hj0kk0ll0lo2ab0bc0cf0fh0ij0jl0lo2ac0cd0df0fh0hj0jl0mm0mn0no2ab0bc0cd0df0gh0hi0ij0jk0kl0lm0no2ab0cd0ef0fg0gi0ij0kk0kn0no2aa0bc0ce0ef0ff0gh0kk0kl0ln0no2ab0be0ef0fg0gi0ik0kl0lm0mn0no2ab0bc0ce0eg0gi0ij0jn0no2ac0ce0eh0hj0jk0kl0lm0no2ad0df0fg0hi0ij0jm0mo2ac0cd0eh0hj0jl0mo2aa0bc0ce0eg0gh0hi0ik0kn0no3ab0bc0cd0df0fg0gh0hj0jk0kl0lm0no2ab0be0eg0hj0jm0no2ab0bc0cd0de0ff0fg0hk0kn0no2ab0be0fg0hi0ik0kl0mn0no2ab0ce0ef0fi0ij0jk0lm0mo0oo2ab0bc0cd0df0fj0jm0mn0oo2aa0bc0cd0de0eg0gj0jl0mo2cd0dg0gi0il0mo2ac0cd0ef0fg0gi0il0lm0mo2ac0cd0dh0hl0mo2ab0bb0cd0df0fh0hh0ik0kl0ln0no2ab0bd0ei0ik0kn0no2ac0ce0fg0gi0jj0kl0ln0no2ab0ef0gh0hj0jl0mo2ad0df0fg0gk0ko2ac0de0fh0hi0ij0jk0km0mo2ab0bb0cf0fk0ln0no2ab0bc0df0fg0gh0hi0ik0kn0no2ab0bd0de0fh0ij0jk0lm0mn0no2ab0be0eg0gh0ij0jk0kl0lm0mn0no3cc0cd0de0ef0fg0gh0hi0ij0jj0kk0kl0lm0mm0nn0oo2aa0bb0bc0cd0de0ef0fh0hh0ii0jj0jk0kl0lm0mn0no0oo2aa0ab0bc0cd0dd0de0ee0ef0gg0gh0hi0ii0jj0jk0kk0ll0mm0nn0no0oo2aa0ab0bc0cd0de0ee0ff0fg0gh0hh0hi0ij0jj0jl0lm0mn0nn0no0oo2aa0ab0bb0bc0cd0dd0de0ee0ff0fg0gg0hh0hi0ii0jk0kl0lm0mn0no0oo2aa0ab0bb0bc0cc0cd0de0ef0ff0ii0jk0kl0lm0mn0oo2ab0bc0de0ef0fh0ij0kl0lo2ab0bb0cc0cd0ee0ef0fg0gh0ij0jk0km0mo2ac0ce0ef0fh0ij0jl0ln0no2ac0dg0gh0ij0kl0lm0mo0oo2ab0bc0de0ef0fg0gh0ij0jk0kl0lm0mn0no2aa0ac0cc0dd0ef0fg0hj0jl0ln0no2ab0bc0de0ef0fi0ij0jm0mo2ab0bc0cf0fi0ik0km0no2ac0dg0gh0hi0ij0kl0ln0no2ab0be0eg0hj0jm0no2ac0cd0df0fh0hi0ij0jk0lm0no2ac0cd0de0fh0ij0jl0lm0mo2ab0be0eg0gh0ik0km0mn0no2ab0cc0dd0ee0fg0gi0ik0lm0mn0oo3ce0ef0gg0hi0ik0kl0mo2ab0bc0dd0ee0fh0hj0jj0km0mn0no2ab0bd0de0ef0gg0hj0jl0lm0mn0no2ab0bc0cd0df0fg0gi0ik0kl0lm0no0oo2ab0bc0dd0ee0ff0fh0hj0jk0lm0mn0oo2aa0ad0de0eg0gh0hj0jk0km0no2ac0ce0fg0gi0ij0jm0mn0no2ab0bd0df0fh0hj0jk0km0mn0no2ab0bc0ce0ef0fh0hi0ij0jk0lm0mn0no2aa0ac0ce0ef0fg0gh0ik0kl0ln0no2ac0de0eg0hi0ik0km0mn0no2aa0bb0cd0de0ef0fh0hi0ll0mn0no0oo2ab0bc0cd0ee0ef0gh0hi0ij0jk0km0mo2ab0cf0fi0in0no2ad0dh0hi0ij0kk0ln0no2ad0dg0gh0hk0km0mn0no2ab0bc0cd0ee0eg0gi0ii0jk0kl0lm0mo2ab0bc0ce0eh0hk0kl0mn0no2ab0bd0df0fi0ik0lm0mn0no2ab0bd0de0ef0fg0gh0hh0hi0ij0kl0lm0mn0no3aa0ab0ce0ef0fh0hi0jj0kn0no2aa0aa0bd0de0ef0ff0fh0hh0hi0ij0jl0lm0mn0oo2ab0bc0cc0de0ef0fg0gh0hi0ij0jk0kl0lm0mo2cc0cc0dd0df0fg0gh0hi0jk0km0mn0no2aa0bb0bc0cd0de0ef0fg0gh0hi0ik0kl0lm0nn0oo2ab0cd0de0ef0fg0gh0hi0ij0jk0kl0lm0mn0no2aa0bb0bc0cd0df0fg0gh0hi0ij0kl0lm0nn0oo2aa0ab0bc0cd0de0ee0eh0hi0jk0kl0lm0mn0no2ab0bc0cd0de0ef0fg0gh0hi0ij0jk0kn0no2aa0bb0bc0cd0de0ef0fg0gg0hh0hi0ij0jj0jk0kl0ll0mm0mn0no0oo2ab0bc0cd0gg0gg0gh0hh0ii0ij0jk0kl0ll0ln0nn0oo2aa0ab0bc0cd0de0ef0fg0gg0gh0hi0ij0jj0jk0kk0kl0ll0ll0lm0mm0mm0mn0nn0nn0no0oo2aa0ac0cf0gg0gh0hh0hi0ij0jj0km0mn0nn0no0oo2aa0bc0cd0de0ef0fg0gi0ii0jj0jl0lm0mn0no2aa0ab0cc0cd0de0ef0fi0ik0kl0lm0mn0no2ab0bc0cd0de0eg0gh0hi0ij0jk0kn0no2ab0bc0ce0ee0ff0fg0gi0ii0ik0kn0no2ab0bb0cc0cd0de0ef0fg0gg0hh0hi0jk0kl0lm0mn0no2ab0bc0cd0ef0ff0gg0gi0ij0kk0km0mo0oo2aa0ac0cd0de0eg0gi0ij0kl0ln0no3cc0de0eg0gh0hi0jj0kl0lm0mn0oo2ab0bb0cd0dd0de0ef0fg0gh0ij0jk0kk0lm0mm0mo2ab0bc0cd0de0fg0gi0ik0kl0lm0mn0no2ac0cd0de0eg0gh0hj0jk0km0mo2ab0bc0ce0fg0gh0hi0ij0jk0kk0ll0lm0mn0oo2aa0bb0cc0cd0de0ef0fg0gh0hj0jk0kl0ll0mm0mn0no2ac0ce0ee0fg0gi0ij0kl0mn0no2ab0bc0de0ff0gg0hj0jk0kl0mo2ab0bc0dd0ef0fg0gh0ik0kl0lm0nn0no2ab0bc0de0fg0gh0hh0ij0jk0ll0mm0mn2bc0ce0fg0gh0ho2aa0bc0cd0de0ef0fi0ij0jk0lm0mo2aa0bd0dh0hj0jk0kk0kl0mo2aa0bd0eg0gh0hk0kl0lo2ab0cc0de0eg0gi0il0ln0no2ab0bf0fh0hi0ii0jk0km0mo2ab0bc0dd0de0ff0gi0ik0kn0no2ab0bc0df0fg0gi0ij0kl0mn0no2ac0cd0ef0gg0gh0ij0jl0lo2ad0de0ef0fg0hi0jn3bb0bb0cc0cd0dd0de0ff0fg0gh0hh0hi0ij0jj0jm0mn0nn0no2ab0bc0cd0df0ff0fh0hj0jk0kl0lo2ab0bc0cc0cd0de0eh0hh0ii0jj0jk0kl0lm0mm0no0oo2aa0ac0cd0de0ef0ff0gg0gh0ij0jk0kl0ll0lm0mm0nn0no0oo2aa0bb0bc0de0ee0ff0fg0gh0hi0ii0jk0km0mn0nn0oo2ab0bc0cd0de0ef0fg0gh0hi0ij0jk0kk0ll0mm0mo0oo2aa0ac0cd0de0ef0ff0gg0hh0hi0ij0jk0kl0mm0mo0oo2aa0ab0bc0cd0de0ef0gg0gh0hi0ij0jk0kl0ln0nn2bb0ce0eg0gi0ij0jk0ll0lm0nn0oo2ac0cd0df0fg0hi0ij0kk0ll0ln0no2ad0dg0gh0ii0jk0km0mo2ac0cd0ef0fo2ab0cg0hi0in0no2ab0cd0df0gi0ik0kl0lo2aa0bd0de0eg0gh0hi0ij0kl0lm0no2ac0cg0hi0ij0jo2ac0cf0fo2ae0eh0hj0mm0no2ac0cd0ef0fg0gi0ik0km0mn0no2aa0ab0cc0ce0ef0fh0hj0jl0mo3ab0cd0de0ef0fg0gh0hi0ij0jk0kl0ln0no2aa0bc0cd0de0eg0gh0hi0ik0kl0ln0no2ab0bc0dd0de0fg0gh0hi0ij0jk0km0mn0no2aa0ab0bd0df0fg0gh0hj0jk0kl0lm0nn0no2ac0cd0df0fg0gh0hi0ik0kl0lm0mn2bb0bb0bc0cd0de0ef0fg0gg0gh0hi0ii0ij0jk0kk0kl0lm0mm0nn0oo2aa0ab0bc0cc0dd0ee0ef0ff0gg0gh0hi0ij0jj0jk0kl0lm0mm0nn0no0oo2aa0ab0bc0cc0de0ee0ff0ff0gg0gi0ij0jk0kl0ll0lm0mm0mm0nn0nn0oo0oo2aa0ab0bc0dd0dd0ee0ef0ff0fg0gg0gh0hi0ii0ij0jj0jk0kk0ll0ll0mm0mn0nn0oo2aa0ab0bb0bc0cc0cd0dd0dd0ee0ef0ff0fg0gg0gh0hh0hi0ii0ii0jj0jk0kk0kl0ll0mm0mm0mn0no0oo2aa0ab0bb0bb0cc0cd0de0ee0ff0fg0gg0gh0hh0hi0ii0ij0jk0kk0ll0ll0mm0mm0nn0nn0oo2aa0aa0ab0bc0cc0cd0dd0ee0ef0ff0gg0gg0hh0hh0ii0ij0jj0jk0kl0lm0mn0no0oo2aa0aa0bb0bb0bc0dd0de0ef0ff0gg0gg0hh0hh0hi0ij0jj0jk0kk0kl0ll0lm0mn0nn0oo2aa0ab0bc0cd0dd0de0ff0fg0gg0gh0hh0hi0ii0ij0jj0kk0kl0lm0mm0mn0nn0no0oo2aa0ab0bb0bc0cc0cd0de0ee0ef0fg0gg0gh0hh0hi0ii0ij0jj0kk0kl0ll0ln2bb0bc0cd0de0ef0fg0gh0hj0jj0jl0lm0mn0oo2ab0bc0de0ef0gh0ik0lm0mn0no2ab0bd0de0ef0fg0gh0hi0ij0jj0kl0lm0mn0oo2ab0bc0cd0ef0fi0ij0jk0ll0mo2ab0bd0de0ef0fh0hi0ij0kl0lm0mn0no3ab0bc0cd0de0fh0ik0km0mo2ab0cd0de0ef0fg0hh0ii0jj0jk0kl0lm0mn0no2aa0ab0bc0cd0de0eg0gh0hi0jj0jl0ln0no2aa0bc0ce0ef0fg0jj0jj0jk0kn0no2ab0bd0ef0gh0hj0jk0lm0no2ab0be0fg0gh0hj0jl0mn0oo2ab0be0ef0fi0ij0kn0no2ac0df0fh0hk0kl0lm0no2ab0bd0dg0gi0ij0kl0lm0mo2ab0bd0df0gi0ik0lm0mo2aa0ab0bc0de0eg0gh0hk0km0mo2ab0bd0de0eg0gh0hi0ij0jk0km0mn0no2ab0ce0ef0gh0hj0jl0mo2ac0ce0eg0gi0il0lm0no2ab0bd0df0fg0jj0jk0kl0lm0mn0no2ab0bd0ee0fh0ii0jl0lm0no2aa0bc0cf0fh0hi0ik0kl0ln0no2ab0cf0fg0gi0jk0ln0oo2ab0cd0dg0gh0ii0jk0lm0mo2ab0cf0fi0ij0jk0lm0mo3ac0df0fg0gi0ik0km0mo2ab0bc0cd0ee0ff0fh0hi0ij0jl0lm0mo2ab0bd0de0ef0gh0hi0ll0ll0lm0mn0oo2aa0bb0ce0ei0ij0jk0kl0lm0mn0no2ab0bc0cd0de0fg0gi0ik0km0mo2ab0bc0ce0eh0ij0jm0mn0no2ab0bc0cd0df0fg0gi0ik0kn0no2ab0bc0cd0ef0fh0hj0jl0mm0no2aa0bc0cd0df0gh0hj0jk0km0mn0no2cc0cc0cd0de0ef0fh0hi0jj0kk0kn0no2ab0bd0df0fi0ik0km0mn0no2ac0ce0eg0gh0ii0jk0kl0ln0no2ac0cd0df0fh0il0ln2bb0bb0cd0dg0gh0hi0ij0jk0km0mn0no2ab0cd0ef0fh0hj0jk0kl0lm0mo2ab0bc0ce0ef0fg0hi0jk0ll0mm0nn2bc0cd0de0eh0hk0lo2ab0cc0df0fh0hi0ij0jm0mn0no2ab0bd0de0ei0il0lm0no2ab0bd0df0fh0hj0jl0lm0no3ab0bd0dh0hi0jo2ac0cg0hi0ik0kl0mm0mn0no2aa0ab0bc0cd0de0fh0ho2ad0df0gn0no2ac0de0eg0gh0ik0km0mn0no2ab0bc0cc0de0ef0fg0gh0ii0ik0km0mo2cd0df0fi0ik0kl0ln0no2ab0be0ef0fh0hj0km0mo2ab0cd0ee0fg0hj0jk0km0mo2ab0cd0de0ef0gh0hi0jj0kk0lo2ab0bf0fg0hh0ij0jl0lm0mo2ab0bc0ce0eh0hi0ik0km0no0oo2aa0ac0cd0de0ef0fg0jl0lm0mo2aa0bc0cd0df0fh0hj0jl0mo2ad0dg0gi0jk0kk0ll0lo2aa0aa0bb0bc0cd0de0eg0gg0hj0jl0ln0no2ab0be0ef0gh0hi0ik0kn0no2ac0cf0fh0hj0jl0mo2ac0ff0ff0ff0fg0gg0gh0hi0ij0jk0kl0ln0no2aa0bc0cd0de0ee0fg0gh0hi0ij0jk0km0mm0mn0no0oo3ab0bb0cd0de0ee0fg0gh0hi0ik0kl0lm0mn0no2aa0ab0bc0cc0cd0ee0fh0hh0ii0jj0kk0lm0mn0no2aa0ab0bc0cc0cd0de0ef0fg0gg0hh0hj0jk0kl0mm0nn0oo2ab0bb0cc0cd0de0ef0fg0gh0ii0jk0kl0mm0nn2bb0bb0bb0cc0cd0dd0de0ef0ff0fg0gh0hi0ii0ii0jj0jk0kk0kk0ll0lm0mm0nn0no0oo2aa0aa0ab0bb0cc0cd0dd0ee0ee0ff0fg0gh0hh0hi0ii0jj0jj0kk0kk0kk0ll0ll0mm0mn0nn0no0oo2aa0ab0bb0bc0cc0cd0dd0de0ee0ff0fg0gg0gh0hh0ii0ij0jj0kk0kk0ll0lm0mm0nn0no0oo2aa0aa0ab0bb0bc0cc0cd0dd0de0ee0ff0ff0gg0gg0gh0hh0hi0ii0ii0jj0jk0kk0ll0ll0mm0mo2aa0aa0ab0bc0cc0cd0dd0dd0ee0ef0fg0gh0hh0ii0ij0jj0jk0kk0ll0lm0mm0nn0no0oo2aa0aa0bb0bb0bc0cc0cd0dd0de0ee0ef0ff0fg0gg0gh0hh0hi0ii0jj0jk0kk0ll0lm0mn0nn0no0oo2aa0aa0aa0bb0bc0cd0dd0dd0ee0ee0ef0ff0ff0gg0gg0gh0hh0hi0ii0ij0jj0jk0kk0kl0ll0lm0mm0nn0nn2bb0bb0cc0cd0ee0ef0gg0gh0ii0ij0kk0kl0lm0mn0no0oo2aa0bb0bc0cd0de0eg0gh0hk0ll0mo2ab0bc0de0ee0ff0fg0hh0hi0ij0kk0kl0ll0lm0mn0no0oo2aa0bc0cd0de0ee0ef0fg0gg0hh0ii0ij0jj0jk0kk0kl0ll0mm0nn0oo2aa0ab0bc0cc0dd0de0ee0ef0ff0fg0gh0hi0ii0ik0kk0ll0lm0mm0mn0nn0no0oo2aa0ab0bb0cc0cc0ff0fg0gk0kl0mo2ad0dg0hk0km0mo2aa0ab0bb0cc0ce0ef0gh0hi0jj0kl0lo2ab0cf0fg0hi0ij0jk0kl0ln0nn0oo3ab0bc0dd0ef0fh0hi0im0mn0oo2ac0cf0fg0hi0ik0km0mo2ab0bd0de0eg0gh0ij0kl0ln0no2aa0bc0cd0df0fg0gh0hj0jk0kl0lm0mo2ab0cd0ee0fi0jk0km0no2ab0ee0ee0eg0gh0hk0kl0lo2ac0cd0df0gh0hj0jk0ll0mn0no2ab0bd0dd0ef0fi0ik0kl0lm0mo2ab0cd0dh0hk0kl0lm0nn0no2ad0df0fg0gj0jk0lm0mo2ab0bc0ce0fg0gh0hj0jl0mn0no2ab0cd0de0ef0fg0gi0il0lm0no2ab0bd0df0fg0hh0il0lm0mo2ad0de0ef0fg0hh0ii0ij0jk0lm0mn0no2ad0de0eg0gh0hj0kl0ln0no2cc0cc0cd0de0eg0gi0ij0jk0kl0mn0no2ac0cd0df0fh0ik0kl0mm0mn0no2ab0cd0ef0fg0gj0jk0kl0lm0no2ac0ce0ee0fg0gi0ij0jk0kn0no2ac0ce0ef0fg0gh0il0ln0no3ac0cd0ef0fi0ij0kl0ln0no2cc0cc0cd0de0eg0gh0ik0kl0mn0no2ac0cd0eh0hk0lo2ab0cd0df0gg0hj0jl0lo2ac0ce0ef0gh0hj0jk0km0mn0no2aa0ab0cc0cd0df0fg0gh0hi0ij0jk0km0mm0no2ad0de0eg0gj0jl0lm0mo2ac0cd0gg0gg0gh0hi0ij0jk0kk0ll0mn0no2ab0bc0ce0ef0fg0gh0hi0ij0jl0lm0mn0no2ab0cd0de0ef0ff0gg0gh0ii0ij0jm0mo2aa0ac0cd0de0ef0fg0gh0ii0ij0jk0kl0lm0mo0oo2ab0bc0cd0df0fg0gh0hi0ij0jk0kl0lm0nn0oo2ab0bb0cd0ee0fg0gh0hi0ij0jk0kl0ln0no0oo2aa0ab0bb0cc0cd0de0ef0fg0gh0hi0ij0jk0lm0mn0no0oo2cc0cc0cd0dd0ee0ef0fg0gh0hh0ii0ij0jk0kk0ll0lm0mm0no0oo2aa0ab0bb0bc0cd0dd0de0ee0ef0ff0gg0gh0hi0ij0jj0kk0kl0ll0lm0nn0oo2aa0ab0bc0cc0dd0dd0de0ee0ef0fg0gg0hh0hh0ii0jj0jk0kl0lm0mn0nn2bb0bb0bc0cd0df0fg0gg0gh0ij0jk0kl0mn0no2ab0bc0ce0eg0hi0ij0kk0ln0no2ac0cd0df0fg0gh0ij0jk0kl0ln0no2aa0bc0cd0ee0ef1ii0ii0ik0kn0no2aa0ac0ce0eg0gi0ik0km0mn0oo2ae0eg0gj0jl0lm0mo2ac0cd0de0fg0gi0il0lm0no2ab0cd0ef0fh0hj0jl0ln2bb0bd0df0fi0ij0jj0jk0kl0lm0mn0oo2ac0cd0de0ei0ik0kl0ln0no2ac0de0ef0fg0gh0hj0jk0lm0mn0no2ab0bc0ce0fg0gh0hi0ik0kl0lo2cc0cd0ee0eg0gi0il0lm0mn0no2ac0cg0gi0ij0jl0lo2ac0cf0fh0hi0il0lm0mn0no2ab0bg0gj0kn0no2af0ij0jl0ln0no2ab0bc0df0gg0gj0kl0lo2ad0df0fh0ik0kl0mn0no2cc0cd0de0ef0ff0gh0hi0ij0jk0kk0ll0lm0mn0nn0oo2ab0bb0cc0cd0de0ee0ef0gg0gh0hh0hi0ij0jk0kk0ll0lm0mm0nn0no0oo2ab0bc0ce0ef0fg0gg0hh0hi0ij0jk0nn0nn0nn0oo0oo0oo2aa0aa0ab0bb0bb0cc0cc0cd0de0ee0ff0ff0gg0gh0hh0hi0ij0jj0kk0kl0ll0mm0nn0oo3aa0ab0bb0bc0cc0cd0de0ef0ff0fg0gh0hh0ii0ij0jk0kl0ll0lm0mn0nn0oo2aa0bb0bc0cc0cd0de0ee0ff0gg0jj0jj0jj0jk0kk0kk0kl0ll0lm0mm0mm0nn0no0oo2aa0ab0cc0cd0de0ef0fh0hh0hi0ij0jj0kk0kl0lm0mn0no0oo2aa0ab0bb0cc0cd0de0ef0ff0gg0gh0hh0ii0ij0jk0kl0lm0mn0nn2bb0bb0bc0cc0cc0dd0dd0dd0ee0ee0ff0ff0fg0gg0gg0hh0hh0hi0ii0ij0jj0jk0km0mm0mn0no2aa0bc0cd0de0eg0gj0jj0jj0kk0kl0ll0ll0mm0mn0nn0nn0oo0oo2aa0aa0ab0bb0bc0cc0cc0dd0de0ee0ee0ff0ff0fg0gg0gh0hh0hh0kk0kl0lm0mn0nn0oo2aa0bb0bc0cd0dd0ee0ff0fg0gg0gh0hh0ii0ij0jk0kk0kl0ll0lm0mn0no0oo2aa0ab0bb0bc0cd0dd0de0ef0fg0gh0hh0ii0ii0jj0jk0kl0ll0lm0mm0nn0no0oo2aa0ab0bc0cc0cd0dd0gg0gg0gg0hh0hh0hi0ii0jj0jk0kk0ll0lm0mm0mn0no0oo2aa0aa0bb0bb0bc0cc0cd0dd0ee0ee0ef0ff0gg0gh0hh0hi0ik0kk0kl0lm0mm0nn0no0oo2aa0ab0bb0cc0cc0dd0dd0ee0ee0ef0ff0fg0gg0gh0hi0ij0jj0jk0kk0kl0ll0mm0mm0nn0nn0no0oo2aa0aa0bb0bb0bc0cc0dd0dd0ee0ef0ff0ii0ii0ii0jj0jj0kk0kk0kl0lm0mm0mm0nn0nn0nn0oo0oo2aa0aa0bb0bb0cc0cc0cd0dd0de0ee0ef0ff0ff0ff0gg0gg0gh0hh0hh0hi0ii0ii0ij0jj0jk0kk0kk0kl0ll0lm0mn0nn0no0oo2aa0aa0bb0bb0bc0cc0cd0dd0de0ee0ff0fg0gg0hh0hi0ii0ii0jj0jk0kk0ll0lm0mm0nn0no0oo2aa0aa0ab0bb0bc0cc0cd0dd0de0ee0ff0ff0gg0gh0hh0hi0ii0ii0jj0jj0mm0mn0oo2ad0dd0ef0fg0hi0ik0kn0no2ac0cf0fh0hi0jl0mn0no2ac0cg0hj0jl0ln0no2ad0df0fk0km0mo3cd0dg0gi0il0ln0no2ad0dh0hj0jl0lo2ab0ce0eg0gh0hi0ij0jl0lm0nn0oo2af0ii0jn0no2ab0bc0cf0fi0jl0lo2ac0cf0gh0ij0jl0mn0no2ab0bc0de0ef0fh0ij0jl0mn2bf0fh0hi0in0no2ab0bc0de0fh0hm0mo2ad0ef0ii0jj0kk0km0mo2ac0cd0ef0fg0gh0hi0jk0kl0lo2cd0df0fg0gh0hj0kl0lm0mo2ac0cd0ef0ij0kl0lm0mo2ab0bd0df0gi0ik0km0mn2bc0cd0de0fg0gh0hj0jk0kl0lo2ab0bd0de0ef0fi0ij0jl0ln0nn2bf0fi0ik0kn0no2ad0df0fh0hh0ij0jm0mo2cd0de0eg0hj0jl0ln0no2ae0fg0gj0km0mo3cc0cd0ef0fg0gi0ii0jj0jk0lm0mn0nn0oo2aa0ab0bc0de0ef0fg0gh0hi0jk0kl0lm0mn0no0oo2ab0bc0cd0ee0hh0hh0ii0ii0jj0jj0jk0kl0ll0lm0mm0mn0nn0nn0oo2aa0ab0bb0bc0cc0cc0cd0dd0ee0ee0ef0ff0fg0gg0gh0hh0hi0ij0jj0kk0kk0kl0ll0lm0mn0nn0oo2aa0bc0cc0cd0dd0de0ef0fg0gh0hh0kk0kk0kk0kl0ll0lm0mo0oo2aa0ab0bb0cc0cd0dd0ee0ee0ff0gg0gh0hi0ii0ii0jj0jk0kk0ll0ll0lm0mm0mm0mn0nn0no0oo2aa0aa0ab0bb0bb0cc0cc0dd0dd0de0ee0ef0ff0fg0gg0gh0hh0hh0kk0kk0kl0lm0mm0nn0nn0nn0oo0oo2aa0bb0bb0bc0cc0cc0cd0dd0dd0ee0ee0ef0ff0fg0gg0gh0hh0hi0ii0ij0jk0kk0ll0ll0mm0mm0nn0no0oo2aa0ab0bc0cc0dd0gh0hh0hi0ij0kk0kl0lm0nn0no0oo2aa0ab0bb0cc0cd0dd0ee0ef0ff0fg0gh0hh0hj0jj0kl0lm0mn0no2cd0dd0ee0ef0fg0gh0hi0ij0jk0kl0lm0mn0no2ab0bb0cc0cd0de0ef0fg0gg0gh0hj0jk0kl0lm0mn0no2cc0cc0cc0dd0de0ee0ef0ff0gg0gh0hi0ii0jj0jk0kl0lm0mn0nn0oo2ag0jj0jj0jj0jj0kk0kk0kk0ll0ll0lm0mm0mn0nn0nn0no0oo0oo2aa0aa0aa0aa0bb0bb0bc0cc0cc0cd0dd0dd0dd0ei0ij0jj0jj0jk0kk0kk0kl0ll0ll0mm0mm0mn0nn0no0oo0oo2aa0aa0bb0bb0bc0cd0dd0dd0ee0hh0hh0hi0ii0ij0jj0jj0kk0kk0kl0ll0ll0lm0mm0mn0nn0no0oo0oo2aa0aa0aa0bb0bb0bb0cc0cc0cc0cd0dd0dd0ee0ee0ef0ff0ff0gg0gg0gh0hh0kk0lm0mm0nn0no2aa0ab0bc0cc0dd0de0ee0ff0gg0gh0hh0ii0ii0jj0kk0km0mm0mn0no0oo2aa0ab0bc0dd0ee0ff0ii0ii0ii0jj0jj0jj0jk0kk0kk0ll0ll0ll0mm0mm0mn0nn0nn0oo0oo2aa0aa0ab0bb0bb0cc0cc0cd0dd0ee0ef0ff0fg0gg0gg0hh0hh0hi0ii0ij0jj0jk0kk0kl0ll0lm0mm0mn0nn0no0oo3cc0cc0cc0dd0dd0dd0ee0ee0ee0ff0ff0fg0gg0gh0hh0hi0ii0ij0jj0jk0kk0kl0ll0ll0mm0mm0mn0nn0no0oo2aa0aa0aa0ab0bb0bc0cd0de0ef0fg0jj0jj0jj0kk0kk0kk0ll0ll0lm0mm0mn0nn0no0oo0oo2aa0aa0bb0bb0bc0cc0cc0cd0dd0dd0ee0ee0ff0ff0gg0gg0hh0hh0hi0ii0ij0jj0jj0jk0kk0ll0ll0mm0mm0mn0nn2bb0bb0bb0bc0cc0cc0dd0dd0dd0de0ee0ee0ee0ff0ff0ff0fg0gg0gg0gh0hh0hh0hi0ii0ii0jj0jj0jj0kk0kk0kk0kl0ll0ll0mm0mm0mn0nn0nn0no0oo0oo2aa0aa0ab0bb0bb0cc0cc0cd0dd0dd0ee0ee0ef0ff0ff0gg0gg0gg0hh0hh0hi0ii0ii0jj0jj0kk0kk0kl0ll2bb0bb0bc0cc0cd0dd0de0ee0ff0ff0fg0gg0gg0gh0hh0hh0ii0ii0jj0mm0mm0nn0no0oo0oo2aa0aa0ab0bb0bb0cc0cd0dd0de0ee0ef0ff0gg0gg0gg0hh0hh0hi0ii0jj0jk0kk0kl0lm0mm0nn0no0oo2aa0aa0dd0dd0dd0ee0ee0ef0fg0gg0gh0hh0hi0ii0ii0jj0jj0jk0kk0kk0ll0ll0lm0mm0nn0nn0oo2aa0aa0aa0bb0bb0bc0cc0cd0de0eg0gh0hi0ii0ii0jj0jj0jj0kk0kk0kl0ll0ll2bb0bb0bb0bc0cc0cd0dd0dd0ee0ee0ee0ff0ff0ff0fg0gg0gg0jj0jj0jj0kk0kk0kl0ll0lm0mm0mm0nn0nn0no0oo0oo2aa0aa0ab0bb0ee0ee0ff0ff0ff0gg0gg0hh0hh0hh0ii0ii0ii0jj0jj0jj0kk0kl0ll0lm0mm0mn0nn0no0oo0oo2cc0cc0cc0cc0dd0dd0ee0ee0ff0ff0gg0gg0gh0hh0hi0jj0kk0kl0ll0mm0mn0nn0no2aa0aa0bb0bb0bc0cc0cc0ff0ff0ff0gg0gh0hh0hh0ii0ii0ij0jj0jj0kk0kk0kk0ll0lm0mm0mn0nn2bb0bb0bb0cc0cc0cc0dd0dd0de0ee0ef0ff0fg0gh0hh0kk0kk0kk0ll0ll0ll0mm0mm0mm0nn0nn0no0oo0oo2aa0aa0ab0bb0bc0cc0cc0ff0ff0ff0gg0gh0hh0hi0ii0ii0jj0jj0mm0mm0mn0nn0nn0no0oo0oo2cc0cc0cc0dd0dd0ee0ff0ff0ii0ii0ij0jj0jj0jk0kk0kk0kl0ll0ll0lm0mm0mm0mn0nn0nn0oo0oo2cc0cc0dd0de0ee0hi0ii0jj0jk0km0mn0no2ab0ee0ee0ff0ff0gg0gh0hi0ii0ll0ll0ll0mm0mm0mn0nn0no0oo2aa0aa0dd0dd0dd0ee0ff0fg0gg0hh0hh0ii0ii0ll0ll0lm0mm0mn0nn0no0oo2cc0cc0cd0gg0gg0hh0hh0ii0ii0ij0jj0jj0mm0mn0nn0no0oo2cc0cc0dd0de0hh0hi0ii0jj0jj0kk0kk0nn0nn0oo2cc0cc0dd0dd0ee0ee0hh0hi0ij0mm0mn0nn0no0oo2cc0cc0cd0dd0gg0gg0gh0hi0ii0ll0ll0lm0mm0mn0oo';

function bukaKoordinat(t: string): [number, number, number, number, number, number][] {
  const hasil: [number, number, number, number, number, number][] = [];
  let halaman = 1, juz = 1;
  for (let i = 0; i < t.length; i += 3) {
    const v = t.charCodeAt(i) - 48;
    halaman += v >> 1;
    juz += v & 1;
    const awal = t.charCodeAt(i + 1) - 96;
    const akhir = t.charCodeAt(i + 2) - 96;
    hasil.push([0, 0, halaman, juz, awal, akhir]);
  }
  // Isi surat/ayat dari jumlah ayat per surat (SURAHS_DATA)
  let k = 0;
  for (const s of SURAHS_DATA) {
    for (let a = 1; a <= s.totalAyah; a++, k++) { hasil[k][0] = s.id; hasil[k][1] = a; }
  }
  return hasil;
}

export const RAW_QURAN_COORDINATES: [number, number, number, number, number, number][] = bukaKoordinat(KOORDINAT_RINGKAS);


// Indeks cepat pencarian (Lookup Cache)
const ayahCoordinateMap = new Map<string, QuranAyahCoordinate>();
const pageToAyahsMap = new Map<number, QuranAyahCoordinate[]>();
const surahToAyahsMap = new Map<number, QuranAyahCoordinate[]>();
const juzToAyahsMap = new Map<number, QuranAyahCoordinate[]>();
const surahByIdMap = new Map<number, QuranSurahInfo>();
const surahByNameMap = new Map<string, QuranSurahInfo>();
const juzByIdMap = new Map<number, QuranJuzInfo>();

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Alias dan variasi transliterasi nama surat umum (khususnya mushaf Indonesia & Kemenag)
const SURAH_ALIASES: Record<string, number> = {
  // Al-Mujadilah / Al-Mujadalah
  almujadalah: 58,
  mujadalah: 58,
  almujadilah: 58,
  mujadilah: 58,
  // An-Naba / Naba
  annaba: 78,
  naba: 78,
  annabaa: 78,
  // An-Nas / Nas
  annas: 114,
  nas: 114,
  // At-Tahrim / Tahrim
  attahrim: 66,
  tahrim: 66,
  // Ali Imran
  aliimran: 3,
  alimran: 3,
  imran: 3,
  // Al-Baqarah
  albaqarah: 2,
  baqarah: 2,
  // Al-Fatihah
  alfatihah: 1,
  fatihah: 1,
  // Al-An'am
  alanam: 6,
  anam: 6,
  // Al-A'raf
  alaraf: 7,
  araf: 7,
  // At-Taubah
  attaubah: 9,
  taubah: 9,
  baraah: 9,
  albaraah: 9,
  // Al-Isra / Bani Israil
  alisra: 17,
  isra: 17,
  baniisrail: 17,
  // Al-Anbiya
  alanbiya: 21,
  anbiya: 21,
  // Al-Mu'minun
  almuminun: 23,
  muminun: 23,
  // Asy-Syu'ara
  asysyuara: 26,
  syuara: 26,
  ashsyuara: 26,
  // Al-Ankabut
  alankabut: 29,
  ankabut: 29,
  // Ar-Rum
  arrum: 30,
  rum: 30,
  // As-Sajdah
  assajdah: 32,
  sajdah: 32,
  // Al-Ahzab
  alahzab: 33,
  ahzab: 33,
  // Fatir / Fathir
  fatir: 35,
  fathir: 35,
  // Yasin
  yasin: 36,
  // As-Saffat
  assaffat: 37,
  saffat: 37,
  // Az-Zumar
  azzumar: 39,
  zumar: 39,
  // Ghafir / Al-Mu'min
  ghafir: 40,
  almumin: 40,
  // Asy-Syura
  asysyura: 42,
  syura: 42,
  ashsyura: 42,
  // Ad-Dukhan
  addukhan: 44,
  dukhan: 44,
  // Al-Jasiyah
  aljasiyah: 45,
  aljatsiyah: 45,
  jatsiyah: 45,
  // Al-Hujurat
  alhujurat: 49,
  hujurat: 49,
  // Az-Zariyat
  azzariyat: 51,
  zariyat: 51,
  // Ar-Rahman
  arrahman: 55,
  rahman: 55,
  // Al-Waqi'ah
  alwaqiah: 56,
  waqiah: 56,
  // Al-Hadid
  alhadid: 57,
  hadid: 57,
  // Al-Hasyr
  alhasyr: 59,
  hasyr: 59,
  // Al-Jumu'ah
  aljumuah: 62,
  jumuah: 62,
  // Al-Munafiqun
  almunafiqun: 63,
  munafiqun: 63,
  // At-Talaq
  attalaq: 65,
  talaq: 65,
  // Al-Mulk / Tabarak
  almulk: 67,
  mulk: 67,
  tabarak: 67,
  // Al-Qalam
  alqalam: 68,
  qalam: 68,
  // Al-Insan / Ad-Dahr
  alinsan: 76,
  insan: 76,
  addahr: 76,
  dahr: 76,
  // An-Nazi'at
  annaziat: 79,
  naziat: 79,
  // 'Abasa
  abasa: 80,
  // Al-Mutaffifin
  almutaffifin: 83,
  mutaffifin: 83,
  almuthaffifin: 83,
  muthaffifin: 83,
  // Al-Insyiqaq
  alinsyiqaq: 84,
  insyiqaq: 84,
  // Al-Ghasyiyah
  algasyiyah: 88,
  alghasyiyah: 88,
  gasyiyah: 88,
  ghasyiyah: 88,
  // Asy-Syams
  asysyams: 91,
  syams: 91,
  ashsyams: 91,
  // Ad-Dhuha
  addhuha: 93,
  adduha: 93,
  dhuha: 93,
  duha: 93,
  // Asy-Syarh / Al-Insyirah / Alam Nasyrah
  asysyarh: 94,
  syarh: 94,
  alinsyirah: 94,
  insyirah: 94,
  alamnasyrah: 94,
  // At-Tin
  attin: 95,
  tin: 95,
  // Al-'Alaq / Iqra
  alalaq: 96,
  alaq: 96,
  iqra: 96,
  // Al-Bayyinah
  albayyinah: 98,
  bayyinah: 98,
  // Az-Zalzalah
  alzalzalah: 99,
  azzalzalah: 99,
  zalzalah: 99,
  // Al-'Adiyat
  aladiyat: 100,
  adiyat: 100,
  // Al-Qari'ah
  alqariah: 101,
  qariah: 101,
  // At-Takatsur
  attakatsur: 102,
  takatsur: 102,
  attakasur: 102,
  takasur: 102,
  // Al-'Asr
  alasr: 103,
  asr: 103,
  // Al-Humazah
  alhumazah: 104,
  humazah: 104,
  // Al-Fil
  alfil: 105,
  fil: 105,
  // Quraisy
  quraisy: 106,
  quraysh: 106,
  alquraisy: 106,
  // Al-Ma'un
  almaun: 107,
  maun: 107,
  // Al-Kautsar
  alkautsar: 108,
  kautsar: 108,
  alkausar: 108,
  kausar: 108,
  // Al-Kafirun
  alkafirun: 109,
  kafirun: 109,
  // An-Nasr
  annasr: 110,
  nasr: 110,
  // Al-Lahab / Al-Masad
  allahab: 111,
  lahab: 111,
  almasad: 111,
  masad: 111,
  // Al-Ikhlas
  alikhlas: 112,
  ikhlas: 112,
  // Al-Falaq
  alfalaq: 113,
  falaq: 113
};

// Inisialisasi struktur map indeks
for (const s of SURAHS_DATA) {
  surahByIdMap.set(s.id, s);
  surahByNameMap.set(normalizeName(s.name), s);
  const stripped = normalizeName(s.name).replace(/^(al|an|at|as|ar|ad|az|ash|adh|adz|ath|asy)/, '');
  if (stripped && !surahByNameMap.has(stripped)) {
    surahByNameMap.set(stripped, s);
  }
}

for (const j of JUZ_DATA) {
  juzByIdMap.set(j.juz, j);
}

for (const raw of RAW_QURAN_COORDINATES) {
  const [surah, ayah, page, juz, startLine, endLine] = raw;
  const item: QuranAyahCoordinate = {
    surah,
    ayah,
    page,
    juz,
    startLine,
    endLine,
    line: endLine
  };
  const key = `${surah}:${ayah}`;
  ayahCoordinateMap.set(key, item);

  if (!pageToAyahsMap.has(page)) pageToAyahsMap.set(page, []);
  pageToAyahsMap.get(page)!.push(item);

  if (!surahToAyahsMap.has(surah)) surahToAyahsMap.set(surah, []);
  surahToAyahsMap.get(surah)!.push(item);

  if (!juzToAyahsMap.has(juz)) juzToAyahsMap.set(juz, []);
  juzToAyahsMap.get(juz)!.push(item);
}

/**
 * Mencari metadata surat berdasarkan nomor (1-114) atau nama surat (misal 'Al-Ahzab', 'al ahzab', 'Annaba', 'Almujadalah')
 */
export function getSurahInfo(surah: number | string): QuranSurahInfo | undefined {
  if (typeof surah === 'number') {
    return surahByIdMap.get(surah);
  }
  const parsed = parseInt(surah, 10);
  if (!isNaN(parsed) && surahByIdMap.has(parsed)) {
    return surahByIdMap.get(parsed);
  }
  const norm = normalizeName(surah);
  if (!norm) return undefined;

  // 1. Cek langsung di alias dictionary
  if (SURAH_ALIASES[norm]) {
    return surahByIdMap.get(SURAH_ALIASES[norm]);
  }

  // 2. Cek di nama surat terdaftar
  if (surahByNameMap.has(norm)) {
    return surahByNameMap.get(norm);
  }

  // 3. Cek setelah membuang prefix (al, an, at, as, ar, ad, dll)
  const stripped = norm.replace(/^(al|an|at|as|ar|ad|az|ash|adh|adz|ath|asy)/, '');
  if (SURAH_ALIASES[stripped]) {
    return surahByIdMap.get(SURAH_ALIASES[stripped]);
  }
  if (surahByNameMap.has(stripped)) {
    return surahByNameMap.get(stripped);
  }

  // 4. Fuzzy / substring match
  for (const s of SURAHS_DATA) {
    const sNorm = normalizeName(s.name);
    if (sNorm.includes(stripped) || stripped.includes(sNorm)) {
      return s;
    }
  }

  return undefined;
}

/**
 * Mencari metadata juz (1-30)
 */
export function getJuzInfo(juz: number): QuranJuzInfo | undefined {
  return juzByIdMap.get(juz);
}

/**
 * Mengambil koordinat spesifik ayat (Surat & Ayat -> Halaman, Juz, Baris Awal, Baris Akhir)
 */
export function getAyahCoordinate(surah: number | string, ayah: number): QuranAyahCoordinate | undefined {
  const sInfo = getSurahInfo(surah);
  if (!sInfo) return undefined;
  return ayahCoordinateMap.get(`${sInfo.id}:${ayah}`);
}

/**
 * Mengambil daftar seluruh ayat yang terdapat pada halaman tertentu (1 - 604)
 */
export function getAyahsByPage(page: number): QuranAyahCoordinate[] {
  return pageToAyahsMap.get(page) || [];
}

/**
 * Mengambil daftar seluruh ayat dalam sebuah surat
 */
export function getAyahsBySurah(surah: number | string): QuranAyahCoordinate[] {
  const sInfo = getSurahInfo(surah);
  if (!sInfo) return [];
  return surahToAyahsMap.get(sInfo.id) || [];
}

/**
 * Mengambil daftar seluruh ayat dalam juz tertentu
 */
export function getAyahsByJuz(juz: number): QuranAyahCoordinate[] {
  return juzToAyahsMap.get(juz) || [];
}

/**
 * Format string standar untuk tampilan di UI
 * Contoh: "QS. Al-Ahzab [33]: 4 (Hlm. 418, Brs. 8, Juz 21)"
 */
export function formatAyahCoordinate(surah: number | string, ayah: number): string {
  const sInfo = getSurahInfo(surah);
  if (!sInfo) return `Surat ${surah} Ayat ${ayah}`;
  const coord = getAyahCoordinate(sInfo.id, ayah);
  if (!coord) return `QS. ${sInfo.name} [${sInfo.id}]: ${ayah}`;
  return `QS. ${sInfo.name} [${sInfo.id}]: ${ayah} (Hlm. ${coord.page}, Brs. ${coord.line}, Juz ${coord.juz})`;
}

/**
 * KALKULASI HAFALAN RUTE MUNDUR (An-Nas s.d Target Surat & Ayat)
 * 
 * Sesuai metode tahfidz standar di pesantren/halaqah:
 * - Urutan surat mundur: 114, 113, ..., (targetSurah + 1), targetSurah
 * - Di dalam surat berjalan (targetSurah): urutan ayat maju: 1 s.d targetAyah
 * 
 * Contoh Kasus:
 * Santri hafal An-Nas s.d Al-Ahzab [33] ayat 4 (Halaman 418 baris 8/9):
 * 1. Surat 34 (Saba) s.d Surat 114 (An-Nas) = 177 halaman penuh (Halaman 428 - 604)
 * 2. Surat 33 (Al-Ahzab) ayat 1 s.d 4 = berhenti di halaman 418 baris 8 (~0.53 - 0.6 halaman)
 * 3. Total Halaman = ~177.53 - 177.60 Halaman
 * 4. Juz 30 s.d Juz 23 = 8 Juz penuh (100%)
 * 5. Juz 22 = 14 dari 20 halaman (~70%)
 * 6. Juz 21 = ~0.53 halaman dari 20 halaman (~2.7%)
 * 7. Total Juz Desimal = ~8.73 Juz
 */
/**
 * Menghitung bobot fisik halaman (0 s.d 1.0) berdasarkan baris mushaf yang tercover
 * Termasuk baris judul surat dan basmalah jika ayat 1 surat tersebut dihafal
 */
function computePageWeight(
  pageNum: number,
  memList: QuranAyahCoordinate[],
  allPageAyahs: QuranAyahCoordinate[]
): number {
  if (memList.length === 0) return 0;
  if (memList.length === allPageAyahs.length) return 1.0;

  const lines = new Set<number>();
  for (const item of memList) {
    for (let l = item.startLine; l <= item.endLine; l++) {
      lines.add(l);
    }
  }

  // Sertakan baris judul surat dan basmalah jika ayat 1 dari surat yang mulai di halaman ini dihafal
  for (const s of SURAHS_DATA) {
    if (s.startPage === pageNum) {
      const hasAyah1 = memList.some(item => item.surah === s.id && item.ayah === 1);
      if (hasAyah1) {
        const sAyah1 = getAyahCoordinate(s.id, 1);
        if (sAyah1 && sAyah1.startLine > 1) {
          const prevAyahs = allPageAyahs.filter(a => a.surah !== s.id && a.page === pageNum);
          const maxPrevLine = prevAyahs.length > 0 ? Math.max(...prevAyahs.map(a => a.endLine)) : 0;
          for (let l = maxPrevLine + 1; l < sAyah1.startLine; l++) {
            lines.add(l);
          }
        }
      }
    }
  }

  return Math.min(1.0, Math.max(0.05, Math.round((lines.size / 15) * 1000) / 1000));
}

export function calculateHafalanMundur(
  targetSurahInput: number | string,
  targetAyahInput: number
): HafalanCalculationResult {
  const sInfo = getSurahInfo(targetSurahInput);
  if (!sInfo) {
    throw new Error(`Surat tidak ditemukan: ${targetSurahInput}`);
  }
  const targetSurah = sInfo.id;
  const targetAyah = Math.min(Math.max(1, targetAyahInput), sInfo.totalAyah);
  const targetCoord = getAyahCoordinate(targetSurah, targetAyah)!;

  // Himpunan seluruh ayat yang dihafal
  const memorizedCoords: QuranAyahCoordinate[] = [];
  
  // 1. Surat penuh dari 114 s.d targetSurah + 1
  for (let s = 114; s > targetSurah; s--) {
    const sAyahs = surahToAyahsMap.get(s) || [];
    for (const a of sAyahs) {
      memorizedCoords.push(a);
    }
  }

  // 2. Surat berjalan (targetSurah): ayat 1 s.d targetAyah
  const activeSurahAyahs = surahToAyahsMap.get(targetSurah) || [];
  for (let a = 1; a <= targetAyah; a++) {
    const c = activeSurahAyahs[a - 1];
    if (c) memorizedCoords.push(c);
  }

  // Kelompokkan ayat yang dihafal berdasarkan halaman
  const memorizedPagesMap = new Map<number, QuranAyahCoordinate[]>();
  for (const c of memorizedCoords) {
    if (!memorizedPagesMap.has(c.page)) memorizedPagesMap.set(c.page, []);
    memorizedPagesMap.get(c.page)!.push(c);
  }

  // Hitung bobot fisik halaman:
  // - Halaman penuh (seluruh ayat di halaman tersebut dihafal) = 1.0
  // - Halaman sebagian = dihitung presisi berdasarkan porsi baris mushaf yang tercover
  let totalHalaman = 0;
  const pageWeights = new Map<number, number>();

  for (let p = 1; p <= 604; p++) {
    const memList = memorizedPagesMap.get(p);
    if (!memList || memList.length === 0) continue;

    const allPageAyahs = pageToAyahsMap.get(p) || [];
    const w = computePageWeight(p, memList, allPageAyahs);

    pageWeights.set(p, w);
    totalHalaman += w;
  }

  // Hitung capaian per Juz (1 s.d 30)
  const juzBreakdown: JuzBreakdownItem[] = [];
  let totalJuzDecimal = 0;

  for (const j of JUZ_DATA) {
    let memorizedInJuzPages = 0;
    let minAyahInJuz: QuranAyahCoordinate | null = null;
    let maxAyahInJuz: QuranAyahCoordinate | null = null;

    for (let p = j.startPage; p <= j.endPage; p++) {
      const w = pageWeights.get(p) || 0;
      memorizedInJuzPages += w;

      const memList = memorizedPagesMap.get(p);
      if (memList && memList.length > 0) {
        for (const c of memList) {
          if (!minAyahInJuz || c.surah < minAyahInJuz.surah || (c.surah === minAyahInJuz.surah && c.ayah < minAyahInJuz.ayah)) {
            minAyahInJuz = c;
          }
          if (!maxAyahInJuz || c.surah > maxAyahInJuz.surah || (c.surah === maxAyahInJuz.surah && c.ayah > maxAyahInJuz.ayah)) {
            maxAyahInJuz = c;
          }
        }
      }
    }

    const percentage = Math.min(100, Math.round((memorizedInJuzPages / j.totalPages) * 1000) / 10);
    const status: 'FULL' | 'PARTIAL' | 'EMPTY' = 
      percentage >= 99.5 ? 'FULL' : percentage > 0.5 ? 'PARTIAL' : 'EMPTY';

    const juzFraction = Math.min(1.0, memorizedInJuzPages / j.totalPages);
    totalJuzDecimal += juzFraction;

    let desc = 'Belum dihafal';
    if (status === 'FULL') {
      desc = 'Penuh (100%)';
    } else if (status === 'PARTIAL' && minAyahInJuz && maxAyahInJuz) {
      const sMin = surahByIdMap.get(minAyahInJuz.surah)?.name || minAyahInJuz.surah;
      const sMax = surahByIdMap.get(maxAyahInJuz.surah)?.name || maxAyahInJuz.surah;
      desc = `${sMin}: ${minAyahInJuz.ayah} s.d ${sMax}: ${maxAyahInJuz.ayah}`;
    }

    juzBreakdown.push({
      juz: j.juz,
      name: j.name,
      status,
      pagesMemorized: Math.round(memorizedInJuzPages * 100) / 100,
      totalPages: j.totalPages,
      percentage,
      ayahRangeDescription: desc
    });
  }

  return {
    direction: 'backward',
    targetSurah: sInfo.id,
    targetSurahName: sInfo.name,
    targetAyah,
    targetPage: targetCoord.page,
    targetLine: targetCoord.line,
    targetJuz: targetCoord.juz,
    totalHalaman: Math.round(totalHalaman * 100) / 100,
    totalJuzDecimal: Math.round(totalJuzDecimal * 100) / 100,
    totalAyat: memorizedCoords.length,
    juzBreakdown,
    surahRangeDesc: `An-Nas [114]: 6 s.d ${sInfo.name} [${sInfo.id}]: ${targetAyah}`
  };
}

/**
 * KALKULASI HAFALAN RUTE MAJU (Al-Fatihah 1:1 s.d Target Surat & Ayat)
 */
export function calculateHafalanMaju(
  targetSurahInput: number | string,
  targetAyahInput: number
): HafalanCalculationResult {
  const sInfo = getSurahInfo(targetSurahInput);
  if (!sInfo) {
    throw new Error(`Surat tidak ditemukan: ${targetSurahInput}`);
  }
  const targetSurah = sInfo.id;
  const targetAyah = Math.min(Math.max(1, targetAyahInput), sInfo.totalAyah);
  const targetCoord = getAyahCoordinate(targetSurah, targetAyah)!;

  const memorizedCoords: QuranAyahCoordinate[] = [];
  
  // 1. Surat penuh dari 1 s.d targetSurah - 1
  for (let s = 1; s < targetSurah; s++) {
    const sAyahs = surahToAyahsMap.get(s) || [];
    for (const a of sAyahs) {
      memorizedCoords.push(a);
    }
  }

  // 2. Surat berjalan: ayat 1 s.d targetAyah
  const activeSurahAyahs = surahToAyahsMap.get(targetSurah) || [];
  for (let a = 1; a <= targetAyah; a++) {
    const c = activeSurahAyahs[a - 1];
    if (c) memorizedCoords.push(c);
  }

  const memorizedPagesMap = new Map<number, QuranAyahCoordinate[]>();
  for (const c of memorizedCoords) {
    if (!memorizedPagesMap.has(c.page)) memorizedPagesMap.set(c.page, []);
    memorizedPagesMap.get(c.page)!.push(c);
  }

  let totalHalaman = 0;
  const pageWeights = new Map<number, number>();

  for (let p = 1; p <= 604; p++) {
    const memList = memorizedPagesMap.get(p);
    if (!memList || memList.length === 0) continue;

    const allPageAyahs = pageToAyahsMap.get(p) || [];
    const w = computePageWeight(p, memList, allPageAyahs);

    pageWeights.set(p, w);
    totalHalaman += w;
  }

  const juzBreakdown: JuzBreakdownItem[] = [];
  let totalJuzDecimal = 0;

  for (const j of JUZ_DATA) {
    let memorizedInJuzPages = 0;
    let minAyahInJuz: QuranAyahCoordinate | null = null;
    let maxAyahInJuz: QuranAyahCoordinate | null = null;

    for (let p = j.startPage; p <= j.endPage; p++) {
      const w = pageWeights.get(p) || 0;
      memorizedInJuzPages += w;

      const memList = memorizedPagesMap.get(p);
      if (memList && memList.length > 0) {
        for (const c of memList) {
          if (!minAyahInJuz || c.surah < minAyahInJuz.surah || (c.surah === minAyahInJuz.surah && c.ayah < minAyahInJuz.ayah)) {
            minAyahInJuz = c;
          }
          if (!maxAyahInJuz || c.surah > maxAyahInJuz.surah || (c.surah === maxAyahInJuz.surah && c.ayah > maxAyahInJuz.ayah)) {
            maxAyahInJuz = c;
          }
        }
      }
    }

    const percentage = Math.min(100, Math.round((memorizedInJuzPages / j.totalPages) * 1000) / 10);
    const status: 'FULL' | 'PARTIAL' | 'EMPTY' = 
      percentage >= 99.5 ? 'FULL' : percentage > 0.5 ? 'PARTIAL' : 'EMPTY';

    const juzFraction = Math.min(1.0, memorizedInJuzPages / j.totalPages);
    totalJuzDecimal += juzFraction;

    let desc = 'Belum dihafal';
    if (status === 'FULL') {
      desc = 'Penuh (100%)';
    } else if (status === 'PARTIAL' && minAyahInJuz && maxAyahInJuz) {
      const sMin = surahByIdMap.get(minAyahInJuz.surah)?.name || minAyahInJuz.surah;
      const sMax = surahByIdMap.get(maxAyahInJuz.surah)?.name || maxAyahInJuz.surah;
      desc = `${sMin}: ${minAyahInJuz.ayah} s.d ${sMax}: ${maxAyahInJuz.ayah}`;
    }

    juzBreakdown.push({
      juz: j.juz,
      name: j.name,
      status,
      pagesMemorized: Math.round(memorizedInJuzPages * 100) / 100,
      totalPages: j.totalPages,
      percentage,
      ayahRangeDescription: desc
    });
  }

  return {
    direction: 'forward',
    targetSurah: sInfo.id,
    targetSurahName: sInfo.name,
    targetAyah,
    targetPage: targetCoord.page,
    targetLine: targetCoord.line,
    targetJuz: targetCoord.juz,
    totalHalaman: Math.round(totalHalaman * 100) / 100,
    totalJuzDecimal: Math.round(totalJuzDecimal * 100) / 100,
    totalAyat: memorizedCoords.length,
    juzBreakdown,
    surahRangeDesc: `Al-Fatihah [1]: 1 s.d ${sInfo.name} [${sInfo.id}]: ${targetAyah}`
  };
}

/**
 * Menghitung volume rentang setoran antara 2 titik ayat (untuk setoran Ziyadah atau Murojaah harian)
 */
export function calculateRentangHafalan(
  fromSurahInput: number | string,
  fromAyah: number,
  toSurahInput: number | string,
  toAyah: number,
  direction: 'forward' | 'backward' | 'auto' = 'auto'
): HafalanRangeResult {
  const sStart = getSurahInfo(fromSurahInput);
  const sEnd = getSurahInfo(toSurahInput);
  if (!sStart || !sEnd) {
    throw new Error('Surat awal atau akhir tidak valid');
  }

  const cStart = getAyahCoordinate(sStart.id, fromAyah) || {
    surah: sStart.id, ayah: fromAyah, page: sStart.startPage, juz: sStart.startJuz, startLine: 1, endLine: 1, line: 1
  };
  const cEnd = getAyahCoordinate(sEnd.id, toAyah) || {
    surah: sEnd.id, ayah: toAyah, page: sEnd.endPage, juz: sEnd.endJuz, startLine: 15, endLine: 15, line: 15
  };

  // 1. RUTE MUNDUR (Hafalan Belakang: dari An-Nas [114] mundur ke target surat & ayat)
  const isBackwardRoute = direction === 'backward' || (direction === 'auto' && (sStart.id === 114 || sEnd.id === 114));
  if (isBackwardRoute) {
    let targetSurah = sStart.id;
    let targetAyah = fromAyah;
    if (sStart.id === 114 && sEnd.id !== 114) {
      targetSurah = sEnd.id;
      targetAyah = toAyah;
    } else if (sEnd.id === 114 && sStart.id !== 114) {
      targetSurah = sStart.id;
      targetAyah = fromAyah;
    } else {
      // Jika keduanya bukan 114 atau keduanya 114: target adalah surat dengan urutan lebih awal (angka lebih kecil)
      if (sStart.id < sEnd.id || (sStart.id === sEnd.id && fromAyah <= toAyah)) {
        targetSurah = sStart.id;
        targetAyah = fromAyah;
      } else {
        targetSurah = sEnd.id;
        targetAyah = toAyah;
      }
    }

    const res = calculateHafalanMundur(targetSurah, targetAyah);
    return {
      startSurah: sStart.id,
      startAyah: fromAyah,
      endSurah: sEnd.id,
      endAyah: toAyah,
      startPage: cStart.page,
      startLine: cStart.startLine,
      endPage: cEnd.page,
      endLine: cEnd.endLine,
      totalHalaman: res.totalHalaman,
      totalJuzDecimal: res.totalJuzDecimal,
      totalAyat: res.totalAyat
    };
  }

  // 2. RUTE MAJU (Hafalan Depan: dari Al-Fatihah [1] maju ke target surat & ayat)
  const isForwardRoute = direction === 'forward' || (direction === 'auto' && (sStart.id === 1 || sEnd.id === 1));
  if (isForwardRoute && (sStart.id === 1 || sEnd.id === 1)) {
    let targetSurah = sStart.id === 1 ? sEnd.id : sStart.id;
    let targetAyah = sStart.id === 1 ? toAyah : fromAyah;
    const res = calculateHafalanMaju(targetSurah, targetAyah);
    return {
      startSurah: sStart.id,
      startAyah: fromAyah,
      endSurah: sEnd.id,
      endAyah: toAyah,
      startPage: cStart.page,
      startLine: cStart.startLine,
      endPage: cEnd.page,
      endLine: cEnd.endLine,
      totalHalaman: res.totalHalaman,
      totalJuzDecimal: res.totalJuzDecimal,
      totalAyat: res.totalAyat
    };
  }

  // 3. Rentang fisik kontigu (misal setoran ziyadah harian dalam satu segmen mushaf)
  let first = cStart;
  let second = cEnd;
  if (first.page > second.page || (first.page === second.page && first.endLine > second.endLine)) {
    first = cEnd;
    second = cStart;
  }

  let totalHalaman = 0;
  if (first.page === second.page) {
    const lines = Math.max(1, second.endLine - first.startLine + 1);
    totalHalaman = lines / 15;
  } else {
    const firstPageFrac = (15 - first.startLine + 1) / 15;
    const lastPageFrac = second.endLine / 15;
    const middlePages = Math.max(0, second.page - first.page - 1);
    totalHalaman = firstPageFrac + middlePages + lastPageFrac;
  }

  const totalJuzDecimal = totalHalaman / 20;

  return {
    startSurah: first.surah,
    startAyah: first.ayah,
    endSurah: second.surah,
    endAyah: second.ayah,
    startPage: first.page,
    startLine: first.startLine,
    endPage: second.page,
    endLine: second.endLine,
    totalHalaman: Math.round(totalHalaman * 100) / 100,
    totalJuzDecimal: Math.round(totalJuzDecimal * 100) / 100,
    totalAyat: 0
  };
}

/**
 * MENGHITUNG ZIYADAH BERSIH (Net Addition)
 * Mencegah pelaporan ganda saat santri mengulang halaman yang sama karena belum lancar.
 * 
 * Logika:
 * Hanya menghitung selisih pertambahan dari posisi terjauh yang pernah dicapai sebelumnya.
 * Jika santri menyetor halaman yang sama dengan posisi terakhir (remidi), netZiyadah = 0.
 */
export function calculateNetZiyadah(
  previousPosition: { surah: number | string; ayah: number } | null | undefined,
  currentPosition: { surah: number | string; ayah: number },
  direction: 'backward' | 'forward' = 'backward'
): { netHalaman: number; netJuz: number; isRemidi: boolean } {
  if (!previousPosition) {
    const res = direction === 'backward'
      ? calculateHafalanMundur(currentPosition.surah, currentPosition.ayah)
      : calculateHafalanMaju(currentPosition.surah, currentPosition.ayah);
    return {
      netHalaman: res.totalHalaman,
      netJuz: res.totalJuzDecimal,
      isRemidi: false
    };
  }

  const prevRes = direction === 'backward'
    ? calculateHafalanMundur(previousPosition.surah, previousPosition.ayah)
    : calculateHafalanMaju(previousPosition.surah, previousPosition.ayah);

  const currRes = direction === 'backward'
    ? calculateHafalanMundur(currentPosition.surah, currentPosition.ayah)
    : calculateHafalanMaju(currentPosition.surah, currentPosition.ayah);

  const diffHalaman = Math.max(0, currRes.totalHalaman - prevRes.totalHalaman);
  const diffJuz = Math.max(0, currRes.totalJuzDecimal - prevRes.totalJuzDecimal);
  const isRemidi = diffHalaman === 0;

  return {
    netHalaman: Math.round(diffHalaman * 100) / 100,
    netJuz: Math.round(diffJuz * 100) / 100,
    isRemidi
  };
}

/**
 * Hasil perhitungan halaman setoran harian (mushaf fisik)
 */
export interface SetoranHalamanResult {
  halaman: number;
  startPage: number;
  endPage: number;
  startSurah: QuranSurahInfo;
  endSurah: QuranSurahInfo;
  startAyah: number;
  endAyah: number;
  totalAyat: number;
}

/**
 * Parsing string rentang hafalan/setoran, misal:
 * - "Annaba 1 - annas 6"
 * - "Almujadalah 1 - attahrim 12"
 * - "Al-Baqarah 1 - 20"
 * - "An-Naba 1 s.d An-Nas 6"
 */
export function parseRentangHafalanString(str: string): {
  startSurah: string;
  startAyah: number;
  endSurah: string;
  endAyah: number;
} | null {
  if (!str) return null;
  const cleaned = str.trim();
  const parts = cleaned.split(/\s+[-–—]\s+|\s+s\.?d\.?\s+|\s+sampai\s+/i);
  if (parts.length !== 2) return null;

  const parsePart = (p: string) => {
    const match = p.match(/^(.+?)(?:\s*(?:ayat|:)\s*|\s+)(\d+)$/i);
    if (match) {
      return { surah: match[1].trim(), ayah: parseInt(match[2], 10) };
    }
    const numOnly = p.match(/^(\d+)$/);
    if (numOnly) {
      return { surah: '', ayah: parseInt(numOnly[1], 10) };
    }
    return { surah: p.trim(), ayah: 1 };
  };

  const p1 = parsePart(parts[0]);
  const p2 = parsePart(parts[1]);
  if (!p2.surah && p1.surah) {
    p2.surah = p1.surah;
  }
  return {
    startSurah: p1.surah,
    startAyah: p1.ayah,
    endSurah: p2.surah,
    endAyah: p2.ayah
  };
}

/**
 * Menghitung jumlah halaman setoran harian (Ziyadah/Sabqi/Manzil/Murojaah) secara presisi
 * Contoh:
 * - Annaba 1 - annas 6 => 23 halaman (Hal 582 s.d 604)
 * - Almujadalah 1 - attahrim 12 => 20 halaman (Hal 542 s.d 561)
 * - An-Naba 1 - 40 => 1.5 halaman
 * - Al-Mulk 1 - 30 => 2.5 halaman
 * - Al-Baqarah 1 - 141 => 20 halaman
 */
export function calculateHalamanSetoran(
  fromSurahInput: number | string,
  fromAyah: number,
  toSurahInput: number | string,
  toAyah: number
): SetoranHalamanResult | null {
  const s1 = getSurahInfo(fromSurahInput);
  const s2 = getSurahInfo(toSurahInput);
  if (!s1 || !s2) return null;

  let startS = s1, endS = s2, startA = Math.max(1, fromAyah || 1), endA = Math.max(1, toAyah || 1);
  if (s1.id > s2.id || (s1.id === s2.id && startA > endA)) {
    startS = s2; endS = s1; startA = Math.max(1, toAyah || 1); endA = Math.max(1, fromAyah || 1);
  }

  const cStart = getAyahCoordinate(startS.id, startA) || {
    surah: startS.id, ayah: startA, page: startS.startPage, juz: startS.startJuz, startLine: 1, endLine: 1, line: 1
  };
  const cEnd = getAyahCoordinate(endS.id, endA) || {
    surah: endS.id, ayah: endA, page: endS.endPage, juz: endS.endJuz, startLine: 15, endLine: 15, line: 15
  };

  // Jika mulai dari ayat 1 di awal surat yang terletak di atas halaman, hitung efektif baris 1 (termasuk judul & basmalah)
  const startEffectiveLine = (startA === 1 && cStart.page === startS.startPage) ? 1 : cStart.startLine;
  // Jika selesai di ayat terakhir surat yang terletak di akhir halaman, hitung efektif baris 15
  const endEffectiveLine = (endA === endS.totalAyah && cEnd.page === endS.endPage && cEnd.endLine >= 13) ? 15 : cEnd.endLine;

  let halaman = 0;
  if (cStart.page === cEnd.page) {
    const lines = Math.max(1, endEffectiveLine - startEffectiveLine + 1);
    const frac = lines / 15;
    if (frac <= 0.6) {
      halaman = 0.5;
    } else {
      halaman = 1;
    }
  } else {
    const firstPageFrac = (15 - startEffectiveLine + 1) / 15;
    const lastPageFrac = endEffectiveLine / 15;
    const middlePages = Math.max(0, cEnd.page - cStart.page - 1);
    const rawTotal = firstPageFrac + middlePages + lastPageFrac;

    // Jika mendekati bilangan bulat (selisih < 0.18 halaman), bulatkan ke bilangan bulat (contoh: 19.87 -> 20, 22.8 -> 23)
    const nearestInt = Math.round(rawTotal);
    if (Math.abs(rawTotal - nearestInt) < 0.18) {
      halaman = nearestInt;
    } else {
      halaman = Math.round(rawTotal * 2) / 2; // step 0.5
    }
  }

  return {
    halaman,
    startPage: cStart.page,
    endPage: cEnd.page,
    startSurah: startS,
    endSurah: endS,
    startAyah: startA,
    endAyah: endA,
    totalAyat: 0
  };
}


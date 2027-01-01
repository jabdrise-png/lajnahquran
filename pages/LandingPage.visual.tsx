/**
 * Tiruan layar aplikasi untuk landing page (sama dengan desain kanvas). Isinya contoh ilustrasi.
 */
import React from 'react';

export const Centang: React.FC<{ warna?: string }> = ({ warna = '#059669' }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={warna} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-[3px] shrink-0">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const MockSetoran: React.FC = () => (
  <div className="w-[310px] max-w-full overflow-hidden rounded-[32px] border-[7px] border-slate-900 bg-white">
    <div className="border-b border-slate-200 px-4 py-3.5 text-[14px] font-semibold">Catat setoran · Fathan M.</div>
    <div className="flex flex-col gap-[11px] px-4 py-3.5 text-[13px]">
      <div className="flex justify-between text-slate-500"><span>Terakhir: Al-Kahf 31–40 · kemarin</span><span className="rounded-full bg-emerald-50 px-2 text-emerald-700">Hadir</span></div>
      <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-slate-100 p-1 text-center"><span className="rounded-[7px] bg-white p-[7px] font-semibold">Ziyadah</span><span className="p-[7px] text-slate-500">Murojaah</span></div>
      <div><div className="mb-1 text-slate-600">Mulai</div><div className="rounded-[10px] border border-slate-300 px-3 py-2.5 font-semibold">Al-Kahf · ayat 41</div></div>
      <div><div className="mb-1 text-slate-600">Sampai</div><div className="flex justify-between rounded-[10px] border border-slate-300 px-3 py-2.5 font-semibold"><span>−</span><span>ayat 50</span><span>+</span></div></div>
      <div className="grid grid-cols-2 gap-2"><div className="rounded-[10px] border border-slate-300 p-2 text-center">Kabir <b>0</b></div><div className="rounded-[10px] border border-slate-300 p-2 text-center">Shoghir <b>1</b></div></div>
      <div className="flex justify-between rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-emerald-800"><span>Predikat</span><b>Mumtaz</b></div>
      <div className="bg-primary rounded-[10px] p-3 text-center font-semibold text-white">Simpan setoran</div>
    </div>
  </div>
);

export const PesanBot: React.FC<{ judul?: string }> = ({ judul = 'Bot Lajnah · Telegram wali' }) => (
  <div className="max-w-[334px] rounded-2xl border border-slate-200 bg-white p-4 text-[14px] leading-[1.6] text-slate-700">
    <div className="mb-1.5 text-[12px] font-semibold text-slate-500">{judul}</div>
    Assalamu'alaikum, wali ananda Fathan.<br />Hari ini ananda setor <b>Ziyadah Al-Kahf 41–50</b> kepada Ust. Hamzah, predikat <b>Mumtaz</b>.<br />Jazakumullahu khairan.
  </div>
);

const MENU_MOCK = ['Beranda', 'Santri', 'Halaqah', 'Absensi', 'Setoran & Murojaah', 'Evaluasi', 'Ujian & Raport', 'Laporan'];
const HADIR_MOCK: [string, number][] = [['Sen', 92], ['Sel', 95], ['Rab', 90], ['Kam', 96], ['Jum', 88], ['Sab', 93], ['Ahd', 94]];
const HALAQAH_MOCK = [['Halaqah Ulya 3', 'Ust. Hamzah', '14 / 15', '11 hlm'], ['Halaqah Wustha 1', 'Ust. Salman', '12 / 12', '9 hlm'], ['Halaqah Ula 5', 'Ust. Yahya', '9 / 13', '4 hlm'], ['Halaqah Ula 2', 'Ust. Fahmi', '13 / 14', '8 hlm']];
/** Tiruan layar laptop: Beranda pengurus. Angka contoh, sama dengan kotak "Beranda pimpinan". */
export const MockBeranda: React.FC = () => (
  <div className="flex min-h-[520px] overflow-hidden rounded-xl border border-slate-200 bg-white text-left text-[13px] text-slate-900">
    <div className="flex w-[200px] shrink-0 flex-col gap-0.5 border-r border-slate-200 bg-slate-50 p-3">
      <div className="mb-3 flex items-center gap-2 px-2 py-1 font-semibold"><img src="/logo-lajnah.png" alt="" className="h-5 w-5 object-contain" />Ma'had Contoh</div>
      {MENU_MOCK.map((m, i) => <div key={m} className={`rounded-md px-2.5 py-1.5 ${i === 0 ? 'bg-slate-200/70 font-medium' : 'text-slate-500'}`}>{m}</div>)}
    </div>
    <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
      <div className="flex items-baseline justify-between"><span className="text-[17px] font-semibold">Beranda</span><span className="text-slate-400">Semester Genap · contoh</span></div>
      <div className="grid grid-cols-4 divide-x divide-slate-200 rounded-lg border border-slate-200">
        {[['Kehadiran hari ini', '94%'], ['Setoran pekan ini', '2.140'], ['Halaqah tertinggal', '2'], ['Wali tertaut', '230']].map(([a, b]) => (
          <div key={a} className="px-4 py-3"><div className="text-[12px] text-slate-500">{a}</div><div className="mt-0.5 text-[21px] font-semibold tracking-[-0.02em]">{b}</div></div>
        ))}
      </div>
      <div className="rounded-lg border border-slate-200 p-4">
        <div className="mb-3 font-medium">Kehadiran 7 hari terakhir</div>
        <div className="flex h-[110px] items-end gap-3">
          {HADIR_MOCK.map(([h, n]) => (
            <div key={h} className="flex h-full flex-1 flex-col justify-end gap-1 text-center text-[11px] text-slate-500">
              <span>{n}%</span><div className="bg-primary rounded-t" style={{ height: `${(n - 60) * 1.9}px`, opacity: 0.85 }} /><span>{h}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="grid grid-cols-[1.5fr_1.2fr_1fr_1fr] border-b border-slate-200 bg-slate-50 px-4 py-2 text-[12px] text-slate-500"><span>Halaqah</span><span>Musammi'</span><span>Hadir</span><span>Ziyadah</span></div>
        {HALAQAH_MOCK.map((r) => <div key={r[0]} className="grid grid-cols-[1.5fr_1.2fr_1fr_1fr] border-b border-slate-100 px-4 py-2 last:border-0">{r.map((c, i) => <span key={c} className={i ? 'text-slate-500' : 'font-medium'}>{c}</span>)}</div>)}
      </div>
    </div>
  </div>
);

const PesanGrup: React.FC = () => (
  <div className="whitespace-pre-line rounded-2xl border border-slate-200 bg-white p-[18px] text-[14px] leading-[1.7] text-slate-700">
    <div className="mb-1 text-[12px] font-semibold text-slate-500">Grup pengurus · Telegram</div>
    {`LAPORAN KEHADIRAN HALAQAH
Ahad, 6 Desember · Subuh · Mutawassithah
Hadir 171 dari 186 (91,9%)
Izin 6 · Sakit 4 · Alpa 3 · Terlambat 2

Tidak hadir:
1. [7A] Ahmad F. (Sakit)
2. [7B] Abdurrahman Z. (Izin)
…`}
  </div>
);

const KartuPosisi: React.FC = () => (
  <div className="flex flex-col gap-3">
    <div className="font-semibold">Posisi hafalan · Abdurrahman Zaid</div>
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-[13px] text-slate-500">Dari depan</div>
      <div className="text-[20px] font-semibold">Al-Baqarah · ayat 141</div>
      <div className="mt-2.5 h-2 rounded-full bg-slate-200"><div className="bg-primary h-2 w-[18%] rounded-full" /></div>
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-[13px] text-slate-500">Dari belakang</div>
      <div className="text-[20px] font-semibold">Al-Mulk · ayat 1</div>
      <div className="mt-2.5 flex h-2 justify-end rounded-full bg-slate-200"><div className="h-2 w-[10%] rounded-full bg-emerald-600" /></div>
    </div>
    <div className="text-[14px] text-slate-600">Total hafalan: <b>4,5 juz</b> · contoh</div>
  </div>
);

const TabelRekap: React.FC = () => (
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-[14px]">
    <div className="flex justify-between border-b border-slate-200 px-5 py-4 font-semibold"><span>Rekap periode · November</span><span className="font-normal text-slate-500">Halaqah Ulya 3 · contoh</span></div>
    <div className="grid grid-cols-[1.7fr_1fr_1.1fr_.8fr] gap-x-2 border-b border-slate-100 px-4 text-[13px] sm:px-5 py-3 text-[13px] text-slate-500"><span>Santri</span><span>Ziyadah</span><span>Murojaah</span><span>Hadir</span></div>
    {[['Fathan Mubarak', '12 hlm', '42 hlm', '96%'], ['Abdillah Rayhan', '9 hlm', '38 hlm', '92%'], ['Hanif Ramadhan', '7 hlm', '30 hlm', '100%']].map((r) => (
      <div key={r[0]} className="grid grid-cols-[1.7fr_1fr_1.1fr_.8fr] gap-x-2 border-b border-slate-100 px-4 text-[13px] sm:px-5 py-3">{r.map((c) => <span key={c}>{c}</span>)}</div>
    ))}
    <div className="px-5 py-3 font-medium text-emerald-600">Terisi otomatis dari setoran harian</div>
  </div>
);

const StatBeranda: React.FC = () => (
  <div className="grid grid-cols-2 gap-3">
    {[['Kehadiran hari ini', '94%', 'contoh', 'text-emerald-600'], ['Setoran pekan ini', '2.140', 'seluruh halaqah', 'text-slate-500'],
      ['Halaqah tertinggal', '2', 'perlu perhatian', 'text-red-600'], ['Wali tertaut', '230', 'menerima laporan', 'text-slate-500']].map(([a, b, c, w]) => (
      <div key={a} className="rounded-xl border border-slate-200 bg-white p-[18px]">
        <div className="text-[13px] text-slate-500">{a}</div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">{b}</div>
        <div className={`text-[13px] ${w}`}>{c}</div>
      </div>
    ))}
  </div>
);

/** Visual baris fitur: tiruan bawaan atau gambar sendiri. */
export const VisualFitur: React.FC<{ visual?: string; gambar?: string; alt?: string }> = ({ visual, gambar, alt }) => {
  const jenis = visual || (gambar ? 'gambar' : 'setoran');
  if (jenis === 'gambar') {
    return gambar
      ? <img src={gambar} alt={alt || ''} loading="lazy" className="w-full rounded-[20px] border border-slate-200 bg-slate-50 object-cover" />
      : <div className="flex aspect-[4/3] items-center justify-center rounded-[20px] border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-400">Belum ada gambar</div>;
  }
  if (jenis === 'posisi') return <KartuPosisi />;
  if (jenis === 'telegram') return <div className="flex flex-col items-center gap-4"><PesanBot /><PesanGrup /></div>;
  if (jenis === 'rekap') return <TabelRekap />;
  if (jenis === 'beranda') return <StatBeranda />;
  return <div className="flex justify-center"><MockSetoran /></div>;
};

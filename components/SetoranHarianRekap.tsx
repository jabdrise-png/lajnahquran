/**
 * Rekap setoran per santri (tab "Rekap per santri" di Riwayat & rekap setoran).
 *  - Ringkasan periode: santri, setoran, halaman, rata-rata kehadiran.
 *  - Layar lebar: tabel yang bisa diurutkan. HP: kartu per santri.
 *  - Ketuk santri → rincian setoran per tanggal.
 *  - batasHalaqah: musammi' hanya melihat santri halaqahnya sendiri.
 */
import React, { useState, useMemo, forwardRef, useImperativeHandle } from 'react';
import { ChevronRight, Filter, ArrowUpDown } from 'lucide-react';
import { useSupabaseData, useRiwayat } from '../hooks/useSupabaseData';
import { exportToExcel } from '../lib/utils';
import Modal from './Modal';
import { angkaId, rentangTanggal } from '../lib/tampilanMusammi';
import type { SetoranRow } from '../lib/v2Adapter';
import { teksPenilaian } from '../lib/penilaianSetoran';
import type { Santri } from '../types';

interface Props {
  startDate: string;
  endDate: string;
  filterMarhalah: string;
  filterKelas: string;
  filterJenisHalaqah: string;
  filterHalaqah: string;
  filterSkema: string;
  searchQuery: string;
  /** Bila diisi, hanya santri di halaqah ini yang ditampilkan (peran musammi'). */
  batasHalaqah?: number[];
}

export interface SetoranHarianRekapRef {
  exportData: () => void;
}

type Urut = 'nama' | 'setoran' | 'halaman' | 'kehadiran';
const LABEL_URUT: Record<Urut, string> = { nama: 'Nama', setoran: 'Setoran terbanyak', halaman: 'Halaman terbanyak', kehadiran: 'Kehadiran tertinggi' };

interface BarisRekap {
  s: Santri;
  halaqahNama: string;
  setoran: SetoranRow[];
  jumlah: number;
  halaman: number;
  ziyadah: number;
  murojaah: number;
  nilai: string;
  skor: number;
  hadir: number | null;
  terakhir: string | null;
}

const RANGE_BAWAAN = [
  { label: 'Mumtaz', min: 90 },
  { label: 'Jayyid Jiddan', min: 80 },
  { label: 'Jayyid', min: 70 },
  { label: 'Maqbul', min: 60 },
  { label: 'Dhaif', min: 0 },
];

const inisial = (nama: string) => (nama || '').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();

export const warnaNilai = (label: string) =>
  label.includes('Mumtaz') ? 'badge-hijau'
    : label.includes('Jayyid') ? 'badge-biru'
    : label.includes('Maqbul') ? 'badge-kuning'
    : label.includes('Dhaif') || label.includes('Rasib') ? 'badge-merah'
    : 'badge-netral';

const warnaHadir = (p: number) => (p >= 90 ? 'bg-emerald-500' : p >= 75 ? 'bg-blue-500' : 'bg-amber-500');

const BilahHadir: React.FC<{ persen: number | null; lebar?: string }> = ({ persen, lebar = 'w-full' }) => (
  <div className={`h-1.5 ${lebar} overflow-hidden rounded-full bg-slate-100`}>
    {persen !== null && <div className={`h-full rounded-full ${warnaHadir(persen)}`} style={{ width: `${Math.min(100, Math.max(0, persen))}%` }} />}
  </div>
);

const tanggalPanjang = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

const rentangAyat = (r: SetoranRow) =>
  r.surat_mulai && r.surat_selesai
    ? r.surat_mulai === r.surat_selesai
      ? `${r.surat_mulai} ${r.ayat_mulai}–${r.ayat_selesai}`
      : `${r.surat_mulai} ${r.ayat_mulai} – ${r.surat_selesai} ${r.ayat_selesai}`
    : [r.surat, r.ayat ? `ayat ${r.ayat}` : ''].filter(Boolean).join(' ') || '-';

const SetoranHarianRekap = forwardRef<SetoranHarianRekapRef, Props>(({
  startDate, endDate, filterMarhalah, filterKelas, filterJenisHalaqah, filterHalaqah, filterSkema, searchQuery, batasHalaqah,
}, ref) => {
  const { santri, halaqah, setoranHarian, attendance, appSettings, komponenSetoran } = useSupabaseData();
  useRiwayat(); // riwayat absensi/setoran dimuat saat halaman ini dibuka

  const [dipilih, setDipilih] = useState<BarisRekap | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const [urut, setUrut] = useState<Urut>('nama');

  const nilaiRanges: { label: string; min: number }[] = useMemo(() => {
    const val = appSettings.find((s) => s.key === 'SETORAN_AUTO_RANGES')?.value;
    if (val) { try { return JSON.parse(val); } catch { /* pakai bawaan */ } }
    return RANGE_BAWAAN;
  }, [appSettings]);

  // Santri → halaqah (riwayat keanggotaan bila ada)
  const santriHalaqahMap = useMemo(() => {
    const map = new Map<number, { id: number; nama: string; jenis?: string }[]>();
    halaqah.forEach((h) => {
      const tambah = (sid: number) => map.set(sid, [...(map.get(sid) || []), { id: Number(h.id), nama: h.nama, jenis: h.jenis || (h as { jenis_halaqah?: string }).jenis_halaqah }]);
      if (h.history) h.history.forEach((hs) => hs.santri && tambah(Number(hs.santri.id)));
      else (h.santri || []).forEach((s) => tambah(Number(s.id)));
    });
    return map;
  }, [halaqah]);

  const batas = useMemo(() => (batasHalaqah ? new Set(batasHalaqah.map(Number)) : null), [batasHalaqah]);
  const murojaahMode = (filterSkema || '').toLowerCase().includes('murojaah');

  const data: BarisRekap[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const urutRange = [...nilaiRanges].sort((a, b) => b.min - a.min);
    const hasil = santri.filter((s) => {
      const hList = santriHalaqahMap.get(Number(s.id)) || [];
      if (batas && !hList.some((h) => batas.has(h.id))) return false;
      if (filterMarhalah !== 'all' && s.marhalah !== filterMarhalah) return false;
      if (filterKelas !== 'all' && s.kelas !== filterKelas) return false;
      if (q && !s.nama.toLowerCase().includes(q)) return false;
      if (filterHalaqah !== 'all' && !hList.some((h) => String(h.id) === filterHalaqah)) return false;
      if (filterJenisHalaqah !== 'all' && !hList.some((h) => h.jenis === filterJenisHalaqah)) return false;
      return true;
    }).map((s): BarisRekap => {
      const hList = santriHalaqahMap.get(Number(s.id)) || [];
      const halaqahNama = (batas ? hList.filter((h) => batas.has(h.id)) : hList).map((h) => h.nama).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      let list = setoranHarian.filter((sh) => sh.santri_id === Number(s.id) && (!startDate || sh.tanggal >= startDate) && (!endDate || sh.tanggal <= endDate));
      if (filterSkema !== 'all') list = list.filter((sh) => (murojaahMode ? sh.counts_as_murojaah : sh.skema === filterSkema));
      const halaman = list.reduce((n, sh) => n + (Number(sh.jumlah_halaman) || 0), 0);
      const ziyadah = list.filter((sh) => sh.adds_memorization).reduce((n, sh) => n + (Number(sh.jumlah_halaman) || 0), 0);
      const murojaah = list.filter((sh) => sh.counts_as_murojaah).reduce((n, sh) => n + (Number(sh.jumlah_halaman) || 0), 0);

      let total = 0, dinilai = 0;
      list.forEach((sh) => {
        const r = nilaiRanges.find((x) => x.label === sh.nilai);
        if (r) { total += r.min; dinilai++; }
      });
      const skor = dinilai ? total / dinilai : 0;
      const nilai = dinilai ? (urutRange.find((r) => skor >= r.min)?.label || '-') : '-';

      const absen = attendance.filter((a) => a.personId === s.id && a.peran !== 'Musammi' && (!startDate || a.date >= startDate) && (!endDate || a.date <= endDate));
      const hadir = absen.length ? (absen.filter((a) => a.status === 'Hadir' || a.status === 'Terlambat').length / absen.length) * 100 : null;
      const terakhir = list.reduce<string | null>((m, sh) => (!m || sh.tanggal > m ? sh.tanggal : m), null);

      return { s, halaqahNama, setoran: list, jumlah: list.length, halaman, ziyadah, murojaah, nilai, skor, hadir, terakhir };
    });
    const banding: Record<Urut, (a: BarisRekap, b: BarisRekap) => number> = {
      nama: (a, b) => a.s.nama.localeCompare(b.s.nama),
      setoran: (a, b) => b.jumlah - a.jumlah || a.s.nama.localeCompare(b.s.nama),
      halaman: (a, b) => b.halaman - a.halaman || a.s.nama.localeCompare(b.s.nama),
      kehadiran: (a, b) => (b.hadir ?? -1) - (a.hadir ?? -1) || a.s.nama.localeCompare(b.s.nama),
    };
    return hasil.sort(banding[urut]);
  }, [santri, santriHalaqahMap, batas, setoranHarian, attendance, filterMarhalah, filterKelas, filterHalaqah, filterJenisHalaqah, filterSkema, murojaahMode, searchQuery, startDate, endDate, nilaiRanges, urut]);

  const ringkas = useMemo(() => {
    const hadirList = data.map((d) => d.hadir).filter((v): v is number => v !== null);
    return {
      santri: data.length,
      belumSetor: data.filter((d) => d.jumlah === 0).length,
      setoran: data.reduce((n, d) => n + d.jumlah, 0),
      halaman: data.reduce((n, d) => n + d.halaman, 0),
      ziyadah: data.reduce((n, d) => n + d.ziyadah, 0),
      hadir: hadirList.length ? hadirList.reduce((a, b) => a + b, 0) / hadirList.length : null,
    };
  }, [data]);

  const tampil = useMemo(() => data.slice(0, visibleCount), [data, visibleCount]);

  useImperativeHandle(ref, () => ({
    exportData: () => {
      exportToExcel(data.map((d) => ({
        'Nama Santri': d.s.nama,
        'Marhalah': d.s.marhalah,
        'Kelas': d.s.kelas,
        'Halaqah': d.halaqahNama,
        'Jumlah Setoran': d.jumlah,
        [`Jumlah Setoran (${murojaahMode ? 'Juz' : 'Halaman'})`]: murojaahMode ? Number((d.halaman / 20).toFixed(2)) : d.halaman,
        'Ziyadah (Halaman)': d.ziyadah,
        'Nilai Rata-rata': d.nilai,
        '% Kehadiran': d.hadir === null ? '-' : `${angkaId(d.hadir, 1)}%`,
        'Setoran Terakhir': d.terakhir || '-',
      })), `Rekap_Setoran_${startDate}_sd_${endDate}`);
    },
  }), [data, murojaahMode, startDate, endDate]);

  const satuan = (hal: number) => (murojaahMode ? `${angkaId(hal / 20)} juz` : `${angkaId(hal)} hal`);

  const KepalaUrut: React.FC<{ k: Urut; children: React.ReactNode; kanan?: boolean }> = ({ k, children, kanan }) => (
    <button type="button" onClick={() => setUrut(k)} className={`inline-flex items-center gap-1 font-semibold ${kanan ? 'justify-end' : ''} ${urut === k ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'}`}>
      {children}{urut === k && <ArrowUpDown size={12} />}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* 1. Ringkasan periode */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Santri', nilai: String(ringkas.santri), sub: ringkas.belumSetor ? `${ringkas.belumSetor} belum setor` : 'Semua sudah setor' },
          { label: 'Setoran', nilai: angkaId(ringkas.setoran, 0), sub: rentangTanggal(startDate, endDate) },
          { label: 'Halaman', nilai: angkaId(ringkas.halaman), sub: `Ziyadah ${angkaId(ringkas.ziyadah)} hal` },
          { label: 'Rata-rata kehadiran', nilai: ringkas.hadir === null ? '—' : `${angkaId(ringkas.hadir, 0)}%`, sub: 'Dari absensi' },
        ].map((k) => (
          <div key={k.label} className="card p-3.5 sm:p-4">
            <div className="text-xs font-medium text-slate-500">{k.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{k.nilai}</div>
            <div className="mt-0.5 truncate text-xs text-slate-500">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* 2. Bilah urutan */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600"><span className="font-semibold tabular-nums text-slate-900">{data.length}</span> santri</p>
        <label className="kontrol-label w-auto">
          <span>Urutkan</span>
          <select className="kontrol-dalam pr-8" value={urut} onChange={(e) => setUrut(e.target.value as Urut)}>
            {(Object.keys(LABEL_URUT) as Urut[]).map((k) => <option key={k} value={k}>{LABEL_URUT[k]}</option>)}
          </select>
        </label>
      </div>

      {data.length === 0 && (
        <div className="card flex flex-col items-center px-6 py-12 text-center">
          <Filter size={28} className="mb-2 text-slate-300" />
          <p className="text-sm font-medium text-slate-600">Tidak ada santri yang sesuai filter</p>
        </div>
      )}

      {/* 3a. Layar lebar: tabel */}
      {data.length > 0 && (
        <div className="wadah-tabel hidden md:block">
          <table className="tabel">
            <thead>
              <tr>
                <th className="text-left"><KepalaUrut k="nama">Santri</KepalaUrut></th>
                <th className="text-right w-28"><KepalaUrut k="setoran" kanan>Setoran</KepalaUrut></th>
                <th className="text-right w-36"><KepalaUrut k="halaman" kanan>Halaman</KepalaUrut></th>
                <th className="text-left w-36">Nilai rata-rata</th>
                <th className="text-left w-44"><KepalaUrut k="kehadiran">Kehadiran</KepalaUrut></th>
                <th className="text-left w-32">Terakhir setor</th>
                <th className="w-10" aria-label="Rincian" />
              </tr>
            </thead>
            <tbody>
              {tampil.map((d) => (
                <tr key={d.s.id} onClick={() => setDipilih(d)} className={`cursor-pointer hover:bg-slate-50 ${d.jumlah === 0 ? 'text-slate-400' : ''}`}>
                  <td>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{inisial(d.s.nama)}</div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{d.s.nama}</div>
                        <div className="truncate text-xs text-slate-500">Kelas {d.s.kelas || '-'}{d.halaqahNama ? ` · ${d.halaqahNama}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-right tabular-nums font-semibold text-slate-900">{d.jumlah}</td>
                  <td className="text-right tabular-nums">
                    <div className="font-semibold text-slate-900">{satuan(d.halaman)}</div>
                    {d.jumlah > 0 && <div className="text-xs text-slate-500">ziyadah {angkaId(d.ziyadah)}</div>}
                  </td>
                  <td><span className={`badge ${warnaNilai(d.nilai)}`}>{d.nilai === '-' ? 'Belum ada' : d.nilai}</span></td>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <BilahHadir persen={d.hadir} lebar="w-20" />
                      <span className="tabular-nums text-sm font-medium text-slate-700">{d.hadir === null ? '—' : `${angkaId(d.hadir, 0)}%`}</span>
                    </div>
                  </td>
                  <td className="text-sm text-slate-600">{d.terakhir ? rentangTanggal(d.terakhir) : '—'}</td>
                  <td className="text-slate-400"><ChevronRight size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3b. HP: kartu per santri */}
      {data.length > 0 && (
        <div className="space-y-2.5 md:hidden">
          {tampil.map((d) => (
            <button key={d.s.id} type="button" onClick={() => setDipilih(d)} className={`card w-full p-3.5 text-left transition-colors hover:bg-slate-50 ${d.jumlah === 0 ? 'opacity-75' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{inisial(d.s.nama)}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-snug text-slate-900 break-words">{d.s.nama}</div>
                  <div className="truncate text-xs text-slate-500">Kelas {d.s.kelas || '-'}{d.halaqahNama ? ` · ${d.halaqahNama}` : ''}</div>
                </div>
                <span className={`badge shrink-0 ${warnaNilai(d.nilai)}`}>{d.nilai === '-' ? 'Belum ada' : d.nilai}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-lg bg-slate-50 py-2 text-center">
                <div><div className="text-sm font-semibold tabular-nums text-slate-900">{d.jumlah}</div><div className="text-xs text-slate-500">setoran</div></div>
                <div><div className="text-sm font-semibold tabular-nums text-slate-900">{murojaahMode ? angkaId(d.halaman / 20) : angkaId(d.halaman)}</div><div className="text-xs text-slate-500">{murojaahMode ? 'juz' : 'halaman'}</div></div>
                <div><div className="text-sm font-semibold tabular-nums text-slate-900">{d.hadir === null ? '—' : `${angkaId(d.hadir, 0)}%`}</div><div className="text-xs text-slate-500">hadir</div></div>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <BilahHadir persen={d.hadir} />
                <span className="shrink-0 text-xs text-slate-500">{d.terakhir ? `Terakhir ${rentangTanggal(d.terakhir)}` : 'Belum setor'}</span>
                <ChevronRight size={16} className="shrink-0 text-slate-400" />
              </div>
            </button>
          ))}
        </div>
      )}

      {visibleCount < data.length && (
        <div className="flex justify-center">
          <button type="button" onClick={() => setVisibleCount((v) => v + 50)} className="btn btn-secondary">
            Muat lebih banyak ({data.length - visibleCount} tersisa)
          </button>
        </div>
      )}

      {/* 4. Rincian setoran satu santri */}
      <Modal isOpen={Boolean(dipilih)} onClose={() => setDipilih(null)} title={dipilih ? dipilih.s.nama : ''} maxWidth="2xl">
        {dipilih && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 py-2.5"><div className="text-base font-semibold tabular-nums">{dipilih.jumlah}</div><div className="text-xs text-slate-500">setoran</div></div>
              <div className="rounded-lg bg-slate-50 py-2.5"><div className="text-base font-semibold tabular-nums">{angkaId(dipilih.halaman)}</div><div className="text-xs text-slate-500">halaman</div></div>
              <div className="rounded-lg bg-slate-50 py-2.5"><div className="text-base font-semibold tabular-nums">{dipilih.hadir === null ? '—' : `${angkaId(dipilih.hadir, 0)}%`}</div><div className="text-xs text-slate-500">hadir</div></div>
            </div>
            <p className="text-xs text-slate-500">{rentangTanggal(startDate, endDate)} · Kelas {dipilih.s.kelas || '-'}{dipilih.halaqahNama ? ` · ${dipilih.halaqahNama}` : ''}</p>
            {dipilih.setoran.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">Belum ada setoran pada periode ini.</div>
            ) : (
              Object.entries(
                [...dipilih.setoran].sort((a, b) => (b.tanggal + b.waktu).localeCompare(a.tanggal + a.waktu))
                  .reduce<Record<string, SetoranRow[]>>((acc, r) => ({ ...acc, [r.tanggal]: [...(acc[r.tanggal] || []), r] }), {})
              ).map(([tgl, list]) => (
                <div key={tgl}>
                  <div className="mb-1.5 text-xs font-semibold text-slate-600">{tanggalPanjang(tgl)}</div>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {list.map((r) => (
                      <div key={r.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="text-sm text-slate-900"><span className="font-semibold">{r.skema}</span> · {r.tanpa_rentang || !r.surah_start_no ? (r.keterangan || '-') : rentangAyat(r)}{r.mengulang ? ' · mengulang' : ''}</div>
                          <div className="mt-0.5 text-xs text-slate-500">{r.waktu}{!r.tanpa_rentang && <> · {angkaId(r.jumlah_halaman)} hal · {teksPenilaian(r, komponenSetoran)}</>}</div>
                        </div>
                        {!r.tanpa_rentang && <span className={`badge shrink-0 ${r.is_repeat ? 'badge-merah' : warnaNilai(r.nilai || '')}`}>{r.nilai || '-'}{r.is_repeat ? ' · ulang' : ''}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>
    </div>
  );
});

SetoranHarianRekap.displayName = 'SetoranHarianRekap';
export default SetoranHarianRekap;

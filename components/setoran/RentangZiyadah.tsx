/**
 * Rentang setoran ziyadah yang sederhana (dipakai form Admin & lembar musammi').
 *  - "Mulai" terisi otomatis dari posisi hafalan santri (rpc_posisi_hafalan); ketuk untuk ganti sisi.
 *  - "Sampai" (Paket 31): pilih surat + kotak ayat yang bisa diketik/digulir, mulai KOSONG; ayat dibatasi
 *    jumlah ayat surat dan tidak boleh sebelum ayat Mulai pada surat yang sama.
 *  - Hafalan belakang lintas surat dikirim sesuai urutan baca (mis. An-Nas 1 -> Al-Kafirun 3).
 * Rentang dikirim ke induk lewat onChange; null selama posisi belum siap atau ayat Sampai belum diisi.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { SURAHS_DATA } from '../../lib/quranPageMap';
import PilihAyat from './PilihAyat';
import {
  titikLanjut, sisiBawaan, suratSampai, batasAyat,
  type PosisiHafalan, type SisiHafalan, type Posisi,
} from '../../lib/arahHafalan';

export interface Rentang { s1: number; a1: number; s2: number; a2: number }

interface Props {
  santriId: number;
  /** Surat setoran ziyadah terakhir santri (untuk memilih sisi bila santri punya dua ujung). */
  suratTerakhir?: number | null;
  /** Setoran ziyadah terakhir (dari riwayat harian), dipakai bila posisi hafalan belum ada di rekap. */
  cadangan?: { s1: number; a1: number; s2: number; a2: number } | null;
  onChange: (r: Rentang | null) => void;
  /** Tandai merah kotak ayat Sampai (simpan ditekan saat masih kosong). */
  salah?: boolean;
}

const nama = (n: number) => SURAHS_DATA[n - 1]?.name || String(n);

const RentangZiyadah: React.FC<Props> = ({ santriId, suratTerakhir, cadangan, onChange, salah = false }) => {
  const [posisi, setPosisi] = useState<PosisiHafalan | null>(null);
  const [status, setStatus] = useState<'muat' | 'siap' | 'gagal'>('muat');
  const [sisi, setSisi] = useState<SisiHafalan>('belakang');
  const [pilihSisi, setPilihSisi] = useState(false);
  const [awal, setAwal] = useState<Posisi>({ surah: 114, ayah: 1 });
  const [akhir, setAkhir] = useState<{ surah: number; ayah: number | null }>({ surah: 114, ayah: null });
  const [coba, setCoba] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Muat posisi santri
  useEffect(() => {
    let batal = false;
    setStatus('muat'); setPilihSisi(false);
    onChangeRef.current(null);
    (async () => {
      try {
        const { data, error } = await (supabase as any).rpc('rpc_posisi_hafalan', { p_santri: santriId });
        if (error) throw error;
        if (batal) return;
        let p = (data || null) as PosisiHafalan | null;
        if (!p?.maju_surah && !p?.mundur_surah && cadangan) {
          // Posisi belum tercatat di rekap: lanjutkan dari setoran ziyadah terakhir.
          const depan = cadangan.s2 > cadangan.s1 || (cadangan.s2 === cadangan.s1 && cadangan.s1 <= 57);
          p = depan
            ? { maju_surah: cadangan.s2, maju_ayah: cadangan.a2, mundur_surah: null, mundur_ayah: null }
            : { maju_surah: null, maju_ayah: null, mundur_surah: cadangan.s2, mundur_ayah: cadangan.a2 };
        }
        setPosisi(p);
        const bawaan = sisiBawaan(p, suratTerakhir ?? null);
        setSisi(bawaan ?? 'belakang');
        setPilihSisi(!bawaan);
        setStatus('siap');
      } catch {
        if (!batal) setStatus('gagal');
      }
    })();
    return () => { batal = true; };
  }, [santriId, coba]); // eslint-disable-line react-hooks/exhaustive-deps

  // Titik awal & saran akhir mengikuti sisi
  useEffect(() => {
    if (status !== 'siap') return;
    const a = titikLanjut(posisi, sisi);
    setAwal(a);
    setAkhir({ surah: a.surah, ayah: null });
  }, [status, posisi, sisi]);

  useEffect(() => {
    if (status !== 'siap') return;
    onChangeRef.current(akhir.ayah == null ? null : { s1: awal.surah, a1: awal.ayah, s2: akhir.surah, a2: akhir.ayah });
  }, [status, awal, akhir]);

  const pilihSurat = (s: number) => {
    const b = batasAyat(awal, s);
    setAkhir((k) => ({ surah: s, ayah: k.ayah == null ? null : Math.min(b.max, Math.max(b.min, k.ayah)) }));
  };
  const batas = batasAyat(awal, akhir.surah);

  if (status === 'muat') {
    return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">Memuat posisi hafalan…</div>;
  }
  if (status === 'gagal') {
    return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-3">
        <span className="text-sm text-amber-800">Gagal memuat posisi hafalan.</span>
        <button type="button" onClick={() => setCoba((n) => n + 1)} className="btn btn-secondary btn-sm">Coba lagi</button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div className="space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-600 mb-1.5">Mulai <span className="font-normal text-slate-500">· otomatis dari setoran terakhir</span></div>
          <button type="button" aria-label="Ganti sisi hafalan" aria-expanded={pilihSisi}
            onClick={() => setPilihSisi((v) => !v)}
            className="w-full h-12 flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-base font-medium text-slate-900">
            <span className="truncate">{nama(awal.surah)} · ayat {awal.ayah}<span className="ml-2 text-sm font-normal text-slate-500">{sisi === 'belakang' ? 'Belakang' : 'Depan'}</span></span>
            <ChevronDown size={14} className="shrink-0 text-slate-500" />
          </button>
          {pilihSisi && (
            <div role="group" aria-label="Sisi hafalan" className="mt-2 flex rounded-lg border border-slate-300 bg-white overflow-hidden">
              {([['belakang', 'Belakang'], ['depan', 'Depan']] as const).map(([v, t], i) => (
                <button key={v} type="button" aria-pressed={sisi === v}
                  onClick={() => { setSisi(v); setPilihSisi(false); }}
                  className={`flex-1 min-h-[44px] text-sm font-medium ${i > 0 ? 'border-l border-slate-300' : ''} ${sisi === v ? 'bg-blue-50 text-blue-700' : 'bg-white text-slate-700'}`}>{t}</button>
              ))}
            </div>
          )}

        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-600 mb-1.5">Sampai</div>
          <div className="grid grid-cols-[1fr_7.5rem] gap-2">
            <select className="field h-12" aria-label="Surat akhir" value={akhir.surah} onChange={(e) => pilihSurat(Number(e.target.value))}>
              {suratSampai(awal, sisi).map((n) => <option key={n} value={n}>{n}. {nama(n)}</option>)}
            </select>
            <PilihAyat key={`${awal.surah}:${awal.ayah}:${akhir.surah}`} value={akhir.ayah} min={batas.min} max={batas.max}
              ariaLabel="Ayat akhir" salah={salah && akhir.ayah == null}
              onChange={(n) => setAkhir((k) => ({ ...k, ayah: n }))} />
          </div>
          {salah && akhir.ayah == null && <p className="mt-1 text-xs text-red-600">Isi ayat sampai.</p>}
        </div>
      </div>
    </div>
  );
};

export default RentangZiyadah;

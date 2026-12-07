/**
 * Rentang setoran ziyadah yang sederhana (dipakai form Admin & lembar musammi').
 *  - "Mulai" terisi otomatis dari posisi hafalan santri (rpc_posisi_hafalan); ketuk untuk ganti sisi.
 *  - "Sampai": tombol − / + (melewati akhir surat lanjut ke surat berikutnya sesuai arah: belakang ->
 *    surat sebelumnya ayat 1), atau ketuk angkanya untuk memilih surat & ayat langsung.
 *  - Hafalan belakang lintas surat dikirim sesuai urutan baca (mis. An-Nas 1 -> Al-Kafirun 3).
 * Rentang dikirim ke induk lewat onChange; null selama posisi belum siap (tombol simpan dikunci).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { SURAHS_DATA } from '../../lib/quranPageMap';
import {
  titikLanjut, sisiBawaan, saranAkhir, geserAkhir, suratSampai, batasAyat,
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
}

const nama = (n: number) => SURAHS_DATA[n - 1]?.name || String(n);

const RentangZiyadah: React.FC<Props> = ({ santriId, suratTerakhir, cadangan, onChange }) => {
  const [posisi, setPosisi] = useState<PosisiHafalan | null>(null);
  const [status, setStatus] = useState<'muat' | 'siap' | 'gagal'>('muat');
  const [sisi, setSisi] = useState<SisiHafalan>('belakang');
  const [pilihSisi, setPilihSisi] = useState(false);
  const [pilihSampai, setPilihSampai] = useState(false);
  const [awal, setAwal] = useState<Posisi>({ surah: 114, ayah: 1 });
  const [akhir, setAkhir] = useState<Posisi>({ surah: 114, ayah: 1 });
  const [coba, setCoba] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Muat posisi santri
  useEffect(() => {
    let batal = false;
    setStatus('muat'); setPilihSisi(false); setPilihSampai(false);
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
    setAkhir(saranAkhir(a, 5));
  }, [status, posisi, sisi]);

  useEffect(() => {
    if (status === 'siap') onChangeRef.current({ s1: awal.surah, a1: awal.ayah, s2: akhir.surah, a2: akhir.ayah });
  }, [status, awal, akhir]);

  const geser = useCallback((d: 1 | -1) => setAkhir((k) => geserAkhir(awal, k, d, sisi)), [awal, sisi]);
  const ubahAyat = (d: 1 | -1) => {
    const b = batasAyat(awal, akhir.surah);
    setAkhir({ surah: akhir.surah, ayah: Math.min(b.max, Math.max(b.min, akhir.ayah + d)) });
  };
  const pilihSurat = (s: number) => {
    const b = batasAyat(awal, s);
    setAkhir({ surah: s, ayah: Math.min(b.max, Math.max(b.min, s === akhir.surah ? akhir.ayah : b.min)) });
  };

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

  const stepBtn = 'w-11 min-h-[44px] flex items-center justify-center text-slate-700 active:bg-slate-100';
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div className="space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-600 mb-1.5">Mulai</div>
          <button type="button" aria-label="Ganti sisi hafalan" aria-expanded={pilihSisi}
            onClick={() => { setPilihSisi((v) => !v); setPilihSampai(false); }}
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
          <div className={`flex items-stretch rounded-lg border bg-white overflow-hidden ${pilihSampai ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-300'}`}>
            <button type="button" aria-label="Kurangi ayat" onClick={() => geser(-1)} className={stepBtn}><Minus size={16} /></button>
            <button type="button" aria-label="Pilih surat dan ayat akhir" aria-expanded={pilihSampai}
              onClick={() => { setPilihSampai((v) => !v); setPilihSisi(false); }}
              className="flex-1 min-w-0 h-12 px-1 text-base font-medium text-slate-900 text-center leading-tight">
              {akhir.surah !== awal.surah ? `${nama(akhir.surah)} · ayat ${akhir.ayah}` : `ayat ${akhir.ayah}`}
            </button>
            <button type="button" aria-label="Tambah ayat" onClick={() => geser(1)} className={stepBtn}><Plus size={16} /></button>
          </div>
        </div>
      </div>

      {pilihSampai && (
        <div className="border-t border-slate-200 pt-3 space-y-3">
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto" role="listbox" aria-label="Surat akhir">
            {suratSampai(awal, sisi).map((s) => (
              <button key={s} type="button" role="option" aria-selected={s === akhir.surah} onClick={() => pilihSurat(s)}
                className={`min-h-[40px] px-3 rounded-lg border text-sm font-medium ${s === akhir.surah ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 bg-white text-slate-700'}`}>
                {nama(s)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-600">Ayat</span>
            <div className="w-36 flex items-stretch rounded-lg border border-slate-300 bg-white overflow-hidden">
              <button type="button" aria-label="Kurangi ayat akhir" onClick={() => ubahAyat(-1)} className={stepBtn}><Minus size={16} /></button>
              <input type="number" inputMode="numeric" aria-label="Ayat akhir" value={akhir.ayah}
                onChange={(e) => {
                  const b = batasAyat(awal, akhir.surah);
                  setAkhir({ surah: akhir.surah, ayah: Math.min(b.max, Math.max(b.min, Number(e.target.value) || b.min)) });
                }}
                className="w-full min-w-0 border-0 text-center text-sm font-medium focus:ring-0 p-0" />
              <button type="button" aria-label="Tambah ayat akhir" onClick={() => ubahAyat(1)} className={stepBtn}><Plus size={16} /></button>
            </div>
            <button type="button" onClick={() => setPilihSampai(false)} className="btn btn-primary ml-auto">
              Selesai <ChevronUp size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RentangZiyadah;

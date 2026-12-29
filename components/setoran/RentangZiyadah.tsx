/**
 * Rentang setoran ziyadah (form Admin & lembar musammi'), tampilannya sama dengan murojaah.
 *  - Sisi hafalan Depan/Belakang berlaku untuk semua santri (hafalan dua arah).
 *  - "Mulai" terisi otomatis dari posisi rekap hafalan (rpc_posisi_hafalan); bila belum ada rekap,
 *    dari setoran ziyadah terakhir. Surat & ayat Mulai tetap bisa diubah.
 *  - "Sampai": surat = surat Mulai, ayat KOSONG. Boleh memilih ayat sebelum Mulai: setoran itu
 *    dihitung mengulang (tidak menambah hafalan).
 * Rentang dikirim ke induk lewat onChange; null selama posisi belum siap atau ayat belum diisi.
 */
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { SURAHS_DATA } from '../../lib/quranPageMap';
import PilihAyat from './PilihAyat';
import PilihSurat from './PilihSurat';
import { titikLanjut, sisiBawaan, halamanSetoran, sebelumMulai, type PosisiHafalan, type SisiHafalan } from '../../lib/arahHafalan';

export interface Rentang { s1: number; a1: number; s2: number; a2: number; mengulang: boolean; sisi: SisiHafalan }

interface Props {
  santriId: number;
  suratTerakhir?: number | null;
  cadangan?: { s1: number; a1: number; s2: number; a2: number } | null;
  onChange: (r: Rentang | null, kosong?: 'mulai' | 'selesai') => void;
  /** Tandai merah kotak ayat yang masih kosong saat Simpan ditekan. */
  salah?: 'mulai' | 'selesai' | null;
}

const maxA = (n: number) => SURAHS_DATA[n - 1]?.totalAyah || 1;

const RentangZiyadah: React.FC<Props> = ({ santriId, suratTerakhir, cadangan, onChange, salah = null }) => {
  const [posisi, setPosisi] = useState<PosisiHafalan | null>(null);
  const [status, setStatus] = useState<'muat' | 'siap' | 'gagal'>('muat');
  const [sisi, setSisi] = useState<SisiHafalan>('belakang');
  const [s1, setS1] = useState(114); const [a1, setA1] = useState<number | null>(1);
  const [s2, setS2] = useState(114); const [a2, setA2] = useState<number | null>(null);
  const [coba, setCoba] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let batal = false;
    setStatus('muat'); onChangeRef.current(null);
    (async () => {
      try {
        const { data, error } = await (supabase as any).rpc('rpc_posisi_hafalan', { p_santri: santriId });
        if (error) throw error;
        if (batal) return;
        let p = (data || null) as PosisiHafalan | null;
        if (!p?.maju_surah && !p?.mundur_surah && cadangan) {
          const depan = cadangan.s2 > cadangan.s1 || (cadangan.s2 === cadangan.s1 && cadangan.s1 <= 57);
          p = depan
            ? { maju_surah: cadangan.s2, maju_ayah: cadangan.a2, mundur_surah: null, mundur_ayah: null }
            : { maju_surah: null, maju_ayah: null, mundur_surah: cadangan.s2, mundur_ayah: cadangan.a2 };
        }
        setPosisi(p);
        setSisi(sisiBawaan(p, suratTerakhir ?? null) ?? 'belakang');
        setStatus('siap');
      } catch { if (!batal) setStatus('gagal'); }
    })();
    return () => { batal = true; };
  }, [santriId, coba]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ganti sisi = isi ulang Mulai dari posisi sisi itu
  useEffect(() => {
    if (status !== 'siap') return;
    const a = titikLanjut(posisi, sisi);
    setS1(a.surah); setA1(a.ayah); setS2(a.surah); setA2(null);
  }, [status, posisi, sisi]);

  const ulang = a1 != null && a2 != null && sebelumMulai(sisi, s1, a1, s2, a2);
  useEffect(() => {
    if (status !== 'siap') return;
    if (a1 == null || a2 == null) { onChangeRef.current(null, a1 == null ? 'mulai' : 'selesai'); return; }
    // Mengulang: kirim sesuai urutan baca (Sampai -> Mulai)
    onChangeRef.current(ulang ? { s1: s2, a1: a2, s2: s1, a2: a1, mengulang: true, sisi } : { s1, a1, s2, a2, mengulang: false, sisi });
  }, [status, s1, a1, s2, a2, ulang, sisi]);

  if (status === 'muat') return <div className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">Memuat posisi hafalan…</div>;
  if (status === 'gagal') {
    return (
      <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 flex items-center justify-between gap-3">
        <span className="text-sm text-amber-800">Gagal memuat posisi hafalan.</span>
        <button type="button" onClick={() => setCoba((n) => n + 1)} className="btn btn-secondary btn-sm">Coba lagi</button>
      </div>
    );
  }

  const hal = a1 == null || a2 == null ? 0 : (ulang ? halamanSetoran(s2, a2, s1, a1) : halamanSetoran(s1, a1, s2, a2));
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="field-label mb-0">Sisi hafalan</span>
        <div className="tabs" role="group" aria-label="Sisi hafalan">
          {([['depan', 'Depan'], ['belakang', 'Belakang']] as const).map(([v, t]) => (
            <button key={v} type="button" onClick={() => setSisi(v)} className={`tab ${sisi === v ? 'tab-aktif' : ''}`}>{t}</button>
          ))}
        </div>
      </div>
      {([['Mulai', s1, a1, 'mulai'], ['Sampai', s2, a2, 'selesai']] as const).map(([label, sv, av, pos]) => (
        <div key={label}>
          <div className="field-label">{label}</div>
          <div className="grid grid-cols-[1fr_7.5rem] gap-2">
            <PilihSurat value={sv} ariaLabel={`Surat ${pos}`}
              onPilih={() => requestAnimationFrame(() => document.getElementById(`ayat-${pos}`)?.focus())}
              onChange={(v) => {
                if (pos === 'mulai') { setS1(v); setA1(null); setS2(v); setA2(null); }
                else { setS2(v); setA2(a2 == null ? null : Math.min(maxA(v), a2)); }
              }} />
            <PilihAyat id={`ayat-${pos}`} value={av} ariaLabel={`Ayat ${pos}`} max={maxA(sv)} min={1}
              salah={salah === pos && av == null}
              onChange={(n) => (pos === 'mulai' ? setA1(n) : setA2(n))} />
          </div>
          {salah === pos && av == null && <p className="mt-1 text-xs text-red-600">Isi ayat {label.toLowerCase()}.</p>}
        </div>
      ))}
      {ulang ? (
        <p className="text-sm sm:text-xs text-amber-800">Sampai sebelum Mulai · dihitung <b>mengulang</b> ± {hal} halaman, tidak menambah hafalan</p>
      ) : (
        <p className="keterangan">± {hal} halaman · hafalan {sisi === 'depan' ? 'depan' : 'belakang'}</p>
      )}
    </div>
  );
};

export default RentangZiyadah;

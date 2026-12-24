/**
 * Paket 29 · kotak surat yang bisa DIKETIK (nomor atau nama) maupun DIPILIH dari daftar (▾, bisa digulir).
 *   - ketik "36" → Yasin; ketik "baq" → Al-Baqarah; Enter / ketuk saran untuk memilih
 *   - ketuk kotak atau ▾ → daftar 114 surat terbuka di posisi surat terpilih
 *   - isian yang tidak cocok tidak disimpan (kembali ke surat sebelumnya)
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SURAHS_DATA } from '../../lib/quranPageMap';

const rata = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const label = (n: number) => (SURAHS_DATA[n - 1] ? `${n}. ${SURAHS_DATA[n - 1].name}` : '');

/** Saring surat menurut nomor (awalan) atau nama (sebagian, tanpa tanda baca). Nomor persis didahulukan. */
export function saringSurat(q: string): number[] {
  const t = q.trim();
  if (!t) return SURAHS_DATA.map((s) => s.id);
  const angka = t.match(/^(\d{1,3})\b/);
  if (angka) {
    const n = Number(angka[1]);
    const awal = SURAHS_DATA.filter((s) => String(s.id).startsWith(angka[1])).map((s) => s.id);
    return n >= 1 && n <= 114 ? [n, ...awal.filter((x) => x !== n)] : awal;
  }
  const k = rata(t);
  const cocok = SURAHS_DATA.filter((s) => rata(s.name).includes(k));
  // nama yang diawali kata kunci (setelah "al-") didahulukan
  const skor = (nama: string) => (rata(nama).replace(/^(al|an|ar|as|ad|at|az|asy|ath)/, '').startsWith(k) || rata(nama).startsWith(k) ? 0 : 1);
  return cocok.sort((a, b) => skor(a.name) - skor(b.name) || a.id - b.id).map((s) => s.id);
}

interface Props {
  value: number;
  onChange: (n: number) => void;
  ariaLabel: string;
  /** dipanggil setelah surat dipilih (mis. pindah fokus ke kotak ayat) */
  onPilih?: () => void;
}

const PilihSurat: React.FC<Props> = ({ value, onChange, ariaLabel, onPilih }) => {
  const [buka, setBuka] = useState(false);
  const [teks, setTeks] = useState(label(value));
  const [mengetik, setMengetik] = useState(false);
  const [sorot, setSorot] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const daftarRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => { if (!buka) setTeks(label(value)); }, [value, buka]);

  const hasil = useMemo(() => (mengetik ? saringSurat(teks) : SURAHS_DATA.map((s) => s.id)), [teks, mengetik]);

  // daftar terbuka di posisi surat terpilih (belum mengetik) atau di saran pertama (sedang mengetik)
  useEffect(() => {
    if (!buka) return;
    const i = mengetik ? 0 : Math.max(0, hasil.indexOf(value));
    setSorot(i);
    requestAnimationFrame(() => {
      const box = daftarRef.current;
      const el = box?.querySelector<HTMLElement>(`[data-i="${i}"]`);
      if (box) box.scrollTop = el && !mengetik ? el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2 : 0;
    });
  }, [buka, mengetik, hasil, value]);

  const tutup = (pulihkan = true) => {
    setBuka(false); setMengetik(false);
    if (pulihkan) setTeks(label(value));
  };
  const pilih = (n: number) => {
    onChange(n);
    setTeks(label(n));
    setBuka(false); setMengetik(false);
    inputRef.current?.blur();
    onPilih?.();
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!buka) { setBuka(true); return; }
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setSorot((i) => {
        const j = Math.min(hasil.length - 1, Math.max(0, i + d));
        daftarRef.current?.querySelector<HTMLElement>(`[data-i="${j}"]`)?.scrollIntoView({ block: 'nearest' });
        return j;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const n = hasil[sorot] ?? hasil[0];
      if (n) pilih(n); else tutup();
    } else if (e.key === 'Escape') {
      tutup(); inputRef.current?.blur();
    }
  };

  return (
    <div className="relative min-w-0">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={buka}
        aria-controls={`${id}-daftar`}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="done"
        className="field h-12 pr-10"
        value={teks}
        onFocus={(e) => { setBuka(true); e.currentTarget.select(); }}
        onChange={(e) => { setTeks(e.target.value); setMengetik(true); setBuka(true); }}
        onKeyDown={onKey}
        onBlur={() => {
          // ketik angka persis lalu pindah kotak → tetap terpilih
          const n = Number(teks.trim());
          if (mengetik && Number.isInteger(n) && n >= 1 && n <= 114) { pilih(n); return; }
          tutup();
        }}
      />
      <button type="button" tabIndex={-1} aria-label={buka ? 'Tutup daftar surat' : 'Buka daftar surat'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { if (buka) { tutup(); inputRef.current?.blur(); } else inputRef.current?.focus(); }}>
        {buka ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {buka && (
        <div ref={daftarRef} id={`${id}-daftar`} role="listbox" aria-label={ariaLabel}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {hasil.length === 0 ? (
            <div className="px-3 py-2.5 text-sm text-slate-500">Surat tidak ditemukan</div>
          ) : hasil.map((n, i) => (
            <div key={n} data-i={i} role="option" aria-selected={n === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pilih(n)}
              onMouseEnter={() => setSorot(i)}
              className={`cursor-pointer px-3 py-2.5 text-sm ${i === sorot ? 'bg-blue-50 text-blue-700' : n === value ? 'font-medium text-slate-900' : 'text-slate-700'}`}>
              {n}. {SURAHS_DATA[n - 1].name}
              {mengetik && i === 0 && <span className="ml-1 text-xs text-slate-500">· {SURAHS_DATA[n - 1].totalAyah} ayat</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PilihSurat;

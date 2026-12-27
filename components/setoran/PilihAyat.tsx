/**
 * Paket 31 · kotak AYAT yang bisa DIKETIK maupun DIPILIH dari daftar (▾, bisa digulir), seperti PilihSurat.
 *   - pilihan dibatasi min..max (mis. An-Nas 1–6; ziyadah lanjutan mulai dari ayat Mulai)
 *   - isian awal boleh kosong (null): musammi' tidak perlu menghapus angka bawaan
 *   - ketik "10" → daftar tersaring 10, 100–109 (yang ada di rentang); angka di atas max → max
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/** Saring nomor ayat min..max menurut awalan ketikan. Angka persis didahulukan. */
export function saringAyat(q: string, min: number, max: number): number[] {
  const semua = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  const t = q.replace(/\D/g, '');
  if (!t) return semua;
  const cocok = semua.filter((n) => String(n).startsWith(t));
  const n = Number(t);
  return cocok.includes(n) ? [n, ...cocok.filter((x) => x !== n)] : cocok;
}

/** Ketikan → nomor ayat sah (dikoreksi ke batas), atau null bila kosong/bukan angka. */
export function ayatDariKetikan(q: string, min: number, max: number): number | null {
  const t = q.replace(/\D/g, '');
  if (!t) return null;
  return Math.min(max, Math.max(min, Number(t)));
}

interface Props {
  value: number | null;
  onChange: (n: number | null) => void;
  min?: number;
  max: number;
  ariaLabel: string;
  id?: string;
  salah?: boolean;
}

const PilihAyat: React.FC<Props> = ({ value, onChange, min = 1, max, ariaLabel, id: idLuar, salah = false }) => {
  const [buka, setBuka] = useState(false);
  const [teks, setTeks] = useState(value == null ? '' : String(value));
  const [mengetik, setMengetik] = useState(false);
  const [sorot, setSorot] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const daftarRef = useRef<HTMLDivElement>(null);
  const idAuto = useId();
  const id = idLuar || idAuto;

  useEffect(() => { if (!buka) setTeks(value == null ? '' : String(value)); }, [value, buka]);

  const hasil = useMemo(() => (mengetik ? saringAyat(teks, min, max) : saringAyat('', min, max)), [teks, mengetik, min, max]);

  useEffect(() => {
    if (!buka) return;
    const i = mengetik || value == null ? 0 : Math.max(0, hasil.indexOf(value));
    setSorot(i);
    requestAnimationFrame(() => {
      const box = daftarRef.current;
      const el = box?.querySelector<HTMLElement>(`[data-i="${i}"]`);
      if (box) box.scrollTop = el && !mengetik && value != null ? el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2 : 0;
    });
  }, [buka, mengetik, hasil, value]);

  const tutup = () => { setBuka(false); setMengetik(false); setTeks(value == null ? '' : String(value)); };
  const pilih = (n: number | null) => {
    onChange(n);
    setTeks(n == null ? '' : String(n));
    setBuka(false); setMengetik(false);
    inputRef.current?.blur();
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
      const n = mengetik ? (hasil[sorot] ?? ayatDariKetikan(teks, min, max)) : hasil[sorot];
      pilih(n ?? null);
    } else if (e.key === 'Escape') {
      tutup(); inputRef.current?.blur();
    }
  };

  return (
    <div className="relative min-w-0">
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={buka}
        aria-controls={`${id}-daftar`}
        aria-autocomplete="list"
        aria-invalid={salah || undefined}
        autoComplete="off"
        enterKeyHint="done"
        placeholder="Ayat"
        className={`field h-12 pr-9 ${salah ? 'border-red-500 ring-2 ring-red-500/15' : ''}`}
        value={teks}
        onFocus={(e) => { setBuka(true); e.currentTarget.select(); }}
        onChange={(e) => { setTeks(e.target.value.replace(/\D/g, '').slice(0, 3)); setMengetik(true); setBuka(true); }}
        onKeyDown={onKey}
        onBlur={() => {
          // ketikan langsung dipakai saat pindah kotak (dikoreksi ke batas surat)
          if (mengetik) { pilih(ayatDariKetikan(teks, min, max)); return; }
          tutup();
        }}
      />
      <button type="button" tabIndex={-1} aria-label={buka ? 'Tutup daftar ayat' : 'Buka daftar ayat'}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-500"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { if (buka) { tutup(); inputRef.current?.blur(); } else inputRef.current?.focus(); }}>
        {buka ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {buka && (
        <div ref={daftarRef} id={`${id}-daftar`} role="listbox" aria-label={ariaLabel}
          className="absolute right-0 top-full z-30 mt-1 max-h-60 w-full min-w-[7rem] overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {hasil.length === 0 ? (
            <div className="px-3 py-2.5 text-sm text-slate-500">Di luar {min}–{max}</div>
          ) : hasil.map((n, i) => (
            <div key={n} data-i={i} role="option" aria-selected={n === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pilih(n)}
              onMouseEnter={() => setSorot(i)}
              className={`cursor-pointer px-3 py-2.5 text-sm tabular-nums ${i === sorot ? 'bg-blue-50 text-blue-700' : n === value ? 'font-medium text-slate-900' : 'text-slate-700'}`}>
              {n}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PilihAyat;

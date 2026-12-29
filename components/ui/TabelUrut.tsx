/**
 * Paket 32 · Tabel layar yang bisa diurutkan per kolom tanpa mengubah cara barisnya dibuat.
 *
 *   <TabelUrut className="tabel"> <thead>…<th>Nama</th>…</thead> <tbody>{rows.map(…<tr/>)}</tbody> </TabelUrut>
 *
 * - Judul kolom berisi teks otomatis menjadi tombol urut (ikon sama dengan TombolUrut di Data Santri):
 *   klik → A–Z, klik lagi → Z–A, klik ketiga → urutan semula.
 * - Nilai dibaca dari teks sel yang tampil (angka Indonesia "91,25", "86%", "0/8", tanggal "23 Des 2026" dikenali),
 *   jadi tabel lama cukup dibungkus. Sel kosong ("-", "—") selalu di akhir.
 * - Aman: bila satu elemen anak tbody tidak menghasilkan tepat satu baris (mis. baris rincian bertingkat),
 *   pengurutan dimatikan untuk tabel itu dan tabel tampil seperti biasa.
 * - Kolom tanpa teks judul, atau <th data-urut="tidak">, tidak diberi tombol.
 * Dokumen cetak (raport, buku absensi) sengaja tidak memakai komponen ini.
 */
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

type Arah = 'asc' | 'desc';
interface Urut { kolom: number; arah: Arah }

const BULAN: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };

/** Ubah teks sel menjadi nilai pembanding: angka, tanggal (sebagai angka), teks, atau null (kosong). */
export function nilaiSel(teks: string): number | string | null {
  const t = teks.replace(/\s+/g, ' ').trim();
  if (!t || /^[-–—]+$/.test(t) || /^(belum ada|tidak ada)$/i.test(t)) return null;
  // tanggal Indonesia: "23 Des 2026" / "23 Desember 2026" (+ jam opsional)
  const tg = t.match(/^(\d{1,2}) ([A-Za-z]{3})[A-Za-z]* (\d{4})(?:[, ]+(\d{1,2})[.:](\d{2}))?/);
  if (tg && BULAN[tg[2].toLowerCase()]) {
    return Number(tg[3]) * 1e8 + BULAN[tg[2].toLowerCase()] * 1e6 + Number(tg[1]) * 1e4 + Number(tg[4] || 0) * 100 + Number(tg[5] || 0);
  }
  // tanggal ISO / dd-mm-yyyy
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Number(iso[1]) * 1e8 + Number(iso[2]) * 1e6 + Number(iso[3]) * 1e4;
  const dmy = t.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dmy) return Number(dmy[3]) * 1e8 + Number(dmy[2]) * 1e6 + Number(dmy[1]) * 1e4;
  // angka di awal sel: "91,25", "1.234", "86,81%", "0/8", "12 hal", "▲ 0,4"
  const m = t.replace(/^[▲▼+]\s*/, '').match(/^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+)|\.(\d{1,2})(?!\d))?/);
  if (m) {
    const bulat = m[2].replace(/\./g, '');
    const pecahan = m[3] ?? m[4];
    const n = Number(`${m[1]}${bulat}${pecahan ? `.${pecahan}` : ''}`);
    if (Number.isFinite(n)) return t.startsWith('▼') ? -n : n;
  }
  return t.toLocaleLowerCase('id');
}

export function bandingkanSel(a: number | string | null, b: number | string | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1; // angka sebelum teks
  if (typeof b === 'number') return 1;
  return a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
}

/** Susunan baris baru (indeks anak asli) dari nilai per baris; null tetap di akhir untuk kedua arah. */
export function susunUrutan(nilai: (number | string | null)[], arah: Arah): number[] {
  return nilai.map((v, i) => ({ v, i })).sort((x, y) => {
    if (x.v === null || y.v === null) return bandingkanSel(x.v, y.v) || x.i - y.i;
    const c = bandingkanSel(x.v, y.v);
    return (arah === 'desc' ? -c : c) || x.i - y.i;
  }).map((x) => x.i);
}

const teksJudul = (node: React.ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(teksJudul).join('');
  if (React.isValidElement(node)) return teksJudul((node.props as { children?: React.ReactNode }).children);
  return '';
};

type PropsTabel = React.TableHTMLAttributes<HTMLTableElement> & { children: React.ReactNode };

const TabelUrut: React.FC<PropsTabel> = ({ children, ...rest }) => {
  const [urut, setUrut] = useState<Urut | null>(null);
  const [susunan, setSusunan] = useState<number[] | null>(null);
  const [mati, setMati] = useState(false);
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);

  const bagian = React.Children.toArray(children);
  const idxTbody = bagian.findIndex((c) => React.isValidElement(c) && c.type === 'tbody');
  const tbodyEl = idxTbody >= 0 ? (bagian[idxTbody] as React.ReactElement<{ children?: React.ReactNode }>) : null;
  const baris = useMemo(() => (tbodyEl ? React.Children.toArray(tbodyEl.props.children) : []), [tbodyEl]);
  const urutanAktif = urut && susunan && susunan.length === baris.length ? susunan : null;

  // Hitung susunan setelah render, dari teks sel yang tampil (baris DOM = urutan tampil sekarang).
  useLayoutEffect(() => {
    const tb = tbodyRef.current;
    if (!tb) return;
    if (tb.rows.length !== baris.length) { if (!mati) setMati(true); return; }
    if (mati) setMati(false);
    if (!urut) { if (susunan) setSusunan(null); return; }
    const tampil = urutanAktif || baris.map((_, i) => i);
    const nilai: (number | string | null)[] = new Array(baris.length).fill(null);
    for (let r = 0; r < tb.rows.length; r++) {
      const sel = tb.rows[r].cells[urut.kolom];
      nilai[tampil[r]] = sel ? nilaiSel(sel.innerText || sel.textContent || '') : null;
    }
    const baru = susunUrutan(nilai, urut.arah);
    if (!susunan || baru.length !== susunan.length || baru.some((v, i) => v !== susunan[i])) setSusunan(baru);
  });

  const klik = useCallback((kolom: number) => {
    setUrut((u) => (!u || u.kolom !== kolom ? { kolom, arah: 'asc' } : u.arah === 'asc' ? { kolom, arah: 'desc' } : null));
  }, []);

  const bungkusTh = (th: React.ReactElement<{ children?: React.ReactNode; 'data-urut'?: string; colSpan?: number }>, kolom: number) => {
    const isi = th.props.children;
    if (mati || th.props['data-urut'] === 'tidak' || (th.props.colSpan || 1) > 1 || !teksJudul(isi).trim()) return th;
    const aktif = urut?.kolom === kolom;
    const Ikon = !aktif ? ArrowUpDown : urut?.arah === 'desc' ? ArrowDown : ArrowUp;
    return React.cloneElement(th, {
      'aria-sort': aktif ? (urut?.arah === 'desc' ? 'descending' : 'ascending') : undefined,
      children: (
        <button type="button" onClick={() => klik(kolom)} className="group inline-flex items-center gap-1.5 text-inherit hover:text-slate-900"
          aria-label={`Urutkan menurut ${teksJudul(isi).trim()}`}>
          {isi}
          <Ikon size={12} className={aktif ? 'text-blue-500' : 'opacity-40 transition-opacity group-hover:opacity-100'} />
        </button>
      ),
    } as Record<string, unknown>);
  };

  const isi = bagian.map((c, i) => {
    if (!React.isValidElement(c)) return c;
    if (c.type === 'thead') {
      const el = c as React.ReactElement<{ children?: React.ReactNode }>;
      const trs = React.Children.toArray(el.props.children);
      const akhir = trs.length - 1; // tombol hanya di baris judul terakhir
      return React.cloneElement(el, {
        children: trs.map((tr, r) => {
          if (r !== akhir || !React.isValidElement(tr)) return tr;
          const trEl = tr as React.ReactElement<{ children?: React.ReactNode }>;
          let kolom = 0;
          return React.cloneElement(trEl, {
            children: React.Children.toArray(trEl.props.children).map((th) => {
              if (!React.isValidElement(th)) return th;
              const thEl = th as React.ReactElement<{ children?: React.ReactNode; colSpan?: number }>;
              const hasil = thEl.type === 'th' ? bungkusTh(thEl, kolom) : thEl;
              kolom += thEl.props.colSpan || 1;
              return hasil;
            }),
          });
        }),
      });
    }
    if (i === idxTbody && tbodyEl) {
      const urutBaris = urutanAktif ? urutanAktif.map((k) => baris[k]) : baris;
      return React.cloneElement(tbodyEl as React.ReactElement<Record<string, unknown>>, { ref: tbodyRef, children: urutBaris });
    }
    return c;
  });

  return <table {...rest}>{isi}</table>;
};

export default TabelUrut;

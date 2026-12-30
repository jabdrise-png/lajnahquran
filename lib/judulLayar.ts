/**
 * Paket 33 (UI/UX) · Judul layar untuk bilah atas di HP.
 * Halaman bermenu (daftar → bagian) memasang nama bagian yang sedang dibuka,
 * supaya di HP judul hanya tampil sekali (di bilah atas), tidak diulang di isi.
 */
import { useEffect, useState } from 'react';

let judulAktif: string | null = null;
const pendengar = new Set<(j: string | null) => void>();

export function aturJudulLayar(judul: string | null) {
  judulAktif = judul;
  pendengar.forEach((f) => f(judul));
}

export function useJudulLayar(): string | null {
  const [judul, setJudul] = useState<string | null>(judulAktif);
  useEffect(() => {
    pendengar.add(setJudul);
    setJudul(judulAktif);
    return () => { pendengar.delete(setJudul); };
  }, []);
  return judul;
}

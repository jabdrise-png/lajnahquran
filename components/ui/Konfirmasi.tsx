/**
 * Jendela konfirmasi global untuk aksi hapus / pindah / arsip.
 * Pemakaian di mana saja (termasuk file *.logika): `if (!(await konfirmasi({ ... }))) return;`
 * <KonfirmasiGlobal /> dipasang sekali di index.tsx.
 */
import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialog';

export interface OpsiKonfirmasi {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}
type Permintaan = OpsiKonfirmasi & { selesai: (ya: boolean) => void };

let pendengar: ((p: Permintaan) => void) | null = null;

export function konfirmasi(opsi: OpsiKonfirmasi): Promise<boolean> {
  return new Promise((resolve) => {
    if (!pendengar) { resolve(window.confirm(`${opsi.title}\n\n${opsi.description}`)); return; }
    pendengar({ ...opsi, selesai: resolve });
  });
}

/** Konfirmasi hapus standar. */
export const konfirmasiHapus = (apa: string, keterangan = 'Data yang dihapus tidak bisa dikembalikan.') =>
  konfirmasi({ title: `Hapus ${apa}?`, description: keterangan, confirmLabel: 'Hapus', tone: 'danger' });

export const KonfirmasiGlobal: React.FC = () => {
  const [p, setP] = useState<Permintaan | null>(null);
  useEffect(() => {
    pendengar = (x) => setP(x);
    return () => { pendengar = null; };
  }, []);
  const tutup = (ya: boolean) => { p?.selesai(ya); setP(null); };
  return (
    <ConfirmDialog isOpen={!!p} title={p?.title || ''} description={p?.description || ''}
      confirmLabel={p?.confirmLabel || 'Ya, lanjutkan'} cancelLabel={p?.cancelLabel || 'Batal'} tone={p?.tone || 'danger'}
      onCancel={() => tutup(false)} onConfirm={() => tutup(true)} />
  );
};

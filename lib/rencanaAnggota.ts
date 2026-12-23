/**
 * Paket 20 · Rencana perubahan anggota halaqah (dipakai untuk konfirmasi sebelum menyimpan).
 * Aturan lembaga: satu santri boleh di beberapa halaqah asal JENISNYA berbeda; untuk jenis yang sama
 * santri dipindahkan (halaqah lama ditutup). Server (rpc_atur_anggota_halaqah) menerapkan aturan yang sama.
 */
import { samaJenis } from './referensiHalaqah';

export interface HalaqahRingkas { id: number; nama: string; jenis?: string | null; jenis_id?: string | null; santri: { id: number }[] }
export interface RencanaAnggota { tambah: { id: number; nama: string; dari: string | null }[]; keluar: { id: number; nama: string }[] }

export function rencanaAnggota(o: {
  targetId: number | null; jenis: { jenis?: string | null; jenis_id?: string | null } | string | null;
  dipilih: number[]; sekarang: number[]; halaqahAktif: HalaqahRingkas[]; namaSantri: (id: number) => string;
}): RencanaAnggota {
  const sekarang = new Set(o.sekarang);
  const dipilih = new Set(o.dipilih);
  const tambah = o.dipilih.filter((id) => !sekarang.has(id)).map((id) => {
    const lama = o.halaqahAktif.find((h) => h.id !== o.targetId && samaJenis(h, o.jenis) && h.santri.some((s) => s.id === id));
    return { id, nama: o.namaSantri(id), dari: lama ? lama.nama : null };
  });
  const keluar = o.sekarang.filter((id) => !dipilih.has(id)).map((id) => ({ id, nama: o.namaSantri(id) }));
  return { tambah, keluar };
}

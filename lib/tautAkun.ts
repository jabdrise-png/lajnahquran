/**
 * Paket 17 · Tautan akun ↔ data (Musammi' / Wali Kelas) dan peran akun.
 * Dipakai halaman Pengguna dan halaman Wali Kelas. Peran diubah lewat rpc_manage_access_grant
 * (RLS tidak mengizinkan admin mengubah grant selain Musammi' secara langsung).
 */
import { supabase } from './supabaseClient';

type Hasil = { data: unknown; error: { message: string } | null };
type Kueri = PromiseLike<Hasil> & { [metode: string]: (...arg: unknown[]) => Kueri };
/** Klien longgar untuk tabel/RPC yang belum ada di tipe skema. */
const db = supabase as unknown as { from: (t: string) => Kueri; rpc: (f: string, a: Record<string, unknown>) => PromiseLike<Hasil> };

export interface GrantRingkas { id: string; user_id: string; role: string; status: string }
export interface DataTaut { id: number; nama: string; user_id: string | null; kelas?: string; marhalah?: string }

const cek = (r: Hasil) => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function muatGrant(orgId: string, userIds: string[]): Promise<GrantRingkas[]> {
  if (!userIds.length) return [];
  return ((await db.from('access_grants').select('id, user_id, role, status').eq('organization_id', orgId).in('user_id', userIds)).data as GrantRingkas[]) || [];
}

export async function muatDataTaut(orgId: string, tahunId: number | string): Promise<{ musammi: DataTaut[]; wali: DataTaut[] }> {
  const [m, w] = await Promise.all([
    db.from('musammi').select('id, nama, user_id').eq('organization_id', orgId).eq('academic_year_id', tahunId).order('nama'),
    db.from('wali_kelas').select('id, nama, user_id, kelas, marhalah').eq('organization_id', orgId).eq('academic_year_id', tahunId).order('nama'),
  ]);
  return { musammi: (m.data as DataTaut[]) || [], wali: (w.data as DataTaut[]) || [] };
}

/** Aktifkan / cabut peran (grantId null = buat baru). */
export async function aturPeran(grantId: string | null, userId: string, orgId: string, role: string, status: 'active' | 'revoked', alasan: string) {
  cek(await db.rpc('rpc_manage_access_grant', { p_grant_id: grantId, p_target_user_id: userId, p_organization_id: orgId, p_role: role, p_status: status, p_reason: alasan }));
}

/** Tautkan (userId) atau lepaskan (null) satu baris wali kelas. */
export async function tautkanWali(waliId: number, orgId: string, userId: string | null) {
  cek(await db.from('wali_kelas').update({ user_id: userId }).eq('id', waliId).eq('organization_id', orgId));
}

/** Peran yang dipegang akun tetapi belum tertaut ke datanya (akun itu belum bisa melihat santri). */
export function perlunyaTaut(userId: string, grants: { role: string; status: string }[], musammi: DataTaut[], wali: DataTaut[]): string[] {
  const aktif = grants.filter((g) => g.status === 'active' || g.status === 'invited').map((g) => g.role);
  const out: string[] = [];
  if (aktif.includes('musammi') && musammi.length && !musammi.some((m) => m.user_id === userId)) out.push("Musammi'");
  if (aktif.includes('wali_kelas') && !wali.some((w) => w.user_id === userId)) out.push('Wali Kelas');
  return out;
}

export const labelTaut = (d: DataTaut, jenis: 'musammi' | 'wali_kelas') =>
  jenis === 'wali_kelas' ? `${`${d.marhalah || ''} ${d.kelas || ''}`.trim()} · ${d.nama}` : d.nama;

/**
 * Selaraskan tautan wali kelas satu akun: `pilihan` = id baris yang dipilih (null bila peran Wali Kelas tidak dicentang).
 * Baris lama hanya dilepas bila kelasnya diganti, atau peran Wali Kelas yang tadinya aktif dicabut.
 */
export async function sinkronWali(wali: DataTaut[], userId: string, orgId: string, pilihan: string | null, tadinyaWali: boolean) {
  const lama = wali.filter((w) => w.user_id === userId && (pilihan ? String(w.id) !== pilihan : tadinyaWali));
  for (const w of lama) await tautkanWali(w.id, orgId, null);
  if (pilihan) await tautkanWali(Number(pilihan), orgId, userId);
}

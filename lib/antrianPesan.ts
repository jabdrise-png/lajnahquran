/**
 * Fase 6 · Memicu pengiriman antrian pesan Telegram lembaga sekarang juga (Edge Function kirim-telegram,
 * cadangan POST /api/notify/proses). Pengiriman utama tetap lewat Database Webhook saat pesan masuk antrian.
 * Pesan sendiri dibuat database (setoran, form periode terkirim, kehadiran mingguan); fungsi ini hanya
 * mempercepat; bila gagal, pesan tetap di antrian dan terkirim pada pemicuan berikutnya.
 */
import { supabase } from './supabaseClient';
import { SupportSessionStore } from './permissions';

const cadangan = (jwt: string) => fetch('/api/notify/proses', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
  body: JSON.stringify({ organizationId: SupportSessionStore.getSession()?.organizationId || undefined }),
  keepalive: true,
});

export async function kirimAntrianSekarang(opts: { tunggu?: boolean } = {}): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const { data } = await supabase.auth.getSession();
    const jwt = data?.session?.access_token;
    if (!jwt) return { ok: false, error: 'Belum login.' };
    // Utama: Supabase Edge Function kirim-telegram (tidak terikat hosting). Cadangan: /api/notify/proses.
    try {
      const fungsi = supabase.functions.invoke('kirim-telegram', { body: {} });
      if (!opts.tunggu) {
        fungsi.then((r) => { if (r.error) cadangan(jwt).catch(() => undefined); }, () => cadangan(jwt).catch(() => undefined));
        return { ok: true };
      }
      const { data: hasil, error } = await fungsi;
      if (!error) return { ok: true, data: hasil };
    } catch { /* lanjut ke cadangan */ }
    const res = await cadangan(jwt);
    const isi = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: isi } : { ok: false, error: isi?.error || `HTTP ${res.status}` };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Gagal menghubungi server.' };
  }
}

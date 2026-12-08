/**
 * Paket 11 · kirim galat aplikasi ke Supabase (rpc_catat_galat) agar terlihat di Konsol Superadmin.
 * Hemat: hanya pengguna yang masuk, maksimal 10 laporan per sesi peramban, galat kembar dalam satu sesi dikirim sekali.
 * Galat yang tidak bisa ditindaklanjuti (jaringan putus, ekstensi peramban, pembatalan) diabaikan.
 */

const MAKS_PER_SESI = 10;
const terkirim = new Set<string>();
let peranAktif: string | null = null;

export function aturPeranGalat(peran: string | null | undefined) { peranAktif = peran || null; }

const ABAIKAN = [
  /ResizeObserver loop/i, /Failed to fetch/i, /NetworkError/i, /Load failed/i, /AbortError/i, /The user aborted/i,
  /Refresh Token/i, /chrome-extension:|moz-extension:|safari-extension:/i, /Non-Error promise rejection captured/i,
];

export function pesanDariGalat(e: unknown): { pesan: string; stack?: string } {
  if (e instanceof Error) return { pesan: `${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message}`, stack: e.stack };
  if (typeof e === 'string') return { pesan: e };
  try { return { pesan: JSON.stringify(e).slice(0, 500) }; } catch { return { pesan: String(e) }; }
}

export function perluDilaporkan(pesan: string, stack?: string): boolean {
  if (!pesan.trim()) return false;
  return !ABAIKAN.some((re) => re.test(pesan) || (stack ? re.test(stack) : false));
}

/** Catat galat; tidak pernah melempar galat baru. */
export async function laporGalat(e: unknown, tambahan?: string): Promise<void> {
  try {
    const { pesan, stack } = pesanDariGalat(e);
    if (!perluDilaporkan(pesan, stack)) return;
    const kunci = `${pesan}|${location.pathname}`;
    if (terkirim.has(kunci) || terkirim.size >= MAKS_PER_SESI) return;
    terkirim.add(kunci);
    const { supabase } = await import('./supabaseClient');
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await supabase.rpc('rpc_catat_galat' as never, {
      p_pesan: pesan.slice(0, 500),
      p_stack: [tambahan, stack].filter(Boolean).join('\n').slice(0, 4000) || null,
      p_halaman: location.pathname.slice(0, 200),
      p_perangkat: `${navigator.userAgent} · ${window.innerWidth}x${window.innerHeight}`.slice(0, 300),
      p_versi: (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_APP_VERSION || null,
      p_peran: peranAktif,
    } as never);
  } catch {
    /* pelaporan galat tidak boleh mengganggu pengguna */
  }
}

/** Pasang penangkap galat global (dipanggil sekali di index.tsx). */
export function pasangPenangkapGalat() {
  window.addEventListener('error', (ev) => { void laporGalat(ev.error || ev.message); });
  window.addEventListener('unhandledrejection', (ev) => { void laporGalat(ev.reason); });
}

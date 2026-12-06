/**
 * Supabase Edge Function · kirim-telegram
 *
 * Mengirim antrian pesan Telegram (public.notification_queue) ke wali / grup. Tanpa cron, tanpa hosting:
 *  1. Database Webhook (INSERT pada notification_queue) memanggil fungsi ini setiap ada pesan baru.
 *  2. Aplikasi juga memanggilnya (Admin/musammi' yang login) setelah mengirim dari layar, sebagai cadangan
 *     bila webhook belum dipasang.
 * Setiap panggilan mengambil paling banyak 15 pesan siap dari lembaga itu (termasuk pesan yang tertunda
 * dan sudah waktunya dicoba lagi), lalu mengirimnya. Baris dikunci di database, jadi panggilan bersamaan
 * tidak mengirim pesan yang sama dua kali.
 *
 * Pasang (sekali):
 *   - Dashboard Supabase › Edge Functions › Deploy new function › nama "kirim-telegram" › tempel berkas ini.
 *   - Dashboard › Database › Webhooks › Create: tabel notification_queue, event Insert,
 *     type "Supabase Edge Functions", fungsi kirim-telegram, metode POST.
 * SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah tersedia otomatis di Edge Function.
 * Token bot dibaca dari integration_secrets (per lembaga) dan tidak pernah dicatat ke log.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_SB = Deno.env.get('SUPABASE_URL') ?? '';
const KUNCI_SERVIS = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const RAHASIA_WEBHOOK = Deno.env.get('KIRIM_TELEGRAM_RAHASIA') ?? '';
const BATAS = 15;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const jawab = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const tokenValid = (v?: string | null) => {
  const t = String(v ?? '').trim();
  return t.length > 10 && !t.includes('••') && !t.includes('**');
};

/** Galat yang tidak akan berhasil bila dicoba lagi (sama dengan galatPermanen di lib/telegramPesan.ts). */
function galatPermanen(status: number, deskripsi: string): boolean {
  const d = deskripsi.toLowerCase();
  if (status === 401 || status === 403) return true;
  return status === 400 && /chat not found|user is deactivated|bot was blocked|have no rights|not enough rights|bot is not a member|kicked|chat_id is empty|message is too long|peer_id_invalid/.test(d);
}

const tunda = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function kirimSatu(token: string, chatId: string, teks: string) {
  for (let percobaan = 0; percobaan < 3; percobaan++) {
    let res: Response;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: teks, disable_web_page_preview: true }),
      });
    } catch {
      if (percobaan < 2) { await tunda(800 * (percobaan + 1)); continue; }
      return { ok: false, galat: 'Gagal menghubungi Telegram.', permanen: false };
    }
    const isi: any = await res.json().catch(() => ({}));
    if (res.ok && isi?.ok) return { ok: true };
    const desk = String(isi?.description || `HTTP ${res.status}`).slice(0, 300);
    // Batas kecepatan Telegram: tunggu sesuai retry_after (maks 10 detik) lalu coba lagi
    if (res.status === 429 && percobaan < 2) {
      await tunda(Math.min(10, Number(isi?.parameters?.retry_after) || 1) * 1000);
      continue;
    }
    if (res.status >= 500 && percobaan < 2) { await tunda(800 * (percobaan + 1)); continue; }
    return { ok: false, galat: desk, permanen: galatPermanen(res.status, desk) };
  }
  return { ok: false, galat: 'Gagal setelah 3 percobaan.', permanen: false };
}

async function prosesLembaga(admin: any, orgId: string) {
  const hasil = { diambil: 0, terkirim: 0, dicobaLagi: 0, gagal: 0 };
  const { data: baris, error } = await admin.rpc('fn_antrian_ambil', { p_batas: BATAS, p_org: orgId });
  if (error) throw new Error(error.message);
  const antrian: any[] = Array.isArray(baris) ? baris : [];
  hasil.diambil = antrian.length;
  if (!antrian.length) return hasil;

  const { data: rahasia } = await admin.from('integration_secrets')
    .select('secret_value, status').eq('organization_id', orgId).eq('secret_key_name', 'TELEGRAM_BOT_TOKEN').maybeSingle();
  const token = rahasia?.status === 'active' && tokenValid(rahasia.secret_value) ? String(rahasia.secret_value).trim() : '';

  for (const b of antrian) {
    const r = token ? await kirimSatu(token, String(b.chat_id), String(b.pesan)) : { ok: false, galat: 'Token Bot Telegram lembaga belum aktif.', permanen: false };
    const { data: status } = await admin.rpc('fn_antrian_selesai', {
      p_id: b.id, p_ok: r.ok, p_error: r.ok ? null : r.galat, p_permanen: Boolean(!r.ok && r.permanen),
    });
    if (r.ok) hasil.terkirim++;
    else if (status === 'gagal') hasil.gagal++;
    else hasil.dicobaLagi++;
    // ±25 pesan/detik, di bawah batas Telegram 30/detik per bot
    await tunda(40);
  }
  return hasil;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return jawab(405, { error: 'Gunakan POST.' });
  if (!URL_SB || !KUNCI_SERVIS) return jawab(500, { error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY tidak tersedia.' });

  const admin = createClient(URL_SB, KUNCI_SERVIS, { auth: { persistSession: false } });
  const body: any = await req.json().catch(() => ({}));
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();

  let orgId: string | null = null;
  const dariWebhook = body?.type === 'INSERT' && body?.table === 'notification_queue' && body?.record;
  if (dariWebhook) {
    // Webhook Supabase mengirim kunci service role (atau rahasia khusus bila KIRIM_TELEGRAM_RAHASIA diatur)
    const sah = bearer === KUNCI_SERVIS || (RAHASIA_WEBHOOK && req.headers.get('x-webhook-secret') === RAHASIA_WEBHOOK);
    if (!sah) return jawab(401, { error: 'Webhook tidak sah.' });
    if (body.record.status !== 'antri') return jawab(200, { dilewati: true });
    orgId = String(body.record.organization_id);
  } else {
    // Panggilan dari aplikasi: pengguna login, lembaga diambil dari sesinya (bukan dari body)
    if (!bearer) return jawab(401, { error: 'Belum login.' });
    const pengguna = createClient(URL_SB, Deno.env.get('SUPABASE_ANON_KEY') ?? KUNCI_SERVIS, {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    const { data: u, error: eu } = await admin.auth.getUser(bearer);
    if (eu || !u?.user) return jawab(401, { error: 'Sesi tidak sah.' });
    const { data: org } = await pengguna.rpc('get_my_org_id');
    if (!org) return jawab(403, { error: 'Akses ditolak.' });
    const { data: peran } = await pengguna.rpc('get_role_for_org', { target_org_id: org }).then(
      (r: any) => r, () => ({ data: null }));
    if (peran && !['admin', 'musammi', 'superadmin'].includes(String(peran).toLowerCase())) {
      return jawab(403, { error: 'Akses ditolak.' });
    }
    orgId = String(org);
  }

  try {
    const hasil = await prosesLembaga(admin, orgId);
    return jawab(200, hasil);
  } catch (e) {
    return jawab(500, { error: e instanceof Error ? e.message : 'Gagal memproses antrian.' });
  }
});

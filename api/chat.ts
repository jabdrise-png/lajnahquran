import { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveServerTenantContext } from "./_tenantContext.js";
import { ATURAN_TETAP, KUNCI_KUOTA_AI, KUNCI_PANDUAN_AI, KUOTA_AI_BAWAAN, PANDUAN_BAWAAN, susunInstruksi, type KuotaAi } from "../lib/panduanAsisten.js";

export const config = {
  runtime: "edge",
};

const MAX_REQUESTS_PER_MINUTE = 10;
const MAX_HISTORY_MESSAGES = 10;
const MAX_SINGLE_MESSAGE_CHARS = 1500;
const MAX_TOTAL_HISTORY_CHARS = 8000;

const minuteRateMap = new Map<string, { count: number; resetAt: number }>();
const dailyUserQuotaMap = new Map<string, { count: number; resetAt: number }>();
const dailyTenantQuotaMap = new Map<string, { count: number; resetAt: number }>();

export function resetChatRateAndQuotaForTesting() {
  minuteRateMap.clear();
  dailyUserQuotaMap.clear();
  dailyTenantQuotaMap.clear();
}

function checkWindowCounter(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  max: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now >= entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) {
    return false;
  }
  entry.count += 1;
  return true;
}

/** @deprecated Paket 11: panduan kini di lib/panduanAsisten.ts (bisa diubah Superadmin dari Konsol). */
export const SYSTEM_INSTRUCTION = PANDUAN_BAWAAN;

type KlienAdmin = SupabaseClient;
const MODEL_BAWAAN = "gemini-3.8-flash";
const CACHE_KONFIG_MS = 5 * 60_000;
let cacheKonfig: { waktu: number; panduan: string | null; kuota: KuotaAi } | null = null;

/** Panduan & kuota dari platform_konfigurasi (Superadmin). Disimpan 5 menit agar hemat. */
async function bacaKonfigurasi(adminClient: KlienAdmin | null): Promise<{ panduan: string | null; kuota: KuotaAi }> {
  if (cacheKonfig && Date.now() - cacheKonfig.waktu < CACHE_KONFIG_MS) return cacheKonfig;
  let panduan: string | null = null;
  let kuota: KuotaAi = { ...KUOTA_AI_BAWAAN };
  if (adminClient) {
    try {
      const { data } = await adminClient.from("platform_konfigurasi").select("kunci, nilai").in("kunci", [KUNCI_PANDUAN_AI, KUNCI_KUOTA_AI]);
      for (const r of data || []) {
        if (r.kunci === KUNCI_PANDUAN_AI && typeof r.nilai?.teks === "string" && r.nilai.teks.trim()) panduan = r.nilai.teks;
        if (r.kunci === KUNCI_KUOTA_AI && r.nilai) kuota = { ...kuota, ...r.nilai };
      }
    } catch { /* tabel belum ada: pakai bawaan */ }
  }
  cacheKonfig = { waktu: Date.now(), panduan, kuota };
  return cacheKonfig;
}

/** Awal hari ini (WIB) dalam ISO, untuk kuota harian. */
function awalHariWib(): string {
  const wib = new Date(Date.now() + 7 * 3600_000);
  wib.setUTCHours(0, 0, 0, 0);
  return new Date(wib.getTime() - 7 * 3600_000).toISOString();
}

async function hitungPemakaian(adminClient: KlienAdmin, kolom: "user_id" | "organization_id", nilai: string, sejak: string): Promise<number | null> {
  try {
    const { count, error } = await adminClient.from("ai_usage").select("id", { count: "exact", head: true })
      .eq(kolom, nilai).gte("dibuat_pada", sejak).neq("status", "ditolak_kuota");
    return error ? null : count ?? 0;
  } catch { return null; }
}

async function catatPemakaian(adminClient: KlienAdmin | null, baris: Record<string, unknown>) {
  if (!adminClient) return;
  try { await adminClient.from("ai_usage").insert(baris); } catch { /* pencatatan tidak boleh menggagalkan jawaban */ }
}

export async function processChatRequest(
  authHeader: string | undefined,
  body: any,
  injectedClient?: any,
  injectedGenerateContent?: (params: any) => Promise<{ text?: string }>
) {
  // 1. Verifikasi autentikasi dan keanggotaan aktif melalui resolver otoritatif
  const ctx = await resolveServerTenantContext({
    authHeader,
    requestedOrganizationId: body?.organizationId || null,
    requireWrite: false,
    requireOrganization: false,
    injectedClient,
  });

  if (!ctx.ok || !ctx.userId) {
    return {
      status: ctx.status,
      data: { error: ctx.error || "Unauthorized: Silakan login dengan akun aktif untuk menggunakan Asisten AI." },
    };
  }

  if (ctx.effectiveRole !== "superadmin" && ctx.effectiveRole !== "admin" && ctx.effectiveRole !== "musammi") {
    return {
      status: 403,
      data: { error: "Akses ditolak: Hanya pengguna aktif (Superadmin, Admin, atau Musammi') yang dapat mengakses Asisten AI." },
    };
  }

  const userId = ctx.userId;
  const orgKey = ctx.organizationId || "platform";

  // 2. Batas per menit (perkiraan, per instans) & kuota harian yang dihitung dari database (ai_usage).
  const admin: KlienAdmin | null = ctx.adminClient || null;
  const konfig = await bacaKonfigurasi(admin);
  const halaman = typeof body?.halaman === "string" ? body.halaman.slice(0, 100) : null;
  const dasarCatatan = { user_id: userId, organization_id: ctx.organizationId || null, peran: ctx.effectiveRole, halaman };

  if (!konfig.kuota.aktif) {
    return { status: 503, data: { error: "Asisten AI sedang dinonaktifkan oleh pengelola aplikasi." } };
  }
  // Paket 27 (K5): batas per menit dihitung dari ai_usage (berlaku lintas instans); memori instans hanya cadangan.
  const semenit = new Date(Date.now() - 60_000).toISOString();
  const pakaiSemenit = admin ? await hitungPemakaian(admin, "user_id", userId, semenit) : null;
  const lewatMenit = pakaiSemenit !== null ? pakaiSemenit >= MAX_REQUESTS_PER_MINUTE
    : !checkWindowCounter(minuteRateMap, userId, MAX_REQUESTS_PER_MINUTE, 60_000);
  if (lewatMenit) {
    return { status: 429, data: { error: "Terlalu banyak pertanyaan dalam satu menit. Silakan tunggu sebentar." } };
  }
  const sejak = awalHariWib();
  const pakaiUser = admin ? await hitungPemakaian(admin, "user_id", userId, sejak) : null;
  const pakaiOrg = admin && ctx.organizationId ? await hitungPemakaian(admin, "organization_id", ctx.organizationId, sejak) : null;
  const lewatUser = pakaiUser !== null ? pakaiUser >= konfig.kuota.perPenggunaHarian
    : !checkWindowCounter(dailyUserQuotaMap, userId, konfig.kuota.perPenggunaHarian, 24 * 60 * 60_000);
  const lewatOrg = pakaiOrg !== null ? pakaiOrg >= konfig.kuota.perLembagaHarian
    : !checkWindowCounter(dailyTenantQuotaMap, orgKey, konfig.kuota.perLembagaHarian, 24 * 60 * 60_000);
  if (lewatUser || lewatOrg) {
    await catatPemakaian(admin, { ...dasarCatatan, status: "ditolak_kuota" });
    return {
      status: 429,
      data: { error: lewatUser
        ? `Batas harian Asisten AI untuk akun Anda (${konfig.kuota.perPenggunaHarian} pertanyaan) sudah tercapai. Silakan coba lagi besok.`
        : "Batas harian Asisten AI untuk lembaga ini sudah tercapai. Silakan coba lagi besok." },
    };
  }

  // 3. Validasi ukuran input & riwayat percakapan (history)
  const { messages, message, history } = body || {};

  if (Array.isArray(history) && history.length > MAX_HISTORY_MESSAGES * 2) {
    return {
      status: 400,
      data: { error: `Riwayat percakapan melebihi batas maksimum (${MAX_HISTORY_MESSAGES * 2} pesan).` },
    };
  }

  if (Array.isArray(messages) && messages.length > MAX_HISTORY_MESSAGES * 2) {
    return {
      status: 400,
      data: { error: `Riwayat percakapan melebihi batas maksimum (${MAX_HISTORY_MESSAGES * 2} pesan).` },
    };
  }

  let normalizedMessages: Array<{ role: "user" | "model"; text: string }> = [];

  if (Array.isArray(messages) && messages.length > 0) {
    normalizedMessages = messages.map((m) => ({
      role: m?.role === "user" ? "user" : "model",
      text: String(m?.text || m?.content || "").trim(),
    }));
  } else if (message || Array.isArray(history)) {
    const histList: Array<{ role: "user" | "model"; text: string }> = Array.isArray(history)
      ? history
          .filter((h) => h && h.id !== "init")
          .map((h) => ({
            role: h.role === "user" ? "user" : "model",
            text: String(h.content || h.text || "").trim(),
          }))
      : [];
    if (message && (!histList.length || histList[histList.length - 1].text !== String(message).trim())) {
      histList.push({ role: "user", text: String(message).trim() });
    }
    normalizedMessages = histList;
  }

  normalizedMessages = normalizedMessages.filter((m) => m.text.length > 0);

  if (normalizedMessages.length === 0) {
    return { status: 400, data: { error: "Pesan tidak boleh kosong." } };
  }

  const lastMessage = normalizedMessages[normalizedMessages.length - 1];
  if (lastMessage.text.length > MAX_SINGLE_MESSAGE_CHARS) {
    return {
      status: 400,
      data: { error: `Pesan terlalu panjang (maksimal ${MAX_SINGLE_MESSAGE_CHARS} karakter).` },
    };
  }

  // Batasi jumlah item history yang dikirim ke model maksimal MAX_HISTORY_MESSAGES
  if (normalizedMessages.length > MAX_HISTORY_MESSAGES) {
    normalizedMessages = normalizedMessages.slice(-MAX_HISTORY_MESSAGES);
  }

  const totalHistoryChars = normalizedMessages.reduce((acc, m) => acc + m.text.length, 0);
  if (totalHistoryChars > MAX_TOTAL_HISTORY_CHARS) {
    return {
      status: 400,
      data: { error: `Total panjang riwayat percakapan melebihi batas maksimum (${MAX_TOTAL_HISTORY_CHARS} karakter). Silakan muat ulang sesi percakapan.` },
    };
  }

  const contents = normalizedMessages.map((msg) => ({
    role: msg.role,
    parts: [{ text: msg.text.slice(0, MAX_SINGLE_MESSAGE_CHARS) }],
  }));

  const roleSpecificInstruction = susunInstruksi(konfig.panduan, ctx.effectiveRole, halaman);
  const model = process.env.GEMINI_MODEL || MODEL_BAWAAN;
  const mulai = Date.now();

  try {
    if (injectedGenerateContent) {
      const customRes = await injectedGenerateContent({
        model,
        contents,
        config: {
          systemInstruction: roleSpecificInstruction,
        },
      });
      await catatPemakaian(admin, { ...dasarCatatan, model, status: "ok", durasi_ms: Date.now() - mulai });
      return { status: 200, data: { text: customRes.text || "" } };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        status: 503,
        data: { error: "Layanan Asisten AI belum diaktifkan pada server ini." },
      };
    }

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: roleSpecificInstruction,
        maxOutputTokens: 1024,
      },
    });
    const pakai = response.usageMetadata || {};
    await catatPemakaian(admin, {
      ...dasarCatatan, model, status: "ok", durasi_ms: Date.now() - mulai,
      token_masuk: Number(pakai.promptTokenCount) || 0, token_keluar: Number(pakai.candidatesTokenCount) || 0,
    });

    return { status: 200, data: { text: response.text || "Afwan, tidak ada respons yang dihasilkan." } };
  } catch (err: any) {
    // Logging aman: hanya mencatat kode status / tipe kendala tanpa membocorkan secret atau stack trace ke publik
    const safeErrorCode = err?.status || err?.code || "AI_SERVICE_ERROR";
    console.warn(`[AI Chat Warning] role=${ctx.effectiveRole} org=${orgKey} code=${safeErrorCode}`);
    await catatPemakaian(admin, { ...dasarCatatan, model, status: "galat", durasi_ms: Date.now() - mulai });
    return {
      status: 502,
      data: {
        error: "Maaf, layanan Asisten AI sedang mengalami gangguan sementara. Silakan coba beberapa saat lagi.",
      },
    };
  }
}

export default async function handler(req: any, res?: any) {
  if (res && typeof res.status === "function") {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }
    try {
      const result = await processChatRequest(req.headers?.authorization, req.body);
      return res.status(result.status).json(result.data);
    } catch {
      return res.status(500).json({
        error: "Maaf, terjadi gangguan pada layanan Asisten AI.",
      });
    }
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("authorization") || undefined;
    const body = await req.json().catch(() => ({}));
    const result = await processChatRequest(authHeader, body);
    return new Response(JSON.stringify(result.data), {
      status: result.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response(
      JSON.stringify({ error: "Maaf, terjadi gangguan pada layanan Asisten AI." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

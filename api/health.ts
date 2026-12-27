/**
 * Vercel Serverless Function: /api/health
 */
import type { Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";

export default async function handler(req: Request, res: Response) {
  const t0 = Date.now();
  let dbStatus = "unknown";
  let dbLatencyMs = 0;
  let dbError: string | null = null;

  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    // Paket 27 (K3): cukup kunci anon (tanpa hak istimewa); kunci service role tidak dipakai endpoint publik.
    const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey) {
      const client = createClient(supabaseUrl, supabaseKey);
      const { error } = await client.from("organizations").select("id").limit(1);
      dbLatencyMs = Date.now() - t0;
      if (error) {
        dbStatus = "degraded";
        dbError = "Database tidak merespons dengan benar.";
      } else {
        dbStatus = "healthy";
      }
    } else {
      dbStatus = "unconfigured";
    }
  } catch (err: any) {
    dbStatus = "unreachable";
    dbError = "Database tidak dapat dihubungi.";
    dbLatencyMs = Date.now() - t0;
  }

  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  // Paket 27 (K3): jawaban di-cache 60 detik di CDN agar endpoint publik ini tidak membebani database
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");

  return res.status(dbStatus === "unreachable" ? 503 : 200).json({
    status: dbStatus === "healthy" ? "healthy" : "degraded",
    runtime: "vercel-serverless",
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatus,
      latencyMs: dbLatencyMs,
      error: dbError,
    },
    version: "2.1.0-production",
  });
}

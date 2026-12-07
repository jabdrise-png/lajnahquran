/**
 * Plugin Vite (hanya saat build): judul, deskripsi, gambar pratinjau & izin indeks halaman depan
 * diambil dari landing page yang sudah TERBIT di CMS, lalu ditulis ke index.html. Dengan begitu Google
 * dan WhatsApp membaca SEO dari CMS tanpa harus menjalankan JavaScript.
 * Bila Supabase tidak bisa dihubungi, index.html dipakai apa adanya (build tidak gagal).
 */
import type { Plugin } from 'vite';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DOMAIN = 'https://lajnahquran.web.id';

interface Seo { title?: string; description?: string; ogImage?: string; indeks?: boolean }

export function terapkanSeo(html: string, seo: Seo): string {
  let h = html;
  const ganti = (re: RegExp, isi: string) => { h = re.test(h) ? h.replace(re, isi) : h; };
  if (seo.title?.trim()) {
    const t = esc(seo.title.trim());
    ganti(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`);
    ganti(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${t}" />`);
  }
  if (seo.description?.trim()) {
    const d = esc(seo.description.trim());
    ganti(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${d}" />`);
    ganti(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${d}" />`);
  }
  if (seo.ogImage?.trim()) {
    const g = esc(seo.ogImage.trim().startsWith('/') ? `${DOMAIN}${seo.ogImage.trim()}` : seo.ogImage.trim());
    ganti(/<meta property="og:image" content="[^"]*"\s*\/?>/, `<meta property="og:image" content="${g}" />`);
    ganti(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, `<meta name="twitter:image" content="${g}" />`);
  }
  if (seo.indeks === false && !/name="robots"/.test(h)) {
    h = h.replace('</head>', '    <meta name="robots" content="noindex, nofollow" />\n  </head>');
  }
  return h;
}

export function seoDariCms(env: Record<string, string>): Plugin {
  return {
    name: 'seo-dari-cms',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const url = env.VITE_SUPABASE_URL;
        const key = env.VITE_SUPABASE_ANON_KEY;
        if (!url || !key) return html;
        try {
          const ctl = new AbortController();
          const t = setTimeout(() => ctl.abort(), 6000);
          const res = await fetch(`${url}/rest/v1/cms_landing_page?status=eq.published&select=config&limit=1`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: ctl.signal,
          });
          clearTimeout(t);
          if (!res.ok) return html;
          const baris = (await res.json()) as { config?: { seo?: Seo } }[];
          const seo = baris?.[0]?.config?.seo;
          if (!seo) return html;
          console.log('[seo-dari-cms] SEO halaman depan diambil dari CMS.');
          return terapkanSeo(html, seo);
        } catch {
          console.warn('[seo-dari-cms] CMS tidak bisa dihubungi; index.html dipakai apa adanya.');
          return html;
        }
      },
    },
  };
}

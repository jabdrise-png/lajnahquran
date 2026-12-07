/**
 * Paket 4: SEO dari CMS ditulis ke index.html saat build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { terapkanSeo } from '../../scripts/seoDariCms';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

test('judul, deskripsi, gambar pratinjau dari CMS menggantikan bawaan; noindex bila dimatikan', () => {
  const h = terapkanSeo(html, { title: 'Judul "baru" & uji', description: 'Deskripsi CMS', ogImage: '/og-baru.png', indeks: false });
  assert.match(h, /<title>Judul &quot;baru&quot; &amp; uji<\/title>/);
  assert.match(h, /<meta name="description" content="Deskripsi CMS" \/>/);
  assert.match(h, /<meta property="og:description" content="Deskripsi CMS" \/>/);
  assert.match(h, /<meta property="og:image" content="https:\/\/lajnahquran\.web\.id\/og-baru\.png" \/>/);
  assert.match(h, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.equal(terapkanSeo(html, {}), html, 'tanpa isian SEO: tidak berubah');
});

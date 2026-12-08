/**
 * Fungsi server Vercel (folder api/) berjalan sebagai ES module ("type": "module").
 * Impor relatif WAJIB berakhiran .js; tanpa itu fungsi gagal dimuat (ERR_MODULE_NOT_FOUND →
 * FUNCTION_INVOCATION_FAILED) dan penautan Telegram, simpan token, serta undangan akun mati.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const akar = fileURLToPath(new URL('../../api', import.meta.url));
const semua = (d: string): string[] =>
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? semua(join(d, n)) : n.endsWith('.ts') ? [join(d, n)] : []));

test('impor relatif di api/ berakhiran .js', () => {
  const salah: string[] = [];
  for (const f of semua(akar)) {
    const isi = readFileSync(f, 'utf8');
    for (const m of isi.matchAll(/from\s+["'](\.\.?\/[^"']+)["']/g)) {
      if (!m[1].endsWith('.js')) salah.push(`${f.slice(akar.length + 1)}: ${m[1]}`);
    }
  }
  assert.deepEqual(salah, []);
});

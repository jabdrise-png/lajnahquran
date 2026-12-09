// Aturan hook React: hook tidak boleh dipanggil setelah `return` awal di badan komponen/hook.
// Pelanggaran membuat halaman galat "Rendered more hooks than during the previous render"
// saat kondisi return berubah (mis. data selesai dimuat). Kasus nyata: Beranda musammi' (Paket 12b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const AKAR = new URL('../../', import.meta.url).pathname;
const FOLDER = ['components', 'pages', 'hooks', 'lib'];

function daftarBerkas(dir: string): string[] {
  const out: string[] = [];
  for (const nama of readdirSync(dir)) {
    const p = join(dir, nama);
    if (statSync(p).isDirectory()) out.push(...daftarBerkas(p));
    else if (/\.tsx?$/.test(nama)) out.push(p);
  }
  return out;
}

/** Cari hook (indentasi badan fungsi) yang muncul setelah return awal pada fungsi tingkat atas yang sama. */
export function cariHookSetelahReturn(isi: string): { baris: number; teks: string; returnDi: number }[] {
  const L = isi.split(/\r?\n/);
  const temuan: { baris: number; teks: string; returnDi: number }[] = [];
  let returnDi: number | null = null;
  L.forEach((l, i) => {
    // Baris di kolom 0 (deklarasi baru atau penutup fungsi) mengakhiri cakupan fungsi sebelumnya
    if (/^\S/.test(l) && !/^(\/\/|\/\*|\*)/.test(l)) returnDi = null;
    const returnSebaris = /^ {2}if \(.*\) return\b/.test(l);
    const returnBlok = /^ {2}if \(.*\) \{\s*$/.test(l) && /^ {4}return\b/.test(L[i + 1] || '');
    if (returnSebaris || returnBlok) returnDi = i + 1;
    if (returnDi && /^ {2}(?:(?:const|let) [^=]+=\s*)?use[A-Z]\w*\(/.test(l)) {
      temuan.push({ baris: i + 1, teks: l.trim(), returnDi });
    }
  });
  return temuan;
}

test('pemindai mengenali pelanggaran dan tidak salah tangkap', () => {
  const salah = `const A = () => {\n  const x = useState(0);\n  if (loading) return null;\n  const p = useProfilSaya();\n  return p;\n};\n`;
  assert.equal(cariHookSetelahReturn(salah).length, 1);
  const benar = `const A = () => {\n  const p = useProfilSaya();\n  if (loading) return null;\n  return p;\n};\nconst B = () => {\n  const q = useMemo(() => 1, []);\n  return q;\n};\n`;
  assert.equal(cariHookSetelahReturn(benar).length, 0);
});

test('tidak ada hook setelah return awal di seluruh komponen, halaman, dan hook', () => {
  const pelanggaran: string[] = [];
  for (const f of FOLDER) {
    for (const p of daftarBerkas(join(AKAR, f))) {
      for (const t of cariHookSetelahReturn(readFileSync(p, 'utf8'))) {
        pelanggaran.push(`${p.slice(AKAR.length)}:${t.baris} (return di baris ${t.returnDi}): ${t.teks}`);
      }
    }
  }
  assert.deepEqual(pelanggaran, []);
});

test('Beranda musammi\': useProfilSaya dipanggil sebelum return saat memuat', () => {
  const t = readFileSync(join(AKAR, 'components/musammi/MusammiBeranda.tsx'), 'utf8');
  assert.ok(t.indexOf('useProfilSaya()') < t.indexOf("if (loading) return <LoadingState label=\"Memuat beranda musammi'"));
});

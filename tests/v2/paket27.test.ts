/** Paket 27: perbaikan hasil audit (Telegram via antrian, absensi ringkas, keamanan, ukuran paket). */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { bukaAbsensiRingkas, uuidDariBase64 } from '../../lib/absensiRingkas';
import { RAW_QURAN_COORDINATES } from '../../lib/quranPageMap';
import { IKON_LANDING } from '../../lib/ikonLanding';

const read = (p: string) => fs.readFileSync(p, 'utf8');
const ORANG_LUAR = '00000000-0000-0000-0000-00000000d999'; // pengguna login yang bukan anggota lembaga
let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('absensi ringkas: id base64 kembali ke UUID, tanggal/sesi/status/pencatat terurai', () => {
  assert.equal(uuidDariBase64('AbJ0+j+JSvSQgJFJ2/9KSg'), '01b274fa-3f89-4af4-9080-9149dbff4a4a');
  assert.equal(uuidDariBase64('G/1DI7y0RR+gs1syHlq7+w'), '1bfd4323-bcb4-451f-a0b3-5b321e5abbfb');
  const r = bukaAbsensiRingkas({
    mulai: '2026-12-30', k: ['alpa', 'hadir'], s: ['Ashar', 'Shubuh'], o: ['Ust. A'],
    r: [['AbJ0+j+JSvSQgJFJ2/9KSg', 5, 7, 0, 1, 1, 0, 29966590], ['G/1DI7y0RR+gs1syHlq7+w', 6, 0, 3, 0, 0, -1, null]],
  });
  assert.deepEqual(r[0], { id: '01b274fa-3f89-4af4-9080-9149dbff4a4a', session_id: null, halaqah_id: 7, santri_id: 5, attendance_date: '2026-12-30',
    session_slot: 'Shubuh', status: 'hadir', marked_by_name: 'Ust. A', updated_at: new Date(29966590 * 60000).toISOString() });
  assert.equal(r[1].attendance_date, '2027-01-02');
  assert.equal(r[1].halaqah_id, null);
  assert.equal(r[1].status, 'alpa');
  assert.equal(r[1].marked_by_name, null);
  assert.deepEqual(bukaAbsensiRingkas(null), []);
});

test('rpc_absensi_ringkas: hasil sama dengan baris asli dan tunduk pada RLS', async () => {
  await as(db, ID.musammi, () => db.query(`select public.rpc_record_attendance($1::jsonb)`, [JSON.stringify([
    { peran: 'Santri', person_id: ID.santri1, date: '2026-11-22', waktu: 'Shubuh', status: 'Hadir', halaqah_id: ID.halaqah },
    { peran: 'Santri', person_id: ID.santri2, date: '2026-11-22', waktu: 'Shubuh', status: 'Izin', halaqah_id: ID.halaqah },
    { peran: 'Santri', person_id: ID.santri1, date: '2026-11-24', waktu: 'Shubuh', status: 'Alpa', halaqah_id: ID.halaqah },
  ])]));
  const mentah = await as(db, ID.admin, () => db.query<any>(
    `select id, santri_id, halaqah_id, attendance_date::text d, session_slot, status from public.attendance_records where organization_id = $1 order by attendance_date, id`, [ID.org]));
  const ringkas = await as(db, ID.admin, () => one(db, `select public.rpc_absensi_ringkas($1, '2000-01-01', '2100-12-31')`, [ID.org]));
  const buka = bukaAbsensiRingkas(ringkas as any);
  assert.equal(buka.length, mentah.rows.length);
  assert.equal(buka.length, 3);
  buka.forEach((b, i) => {
    const m = mentah.rows[i];
    assert.equal(b.id, m.id); assert.equal(b.santri_id, Number(m.santri_id)); assert.equal(b.attendance_date, m.d);
    assert.equal(b.session_slot, m.session_slot); assert.equal(b.status, m.status);
  });
  // Pengguna lembaga lain tidak mendapat baris (RLS, SECURITY INVOKER)
  const lain = await as(db, ORANG_LUAR, () => one(db, `select jsonb_array_length(public.rpc_absensi_ringkas($1, '2000-01-01', '2100-12-31')->'r')`, [ID.org]));
  assert.equal(lain, 0);
});

test('rpc_kirim_pesan_santri: hanya Admin, pesan masuk antrian per santri', async () => {
  await expectError(as(db, ID.musammi, () => db.query(`select public.rpc_kirim_pesan_santri($1::jsonb, 'ujian_bulanan')`, [JSON.stringify([{ santri_id: ID.santri1, pesan: 'Halo wali' }])])), /./);
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_kirim_pesan_santri($1::jsonb)`, [JSON.stringify([{ santri_id: 987654, pesan: 'Halo' }])]), /Santri tidak ditemukan|bot|Telegram/i));
  const sumber = read('database/migrations/2026_12_24_02_paket27_audit.sql');
  assert.match(sumber, /fn_org_admin_telegram\(\)/);
  assert.match(sumber, /fn_antrikan\(v_org, v_sid, 'pesan_bebas'/);
});

test('keamanan: draf website tertutup untuk umum, rubrik lembaga lain ditolak, kode raport lebih panjang', async () => {
  const sumber = read('database/migrations/2026_12_24_02_paket27_audit.sql');
  assert.match(sumber, /status = 'published' or coalesce\(public\.is_super_admin\(\), false\)/);
  assert.match(sumber, /SUBSTRING\(REPLACE\(gen_random_uuid\(\)::text, '-', ''\) FROM 1 FOR 10\)/);
  await as(db, ORANG_LUAR, () => expectError(db.query(`select public.fn_rubrik_aktif($1)`, [ID.org]), /Akses ditolak/));
  await as(db, ID.admin, () => db.query(`select public.fn_rubrik_aktif($1)`, [ID.org]));
  assert.equal(await one(db, `select count(*)::int from pg_proc where proname = 'rpc_get_halaqah_roster_as_of'`), 0);
});

test('Telegram & server: kirim ke wali lewat antrian, /api/health tanpa kunci service role, AI chat batas per menit dari DB', () => {
  const ub = read('pages/UjianRaport/UjianBulananPage.tsx');
  assert.match(ub, /rpc\('rpc_kirim_pesan_santri'/);
  assert.doesNotMatch(ub, /sendCustomTelegramMessage/);
  assert.match(read('pages/Laporan/ProfilCapaianSantri.tsx'), /rpc\('rpc_kirim_pesan_santri'/);
  assert.doesNotMatch(read('api/notify/telegram.ts'), /halaqah_id, organization_id/);
  const h = read('api/health.ts');
  assert.doesNotMatch(h, /SERVICE_ROLE/);
  assert.doesNotMatch(h, /error\.message|err\?\.message/);
  assert.match(read('api/chat.ts'), /hitungPemakaian\(admin, "user_id", userId, semenit\)/);
  assert.ok(!fs.existsSync('api/notify/antrian.ts'));
  assert.ok(fs.existsSync('api/_antrianTelegram.ts'));
});

test('CSP ketat: tanpa skrip sebaris di index.html, vercel.json memasang script-src self', () => {
  const html = read('index.html');
  const sebaris = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/g)];
  assert.equal(sebaris.length, 0, 'masih ada <script> sebaris');
  assert.match(html, /<script src="\/awal\.js"><\/script>/);
  const v = JSON.parse(read('vercel.json'));
  const csp = v.headers[0].headers.find((x: { key: string }) => x.key === 'Content-Security-Policy').value as string;
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self' https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test('ukuran paket: koordinat Quran ringkas identik, ikon landing terpilih, kerangka peran dimuat terpisah, data master tanpa unduh ulang absensi', () => {
  assert.equal(RAW_QURAN_COORDINATES.length, 6236);
  assert.equal(createHash('sha256').update(JSON.stringify(RAW_QURAN_COORDINATES)).digest('hex'), 'ac809ab27f2624b064f6830ef700b03db5d6f3a0504b3cd385d100e1765a04bf');
  assert.ok(Object.keys(IKON_LANDING).length >= 30);
  assert.doesNotMatch(read('pages/LandingPage.blok.tsx'), /import \* as Icons/);
  assert.match(read('components/layouts/SaaSLayouts.tsx'), /lazy\(\(\) => import\('\.\.\/musammi\/MusammiShell'\)\)/);
  assert.match(read('hooks/useSupabaseData.muat.tsx'), /opsi\.tanpaAbsensi/);
  assert.match(read('hooks/useSupabaseData.absensi.tsx'), /rpc\('rpc_absensi_ringkas'/);
  assert.match(read('pages/DataMaster/SantriPage.logika.tsx'), /fetchData\(\{ tanpaAbsensi: true \}\)/);
});

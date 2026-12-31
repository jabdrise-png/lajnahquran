/**
 * Paket 35 · keamanan & sistem: undangan & hak akses, lembaga ditangguhkan, hapus lembaga, sesi bantuan,
 * log audit, pengaturan platform, tabel chat, email profil, serta alur undangan di server (/api/invitations).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

const baca = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const UID = (n: number) => `00000000-0000-0000-0000-0000000035${String(n).padStart(2, '0')}`;
async function akun(n: number, email: string) {
  await db.query(`insert into auth.users (id, email) values ($1, $2) on conflict do nothing`, [UID(n), email]);
  return UID(n);
}

// ---------------------------------------------------------------------------
// Hak akses
// ---------------------------------------------------------------------------
test('aktivasi undangan menghapus batas waktu; akses tidak mati saat masa undangan lewat', async () => {
  const u = await akun(1, 'p35.satu@contoh.test');
  const g = await one<string>(db, `insert into public.access_grants (user_id, organization_id, role, status, invited_email, expires_at)
    values ($1, $2, 'musammi', 'invited', 'p35.satu@contoh.test', now() + interval '1 day') returning id`, [u, ID.org]);
  await as(db, u, () => db.query(`select public.rpc_accept_invitation($1::uuid, null)`, [ID.org]));
  const r = (await db.query<any>(`select status, expires_at, accepted_at from public.access_grants where id = $1`, [g])).rows[0];
  assert.equal(r.status, 'active');
  assert.equal(r.expires_at, null, 'batas waktu undangan dikosongkan');
  assert.ok(r.accepted_at, 'tercatat diterima');
  assert.equal(await as(db, u, () => one<string>(db, `select public.get_role_for_org($1::uuid)`, [ID.org])), 'musammi');
});

test('undangan yang dibatalkan tidak bisa dipulihkan menjadi aktif (harus kirim ulang)', async () => {
  const u = await akun(2, 'p35.dua@contoh.test');
  const g = await one<string>(db, `insert into public.access_grants (user_id, organization_id, role, status, invited_email, expires_at)
    values ($1, $2, 'wali_kelas', 'invited', 'p35.dua@contoh.test', now() + interval '1 day') returning id`, [u, ID.org]);
  await as(db, ID.admin, () => db.query(`select public.rpc_revoke_invitation(null, $1::uuid, 'salah kirim')`, [g]));
  assert.equal(await one<string>(db, `select status from public.access_grants where id = $1`, [g]), 'revoked');
  await as(db, ID.superadmin, () => expectError(
    db.query(`select public.rpc_manage_access_grant($1::uuid, null, null, 'wali_kelas', 'active', 'pulihkan')`, [g]), /UNDANGAN_BELUM_DITERIMA/));
  // kirim ulang = kembali berstatus diundang (boleh)
  await db.query(`update public.access_grants set status = 'invited', expires_at = now() + interval '7 days' where id = $1`, [g]);
  assert.equal(await one<string>(db, `select status from public.access_grants where id = $1`, [g]), 'invited');
});

test('menangguhkan/memulihkan tidak mengubah peran grant (Wali Kelas tetap Wali Kelas)', async () => {
  const u = await akun(3, 'p35.tiga@contoh.test');
  const g = await one<string>(db, `insert into public.access_grants (user_id, organization_id, role, status) values ($1, $2, 'wali_kelas', 'active') returning id`, [u, ID.org]);
  const r = await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_manage_access_grant($1::uuid, null, null, 'musammi', 'suspended', 'uji') as h`, [g]));
  assert.equal(r.rows[0].h.role, 'wali_kelas');
  await as(db, ID.superadmin, () => db.query(`select public.rpc_manage_access_grant($1::uuid, null, null, 'musammi', 'active', 'uji')`, [g]));
  const x = (await db.query<any>(`select role, status, revoked_at from public.access_grants where id = $1`, [g])).rows[0];
  assert.deepEqual([x.role, x.status, x.revoked_at], ['wali_kelas', 'active', null]);
});

test('Admin lembaga boleh membatalkan undangan Wali Kelas, tetapi tidak akses yang sudah aktif', async () => {
  const u = await akun(4, 'p35.empat@contoh.test');
  const aktif = await one<string>(db, `insert into public.access_grants (user_id, organization_id, role, status) values ($1, $2, 'musammi', 'active') returning id`, [u, ID.org]);
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_revoke_invitation(null, $1::uuid, 'x')`, [aktif]), /Cabut akses/));
});

// ---------------------------------------------------------------------------
// Lembaga ditangguhkan
// ---------------------------------------------------------------------------
test('lembaga ditangguhkan: Admin & musammi\' tidak punya akses; dipulihkan kembali normal', async () => {
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_ubah_status_lembaga($1::uuid, 'suspended', 'uji tangguh')`, [ID.org]), /Superadmin/));
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_ubah_status_lembaga($1::uuid, 'suspended', '')`, [ID.org]), /Alasan/));
  await as(db, ID.superadmin, () => db.query(`select public.rpc_ubah_status_lembaga($1::uuid, 'suspended', 'tunggakan pembayaran')`, [ID.org]));
  assert.equal(await as(db, ID.admin, () => one<string | null>(db, `select public.get_role_for_org($1::uuid)`, [ID.org])), null);
  assert.equal(await as(db, ID.admin, () => one<string | null>(db, `select public.get_my_org_id()`)), null);
  assert.equal(await as(db, ID.admin, () => one<number>(db, `select count(*)::int from public.santri`)), 0);
  assert.equal(await as(db, ID.musammi, () => one<number>(db, `select count(*)::int from public.santri`)), 0);
  assert.equal(await as(db, ID.admin, () => one<boolean>(db, `select public.fn_lembaga_beroperasi($1::uuid)`, [ID.org])), false);
  assert.equal(await one<string>(db, `select action from public.audit_logs where action like 'tenant.status_changed.%' order by created_at desc limit 1`), 'tenant.status_changed.suspended');

  await as(db, ID.superadmin, () => db.query(`select public.rpc_ubah_status_lembaga($1::uuid, 'active', null)`, [ID.org]));
  assert.equal(await as(db, ID.admin, () => one<string>(db, `select public.get_role_for_org($1::uuid)`, [ID.org])), 'admin');
  assert.ok(await as(db, ID.admin, () => one<number>(db, `select count(*)::int from public.santri`)) > 0);
});

test('ubah paket lembaga lewat fungsi resmi (alasan wajib, tercatat)', async () => {
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_ubah_paket_lembaga($1::uuid, 'standard', 'x')`, [ID.org]), /Alasan/));
  const plan = await one<string>(db, `select id from public.platform_plans where aktif and id is distinct from (select plan_id from public.organizations where id = $1) order by urutan limit 1`, [ID.org]);
  await as(db, ID.superadmin, () => db.query(`select public.rpc_ubah_paket_lembaga($1::uuid, $2, 'naik paket tahunan')`, [ID.org, plan]));
  assert.equal(await one<string>(db, `select plan_id from public.organizations where id = $1`, [ID.org]), plan);
});

// ---------------------------------------------------------------------------
// Hapus lembaga kosong
// ---------------------------------------------------------------------------
test('hapus lembaga kosong menolak lembaga yang punya pembayaran atau akun', async () => {
  const org = await one<string>(db, `insert into public.organizations (name) values ('Lembaga Bayar') returning id`);
  await db.query(`insert into public.pembayaran_lembaga (organization_id, plan_id, tanggal_bayar, jumlah, periode_mulai, periode_selesai)
    values ($1, (select id from public.platform_plans limit 1), current_date, 1000, current_date, current_date + 30)`, [org]);
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_hapus_lembaga_kosong($1::uuid, null)`, [org]), /pembayaran/));

  const org2 = await one<string>(db, `insert into public.organizations (name) values ('Lembaga Diundang') returning id`);
  const u = await akun(5, 'p35.lima@contoh.test');
  await db.query(`insert into public.access_grants (user_id, organization_id, role, status, invited_email) values ($1, $2, 'admin', 'invited', 'p35.lima@contoh.test')`, [u, org2]);
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_hapus_lembaga_kosong($1::uuid, null)`, [org2]), /akun/));
});

// ---------------------------------------------------------------------------
// Sesi bantuan, audit, pengaturan
// ---------------------------------------------------------------------------
test('sesi bantuan: tidak bisa dibuat/diubah langsung; Superadmin lain bisa mengakhirinya', async () => {
  const s = await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_start_support_session($1::uuid, 'Bantu admin cek absensi', 30, 'read_only') as h`, [ID.org]));
  const sid = s.rows[0].h.id;
  await as(db, ID.superadmin, () => db.query(`update public.support_access_sessions set expires_at = now() + interval '30 days', mode = 'read_write' where id = $1`, [sid]));
  assert.equal(await one<string>(db, `select mode from public.support_access_sessions where id = $1`, [sid]), 'read_only', 'ubah langsung diabaikan RLS');

  const sa2 = await akun(6, 'p35.super2@contoh.test');
  await db.query(`insert into public.access_grants (user_id, organization_id, role, status) values ($1, null, 'superadmin', 'active')`, [sa2]);
  assert.equal(await as(db, sa2, () => one<boolean>(db, `select public.rpc_end_support_session($1::uuid)`, [sid])), true);
  assert.ok(await one<string>(db, `select ended_at from public.support_access_sessions where id = $1`, [sid]));
});

test('log audit dari aplikasi: catatan sistem tidak bisa dipalsukan, pelaku & peran diisi server', async () => {
  await as(db, ID.admin, () => expectError(
    db.query(`insert into public.audit_logs (organization_id, action, resource_type) values ($1, 'access_grant.revoked', 'access_grants')`, [ID.org]), /hanya boleh ditulis oleh sistem/));
  await as(db, ID.admin, () => db.query(`insert into public.audit_logs (organization_id, actor_id, actor_role, action, resource_type)
    values ($1, $2, 'superadmin', 'UPDATE_ANNOUNCEMENT', 'informasi')`, [ID.org, ID.superadmin]));
  const r = (await db.query<any>(`select actor_id, actor_role from public.audit_logs where action = 'UPDATE_ANNOUNCEMENT' order by created_at desc limit 1`)).rows[0];
  assert.equal(r.actor_id, ID.admin);
  assert.equal(r.actor_role, 'admin');
});

test('pengaturan platform tersimpan di platform_konfigurasi dan divalidasi', async () => {
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_simpan_pengaturan_platform('{}'::jsonb)`), /Superadmin/));
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_simpan_pengaturan_platform('{"defaultSupportDurationMinutes": 999}'::jsonb)`), /5–240/));
  await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_pengaturan_platform('{"defaultSupportDurationMinutes": 60, "defaultSupportMode": "read_only", "defaultTenantPlan": "standard", "defaultTimezone": "Asia/Jakarta", "inviteOnlyMode": false}'::jsonb)`));
  const v = await one<any>(db, `select nilai from public.platform_konfigurasi where kunci = 'pengaturan_platform'`);
  assert.equal(v.defaultSupportDurationMinutes, 60);
  assert.equal(v.inviteOnlyMode, undefined, 'kunci yang tidak dikenal tidak disimpan');
});

// ---------------------------------------------------------------------------
// Celah lain
// ---------------------------------------------------------------------------
test('fn_cari_user_email hanya untuk server; email profil tidak bisa diubah sendiri; profil hanya dihapus Superadmin', async () => {
  await as(db, ID.admin, () => expectError(db.query(`select public.fn_cari_user_email('x@contoh.test')`), /permission denied/));
  await as(db, ID.musammi, () => db.query(`update public.profiles set email = 'palsu@contoh.test' where id = $1`, [ID.musammi]));
  assert.notEqual(await one<string>(db, `select email from public.profiles where id = $1`, [ID.musammi]), 'palsu@contoh.test');
  await as(db, ID.admin, () => db.query(`delete from public.profiles where id = $1`, [ID.musammi]));
  assert.equal(await one<number>(db, `select count(*)::int from public.profiles where id = $1`, [ID.musammi]), 1);
});

test('tabel chat: akun yang aksesnya dicabut tidak bisa membaca pesan lembaga', async () => {
  const ada = await one<string | null>(db, `select to_regclass('public.chat')::text`);
  if (!ada) return;
  const u = await akun(7, 'p35.tujuh@contoh.test');
  await db.query(`insert into public.profiles (id, email, full_name, role, organization_id) values ($1, 'p35.tujuh@contoh.test', 'Uji', 'pending', $2)
    on conflict (id) do update set organization_id = excluded.organization_id`, [u, ID.org]);
  await db.query(`update public.access_grants set status = 'revoked' where user_id = $1`, [u]);
  await db.query(`insert into public.chat (id, organization_id, content, sender_email) values (987654, $1, 'rahasia', 'x@contoh.test') on conflict do nothing`, [ID.org]).catch(() => undefined);
  assert.equal(await as(db, u, () => one<number>(db, `select count(*)::int from public.chat`)), 0);
});

// ---------------------------------------------------------------------------
// Server /api/invitations (klien Supabase tiruan)
// ---------------------------------------------------------------------------
const ORG_A = 'aaaaaaaa-0000-0000-0000-000000000001';
function buatDb() {
  return {
    organizations: [{ id: ORG_A, name: 'Lembaga A', status: 'active' }],
    users: [
      { id: 'u-admin-a', email: 'admin.a@contoh.test', last_sign_in_at: '2026-12-01' },
      { id: 'u-super', email: 'pemilik.platform@contoh.test', last_sign_in_at: '2026-12-01' },
    ],
    profiles: [
      { id: 'u-admin-a', email: 'admin.a@contoh.test', role: 'admin', organization_id: ORG_A },
      { id: 'u-super', email: 'pemilik.platform@contoh.test', role: 'super_admin', organization_id: null },
    ],
    user_profiles: [] as any[],
    access_grants: [
      { id: 'g1', user_id: 'u-admin-a', organization_id: ORG_A, role: 'admin', status: 'active', expires_at: null },
      { id: 'g2', user_id: 'u-super', organization_id: null, role: 'superadmin', status: 'active', expires_at: null },
    ],
    tenant_invitations: [] as any[], audit_logs: [] as any[], musammi: [] as any[], wali_kelas: [] as any[], musammi_staff: [] as any[],
  } as Record<string, any[]>;
}
function klien(db: Record<string, any[]>, pemanggil: string, catatan: string[]) {
  const q = (t: string) => {
    const f: ((r: any) => boolean)[] = []; let op: any = null; let pay: any = null;
    const b: any = {
      select: () => b, order: () => b, limit: () => b,
      eq: (k: string, v: any) => (f.push((r) => r[k] === v), b),
      is: (k: string, v: any) => (f.push((r) => (r[k] ?? null) === v), b),
      ilike: () => { throw new Error('ilike tidak boleh dipakai untuk mencari akun'); },
      update: (p: any) => ((op = 'update'), (pay = p), b),
      insert: (p: any) => ((op = 'insert'), (pay = p), b),
      upsert: (p: any, o?: any) => ((op = o?.ignoreDuplicates ? 'upsertAbaikan' : 'upsert'), (pay = p), b),
      jalankan() {
        const rows = db[t] || (db[t] = []);
        const cocok = rows.filter((r) => f.every((x) => x(r)));
        if (op === 'update') { cocok.forEach((r) => Object.assign(r, pay)); return { data: cocok, error: null }; }
        if (op === 'insert') { const r = { id: `${t}-${rows.length + 1}`, ...pay }; rows.push(r); return { data: [r], error: null }; }
        if (op === 'upsert' || op === 'upsertAbaikan') {
          const kunci = t === 'access_grants' ? (r: any) => r.user_id === pay.user_id && (r.organization_id ?? null) === (pay.organization_id ?? null) && r.role === pay.role
            : t === 'user_profiles' ? (r: any) => r.user_id === pay.user_id : (r: any) => r.id === pay.id;
          const ada = rows.find(kunci);
          if (ada) { if (op === 'upsert') Object.assign(ada, pay); return { data: [ada], error: null }; }
          const r = { id: `${t}-${rows.length + 1}`, ...pay }; rows.push(r); return { data: [r], error: null };
        }
        return { data: cocok, error: null };
      },
      maybeSingle: async () => { const r = b.jalankan(); return r.data.length > 1 ? { data: null, error: { code: 'PGRST116' } } : { data: r.data[0] || null, error: null }; },
      single: async () => ({ data: b.jalankan().data[0] || null, error: null }),
      then: (ok: any, gagal: any) => Promise.resolve(b.jalankan()).then(ok, gagal),
    };
    return b;
  };
  return {
    from: q,
    rpc: async (nama: string, args: any) => {
      if (nama === 'fn_cari_user_email') return { data: db.users.find((u) => u.email.toLowerCase() === String(args.p_email).trim().toLowerCase())?.id || null, error: null };
      return { data: {}, error: null };
    },
    auth: {
      getUser: async () => ({ data: { user: { id: pemanggil, email: db.profiles.find((p) => p.id === pemanggil)?.email } }, error: null }),
      admin: {
        updateUserById: async (id: string, p: any) => { catatan.push(`updateUserById:${id}:${p.password ? 'sandi' : 'lain'}`); return { data: {}, error: null }; },
        createUser: async (p: any) => { const id = `u-baru-${db.users.length}`; db.users.push({ id, email: p.email, last_sign_in_at: null }); catatan.push(`createUser:${p.email}`); return { data: { user: { id } }, error: null }; },
        getUserById: async (id: string) => ({ data: { user: db.users.find((u) => u.id === id) || null }, error: null }),
        deleteUser: async () => ({ data: {}, error: null }),
      },
    },
  };
}
const muatApi = async () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'tiruan';
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://tiruan';
  process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'tiruan';
  return import('../../api/invitations');
};

test('API undangan: Admin lembaga tidak bisa mengganti kata sandi atau profil akun Superadmin', async () => {
  const { processInvitationPayload } = await muatApi();
  const d = buatDb(); const c: string[] = [];
  const r = await processInvitationPayload('Bearer x', { targetOrganizationId: ORG_A, email: 'pemilik.platform@contoh.test', fullName: 'Coba', role: 'musammi' }, klien(d, 'u-admin-a', c));
  assert.equal(c.filter((x) => x.startsWith('updateUserById')).length, 0, 'kata sandi akun lama tidak disentuh');
  assert.equal(r.data?.temporaryPassword ?? null, null, 'tidak ada sandi yang dikembalikan ke pengundang');
  const p = d.profiles.find((x) => x.id === 'u-super');
  assert.deepEqual([p.role, p.email, p.organization_id], ['super_admin', 'pemilik.platform@contoh.test', null]);
  assert.equal(d.access_grants.find((g) => g.id === 'g2').status, 'active');
});

test('API undangan: email dicocokkan persis (pola % / _ tidak mengenai akun lain)', async () => {
  const { processInvitationPayload } = await muatApi();
  const d = buatDb(); const c: string[] = [];
  await processInvitationPayload('Bearer x', { targetOrganizationId: ORG_A, email: 'pemilik%@contoh.test', fullName: 'Coba', role: 'musammi' }, klien(d, 'u-admin-a', c));
  assert.equal(c.some((x) => x.includes('u-super')), false);
  assert.equal(d.profiles.find((x) => x.id === 'u-super').email, 'pemilik.platform@contoh.test');
});

test('API undangan: akun baru membuat kata sandi sendiri lewat token; akun lama ditolak', async () => {
  const { processInvitationPayload, prosesHalamanUndangan } = await muatApi();
  const d = buatDb(); const c: string[] = [];
  const r = await processInvitationPayload('Bearer x', { targetOrganizationId: ORG_A, email: 'baru@contoh.test', fullName: 'Ustadz Baru', role: 'musammi' }, klien(d, 'u-admin-a', c));
  assert.equal(r.status, 200);
  assert.equal(r.data.akunBaru, true);
  const token = r.data.invitationToken as string;
  const k = klien(d, '', c);
  const cek = await prosesHalamanUndangan({ action: 'periksa_undangan', token }, { supabaseUrl: 'x', serviceRoleKey: 'x', injectedClient: k });
  assert.equal(cek.data.akunBaru, true);
  const pendek = await prosesHalamanUndangan({ action: 'terima_sandi', token, password: '123' }, { supabaseUrl: 'x', serviceRoleKey: 'x', injectedClient: k });
  assert.equal(pendek.status, 400);
  const ok = await prosesHalamanUndangan({ action: 'terima_sandi', token, password: 'sandi-kuat-123' }, { supabaseUrl: 'x', serviceRoleKey: 'x', injectedClient: k });
  assert.equal(ok.status, 200);
  assert.ok(c.some((x) => x.startsWith('updateUserById') && x.endsWith(':sandi')));

  // akun lama (pernah masuk) tidak bisa disetel sandinya lewat token
  const r2 = await processInvitationPayload('Bearer x', { targetOrganizationId: ORG_A, email: 'pemilik.platform@contoh.test', fullName: 'Coba', role: 'musammi' }, klien(d, 'u-admin-a', c));
  const tolak = await prosesHalamanUndangan({ action: 'terima_sandi', token: r2.data.invitationToken, password: 'sandi-kuat-123' }, { supabaseUrl: 'x', serviceRoleKey: 'x', injectedClient: k });
  assert.equal(tolak.status, 409);
});

test('sesi bantuan Hanya lihat: Superadmin membaca laporan seperti Admin, tetapi tetap tidak bisa mengubah data', async () => {
  const s = await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_start_support_session($1::uuid, 'Cek laporan analitik absensi', 30, 'read_only') as h`, [ID.org]));
  const sid = s.rows[0].h.id;
  try {
    assert.equal(await as(db, ID.superadmin, () => one<boolean>(db, `select public.fn_baca_semua_lembaga($1::uuid)`, [ID.org])), true, 'boleh membaca');
    assert.equal(await as(db, ID.superadmin, () => one<boolean>(db, `select public.is_admin_of_org($1::uuid)`, [ID.org])), false, 'bukan hak mengubah');
    assert.equal(await as(db, ID.musammi, () => one<boolean>(db, `select public.fn_baca_semua_lembaga($1::uuid)`, [ID.org])), false, "musammi' tidak membaca semua");

    // Hasil laporan sama dengan Admin
    const q = [
      `select coalesce(public.rpc_kehadiran_bulanan('2026-11-01', '2026-12-31')::text, '')`,
      `select coalesce(public.rpc_kehadiran_musammi('2026-11-01', '2026-12-31')::text, '')`,
      `select coalesce(public.rpc_analitik_absensi('2026-11-01', '2026-12-31', null, null, null, null)::text, '')`,
      `select (select count(*) from public.rpc_tren_absensi('2026-11-01', '2026-12-31', 'pekan', null, null, null, null))::text`,
    ];
    for (const x of q) {
      const pakai = x.includes('$1') ? [ID.org] : [];
      const a = await as(db, ID.admin, () => one<string>(db, x, pakai));
      const b = await as(db, ID.superadmin, () => one<string>(db, x, pakai));
      assert.equal(b, a, x);
    }

    // Menulis tetap ditolak
    await expectError(as(db, ID.superadmin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ($1, 'Santri Uji Sesi', 'X', '1', 'S-UJI-SESI')`, [ID.org])), /row-level|violates|permission/i);
  } finally {
    await as(db, ID.superadmin, () => db.query(`select public.rpc_end_support_session($1::uuid)`, [sid]));
  }
  assert.equal(await as(db, ID.superadmin, () => one<boolean>(db, `select public.fn_baca_semua_lembaga($1::uuid)`, [ID.org])), false, 'setelah sesi berakhir');
});

test('sesi bantuan Hanya lihat: tombol tulis disembunyikan; banner rapi; timer habis mengakhiri sesi di database', async () => {
  const { apakahAksiTulis } = await import('../../lib/hanyaLihat');
  for (const t of ['Tambah Santri', 'Simpan', 'Hapus santri', 'Impor', 'Terbitkan (0)', 'Catat setoran', 'Tandai semua hadir', 'Hitung rekap semua halaqah', 'Kirim ke wali'])
    assert.equal(apakahAksiTulis(t), true, t);
  for (const t of ['Impor / Ekspor', 'Unduh PDF', 'Simpan PDF', 'Ekspor', 'Urutkan menurut Santri', 'Tutup', 'Batal', 'Profil capaian', 'Tandai semua dibaca', 'Ke konsol', 'Akhiri sesi'])
    assert.equal(apakahAksiTulis(t), false, t);

  const semua = baca('components/ui/SaaSPrimitives.tsx');
  const banner = semua.slice(semua.indexOf('export const TenantContextBar'), semua.indexOf('5. BREADCRUMBS'));
  assert.match(banner, /Hanya lihat/);
  assert.doesNotMatch(banner, /Read-Only|Hanya Baca \(|font-mono/);
  assert.match(banner, /btn btn-danger-soft btn-sm/);
  assert.match(banner, /if \(onEndSupportSession\) onEndSupportSession\(activeSession\);\s*else SupportSessionStore\.endSession\(\);\s*\}\s*\};/, 'timer habis memanggil pengakhiran resmi');
  assert.match(baca('components/layouts/SaaSLayouts.tsx'), /<PenjagaHanyaLihat aktif=/);
  assert.match(baca('lib/ramahkanError.ts'), /PESAN_HANYA_LIHAT/);
  assert.doesNotMatch(baca('App.tsx'), /endErr \|\| endedOk === false/, 'sesi yang sudah diakhiri tidak membuat tombol macet');
});


// ---------------------------------------------------------------------------
// Paket & langganan
// ---------------------------------------------------------------------------
async function aktifSekarang() {
  return Number(await one<string>(db, `select count(*)::text from public.santri where organization_id = $1 and coalesce(status, 'active') in ('active', 'aktif')`, [ID.org]));
}
const santriBaru = (n: number, awal: string) =>
  Array.from({ length: n }, (_, i) => `($1, 'Santri ${awal} ${i + 1}', 'X', '1', '${awal}-${i + 1}')`).join(', ');

test('kuota santri: santri ke-(batas+1) ditolak dari tambah, impor sekaligus, dan aktifkan kembali; Superadmin ikut batas', async () => {
  const planLama = await one<string>(db, `select plan_id from public.organizations where id = $1`, [ID.org]);
  const aktif = await aktifSekarang();
  await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_kuota', 'Uji Kuota', $1::int, 0, 0, '', true, 90)`, [aktif + 2]));
  await db.query(`update public.organizations set plan_id = 'uji_kuota' where id = $1`, [ID.org]);
  try {
    // impor 3 sekaligus padahal sisa 2: ditolak seluruhnya
    await expectError(as(db, ID.admin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ${santriBaru(3, 'KA')}`, [ID.org])), /KUOTA_SANTRI_PENUH/);
    assert.equal(await aktifSekarang(), aktif, 'tidak tersimpan sebagian');
    await as(db, ID.admin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ${santriBaru(2, 'KB')}`, [ID.org]));
    assert.equal(await aktifSekarang(), aktif + 2);
    const l = (await as(db, ID.admin, () => db.query<any>(`select public.rpc_langganan_saya($1::uuid) as l`, [ID.org]))).rows[0].l;
    assert.equal(l.kuota_penuh, true);
    await expectError(as(db, ID.admin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ($1, 'Santri lebih', 'X', '1', 'KC-1')`, [ID.org])), /KUOTA_SANTRI_PENUH: Kuota paket Uji Kuota penuh/);
    // menonaktifkan memberi ruang; mengaktifkan kembali saat penuh ditolak
    const sid = await one<string>(db, `select id::text from public.santri where kode = 'KB-1'`);
    await as(db, ID.admin, () => db.query(`update public.santri set status = 'inactive' where id = $1::bigint`, [sid]));
    await as(db, ID.admin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ($1, 'Santri pengganti', 'X', '1', 'KC-2')`, [ID.org]));
    await expectError(as(db, ID.admin, () => db.query(`update public.santri set status = 'active' where id = $1::bigint`, [sid])), /KUOTA_SANTRI_PENUH/);
    // mengubah data santri aktif tetap boleh saat penuh
    await as(db, ID.admin, () => db.query(`update public.santri set nama = 'Santri pengganti (ubah)' where kode = 'KC-2'`));
    // Superadmin lewat sesi bantuan "Bisa mengubah data" juga terkena batas
    const sesi = await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_start_support_session($1::uuid, 'Bantu admin tambah santri', 30, 'read_write') as h`, [ID.org]));
    try {
      await expectError(as(db, ID.superadmin, () => db.query(`insert into public.santri(organization_id, nama, marhalah, kelas, kode) values ($1, 'Santri super', 'X', '1', 'KC-3')`, [ID.org])), /KUOTA_SANTRI_PENUH/);
    } finally {
      await as(db, ID.superadmin, () => db.query(`select public.rpc_end_support_session($1::uuid)`, [sesi.rows[0].h.id]));
    }
  } finally {
    await db.query(`delete from public.santri where kode like 'KB-%' or kode like 'KC-%'`);
    await db.query(`update public.organizations set plan_id = $2 where id = $1`, [ID.org, planLama]);
  }
});

test('turun paket ditolak bila santri aktif melebihi batas; menurunkan batas paket juga ditolak; harga tetap bisa diubah', async () => {
  const aktif = await aktifSekarang();
  await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_kecil', 'Uji Kecil', $1::int, 0, 0, '', true, 91)`, [Math.max(1, aktif - 1)]));
  await expectError(as(db, ID.superadmin, () => db.query(`select public.rpc_ubah_paket_lembaga($1::uuid, 'uji_kecil', 'uji turun paket')`, [ID.org])), /TURUN_PAKET_DITOLAK: Belum bisa pindah ke Uji Kecil/);
  await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_besar', 'Uji Besar', $1::int, 0, 0, '', true, 92)`, [aktif + 10]));
  const lama = await one<string>(db, `select plan_id from public.organizations where id = $1`, [ID.org]);
  await as(db, ID.superadmin, () => db.query(`select public.rpc_ubah_paket_lembaga($1::uuid, 'uji_besar', 'uji naik paket')`, [ID.org]));
  try {
    await expectError(as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_besar', 'Uji Besar', $1::int, 0, 0, '', true, 92)`, [Math.max(1, aktif - 1)])), /lebih kecil dari pemakaian 1 lembaga/);
    await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_besar', 'Uji Besar', $1::int, 150000, 0, '', true, 92)`, [aktif + 10]));
    await expectError(as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('uji_besar', 'Uji Besar', 0, 0, 0, '', true, 92)`)), /Batas santri minimal 1/);
    await expectError(as(db, ID.admin, () => db.query(`update public.platform_plans set batas_santri = 99999 where id = 'uji_besar'`)), /permission denied/);
  } finally {
    await db.query(`update public.organizations set plan_id = $2 where id = $1`, [ID.org, lama]);
  }
});

test('membuat lembaga memakai paket aktif buatan Superadmin; paket tak dikenal ditolak', async () => {
  await as(db, ID.superadmin, () => db.query(`select public.rpc_simpan_paket('premium_uji', 'Premium Uji', 1000, 0, 0, '', true, 93)`));
  const r = (await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_create_tenant_with_admin('Lembaga Paket Premium', 'lembaga-paket-premium', 'Asia/Jakarta', 'premium_uji', 'provisioning') as r`))).rows[0].r;
  assert.equal(r.plan_id, 'premium_uji');
  await expectError(as(db, ID.superadmin, () => db.query(`select public.rpc_create_tenant_with_admin('Lembaga Paket Hilang', 'lembaga-paket-hilang', 'Asia/Jakarta', 'tidak_ada', 'provisioning')`)), /PAKET_TIDAK_BERLAKU/);
});

test('catat pembayaran tidak mengubah paket lembaga; pembayaran ganda ditolak; info masa berlaku & rekening untuk Admin saja', async () => {
  const lama = await one<string>(db, `select plan_id from public.organizations where id = $1`, [ID.org]);
  const hari = await one<string>(db, `select ((now() at time zone 'Asia/Jakarta')::date)::text`);
  const args = [ID.org, hari, 150000];
  await as(db, ID.superadmin, () => db.query(`select public.rpc_catat_pembayaran($1::uuid, $2::date, $3::bigint, $2::date, ($2::date + 29), 'trial', 'uji')`, args));
  assert.equal(await one<string>(db, `select plan_id from public.organizations where id = $1`, [ID.org]), lama, 'paket tidak ikut berubah');
  await expectError(as(db, ID.superadmin, () => db.query(`select public.rpc_catat_pembayaran($1::uuid, $2::date, $3::bigint, $2::date, ($2::date + 29), null, 'uji')`, args)), /PEMBAYARAN_GANDA/);
  await as(db, ID.superadmin, () => db.query(`select public.rpc_catat_pembayaran($1::uuid, $2::date, $3::bigint, ($2::date + 30), ($2::date + 59), null, 'uji')`, args));

  const simpan = (p: unknown) => as(db, ID.superadmin, () => db.query<any>(`select public.rpc_simpan_pengaturan_platform($1::jsonb) as h`, [JSON.stringify(p)]));
  const h = (await simpan({ defaultTenantPlan: 'standard', pembayaran: {
    rekening: [{ bank: 'BSI', no_rekening: '712-345 6789', atas_nama: 'Pengelola' }, { bank: 'BRI', no_rekening: '0012.3456', atas_nama: 'Pengelola' }, { bank: '', no_rekening: '', atas_nama: '' }],
    whatsapp: '0812-3456-7890', email: 'Bayar@Contoh.test' } })).rows[0].h;
  assert.deepEqual(h.pembayaran.rekening.map((r: any) => r.no_rekening), ['7123456789', '00123456'], 'dirapikan; baris kosong dibuang');
  assert.equal(h.pembayaran.whatsapp, '081234567890');
  await expectError(simpan({ pembayaran: { rekening: Array.from({ length: 6 }, () => ({ bank: 'B', no_rekening: '12345', atas_nama: 'A' })) } }), /paling banyak 5/);
  await expectError(simpan({ pembayaran: { rekening: [{ bank: 'B', no_rekening: '12', atas_nama: 'A' }] } }), /5–30 angka/);
  await expectError(simpan({ pembayaran: { whatsapp: '12' } }), /WhatsApp tidak valid/);

  const l = (await as(db, ID.admin, () => db.query<any>(`select public.rpc_langganan_saya($1::uuid) as l`, [ID.org]))).rows[0].l;
  assert.equal(l.periode_aktif.mulai, hari);
  assert.ok(l.periode_berikutnya, 'perpanjangan berikutnya tampil');
  assert.equal(l.info_pembayaran.rekening.length, 2);
  assert.ok(l.nama_lembaga);
  await expectError(as(db, ID.musammi, () => db.query(`select public.rpc_langganan_saya($1::uuid)`, [ID.org])), /hanya Admin lembaga/);
});

test('aplikasi: harga per bulan, kuota penuh di Data Santri, rekening banyak, paket hanya dari database', async () => {
  const { akhirPeriode, hargaPerBulan, nomorWa } = await import('../../lib/bisnis');
  assert.equal(akhirPeriode('2026-01-31', 1), '2026-02-28');
  assert.equal(akhirPeriode('2024-01-31', 1), '2024-02-29');
  assert.equal(akhirPeriode('2026-03-31', 1), '2026-04-30');
  assert.equal(akhirPeriode('2026-01-15', 1), '2026-02-14');
  assert.equal(akhirPeriode('2026-01-01', 12), '2026-12-31');
  assert.equal(hargaPerBulan({ harga_bulanan: 0, harga_tahunan: 1500000 }), 125000);
  assert.equal(hargaPerBulan({ harga_bulanan: 150000, harga_tahunan: 1500000 }), 150000);
  assert.equal(nomorWa('0812-3456 7890'), '6281234567890');
  const { ramahkanTeks } = await import('../../lib/ramahkanError');
  assert.match(ramahkanTeks('KUOTA_SANTRI_PENUH: Kuota paket Standar penuh (300 santri aktif).'), /^Kuota paket Standar penuh/);

  const kartu = baca('components/LanggananLembaga.tsx');
  assert.match(kartu, /per bulan/);
  assert.doesNotMatch(kartu, /per tahun/);
  assert.match(kartu, /rekening\.map/);
  const santri = baca('pages/DataMaster/SantriPage.tsx');
  assert.match(santri, /langganan\?\.kuota_penuh \? setKuotaBuka\(true\) : openModal\(null\)/);
  assert.match(baca('pages/DataMaster/SantriPage.logika.tsx'), /sisa kuota/);
  assert.match(baca('pages/Platform/PlatformConsolePage.bagian-4.tsx'), /Tambah rekening/);
  assert.match(baca('pages/Platform/PlatformConsolePage.tipe.tsx'), /export const SAAS_PLANS: SaaSPlanDefinition\[\] = \[\];/);
  assert.match(baca('pages/Platform/PlatformConsolePage.v2.tsx'), /m\.tenant\.plan_id === m\.nextPlan \|\| melebihi/);
  const bisnis = baca('pages/Platform/BisnisPanel.tsx');
  assert.doesNotMatch(bisnis, /rpc_catat_pembayaran', \{[^}]*p_plan:/, 'catat bayar tidak mengirim paket');
  assert.match(bisnis, /akhirPeriode\(/);
  assert.doesNotMatch(baca('pages/Platform/PlatformConsolePage.logika-2.tsx'), /\.from\('organizations'\)\s*\.insert/);
});


// ---------------------------------------------------------------------------
// Aplikasi
// ---------------------------------------------------------------------------
test('aplikasi: konsol memakai fungsi resmi, tanpa kode verifikasi, label peran terbaca', () => {
  const logika = baca('pages/Platform/PlatformConsolePage.logika.tsx');
  assert.match(logika, /rpc_ubah_status_lembaga/);
  assert.match(logika, /rpc_ubah_paket_lembaga/);
  assert.match(logika, /rpc_simpan_pengaturan_platform/);
  assert.doesNotMatch(logika, /\.from\('organizations'\)\s*\.update\(\{ status/);
  for (const f of ['pages/Users.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/Platform/PlatformConsolePage.bagian.tsx']) {
    assert.doesNotMatch(baca(f), /Kode Verifikasi Awal|label className="field-label">Password</, f);
  }
  assert.match(baca('pages/Platform/PlatformConsolePage.tipe.tsx'), /wali_kelas: 'Wali Kelas'/);
  assert.match(baca('pages/AcceptInvitePage.tsx'), /terima_sandi/);
  assert.match(baca('lib/permissions.ts'), /org_suspended/);
  assert.match(baca('App.tsx'), /Lembaga sedang ditangguhkan/);
  assert.match(baca('lib/utils.ts'), /DOMPurify\.sanitize/);
  assert.doesNotMatch(baca('api/invitations.ts'), /\.ilike\("email"/);
});

-- =====================================================================
-- 2026_12_08_01_hapus_lembaga_kosong.sql
--
-- Tujuan (Paket 7 · Konsol Platform):
--   rpc_hapus_lembaga_kosong(p_org, p_alasan): Superadmin menghapus lembaga yang BENAR-BENAR KOSONG
--   (lembaga "Belum disiapkan" sisa pendaftaran/uji coba, mis. "Ma'had Baru").
--
--   Syarat kosong (semua harus nol):
--     santri, halaqah, musammi, absensi, setoran harian, admin/musammi aktif (access_grants aktif).
--   Bila salah satu tidak nol → ditolak dengan pesan yang menyebut datanya.
--
--   Cara hapus: semua baris yang merujuk ke lembaga lewat foreign key (pengaturan bawaan, referensi,
--   undangan, dsb.) ikut dihapus; profil pengguna yang masih menunjuk lembaga ini dilepas
--   (organization_id = null), akunnya tidak dihapus. Jejak audit tetap disimpan bila kolomnya boleh
--   kosong. Satu catatan audit "tenant.deleted" ditulis (tanpa organization_id).
--
-- Prasyarat: is_super_admin() (supabase_production_security_fix.sql), audit_logs.
-- Rollback:
--   drop function if exists public.rpc_hapus_lembaga_kosong(uuid, text);
-- =====================================================================

begin;

create or replace function public.rpc_hapus_lembaga_kosong(p_org uuid, p_alasan text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nama text;
  v_isi text[] := '{}';
  v_n bigint;
  r record;
  v_putaran int;
  v_sisa int;
begin
  if auth.uid() is null or not coalesce(public.is_super_admin(), false) then
    raise exception 'Akses ditolak: hanya Superadmin.' using errcode = '42501';
  end if;
  select name into v_nama from public.organizations where id = p_org for update;
  if not found then
    raise exception 'Lembaga tidak ditemukan.';
  end if;

  -- Pemeriksaan isi lembaga (tabel opsional dilewati bila tidak ada)
  for r in
    select * from (values
      ('santri', 'santri'), ('halaqah', 'halaqah'), ('musammi', 'musammi'),
      ('attendance', 'absensi'), ('setoran_harian', 'setoran'), ('recitation_entries', 'setoran')
    ) as t(tabel, label)
  loop
    if to_regclass('public.' || r.tabel) is not null then
      execute format('select count(*) from public.%I where organization_id = $1', r.tabel) into v_n using p_org;
      if v_n > 0 then v_isi := v_isi || format('%s %s', v_n, r.label); end if;
    end if;
  end loop;
  if to_regclass('public.access_grants') is not null then
    select count(*) into v_n from public.access_grants
      where organization_id = p_org and status = 'active' and role in ('admin', 'musammi');
    if v_n > 0 then v_isi := v_isi || format('%s akun aktif', v_n); end if;
  end if;
  if array_length(v_isi, 1) > 0 then
    raise exception 'Lembaga "%" tidak kosong (%). Tangguhkan atau arsipkan saja.', v_nama, array_to_string(v_isi, ', ');
  end if;

  -- Rujukan ON DELETE CASCADE/SET NULL ditangani oleh penghapusan lembaga (pemicu pelindung mengizinkan
  -- hapus berantai). Rujukan tanpa aksi (tabel lama) dilepas/dihapus dulu di sini. Beberapa putaran: tabel yang saling
  -- merujuk (mis. tahun ajaran ← periode) terhapus berurutan; pelanggaran FK dicoba lagi di putaran berikut.
  for v_putaran in 1..5 loop
    v_sisa := 0;
    for r in
      select c.conrelid::regclass as tabel, a.attname as kolom, cl.relname as nama, not a.attnotnull as bisa_null
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_class cl on cl.oid = c.conrelid
      where c.contype = 'f' and c.confrelid = 'public.organizations'::regclass and array_length(c.conkey, 1) = 1
        and c.confdeltype in ('a', 'r')  -- cascade / set null ditangani saat lembaga dihapus
    loop
      begin
        if r.nama in ('profiles', 'audit_logs') and r.bisa_null then
          execute format('update %s set %I = null where %I = $1', r.tabel, r.kolom, r.kolom) using p_org;
        else
          execute format('delete from %s where %I = $1', r.tabel, r.kolom) using p_org;
        end if;
      exception when foreign_key_violation or restrict_violation then
        v_sisa := v_sisa + 1;
      end;
    end loop;
    exit when v_sisa = 0;
  end loop;
  if v_sisa > 0 then
    raise exception 'Lembaga "%" masih punya data terkait yang tidak bisa dihapus otomatis. Arsipkan saja.', v_nama;
  end if;

  delete from public.organizations where id = p_org;

  if to_regclass('public.audit_logs') is not null then
    begin
      insert into public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, reason, before_state)
      values (auth.uid(), 'superadmin', 'tenant.deleted', 'organizations', p_org::text,
              nullif(btrim(coalesce(p_alasan, '')), ''), jsonb_build_object('nama', v_nama));
    exception when others then
      null; -- skema audit berbeda: penghapusan tetap sah
    end;
  end if;

  return jsonb_build_object('id', p_org, 'nama', v_nama);
end;
$$;
revoke all on function public.rpc_hapus_lembaga_kosong(uuid, text) from public, anon;
grant execute on function public.rpc_hapus_lembaga_kosong(uuid, text) to authenticated;

commit;

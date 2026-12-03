-- =====================================================================
-- Tahap 2 — santri non-aktif diperlakukan seperti terhapus (soft delete)
--
-- Aplikasi sekarang menyembunyikan santri non-aktif dan halaqah non-aktif/arsip dari semua halaman
-- (kecuali halaman pengelolaan). Migrasi ini menyamakan sisi database:
--   1. Saat status santri berubah dari aktif menjadi non-aktif (keluar, lulus, dll.), keanggotaan
--      halaqah yang masih berjalan otomatis ditutup (status 'removed', berakhir hari ini).
--      Riwayat tidak dihapus. Bila santri diaktifkan lagi, admin memasukkannya ke halaqah kembali.
--   2. Santri non-aktif yang masih tercatat di halaqah dibersihkan satu kali.
--   3. rpc_jadwal_bentrok tidak lagi menghitung santri non-aktif.
--
-- Prasyarat: 2026_12_04_01
-- Rollback: drop trigger trg_santri_nonaktif_tutup_keanggotaan on public.santri;
--   drop function public.fn_santri_nonaktif_tutup_keanggotaan();
--   lalu jalankan ulang definisi rpc_jadwal_bentrok dari 2026_11_28_03.
-- =====================================================================

begin;

create or replace function public.fn_status_santri_aktif(p_status text)
returns boolean
language sql
immutable
as $$
  select p_status is null or btrim(p_status) = '' or lower(btrim(p_status)) in ('active', 'aktif');
$$;

create or replace function public.fn_santri_nonaktif_tutup_keanggotaan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.fn_status_santri_aktif(old.status) and not public.fn_status_santri_aktif(new.status) then
    update public.halaqah_student_memberships
       set status = 'removed', valid_to = coalesce(valid_to, current_date)
     where student_id = new.id and status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_santri_nonaktif_tutup_keanggotaan on public.santri;
create trigger trg_santri_nonaktif_tutup_keanggotaan
  after update of status on public.santri
  for each row execute function public.fn_santri_nonaktif_tutup_keanggotaan();

-- Pembersihan satu kali untuk santri yang sudah non-aktif tetapi keanggotaannya masih berjalan
do $$ begin perform set_config('app.legacy_migration', 'on', true); end $$;
update public.halaqah_student_memberships m
   set status = 'removed', valid_to = coalesce(m.valid_to, current_date)
  from public.santri s
 where s.id = m.student_id and m.status = 'active'
   and not public.fn_status_santri_aktif(s.status);
do $$ begin perform set_config('app.legacy_migration', '', true); end $$;

-- Jadwal bentrok: abaikan santri non-aktif
create or replace function public.rpc_jadwal_bentrok(p_org uuid default null)
returns table (jenis text, orang_id bigint, nama text, waktu text, halaqah_ids bigint[], halaqah_nama text[])
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := coalesce(p_org, public.get_my_org_id());
begin
  if auth.uid() is null or not (coalesce(public.is_admin_of_org(v_org), false) or public.is_super_admin()) then
    raise exception 'Akses ditolak: hanya Admin.' using errcode = '42501';
  end if;
  return query
  with jadwal as (
    select h.id, h.nama, unnest(coalesce(h.waktu, array[]::text[])) as w
    from public.halaqah h
    where h.organization_id = v_org and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
  ),
  pengampu as (
    select distinct h.id as halaqah_id, coalesce(a.musammi_id, h.musammi_id) as musammi_id
    from public.halaqah h
    left join public.halaqah_musammi_assignments a
      on a.halaqah_id = h.id and a.organization_id = h.organization_id and a.is_active and a.status = 'active'
     and a.assignment_type = 'primary' and (a.valid_to is null or a.valid_to >= current_date)
    where h.organization_id = v_org
  ),
  anggota as (
    select distinct m.halaqah_id, m.student_id
    from public.halaqah_student_memberships m
    join public.santri sx on sx.id = m.student_id and public.fn_status_santri_aktif(sx.status)
    where m.organization_id = v_org and m.status = 'active' and (m.valid_to is null or m.valid_to >= current_date)
  )
  select 'musammi'::text, p.musammi_id, ms.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join pengampu p on p.halaqah_id = j.id join public.musammi ms on ms.id = p.musammi_id
  where p.musammi_id is not null
  group by p.musammi_id, ms.nama, j.w having count(distinct j.id) > 1
  union all
  select 'santri'::text, a.student_id, s.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join anggota a on a.halaqah_id = j.id join public.santri s on s.id = a.student_id
  group by a.student_id, s.nama, j.w having count(distinct j.id) > 1;
end;
$$;

revoke all on function public.rpc_jadwal_bentrok(uuid) from public, anon;
grant execute on function public.rpc_jadwal_bentrok(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;

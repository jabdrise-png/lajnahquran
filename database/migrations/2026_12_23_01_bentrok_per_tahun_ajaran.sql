-- =====================================================================
-- 2026_12_23_01_bentrok_per_tahun_ajaran.sql  (Paket 20a)
--
-- rpc_jadwal_bentrok: hanya memeriksa halaqah TAHUN AJARAN AKTIF (seperti halaman Absensi), dan
-- santri & musammi' hanya bentrok bila dua halaqahnya SAMA jenis, di waktu yang sama, dalam tahun
-- ajaran yang sama. Sebelumnya halaqah tahun ajaran lalu yang belum ditutup ikut dibandingkan,
-- sehingga muncul peringatan palsu (PP Kalibagor: 348 baris, semuanya melibatkan halaqah 2025/2026).
-- Halaqah tanpa tahun ajaran tetap diperiksa. Bila lembaga belum punya tahun ajaran aktif, semua
-- tahun diperiksa (masing-masing terpisah).
-- Selain kunci tahun ajaran, isi fungsi sama dengan 2026_12_07_01.
--
-- Prasyarat: 2026_12_07_01_halaqah_utama
-- Rollback: jalankan ulang rpc_jadwal_bentrok dari 2026_12_07_01_halaqah_utama.sql.
-- =====================================================================

begin;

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
    select h.id, h.nama, unnest(coalesce(h.waktu, array[]::text[])) as w,
           lower(regexp_replace(btrim(coalesce(h.jenis, '')), '\s+', ' ', 'g')) as jenis_key,
           coalesce(h.academic_year_id, -1) as tahun_key
    from public.halaqah h
    where h.organization_id = v_org and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
      and (h.academic_year_id is null
           or not exists (select 1 from public.academic_years y where y.organization_id = v_org and y.is_active)
           or h.academic_year_id in (select y.id from public.academic_years y where y.organization_id = v_org and y.is_active))
  ),
  -- Hanya musammi' yang bertugas (utama); daftar pengganti/badal tidak dihitung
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
  -- Bentrok hanya bila dua halaqahnya SAMA jenis, di waktu yang sama, dalam tahun ajaran yang sama
  select 'musammi'::text, p.musammi_id, ms.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join pengampu p on p.halaqah_id = j.id join public.musammi ms on ms.id = p.musammi_id
  where p.musammi_id is not null
  group by p.musammi_id, ms.nama, j.w, j.jenis_key, j.tahun_key having count(distinct j.id) > 1
  union all
  select 'santri'::text, a.student_id, s.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join anggota a on a.halaqah_id = j.id join public.santri s on s.id = a.student_id
  group by a.student_id, s.nama, j.w, j.jenis_key, j.tahun_key having count(distinct j.id) > 1;
end;
$$;
revoke all on function public.rpc_jadwal_bentrok(uuid) from public, anon;
grant execute on function public.rpc_jadwal_bentrok(uuid) to authenticated, service_role;

select public.catat_migrasi('2026_12_23_01_bentrok_per_tahun_ajaran.sql');

notify pgrst, 'reload schema';

commit;

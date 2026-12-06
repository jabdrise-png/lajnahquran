-- =====================================================================
-- 2026_12_06_02_bentrok_jenis_dan_raport.sql
--
-- Tujuan:
--   1. rpc_jadwal_bentrok: santri di dua halaqah pada waktu yang sama hanya dihitung bentrok bila
--      kedua halaqah SAMA jenis (mis. Tahfidz & Tahsin di waktu yang sama bukan bentrok).
--      Bentrok musammi' tetap tanpa melihat jenis. Sama dengan HalaqahPage.logika.tsx.
--   2. rpc_publish_report_card: search_path ditambah `extensions` agar digest() (pgcrypto, di Supabase
--      terpasang di skema extensions) ditemukan. Sebelumnya "Terbitkan nilai" gagal dengan
--      "function digest(bytea, unknown) does not exist".
--
-- Prasyarat: 2026_12_04_02_t2_nonaktif_tersembunyi, 2026_11_30_02_f5_rpc_ujian_raport
-- Rollback:
--   jalankan ulang rpc_jadwal_bentrok dari 2026_12_04_02_t2_nonaktif_tersembunyi.sql;
--   alter function public.rpc_publish_report_card(bigint, text, bigint, jsonb, text) set search_path = public;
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
           lower(regexp_replace(btrim(coalesce(h.jenis, '')), '\s+', ' ', 'g')) as jenis_key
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
  -- Santri hanya bentrok bila kedua halaqahnya SAMA jenis (beda jenis = bukan bentrok)
  group by a.student_id, s.nama, j.w, j.jenis_key having count(distinct j.id) > 1;
end;
$$;

revoke all on function public.rpc_jadwal_bentrok(uuid) from public, anon;
grant execute on function public.rpc_jadwal_bentrok(uuid) to authenticated, service_role;

alter function public.rpc_publish_report_card(bigint, text, bigint, jsonb, text)
  set search_path = public, extensions;

commit;

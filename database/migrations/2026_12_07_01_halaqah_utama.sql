-- =====================================================================
-- 2026_12_07_01_halaqah_utama.sql
--
-- Tujuan: santri boleh berada di dua halaqah berbeda jenis (mis. Halaqah Utama & Halaqah Ujian).
--   1. halaqah_types.is_utama (bawaan true). Jenis yang namanya memuat "ujian" otomatis bukan utama.
--   2. fn_halaqah_santri_pada & fn_halaqah_pemilik: bila santri punya lebih dari satu halaqah,
--      halaqah UTAMA didahulukan. Dipakai raport, hak menguji, laporan wali, dan pemilik rekap periode.
--      Akibatnya rekap periode santri tidak lagi berpindah ke halaqah ujian; form periode halaqah ujian
--      tidak berisi santri yang punya halaqah utama.
--   3. rpc_jadwal_bentrok: bentrok musammi' juga hanya bila dua halaqahnya SAMA jenis (keputusan
--      2026-12-07: musammi' yang memegang halaqah utama & ujian di waktu yang sama bukan bentrok).
--      Data Master › Halaqah kini memakai fungsi ini juga, jadi aturannya satu.
--
-- Prasyarat: 2026_12_06_02_bentrok_jenis_dan_raport, 2026_12_04_01_t1_jenis_waktu_referensi
-- Rollback:
--   alter table public.halaqah_types drop column is_utama;
--   jalankan ulang fn_halaqah_santri_pada (2026_11_30_02), fn_halaqah_pemilik (2026_11_29_02),
--   rpc_jadwal_bentrok (2026_12_06_02).
-- =====================================================================

begin;

alter table public.halaqah_types add column if not exists is_utama boolean not null default true;
comment on column public.halaqah_types.is_utama is
  'Halaqah utama santri. Bila santri di dua halaqah, yang utama dipakai untuk rekap periode, raport, dan laporan wali.';
-- Sekali saat migrasi: jenis bernama "...ujian..." dianggap bukan utama (Admin bisa mengubahnya)
update public.halaqah_types set is_utama = false where name ~* 'ujian' and is_utama;

-- 1 bila halaqah utama (atau jenisnya tidak diketahui), 0 bila bukan utama
create or replace function public.fn_halaqah_utama(p_halaqah bigint)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when coalesce((select t.is_utama from public.halaqah h join public.halaqah_types t on t.id = h.halaqah_type_id
                              where h.id = p_halaqah), true) then 1 else 0 end;
$$;
revoke all on function public.fn_halaqah_utama(bigint) from public, anon;
grant execute on function public.fn_halaqah_utama(bigint) to authenticated;

create or replace function public.fn_halaqah_santri_pada(p_org uuid, p_santri bigint, p_date date)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select m.halaqah_id from public.halaqah_student_memberships m
  where m.organization_id = p_org and m.student_id = p_santri
    and m.valid_from <= p_date and (m.valid_to is null or m.valid_to >= p_date)
  order by public.fn_halaqah_utama(m.halaqah_id) desc, m.valid_from desc, (m.status = 'active') desc, m.created_at desc
  limit 1;
$$;
revoke all on function public.fn_halaqah_santri_pada(uuid, bigint, date) from public, anon;

create or replace function public.fn_halaqah_pemilik(p_org uuid, p_santri bigint, p_period uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  with p as (
    select start_date, end_date,
           least(end_date, greatest(start_date, public.fn_hari_ini_lembaga(p_org))) as ref
    from public.evaluation_periods where id = p_period and organization_id = p_org
  )
  select coalesce(
    (select m.halaqah_id from public.halaqah_student_memberships m, p
     where m.organization_id = p_org and m.student_id = p_santri
       and m.valid_from <= p.ref and (m.valid_to is null or m.valid_to >= p.ref)
     order by public.fn_halaqah_utama(m.halaqah_id) desc, m.valid_from desc, (m.status = 'active') desc, m.created_at desc
     limit 1),
    (select m.halaqah_id from public.halaqah_student_memberships m, p
     where m.organization_id = p_org and m.student_id = p_santri
       and m.valid_from <= p.end_date and (m.valid_to is null or m.valid_to >= p.start_date)
     order by public.fn_halaqah_utama(m.halaqah_id) desc, coalesce(m.valid_to, 'infinity'::date) desc, m.valid_from desc
     limit 1)
  );
$$;
revoke all on function public.fn_halaqah_pemilik(uuid, bigint, uuid) from public, anon, authenticated;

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
  -- Musammi' & santri hanya bentrok bila dua halaqahnya SAMA jenis di waktu yang sama
  select 'musammi'::text, p.musammi_id, ms.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join pengampu p on p.halaqah_id = j.id join public.musammi ms on ms.id = p.musammi_id
  where p.musammi_id is not null
  group by p.musammi_id, ms.nama, j.w, j.jenis_key having count(distinct j.id) > 1
  union all
  select 'santri'::text, a.student_id, s.nama, j.w, array_agg(j.id order by j.id), array_agg(j.nama order by j.id)
  from jadwal j join anggota a on a.halaqah_id = j.id join public.santri s on s.id = a.student_id
  group by a.student_id, s.nama, j.w, j.jenis_key having count(distinct j.id) > 1;
end;
$$;
revoke all on function public.rpc_jadwal_bentrok(uuid) from public, anon;
grant execute on function public.rpc_jadwal_bentrok(uuid) to authenticated, service_role;

commit;

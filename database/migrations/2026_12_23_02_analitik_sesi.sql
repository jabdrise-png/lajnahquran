-- =====================================================================
-- 2026_12_23_02_analitik_sesi.sql  (Paket 21)
--
-- Analitik & Laporan:
--   1. Filter "Jenis halaqah" (p_jenis) di rpc_analitik_absensi dan rpc_tren_absensi.
--      Fungsi lama (tanpa p_jenis) dihapus lalu dibuat ulang dengan p_jenis default null,
--      jadi pemanggil lama tetap berjalan.
--   2. Riwayat absensi per sesi (tab Per sesi), tiga tingkat:
--      rpc_analitik_sesi_daftar  : daftar sesi (tanggal × waktu) + jumlah per status, halaqah tercatat, musammi'
--      rpc_analitik_sesi_kelas   : satu sesi → ringkasan per kelas + musammi' + halaqah yang belum mengisi
--      rpc_analitik_sesi_santri  : satu sesi + satu kelas → daftar santri
--   Dihitung per catatan absensi (santri di dua halaqah pada waktu yang sama tercatat dua kali; pakai
--   filter jenis halaqah untuk memisahkan). Kelas mengikuti kelas santri saat ini, sama dengan tab lain.
--   Hak akses sama dengan rpc_analitik_absensi: Admin melihat semua, selain Admin hanya halaqah yang boleh ia catat.
--
-- Prasyarat: 2026_12_07_02_wali_kelas_telegram
-- Rollback: drop function public.rpc_analitik_sesi_daftar(date, date, text, text, text, text, int, int),
--   public.rpc_analitik_sesi_kelas(date, text, text, text, text), public.rpc_analitik_sesi_santri(date, text, text, text, text),
--   public.fn_analitik_halaqah(uuid, text), public.fn_kunci_jenis(text);
--   lalu jalankan ulang rpc_analitik_absensi & rpc_tren_absensi dari 2026_12_07_02_wali_kelas_telegram.sql
--   (setelah drop function public.rpc_analitik_absensi(date, date, text, text, text, text),
--    public.rpc_tren_absensi(date, date, text, text, text, text, text)).
-- =====================================================================

begin;

create or replace function public.fn_kunci_jenis(p text)
returns text language sql immutable as $$
  select nullif(lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g')), '');
$$;

-- Halaqah yang boleh dilihat di analitik (null = semua), dipersempit menurut jenis halaqah bila diisi.
create or replace function public.fn_analitik_halaqah(p_org uuid, p_jenis text)
returns bigint[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_h bigint[];
begin
  if not coalesce(public.is_admin_of_org(p_org), false) then
    select coalesce(array_agg(h.id), '{}') into v_h from public.halaqah h
    where h.organization_id = p_org and public.fn_bisa_mencatat(p_org, h.id, current_date);
  end if;
  if public.fn_kunci_jenis(p_jenis) is not null then
    select coalesce(array_agg(h.id), '{}') into v_h from public.halaqah h
    where h.organization_id = p_org and public.fn_kunci_jenis(h.jenis) = public.fn_kunci_jenis(p_jenis)
      and (v_h is null or h.id = any (v_h));
  end if;
  return v_h;
end;
$$;
revoke all on function public.fn_analitik_halaqah(uuid, text) from public, anon, authenticated;

drop function if exists public.rpc_analitik_absensi(date, date, text, text, text);
drop function if exists public.rpc_tren_absensi(date, date, text, text, text, text);

create or replace function public.rpc_analitik_absensi(p_mulai date, p_selesai date, p_marhalah text default null,
  p_kelas text default null, p_slot text default null, p_jenis text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v_lama int := p_selesai - p_mulai + 1;
  v_lm date := p_mulai - (p_selesai - p_mulai + 1);
  v_ls date := p_mulai - 1;
  v_penutup text;
  v jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_selesai < p_mulai or v_lama > 800 then raise exception 'Rentang tanggal tidak valid.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);
  select code into v_penutup from public.session_slots where organization_id = v_org order by sort_order desc, code desc limit 1;

  -- Status: periode ini & periode sebelumnya
  v := v || jsonb_build_object('status', coalesce((
    select jsonb_agg(jsonb_build_object('kode', x.kode, 'nama', coalesce(st.name, initcap(x.kode)), 'urut', coalesce(st.sort_order, 100),
      'hadir', coalesce(st.counts_as_present, false), 'n', x.n, 'n_lalu', x.n_lalu) order by coalesce(st.sort_order, 100), x.kode)
    from (
      select kode, sum(n)::int as n, sum(n_lalu)::int as n_lalu from (
        select kode, count(*) as n, 0 as n_lalu from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by kode
        union all
        select kode, 0, count(*) from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by kode
      ) u group by kode
    ) x
    left join public.attendance_statuses st on st.organization_id = v_org and lower(st.code) = x.kode), '[]'::jsonb));

  -- Tren harian (periode ini, dan periode lalu menurut urutan hari)
  v := v || jsonb_build_object('harian', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - p_mulai, 'tgl', tgl, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by tgl) t), '[]'::jsonb),
    'harian_lalu', coalesce((
    select jsonb_agg(jsonb_build_object('i', tgl - v_lm, 'total', total, 'hadir', hadir) order by tgl)
    from (select tgl, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by tgl) t), '[]'::jsonb));

  -- Peta hari × sesi
  v := v || jsonb_build_object('peta', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'slot', slot, 'total', total, 'hadir', hadir))
    from (select extract(dow from tgl)::int as dow, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by 1, 2) t), '[]'::jsonb));

  -- Per kelas (status) + periode lalu + wali kelas
  v := v || jsonb_build_object('kelas', coalesce((
    select jsonb_agg(jsonb_build_object('marhalah', k.marhalah, 'kelas', k.kelas, 'status', k.status, 'total', k.total, 'hadir', k.hadir,
      'total_lalu', coalesce(l.total, 0), 'hadir_lalu', coalesce(l.hadir, 0), 'santri', k.santri,
      'wali', (select string_agg(w.nama, ', ' order by w.nama) from public.wali_kelas w where w.organization_id = v_org
               and w.marhalah = k.marhalah and w.kelas = k.kelas
               and exists (select 1 from public.academic_years y where y.id = w.academic_year_id and coalesce(y.is_active, false)))))
    from (
      select marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir, count(distinct santri_id) as santri,
             (select jsonb_object_agg(kode, n) from (select b2.kode, count(*) as n
                from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b2
                where b2.marhalah = b.marhalah and b2.kelas = b.kelas group by b2.kode) z) as status
      from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b
      group by marhalah, kelas
    ) k
    left join (
      select marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir
      from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by marhalah, kelas
    ) l on l.marhalah = k.marhalah and l.kelas = k.kelas), '[]'::jsonb));

  -- Per sesi (status), per pekan, dan periode lalu
  v := v || jsonb_build_object('sesi', coalesce((
    select jsonb_agg(jsonb_build_object('slot', x.slot, 'nama', coalesce(ss.name, x.slot), 'urut', coalesce(ss.sort_order, 100),
      'status', x.status, 'total', x.total, 'hadir', x.hadir, 'total_lalu', coalesce(l.total, 0), 'hadir_lalu', coalesce(l.hadir, 0))
      order by coalesce(ss.sort_order, 100))
    from (
      select slot, count(*) as total, count(*) filter (where hadir) as hadir,
             (select jsonb_object_agg(kode, n) from (select b2.kode, count(*) as n
                from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b2
                where b2.slot = b.slot group by b2.kode) z) as status
      from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) b group by slot
    ) x
    left join public.session_slots ss on ss.organization_id = v_org and ss.code = x.slot
    left join (select slot, count(*) as total, count(*) filter (where hadir) as hadir
               from public.fn_absensi_basis(v_org, v_lm, v_ls, p_marhalah, p_kelas, p_slot, v_h) group by slot) l on l.slot = x.slot), '[]'::jsonb),
    'sesi_pekan', coalesce((
    select jsonb_agg(jsonb_build_object('pekan', pekan, 'slot', slot, 'total', total, 'hadir', hadir) order by pekan, slot)
    from (select date_trunc('week', tgl)::date as pekan, slot, count(*) as total, count(*) filter (where hadir) as hadir
          from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h) group by 1, 2) t), '[]'::jsonb));

  -- Kelengkapan: (halaqah, tanggal, sesi) yang dijadwalkan pada sesi yang memang berjalan hari itu
  v := v || jsonb_build_object('kelengkapan', (
    with jalan as (
      select distinct a.attendance_date as tgl, a.session_slot as slot
      from public.attendance_records a
      where a.organization_id = v_org and a.attendance_date between p_mulai and least(p_selesai, public.fn_hari_ini_lembaga(v_org))
        and (p_slot is null or a.session_slot = p_slot)
    ), harap as (
      select h.id as halaqah_id, h.nama, j.tgl, j.slot
      from jalan j
      join public.halaqah h on h.organization_id = v_org and coalesce(h.is_active, true)
        and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
        and (h.waktu is null or cardinality(h.waktu) = 0 or j.slot = any (h.waktu))
        and (v_h is null or h.id = any (v_h))
        and (p_marhalah is null or h.marhalah = p_marhalah)
    ), cek as (
      select hp.*, exists (select 1 from public.attendance_records a where a.organization_id = v_org and a.halaqah_id = hp.halaqah_id
                           and a.attendance_date = hp.tgl and a.session_slot = hp.slot) as ada
      from harap hp
    )
    select jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where ada),
      'belum', coalesce((select jsonb_agg(jsonb_build_object('halaqah', nama, 'tgl', tgl, 'slot', slot) order by tgl desc, slot)
                         from (select * from cek where not ada order by tgl desc, slot limit 50) z), '[]'::jsonb))
    from cek));

  -- Santri perlu perhatian
  v := v || jsonb_build_object('perhatian', coalesce((
    select jsonb_agg(p order by (p->>'persen')::numeric, p->>'nama')
    from (
      select jsonb_build_object('santri_id', santri_id, 'nama', nama, 'marhalah', marhalah, 'kelas', kelas,
        'halaqah', (select hh.nama from public.halaqah hh where hh.id = public.fn_halaqah_santri_pada(v_org, santri_id, p_selesai)),
        'total', total, 'hadir', hadir_n, 'persen', round(100.0 * hadir_n / total, 1),
        'beruntun', public.fn_alpa_beruntun(v_org, santri_id, p_selesai, coalesce(v_penutup, 'Isya')),
        'alpa_tgl', alpa_tgl, 'alpa_slot', alpa_slot) as p
      from (
        select santri_id, nama, marhalah, kelas, count(*) as total, count(*) filter (where hadir) as hadir_n,
               (array_agg(tgl order by tgl desc) filter (where kode = 'alpa'))[1] as alpa_tgl,
               (array_agg(slot order by tgl desc) filter (where kode = 'alpa'))[1] as alpa_slot
        from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h)
        group by santri_id, nama, marhalah, kelas
      ) t
    ) q
    where (p->>'persen')::numeric < 80 or (p->>'beruntun')::int >= 2), '[]'::jsonb));

  return v || jsonb_build_object('mulai', p_mulai, 'selesai', p_selesai, 'mulai_lalu', v_lm, 'selesai_lalu', v_ls);
end;
$$;

create or replace function public.rpc_tren_absensi(p_mulai date, p_selesai date, p_satuan text default 'pekan',
  p_marhalah text default null, p_kelas text default null, p_slot text default null, p_jenis text default null)
returns table (periode date, status text, n int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_admin boolean;
  v_halaqah bigint[];
begin
  if auth.uid() is null or v_org is null then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  if p_selesai < p_mulai or p_selesai - p_mulai > 800 then
    raise exception 'Rentang tanggal tidak valid (maksimal sekitar 2 tahun).';
  end if;
  v_halaqah := public.fn_analitik_halaqah(v_org, p_jenis);
  v_admin := v_halaqah is null;
  return query
    select (case p_satuan when 'hari' then a.attendance_date
                          when 'bulan' then date_trunc('month', a.attendance_date)::date
                          else date_trunc('week', a.attendance_date)::date end) as periode,
           lower(a.status) as status, count(*)::int as n
    from public.attendance_records a
    join public.santri s on s.id = a.santri_id
    where a.organization_id = v_org and a.attendance_date between p_mulai and p_selesai
      and (v_admin or a.halaqah_id = any (v_halaqah))
      and (p_marhalah is null or s.marhalah = p_marhalah)
      and (p_kelas is null or s.kelas = p_kelas)
      and (p_slot is null or a.session_slot = p_slot)
    group by 1, 2
    order by 1, 2;
end;
$$;
revoke all on function public.rpc_analitik_absensi(date, date, text, text, text, text) from public, anon;
grant execute on function public.rpc_analitik_absensi(date, date, text, text, text, text) to authenticated;
revoke all on function public.rpc_tren_absensi(date, date, text, text, text, text, text) from public, anon;
grant execute on function public.rpc_tren_absensi(date, date, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Tingkat 1: daftar sesi (terbaru dulu), berhalaman
-- ---------------------------------------------------------------------
create or replace function public.rpc_analitik_sesi_daftar(p_mulai date, p_selesai date, p_marhalah text default null,
  p_kelas text default null, p_slot text default null, p_jenis text default null, p_batas int default 20, p_lewati int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v_total int;
  v_baris jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_selesai < p_mulai or p_selesai - p_mulai > 800 then raise exception 'Rentang tanggal tidak valid.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);

  with basis as (
    select * from public.fn_absensi_basis(v_org, p_mulai, p_selesai, p_marhalah, p_kelas, p_slot, v_h)
  ), harap_h as (
    -- halaqah aktif tahun ajaran aktif yang dijadwalkan (sesi dicek per baris)
    select h.id, h.waktu from public.halaqah h
    where h.organization_id = v_org and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
      and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
      and (v_h is null or h.id = any (v_h))
      and (p_marhalah is null or h.marhalah = p_marhalah)
  ), catat as (
    select distinct a.halaqah_id, a.attendance_date as tgl, a.session_slot as slot
    from public.attendance_records a
    where a.organization_id = v_org and a.attendance_date between p_mulai and p_selesai and (p_slot is null or a.session_slot = p_slot)
  ), sesi as (
    select b.tgl, b.slot, coalesce(ss.sort_order, 100) as urut, coalesce(ss.name, b.slot) as nama,
           count(*)::int as total, count(*) filter (where b.hadir)::int as hadir
    from basis b
    left join public.session_slots ss on ss.organization_id = v_org and ss.code = b.slot
    group by b.tgl, b.slot, ss.sort_order, ss.name
  ), halaman as (
    select *, count(*) over () as semua from sesi
    order by tgl desc, urut, slot
    limit greatest(1, least(coalesce(p_batas, 20), 100)) offset greatest(0, coalesce(p_lewati, 0))
  )
  select max(semua)::int,
         jsonb_agg(jsonb_build_object(
           'tgl', hp.tgl, 'slot', hp.slot, 'nama', hp.nama, 'total', hp.total, 'hadir', hp.hadir,
           'status', (select jsonb_object_agg(kode, n) from (select b.kode, count(*)::int as n from basis b
                       where b.tgl = hp.tgl and b.slot = hp.slot group by b.kode) s),
           'halaqah', (
             select jsonb_build_object('diharapkan', count(*), 'tercatat', count(c.halaqah_id))
             from harap_h h
             left join catat c on c.halaqah_id = h.id and c.tgl = hp.tgl and c.slot = hp.slot
             where h.waktu is null or cardinality(h.waktu) = 0 or hp.slot = any (h.waktu)),
           'musammi', (
             select jsonb_build_object('status', coalesce(jsonb_object_agg(kode, n), '{}'::jsonb), 'badal', coalesce(sum(badal), 0))
             from (
               select lower(m.status) as kode, count(*)::int as n, count(*) filter (where m.is_badal)::int as badal
               from public.musammi_attendance_records m
               join public.halaqah h on h.id = m.halaqah_id
               where m.organization_id = v_org and m.attendance_date = hp.tgl and m.session_slot = hp.slot
                 and (v_h is null or m.halaqah_id = any (v_h)) and (p_marhalah is null or h.marhalah = p_marhalah)
               group by lower(m.status)
             ) ms)
         ) order by hp.tgl desc, hp.urut, hp.slot)
    into v_total, v_baris
  from halaman hp;

  return jsonb_build_object('total', coalesce(v_total, 0), 'baris', coalesce(v_baris, '[]'::jsonb));
end;
$$;
revoke all on function public.rpc_analitik_sesi_daftar(date, date, text, text, text, text, int, int) from public, anon;
grant execute on function public.rpc_analitik_sesi_daftar(date, date, text, text, text, text, int, int) to authenticated;

-- ---------------------------------------------------------------------
-- Tingkat 2: satu sesi → per kelas
-- ---------------------------------------------------------------------
create or replace function public.rpc_analitik_sesi_kelas(p_tgl date, p_slot text, p_marhalah text default null,
  p_kelas text default null, p_jenis text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
  v jsonb;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_tgl is null or p_slot is null then raise exception 'Sesi belum dipilih.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);

  select jsonb_build_object(
    'kelas', coalesce((
      select jsonb_agg(jsonb_build_object('marhalah', marhalah, 'kelas', kelas, 'total', total, 'hadir', hadir, 'status', status)
                       order by marhalah, kelas)
      from (
        select b.marhalah, b.kelas, count(*)::int as total, count(*) filter (where b.hadir)::int as hadir,
               (select jsonb_object_agg(kode, n) from (select b2.kode, count(*)::int as n
                  from public.fn_absensi_basis(v_org, p_tgl, p_tgl, p_marhalah, p_kelas, p_slot, v_h) b2
                  where b2.marhalah is not distinct from b.marhalah and b2.kelas is not distinct from b.kelas group by b2.kode) s) as status
        from public.fn_absensi_basis(v_org, p_tgl, p_tgl, p_marhalah, p_kelas, p_slot, v_h) b
        group by b.marhalah, b.kelas
      ) k), '[]'::jsonb),
    'musammi', (
      select jsonb_build_object('status', coalesce(jsonb_object_agg(kode, n), '{}'::jsonb), 'badal', coalesce(sum(badal), 0))
      from (
        select lower(m.status) as kode, count(*)::int as n, count(*) filter (where m.is_badal)::int as badal
        from public.musammi_attendance_records m
        join public.halaqah h on h.id = m.halaqah_id
        where m.organization_id = v_org and m.attendance_date = p_tgl and m.session_slot = p_slot
          and (v_h is null or m.halaqah_id = any (v_h)) and (p_marhalah is null or h.marhalah = p_marhalah)
        group by lower(m.status)
      ) ms),
    'halaqah', (
      select jsonb_build_object('diharapkan', count(*), 'tercatat', count(*) filter (where ada),
        'belum', coalesce(jsonb_agg(nama order by nama) filter (where not ada), '[]'::jsonb))
      from (
        select h.nama, exists (select 1 from public.attendance_records a where a.organization_id = v_org and a.halaqah_id = h.id
                                and a.attendance_date = p_tgl and a.session_slot = p_slot) as ada
        from public.halaqah h
        where h.organization_id = v_org and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
          and (h.academic_year_id is null or exists (select 1 from public.academic_years y where y.id = h.academic_year_id and coalesce(y.is_active, false)))
          and (h.waktu is null or cardinality(h.waktu) = 0 or p_slot = any (h.waktu))
          and (v_h is null or h.id = any (v_h))
          and (p_marhalah is null or h.marhalah = p_marhalah)
      ) z)
  ) into v;
  return v;
end;
$$;
revoke all on function public.rpc_analitik_sesi_kelas(date, text, text, text, text) from public, anon;
grant execute on function public.rpc_analitik_sesi_kelas(date, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Tingkat 3: satu sesi + satu kelas → daftar santri
-- ---------------------------------------------------------------------
create or replace function public.rpc_analitik_sesi_santri(p_tgl date, p_slot text, p_marhalah text, p_kelas text,
  p_jenis text default null)
returns table (santri_id bigint, nama text, kode text, hadir boolean, halaqah text, musammi text, dicatat_oleh text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_h bigint[];
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_tgl is null or p_slot is null or p_kelas is null then raise exception 'Sesi dan kelas belum dipilih.'; end if;
  v_h := public.fn_analitik_halaqah(v_org, p_jenis);
  return query
    select b.santri_id, b.nama, b.kode, b.hadir, h.nama,
           coalesce(mb.nama, mu.nama),
           (select a.marked_by_name from public.attendance_records a
             where a.organization_id = v_org and a.santri_id = b.santri_id and a.halaqah_id = b.halaqah_id
               and a.attendance_date = p_tgl and a.session_slot = p_slot limit 1)
    from public.fn_absensi_basis(v_org, p_tgl, p_tgl, p_marhalah, p_kelas, p_slot, v_h) b
    join public.halaqah h on h.id = b.halaqah_id
    left join public.musammi mu on mu.id = h.musammi_id
    left join lateral (
      select coalesce(mx.badal_musammi_id, mx.musammi_id) as mid
      from public.musammi_attendance_records mx
      where mx.organization_id = v_org and mx.halaqah_id = b.halaqah_id and mx.attendance_date = p_tgl and mx.session_slot = p_slot
      order by mx.is_badal desc limit 1
    ) mm on true
    left join public.musammi mb on mb.id = mm.mid
    order by b.hadir, b.kode, b.nama;
end;
$$;
revoke all on function public.rpc_analitik_sesi_santri(date, text, text, text, text) from public, anon;
grant execute on function public.rpc_analitik_sesi_santri(date, text, text, text, text) to authenticated;

select public.catat_migrasi('2026_12_23_02_analitik_sesi.sql');

notify pgrst, 'reload schema';

commit;

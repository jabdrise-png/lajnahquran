-- =====================================================================
-- 2026_12_30_01_paket33_laporan_lembaga.sql  (Paket 33)
--
-- rpc_kehadiran_bulanan(p_mulai, p_selesai) → jsonb
--   { santri:  [{bulan:'YYYY-MM', halaqah_id, marhalah, kelas, status, jumlah}],
--     musammi: [{bulan:'YYYY-MM', halaqah_id, total, hadir, badal}] }
--   - Untuk Laporan Lembaga: grafik kehadiran santri per status, donat setahun, dan kehadiran musammi' per bulan.
--   - Dihitung di server: yang diunduh hanya satu baris per bulan × halaqah × kelas × status (hemat kuota).
--   - Musammi': hadir = status yang counts_as_present dan bukan badal (sama dengan rpc_kehadiran_musammi).
--   - Admin: semua halaqah lembaga; selain itu hanya halaqah yang boleh dicatatnya.
--   - Rentang paling panjang 400 hari.
--
-- Aman dijalankan ulang. Rollback: drop function public.rpc_kehadiran_bulanan(date, date);
-- =====================================================================
begin;

create or replace function public.rpc_kehadiran_bulanan(p_mulai date, p_selesai date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_admin boolean;
begin
  if auth.uid() is null or v_org is null then raise exception 'Akses ditolak.' using errcode = '42501'; end if;
  if p_mulai is null or p_selesai is null or p_selesai < p_mulai or p_selesai - p_mulai > 400 then
    raise exception 'Rentang tanggal tidak valid.' using errcode = '22023';
  end if;
  v_admin := coalesce(public.is_admin_of_org(v_org), false);
  return jsonb_build_object(
    'santri', coalesce((
      select jsonb_agg(jsonb_build_object('bulan', x.bulan, 'halaqah_id', x.halaqah_id, 'marhalah', x.marhalah, 'kelas', x.kelas, 'status', x.status, 'jumlah', x.jumlah)
                       order by x.bulan, x.halaqah_id, x.status)
      from (
        select to_char(a.attendance_date, 'YYYY-MM') as bulan, a.halaqah_id, s.marhalah, s.kelas,
               lower(a.status) as status, count(*)::int as jumlah
        from public.attendance_records a
        left join public.santri s on s.id = a.santri_id
        where a.organization_id = v_org
          and a.attendance_date between p_mulai and p_selesai
          and (v_admin or (a.halaqah_id is not null and public.fn_bisa_mencatat(v_org, a.halaqah_id, current_date)))
        group by 1, 2, 3, 4, 5
      ) x), '[]'::jsonb),
    'musammi', coalesce((
      select jsonb_agg(jsonb_build_object('bulan', x.bulan, 'halaqah_id', x.halaqah_id, 'total', x.total, 'hadir', x.hadir, 'badal', x.badal)
                       order by x.bulan, x.halaqah_id)
      from (
        select to_char(m.attendance_date, 'YYYY-MM') as bulan, m.halaqah_id,
               count(*)::int as total,
               count(*) filter (where coalesce(st.counts_as_present, lower(m.status) = 'hadir') and not m.is_badal)::int as hadir,
               count(*) filter (where m.is_badal)::int as badal
        from public.musammi_attendance_records m
        left join public.attendance_statuses st on st.organization_id = m.organization_id and lower(st.code) = lower(m.status)
        where m.organization_id = v_org
          and m.attendance_date between p_mulai and p_selesai
          and m.halaqah_id is not null
          and (v_admin or public.fn_bisa_mencatat(v_org, m.halaqah_id, current_date))
        group by 1, 2
      ) x), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.rpc_kehadiran_bulanan(date, date) from public, anon;
grant execute on function public.rpc_kehadiran_bulanan(date, date) to authenticated;

select public.catat_migrasi('2026_12_30_01_paket33_laporan_lembaga.sql');

notify pgrst, 'reload schema';
commit;

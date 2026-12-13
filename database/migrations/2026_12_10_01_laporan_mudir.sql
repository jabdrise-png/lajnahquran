-- Paket 13 · Laporan Mudir: kehadiran musammi' per halaqah untuk rentang tanggal.
--
--  rpc_kehadiran_musammi(p_mulai, p_selesai) → [{halaqah_id, total, hadir, badal}]
--   - dihitung di server (hemat kuota: yang diunduh hanya satu baris per halaqah);
--   - hadir = status yang counts_as_present dan bukan badal (musammi' utama benar-benar hadir);
--   - badal = sesi yang digantikan musammi' lain;
--   - Admin: semua halaqah lembaga; selain itu hanya halaqah yang boleh dicatatnya.
--
-- Rollback: drop function public.rpc_kehadiran_musammi(date, date);

begin;

create or replace function public.rpc_kehadiran_musammi(p_mulai date, p_selesai date)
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
    raise exception 'Rentang tanggal tidak valid.';
  end if;
  v_admin := coalesce(public.is_admin_of_org(v_org), false);
  return coalesce((
    select jsonb_agg(jsonb_build_object('halaqah_id', x.halaqah_id, 'total', x.total, 'hadir', x.hadir, 'badal', x.badal) order by x.halaqah_id)
    from (
      select m.halaqah_id,
             count(*)::int as total,
             count(*) filter (where coalesce(st.counts_as_present, lower(m.status) = 'hadir') and not m.is_badal)::int as hadir,
             count(*) filter (where m.is_badal)::int as badal
      from public.musammi_attendance_records m
      left join public.attendance_statuses st on st.organization_id = m.organization_id and lower(st.code) = lower(m.status)
      where m.organization_id = v_org
        and m.attendance_date between p_mulai and p_selesai
        and m.halaqah_id is not null
        and (v_admin or public.fn_bisa_mencatat(v_org, m.halaqah_id, current_date))
      group by m.halaqah_id
    ) x), '[]'::jsonb);
end;
$$;

revoke all on function public.rpc_kehadiran_musammi(date, date) from public, anon;
grant execute on function public.rpc_kehadiran_musammi(date, date) to authenticated;

select public.catat_migrasi('2026_12_10_01_laporan_mudir.sql');

commit;

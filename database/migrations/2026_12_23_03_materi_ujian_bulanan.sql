-- =====================================================================
-- 2026_12_23_03_materi_ujian_bulanan.sql  (Paket 24)
--
-- Materi Ujian Bulanan boleh disimpan sebelum nilainya ada (seperti di v1: materi diisi dulu,
-- nilai menyusul). Sebelumnya materi tanpa nilai hanya tersimpan di layar dan hilang, dan
-- migrasi 2026_11_30_03 melewati baris v1 yang belum bernilai.
--   1. Tabel monthly_exam_materi (satu baris per ujian bulanan × santri), dibaca semua anggota
--      lembaga, ditulis hanya lewat rpc_simpan_materi_bulanan (aturan penguji sama dengan nilai).
--   2. Pemulihan dari tabel lama v1 (public.ujian_bulanan): baris berisi materi tetapi belum bernilai
--      disalin ke tabel baru. Periode yang belum ada dibuat seperti 2026_11_30_03. Aman diulang.
--      Jalan otomatis saat migrasi final; tidak berbuat apa-apa bila tabel lama tidak ada.
--
-- Prasyarat: 2026_11_30_02_f5_rpc_ujian_raport, 2026_11_30_03_f5_migrasi_ujian_lama
-- Rollback: drop function public.rpc_simpan_materi_bulanan(uuid, jsonb);
--           drop function public.fn_pulihkan_materi_bulanan_lama(); drop table public.monthly_exam_materi;
-- =====================================================================

begin;

create table if not exists public.monthly_exam_materi (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_id uuid not null references public.monthly_exam_periods(id) on delete cascade,
  santri_id bigint not null references public.santri(id) on delete cascade,
  materi_juz text not null check (btrim(materi_juz) <> ''),
  sumber text not null default 'aplikasi' check (sumber in ('aplikasi', 'migrasi')),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint monthly_exam_materi_unik unique (period_id, santri_id)
);
create index if not exists idx_monthly_exam_materi_org on public.monthly_exam_materi (organization_id, period_id);

alter table public.monthly_exam_materi enable row level security;
drop policy if exists monthly_exam_materi_select on public.monthly_exam_materi;
create policy monthly_exam_materi_select on public.monthly_exam_materi for select to authenticated
  using (public.get_role_for_org(organization_id) is not null);
revoke insert, update, delete on public.monthly_exam_materi from anon, authenticated;
grant select on public.monthly_exam_materi to authenticated;

-- Simpan materi beberapa santri sekaligus untuk satu ujian bulanan. Materi kosong = hapus.
-- p_items: [{ "santri_id": 12, "materi": "30" }, ...]. Mengembalikan jumlah baris yang disimpan/dihapus.
create or replace function public.rpc_simpan_materi_bulanan(p_period_id uuid, p_items jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.monthly_exam_periods%rowtype;
  v_item jsonb;
  v_sid bigint;
  v_materi text;
  v_n int := 0;
begin
  if auth.uid() is null then raise exception 'Unauthorized'; end if;
  select * into v_p from public.monthly_exam_periods where id = p_period_id;
  if v_p.id is null then raise exception 'Ujian bulanan tidak ditemukan.'; end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 500 then
    raise exception 'Daftar materi tidak valid.' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_sid := nullif(v_item->>'santri_id', '')::bigint;
    v_materi := nullif(btrim(coalesce(v_item->>'materi', '')), '');
    if v_sid is null or not exists (select 1 from public.santri s where s.id = v_sid and s.organization_id = v_p.organization_id) then
      raise exception 'Santri tidak ditemukan.' using errcode = '22023';
    end if;
    if length(coalesce(v_materi, '')) > 200 then raise exception 'Materi terlalu panjang (maks. 200 huruf).' using errcode = '22023'; end if;
    if not public.fn_bisa_menguji(v_p.organization_id, v_sid, v_p.academic_year_id, v_p.semester, 'monthly') then
      raise exception 'Akses ditolak: Anda bukan penguji santri ini.' using errcode = '42501';
    end if;
    if v_materi is null then
      delete from public.monthly_exam_materi where period_id = v_p.id and santri_id = v_sid;
    else
      insert into public.monthly_exam_materi (organization_id, period_id, santri_id, materi_juz, sumber, updated_by, updated_at)
      values (v_p.organization_id, v_p.id, v_sid, v_materi, 'aplikasi', auth.uid(), now())
      on conflict (period_id, santri_id) do update
        set materi_juz = excluded.materi_juz, sumber = 'aplikasi', updated_by = excluded.updated_by, updated_at = now();
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.rpc_simpan_materi_bulanan(uuid, jsonb) from public, anon;
grant execute on function public.rpc_simpan_materi_bulanan(uuid, jsonb) to authenticated, service_role;

-- Pemulihan dari v1: materi tanpa nilai di public.ujian_bulanan → monthly_exam_materi.
create or replace function public.fn_pulihkan_materi_bulanan_lama()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_period uuid;
  v_year bigint;
  v_sem text;
  v_ke int;
  v_n int := 0;
  v_lewat int := 0;
  v_baru int := 0;
begin
  if to_regclass('public.ujian_bulanan') is null then
    return jsonb_build_object('materi', 0, 'dilewati', 0, 'periode_baru', 0, 'catatan', 'tabel lama tidak ada');
  end if;
  for r in execute $q$
    select ub.santri_id::bigint as santri_id, ub.periode, btrim(ub.materi_juz) as materi, ub.academic_year_id, ub.semester,
           s.organization_id as org
    from public.ujian_bulanan ub
    join public.santri s on s.id = ub.santri_id and s.organization_id = ub.organization_id
    where ub.nilai is null and nullif(btrim(coalesce(ub.materi_juz, '')), '') is not null
    order by ub.id
  $q$ loop
    v_period := null;
    select p.id into v_period from public.monthly_exam_periods p where p.organization_id = r.org and p.legacy_key = r.periode;
    if v_period is null then
      v_year := r.academic_year_id;
      if v_year is null or not exists (select 1 from public.academic_years y where y.id = v_year) then
        select y.id into v_year from public.academic_years y where y.organization_id = r.org
        order by coalesce(y.is_active, false) desc, y.id desc limit 1;
      end if;
      if v_year is null then v_lewat := v_lewat + 1; continue; end if;
      v_sem := public.f5_semester(r.semester);
      select coalesce(max(ke), 0) + 1 into v_ke from public.monthly_exam_periods
      where organization_id = r.org and academic_year_id = v_year and semester = v_sem;
      if v_ke > 24 then v_lewat := v_lewat + 1; continue; end if;
      insert into public.monthly_exam_periods (organization_id, academic_year_id, semester, ke, label, legacy_key)
      values (r.org, v_year, v_sem, v_ke, coalesce(nullif(btrim(r.periode), ''), 'Ujian Bulanan ke-' || v_ke), r.periode)
      returning id into v_period;
      v_baru := v_baru + 1;
    end if;
    -- Sudah bernilai di periode itu (materi ada di nilai) atau materi sudah tersimpan: lewati
    if exists (select 1 from public.exam_attempts a where a.period_id = v_period and a.santri_id = r.santri_id and a.status <> 'voided')
       or exists (select 1 from public.monthly_exam_materi m where m.period_id = v_period and m.santri_id = r.santri_id) then
      v_lewat := v_lewat + 1; continue;
    end if;
    insert into public.monthly_exam_materi (organization_id, period_id, santri_id, materi_juz, sumber)
    values (r.org, v_period, r.santri_id, left(r.materi, 200), 'migrasi');
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('materi', v_n, 'dilewati', v_lewat, 'periode_baru', v_baru);
end;
$$;
revoke all on function public.fn_pulihkan_materi_bulanan_lama() from public, anon, authenticated;

do $$
declare v jsonb;
begin
  v := public.fn_pulihkan_materi_bulanan_lama();
  raise notice 'Pemulihan materi ujian bulanan v1: %', v;
end $$;

select public.catat_migrasi('2026_12_23_03_materi_ujian_bulanan.sql');

notify pgrst, 'reload schema';

commit;

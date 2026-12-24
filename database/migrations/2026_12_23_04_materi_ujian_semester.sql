-- =====================================================================
-- 2026_12_23_04_materi_ujian_semester.sql  (Paket 25)
--
-- Materi Ujian Semester boleh disimpan sebelum nilainya ada (sama dengan Paket 24 untuk
-- Ujian Bulanan). Sebelumnya materi hanya tersimpan bersama nilai, dan migrasi 2026_11_30_03
-- melewati baris v1 yang belum bernilai.
--   1. Tabel semester_exam_materi (satu baris per tahun ajaran × semester × santri), dibaca semua
--      anggota lembaga, ditulis hanya lewat rpc_simpan_materi_semester (aturan penguji = nilai).
--   2. Pemulihan dari tabel lama v1 (public.ujian_semester): baris berisi materi tetapi belum
--      bernilai disalin ke tabel baru. Aman diulang; jalan otomatis saat migrasi final;
--      tidak berbuat apa-apa bila tabel lama tidak ada.
--
-- Prasyarat: 2026_11_30_02_f5_rpc_ujian_raport, 2026_11_30_03_f5_migrasi_ujian_lama
-- Rollback: drop function public.rpc_simpan_materi_semester(bigint, text, jsonb);
--           drop function public.fn_pulihkan_materi_semester_lama(); drop table public.semester_exam_materi;
-- =====================================================================

begin;

create table if not exists public.semester_exam_materi (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  academic_year_id bigint not null references public.academic_years(id) on delete cascade,
  semester text not null check (semester in ('Ganjil', 'Genap')),
  santri_id bigint not null references public.santri(id) on delete cascade,
  materi_juz text not null check (btrim(materi_juz) <> ''),
  sumber text not null default 'aplikasi' check (sumber in ('aplikasi', 'migrasi')),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint semester_exam_materi_unik unique (organization_id, academic_year_id, semester, santri_id)
);

alter table public.semester_exam_materi enable row level security;
drop policy if exists semester_exam_materi_select on public.semester_exam_materi;
create policy semester_exam_materi_select on public.semester_exam_materi for select to authenticated
  using (public.get_role_for_org(organization_id) is not null);
revoke insert, update, delete on public.semester_exam_materi from anon, authenticated;
grant select on public.semester_exam_materi to authenticated;

-- Simpan materi beberapa santri untuk satu semester. Materi kosong = hapus.
-- p_items: [{ "santri_id": 12, "materi": "1-5" }, ...]. Mengembalikan jumlah baris yang disimpan/dihapus.
create or replace function public.rpc_simpan_materi_semester(p_academic_year_id bigint, p_semester text, p_items jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_sem text;
  v_item jsonb;
  v_sid bigint;
  v_materi text;
  v_n int := 0;
begin
  if auth.uid() is null then raise exception 'Unauthorized'; end if;
  select y.organization_id into v_org from public.academic_years y where y.id = p_academic_year_id;
  if v_org is null then raise exception 'Tahun ajaran tidak ditemukan.'; end if;
  if lower(btrim(coalesce(p_semester, ''))) not in ('ganjil', 'genap') then raise exception 'Semester tidak valid.' using errcode = '22023'; end if;
  v_sem := public.f5_semester(p_semester);
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 500 then
    raise exception 'Daftar materi tidak valid.' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_sid := nullif(v_item->>'santri_id', '')::bigint;
    v_materi := nullif(btrim(coalesce(v_item->>'materi', '')), '');
    if v_sid is null or not exists (select 1 from public.santri s where s.id = v_sid and s.organization_id = v_org) then
      raise exception 'Santri tidak ditemukan.' using errcode = '22023';
    end if;
    if length(coalesce(v_materi, '')) > 200 then raise exception 'Materi terlalu panjang (maks. 200 huruf).' using errcode = '22023'; end if;
    if not public.fn_bisa_menguji(v_org, v_sid, p_academic_year_id, v_sem, 'semester') then
      raise exception 'Akses ditolak: Anda bukan penguji santri ini.' using errcode = '42501';
    end if;
    if v_materi is null then
      delete from public.semester_exam_materi
      where organization_id = v_org and academic_year_id = p_academic_year_id and semester = v_sem and santri_id = v_sid;
    else
      insert into public.semester_exam_materi (organization_id, academic_year_id, semester, santri_id, materi_juz, sumber, updated_by, updated_at)
      values (v_org, p_academic_year_id, v_sem, v_sid, v_materi, 'aplikasi', auth.uid(), now())
      on conflict (organization_id, academic_year_id, semester, santri_id) do update
        set materi_juz = excluded.materi_juz, sumber = 'aplikasi', updated_by = excluded.updated_by, updated_at = now();
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.rpc_simpan_materi_semester(bigint, text, jsonb) from public, anon;
grant execute on function public.rpc_simpan_materi_semester(bigint, text, jsonb) to authenticated, service_role;

-- Pemulihan dari v1: materi tanpa nilai di public.ujian_semester → semester_exam_materi.
create or replace function public.fn_pulihkan_materi_semester_lama()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_n int := 0;
  v_lewat int := 0;
begin
  if to_regclass('public.ujian_semester') is null then
    return jsonb_build_object('materi', 0, 'dilewati', 0, 'catatan', 'tabel lama tidak ada');
  end if;
  for r in execute $q$
    select us.organization_id as org, us.academic_year_id::bigint as year_id, public.f5_semester(us.semester) as sem,
           us.santri_id::bigint as santri_id, btrim(us.materi_juz) as materi
    from public.ujian_semester us
    join public.santri s on s.id = us.santri_id and s.organization_id = us.organization_id
    join public.academic_years y on y.id = us.academic_year_id
    where us.nilai_akhir is null and nullif(btrim(coalesce(us.materi_juz, '')), '') is not null
    order by us.id
  $q$ loop
    if r.sem not in ('Ganjil', 'Genap')
       or exists (select 1 from public.exam_attempts a where a.organization_id = r.org and a.academic_year_id = r.year_id
                  and a.semester_name = r.sem and a.exam_type = 'semester' and a.santri_id = r.santri_id and a.status <> 'voided')
       or exists (select 1 from public.semester_exam_materi m where m.organization_id = r.org and m.academic_year_id = r.year_id
                  and m.semester = r.sem and m.santri_id = r.santri_id) then
      v_lewat := v_lewat + 1; continue;
    end if;
    insert into public.semester_exam_materi (organization_id, academic_year_id, semester, santri_id, materi_juz, sumber)
    values (r.org, r.year_id, r.sem, r.santri_id, left(r.materi, 200), 'migrasi');
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('materi', v_n, 'dilewati', v_lewat);
end;
$$;
revoke all on function public.fn_pulihkan_materi_semester_lama() from public, anon, authenticated;

do $$
declare v jsonb;
begin
  v := public.fn_pulihkan_materi_semester_lama();
  raise notice 'Pemulihan materi ujian semester v1: %', v;
end $$;

select public.catat_migrasi('2026_12_23_04_materi_ujian_semester.sql');

notify pgrst, 'reload schema';

commit;

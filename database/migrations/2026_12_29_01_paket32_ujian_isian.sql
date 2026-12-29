-- =====================================================================
-- 2026_12_29_01_paket32_ujian_isian.sql  (Paket 32)
--
--  A. Penguji ujian lewat jenis halaqah: halaqah_types.ujian_bulanan / ujian_semester.
--     Musammi' halaqah yang jenisnya dicentang menguji seluruh anggota halaqah itu untuk jenis ujian
--     tersebut. Musammi' halaqah utama tidak lagi menguji; penugasan manual (exam_assignments) tidak
--     dipakai lagi (datanya dibiarkan). Nilai yang sudah tersimpan tidak berubah.
--  B. Pemantauan Periode: hanya halaqah tahun ajaran periode itu dan hanya halaqah utama.
--  C. Isian bebas yang sudah punya jawaban tidak bisa dihapus permanen (arsipkan saja).
--
-- Aman dijalankan ulang. Rollback A: jalankan ulang definisi fn_bisa_menguji di 2026_11_30_02.
-- =====================================================================
begin;

-- A ---------------------------------------------------------------------
alter table public.halaqah_types add column if not exists ujian_bulanan boolean not null default false;
alter table public.halaqah_types add column if not exists ujian_semester boolean not null default false;
comment on column public.halaqah_types.ujian_bulanan is 'Paket 32: musammi'' halaqah jenis ini menguji ujian bulanan seluruh anggotanya.';
comment on column public.halaqah_types.ujian_semester is 'Paket 32: musammi'' halaqah jenis ini menguji ujian semester seluruh anggotanya.';

create or replace function public.fn_bisa_menguji(p_org uuid, p_santri bigint, p_year bigint, p_sem text, p_type text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tgl date := public.fn_hari_ini_lembaga(p_org);
  v_bulanan boolean := p_type in ('monthly', 'bulanan');
begin
  if coalesce(public.is_admin_of_org(p_org), false) then return true; end if;
  -- Paket 32: hanya musammi' halaqah ujian (jenis halaqah dicentang untuk jenis ujian ini)
  return exists (
    select 1
    from public.halaqah_student_memberships m
    join public.halaqah h on h.id = m.halaqah_id and h.organization_id = m.organization_id
    join public.halaqah_types t on t.id = h.halaqah_type_id
    where m.organization_id = p_org and m.student_id = p_santri
      and m.valid_from <= v_tgl and (m.valid_to is null or m.valid_to >= v_tgl)
      and coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
      and (p_year is null or h.academic_year_id is null or h.academic_year_id = p_year)
      and case when v_bulanan then t.ujian_bulanan else t.ujian_semester end
      and public.fn_bisa_mencatat(p_org, h.id, v_tgl)
  );
end;
$$;
revoke all on function public.fn_bisa_menguji(uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.fn_bisa_menguji(uuid, bigint, bigint, text, text) to authenticated, service_role;

-- B ---------------------------------------------------------------------
create or replace function public.rpc_status_periode(p_period uuid)
returns table (
  halaqah_id bigint, halaqah_nama text, marhalah text, musammi_nama text,
  recording_mode text, status text, form_id uuid,
  jumlah_santri integer, terisi integer, submitted_at timestamptz, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_per public.evaluation_periods%rowtype;
  v_admin boolean;
begin
  if auth.uid() is null then raise exception 'Unauthorized'; end if;
  select * into v_per from public.evaluation_periods where id = p_period;
  if v_per.id is null then raise exception 'Periode tidak ditemukan.'; end if;
  if public.get_role_for_org(v_per.organization_id) is null then
    raise exception 'Akses ditolak.' using errcode = '42501';
  end if;
  v_admin := coalesce(public.is_admin_of_org(v_per.organization_id), false);
  return query
  with hs as (
    select h.* from public.halaqah h
    left join public.halaqah_types t on t.id = h.halaqah_type_id
    where h.organization_id = v_per.organization_id
      and ((coalesce(h.is_active, true) and not coalesce(h.is_archived, false)
            -- Paket 32: hanya halaqah tahun ajaran periode ini, dan hanya halaqah utama (bukan halaqah ujian)
            and (v_per.academic_year_id is null or h.academic_year_id = v_per.academic_year_id)
            and coalesce(t.is_utama, true))
           or exists (select 1 from public.period_forms f where f.period_id = v_per.id and f.halaqah_id = h.id))
  )
  select hs.id, hs.nama,
         coalesce(mm.nama, hs.marhalah),
         ms.nama,
         coalesce(f.recording_mode, hs.recording_mode),
         coalesce(f.status, 'belum_diisi'),
         f.id,
         case when f.id is not null then (select count(*)::int from public.period_recaps pr where pr.form_id = f.id)
              else (select count(distinct m.student_id)::int from public.halaqah_student_memberships m
                    where m.organization_id = v_per.organization_id and m.halaqah_id = hs.id
                      and m.valid_from <= least(v_per.end_date, greatest(v_per.start_date, public.fn_hari_ini_lembaga(v_per.organization_id)))
                      and (m.valid_to is null or m.valid_to >= least(v_per.end_date, greatest(v_per.start_date, public.fn_hari_ini_lembaga(v_per.organization_id))))) end,
         case when f.id is null then 0
              else (select count(*)::int from public.period_recaps pr where pr.form_id = f.id
                    and (pr.sumber = 'harian' or (pr.ziyadah_pages is not null and pr.murojaah_pages is not null and pr.kelancaran is not null
                         and (pr.posisi_maju_surah is not null or pr.posisi_mundur_surah is not null or pr.total_pages is not null)))) end,
         f.submitted_at, f.updated_at
  from hs
  left join public.period_forms f on f.period_id = v_per.id and f.halaqah_id = hs.id
  left join public.master_marhalah mm on mm.id = hs.marhalah_id
  left join public.musammi ms on ms.id = hs.musammi_id and ms.organization_id = hs.organization_id
  where v_admin or public.fn_pegang_halaqah_periode(v_per.organization_id, hs.id, v_per.id)
  order by coalesce(hs.no_urut, 999), hs.nama;
end;
$$;
revoke all on function public.rpc_status_periode(uuid) from public, anon;
grant execute on function public.rpc_status_periode(uuid) to authenticated, service_role;

-- C ---------------------------------------------------------------------
create or replace function public.fn_validate_period_form_field()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    -- pg_trigger_depth() > 1: terhapus berantai karena lembaganya dihapus
    if old.system_key is not null and pg_trigger_depth() <= 1 then
      raise exception 'Isian sistem "%" tidak bisa dihapus. Ganti namanya saja.', old.label using errcode = '22023';
    end if;
    -- Paket 32: isian yang sudah dijawab tidak boleh hilang; arsipkan (nonaktifkan) saja
    if old.system_key is null and pg_trigger_depth() <= 1 and (
         exists (select 1 from public.period_recaps r where r.organization_id = old.organization_id and r.free_answers ? old.id::text)
      or exists (select 1 from public.period_forms f where f.organization_id = old.organization_id and f.activity_answers ? old.id::text)) then
      raise exception 'Isian "%" sudah punya jawaban, jadi tidak bisa dihapus. Arsipkan saja agar jawabannya tetap tersimpan.', old.label
        using errcode = '22023';
    end if;
    return old;
  end if;
  new.label := btrim(coalesce(new.label, ''));
  if new.label = '' then
    raise exception 'Nama isian wajib diisi.' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and old.system_key is not null then
    if new.system_key is distinct from old.system_key or new.field_type <> old.field_type or new.scope <> old.scope then
      raise exception 'Jenis isian sistem tidak bisa diubah. Ganti namanya saja.' using errcode = '22023';
    end if;
    new.is_active := true;
  end if;
  if tg_op = 'UPDATE' and old.system_key is null and new.system_key is not null then
    raise exception 'Isian bebas tidak bisa dijadikan isian sistem.' using errcode = '22023';
  end if;
  if jsonb_typeof(new.options) <> 'array' then
    raise exception 'Pilihan isian harus berupa daftar.' using errcode = '22023';
  end if;
  if new.field_type = 'choice' and jsonb_array_length(new.options) = 0 then
    raise exception 'Isian pilihan "%" wajib punya minimal satu pilihan.', new.label using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Isian bebas yang punya jawaban (dipakai halaman Target & Periode untuk menentukan Hapus vs Arsipkan).
create or replace function public.rpc_isian_terjawab(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select f.id from public.period_form_fields f
  where f.organization_id = p_org and public.get_role_for_org(p_org) is not null and f.system_key is null
    and (exists (select 1 from public.period_recaps r where r.organization_id = f.organization_id and r.free_answers ? f.id::text)
      or exists (select 1 from public.period_forms p where p.organization_id = f.organization_id and p.activity_answers ? f.id::text));
$$;
revoke all on function public.rpc_isian_terjawab(uuid) from public, anon;
grant execute on function public.rpc_isian_terjawab(uuid) to authenticated, service_role;

select public.catat_migrasi('2026_12_29_01_paket32_ujian_isian.sql');

notify pgrst, 'reload schema';
commit;

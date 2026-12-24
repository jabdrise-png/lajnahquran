-- =====================================================================
-- 2026_12_24_01_nis_opsional_dan_merek.sql  (Paket 26)
--
--   1. NIS santri opsional. Santri baru wajib ber-NIS hanya bila lembaga menyalakan
--      app_settings WAJIB_NIS = 'true' (Pengaturan › Nomor Induk Santri). Aturan lain tetap:
--      NIS unik per lembaga (indeks uq_santri_org_nis) dan NIS yang sudah terisi tidak boleh dikosongkan.
--   2. organizations.tampilkan_merek (bawaan true): baris kecil "Lajnah Quran" di sidebar dan kaki
--      cetakan. Hanya pengelola platform yang boleh mengubahnya (untuk paket white-label).
--   3. Penjaga kolom lembaga: Admin lembaga tetap boleh mengubah nama/logo/kontak lembaganya, tetapi
--      paket (plan_id), status, masa langganan (langganan_sampai) dan tampilkan_merek hanya boleh
--      diubah pengelola platform atau fungsi server (SECURITY DEFINER / service role).
--      Sebelumnya kebijakan RLS UPDATE mengizinkan Admin lembaga mengubah semua kolom.
--
-- Prasyarat: 2026_11_27_04_f2_santri_dan_nama_marhalah
-- Rollback:
--   (1) jalankan ulang fungsi fn_require_santri_nis dari 2026_11_27_04
--   (2) alter table public.organizations drop column tampilkan_merek;
--   (3) drop trigger if exists trg_jaga_kolom_lembaga on public.organizations; drop function public.fn_jaga_kolom_lembaga();
-- =====================================================================

begin;

-- 1. NIS opsional (kecuali lembaga mewajibkan)
create or replace function public.fn_require_santri_nis()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.kode := nullif(btrim(new.kode), '');
  if tg_op = 'INSERT' and new.kode is null and exists (
    select 1 from public.app_settings a
    where a.organization_id = new.organization_id and a.key = 'WAJIB_NIS' and lower(btrim(coalesce(a.value, ''))) = 'true'
  ) then
    raise exception 'NIS santri wajib diisi (lembaga mewajibkan NIS).' using errcode = '23502';
  end if;
  if tg_op = 'UPDATE' and new.kode is null and old.kode is not null then
    raise exception 'NIS santri tidak boleh dikosongkan.' using errcode = '23502';
  end if;
  if new.tanggal_lahir is not null and (new.tanggal_lahir > current_date or new.tanggal_lahir < date '1940-01-01') then
    raise exception 'Tanggal lahir santri tidak masuk akal: %', new.tanggal_lahir using errcode = '22023';
  end if;
  return new;
end;
$$;
comment on column public.santri.kode is 'NIS (Nomor Induk Santri). Opsional kecuali app_settings WAJIB_NIS = true; unik per lembaga bila diisi; tidak boleh dikosongkan setelah terisi.';

-- 2. Tampilan merek Lajnah Quran per lembaga
alter table public.organizations add column if not exists tampilkan_merek boolean not null default true;
comment on column public.organizations.tampilkan_merek is 'Tampilkan baris kecil "Lajnah Quran" di sidebar & kaki cetakan. Hanya pengelola platform yang boleh mengubah.';

-- 3. Penjaga kolom lembaga
-- SECURITY INVOKER (sengaja): current_user = peran pemanggil. Lewat PostgREST = 'authenticated';
-- di dalam fungsi SECURITY DEFINER (mis. rpc_catat_pembayaran) = pemilik fungsi → tidak dibatasi.
create or replace function public.fn_jaga_kolom_lembaga()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if coalesce(public.is_super_admin(), false) then return new; end if;
  if new.plan_id is distinct from old.plan_id
     or new.status is distinct from old.status
     or new.langganan_sampai is distinct from old.langganan_sampai
     or new.tampilkan_merek is distinct from old.tampilkan_merek then
    raise exception 'Hanya pengelola platform yang boleh mengubah paket, status, masa langganan, atau tampilan merek lembaga.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_jaga_kolom_lembaga on public.organizations;
create trigger trg_jaga_kolom_lembaga before update on public.organizations
  for each row execute function public.fn_jaga_kolom_lembaga();

select public.catat_migrasi('2026_12_24_01_nis_opsional_dan_merek.sql');

notify pgrst, 'reload schema';

commit;

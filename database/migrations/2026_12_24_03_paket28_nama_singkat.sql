-- =====================================================================
-- 2026_12_24_03_paket28_nama_singkat.sql  (Paket 28 · perapian UI hasil audit)
--
--  U10 organizations.nama_singkat: nama singkat lembaga untuk judul tab browser
--      (diisi admin di Pengaturan › Data Lembaga; kosong = nama lembaga dipendekkan otomatis).
--      Admin lembaga boleh mengubahnya (policy update lembaga yang sudah ada; trigger
--      fn_jaga_kolom_lembaga tidak menjaga kolom ini).
--
-- Aman dijalankan ulang. Rollback: alter table public.organizations drop column nama_singkat;
-- =====================================================================
begin;

alter table public.organizations add column if not exists nama_singkat text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'organizations_nama_singkat_panjang') then
    alter table public.organizations
      add constraint organizations_nama_singkat_panjang check (nama_singkat is null or char_length(nama_singkat) <= 40);
  end if;
end $$;

comment on column public.organizations.nama_singkat is 'Paket 28: nama singkat untuk judul tab (≤ 40 karakter).';

select public.catat_migrasi('2026_12_24_03_paket28_nama_singkat.sql');

notify pgrst, 'reload schema';
commit;

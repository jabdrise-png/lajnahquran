-- =====================================================================
-- 2027_01_01_01_paket39_landing_publik.sql  (Paket 39)
--
-- Perbaikan: pengunjung yang belum login tidak bisa membaca isi landing page dari Editor Website.
--   Kebijakan baca cms_landing_page (Paket 27) memanggil public.is_super_admin(), padahal peran anon
--   tidak punya hak EXECUTE atas fungsi itu. Akibatnya seluruh query anon ditolak ("permission denied
--   for function is_super_admin") dan landing page jatuh ke isi bawaan.
--   Sekarang: siapa pun boleh membaca baris berstatus 'published'. Draf tetap hanya untuk Superadmin
--   lewat kebijakan "Super Admin Modify CMS Landing Page" (FOR ALL, authenticated, is_super_admin()).
--
-- Aman dijalankan ulang. Rollback:
--   drop policy if exists cms_landing_page_baca_terbit on public.cms_landing_page;
--   create policy cms_landing_page_baca_terbit on public.cms_landing_page for select
--     using (status = 'published' or coalesce(public.is_super_admin(), false));
-- =====================================================================
begin;

drop policy if exists cms_landing_page_baca_terbit on public.cms_landing_page;
create policy cms_landing_page_baca_terbit on public.cms_landing_page for select
  using (status = 'published');

select public.catat_migrasi('2027_01_01_01_paket39_landing_publik.sql');

notify pgrst, 'reload schema';
commit;

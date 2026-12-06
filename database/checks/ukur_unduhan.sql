-- =====================================================================
-- Perkiraan unduhan aplikasi saat DIBUKA: sebelum vs sesudah hemat egress (baca-saja).
-- Meniru kueri hooks/useSupabaseData.muat.tsx & .absensi.tsx, lalu mengukur panjang JSON
-- (= ukuran respons API sebelum dikompres gzip, jadi anggap batas atas).
--
-- Isi tiga nilai di CTE p:
--   org    : uuid lembaga
--   tahun  : id tahun ajaran aktif
--   uid    : auth user id seorang musammi' (untuk kolom "musammi' sesudah"); boleh dibiarkan bila tidak perlu
--
-- Kolom hasil:
--   sebelum_kb          : yang diunduh setiap pembukaan sebelum perubahan (Admin; musammi' hampir sama)
--   admin_sesudah_kb    : Admin saat aplikasi dibuka sekarang (data berat 0, dimuat di halaman pemakainya)
--   musammi_sesudah_kb  : musammi' saat aplikasi dibuka sekarang
--   halaman_berat_kb    : yang diunduh Admin saat membuka halaman Evaluasi/Ujian & Rapor/Laporan
-- =====================================================================
with p as (
  select 'GANTI-UUID-LEMBAGA'::uuid as org,
         0::bigint                  as tahun,
         '00000000-0000-0000-0000-000000000000'::uuid as uid,
         current_date - 14          as mulai
),
halaqah_musammi as (   -- halaqah musammi' (sama dengan halaqahSaya: utama, atau penugasan aktif via user/baris musammi')
  select h.id from public.halaqah h, p
  where h.organization_id = p.org and h.academic_year_id = p.tahun
    and (h.musammi_id in (select m.id from public.musammi m where m.user_id = p.uid)
      or exists (select 1 from public.halaqah_musammi_assignments a
                 where a.halaqah_id = h.id and a.is_active and a.valid_to is null
                   and (a.musammi_user_id = p.uid
                        or a.musammi_id in (select m.id from public.musammi m where m.user_id = p.uid))))
),
santri_musammi as (
  select distinct m.student_id from public.halaqah_student_memberships m, p
  where m.organization_id = p.org and m.halaqah_id in (select id from halaqah_musammi)
    and m.status = 'active' and m.valid_to is null
),
b as (   -- byte per tabel
  -- Referensi & induk yang tidak berubah
  select 'Referensi+induk lain' bagian,
         (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.app_settings t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_form_fields t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.class_targets t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.evaluation_periods t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.halaqah_types t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.recitation_kinds t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.attendance_statuses t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.session_slots t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.fluency_rules t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.santri t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.halaqah t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.musammi t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.wali_kelas t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.musyrifs t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.semesters t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.master_marhalah t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.master_kelas_relasi t, p where t.organization_id = p.org)
       + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.master_kelas t, p where t.organization_id = p.org)
         as sebelum, null::bigint as admin_sesudah, null::bigint as musammi_sesudah, 0::bigint as halaman_berat
  union all
  select 'halaqah_student_memberships',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.halaqah_student_memberships t, p where t.organization_id = p.org),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.halaqah_id, t.student_id, t.status, t.valid_from, t.valid_to
       from public.halaqah_student_memberships t, p where t.organization_id = p.org and (t.academic_year_id = p.tahun or t.academic_year_id is null)) x),
    null, 0
  union all
  select 'halaqah_musammi_assignments',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.halaqah_musammi_assignments t, p where t.organization_id = p.org),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.halaqah_id, t.musammi_id, t.musammi_user_id, t.assignment_type,
       t.valid_from, t.valid_to, t.is_active, t.status, t.notes
       from public.halaqah_musammi_assignments t, p where t.organization_id = p.org and (t.academic_year_id = p.tahun or t.academic_year_id is null)) x),
    null, 0
  union all
  select 'student_enrollments',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.student_enrollments t, p where t.organization_id = p.org and t.academic_year_id = p.tahun),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.student_id, t.marhalah_id, t.kelas_id, t.status, t.enrolled_at
       from public.student_enrollments t, p where t.organization_id = p.org and t.academic_year_id = p.tahun) x),
    null, 0
  union all
  select 'attendance_records (14 hari)',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.session_id, t.halaqah_id, t.santri_id, t.attendance_date, t.session_slot,
       t.status, t.marked_by_name, t.updated_at from public.attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai) x),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.session_id, t.halaqah_id, t.santri_id, t.attendance_date, t.session_slot,
       t.status, t.marked_by_name, t.updated_at from public.attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai
       and t.halaqah_id in (select id from halaqah_musammi)) x),   -- RLS: musammi' hanya halaqahnya
    0
  union all
  select 'musammi_attendance_records (14 hari)',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.musammi_attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.session_id, t.halaqah_id, t.musammi_id, t.attendance_date, t.session_slot,
       t.status, t.is_badal, t.badal_musammi_id, t.marked_by_name, t.updated_at
       from public.musammi_attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai) x),
    (select coalesce(sum(octet_length(row_to_json(x)::text)),0) from (select t.id, t.session_id, t.halaqah_id, t.musammi_id, t.attendance_date, t.session_slot,
       t.status, t.is_badal, t.badal_musammi_id, t.marked_by_name, t.updated_at
       from public.musammi_attendance_records t, p where t.organization_id = p.org and t.attendance_date >= p.mulai
       and t.halaqah_id in (select id from halaqah_musammi)) x),
    0
  union all
  select 'recitation_entries (14 hari + terakhir)',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.recitation_entries t, p where t.organization_id = p.org and t.status <> 'voided' and t.recitation_date >= p.mulai),
    null, null, 0
  -- Data berat
  union all
  select 'period_recaps',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_recaps t, p where t.organization_id = p.org
       and t.period_id in (select id from public.evaluation_periods e where e.organization_id = p.org and e.academic_year_id = p.tahun)),
    0, 0,
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_recaps t, p where t.organization_id = p.org
       and t.period_id in (select id from public.evaluation_periods e where e.organization_id = p.org and e.academic_year_id = p.tahun))
  union all
  select 'period_forms',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_forms t, p where t.organization_id = p.org
       and t.period_id in (select id from public.evaluation_periods e where e.organization_id = p.org and e.academic_year_id = p.tahun)),
    0,
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_forms t, p where t.organization_id = p.org
       and t.halaqah_id in (select id from halaqah_musammi)
       and t.period_id in (select id from public.evaluation_periods e where e.organization_id = p.org and e.academic_year_id = p.tahun)),
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.period_forms t, p where t.organization_id = p.org
       and t.period_id in (select id from public.evaluation_periods e where e.organization_id = p.org and e.academic_year_id = p.tahun))
  union all
  select 'exam_attempts',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.exam_attempts t, p where t.organization_id = p.org and t.academic_year_id = p.tahun),
    0,
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.exam_attempts t, p where t.organization_id = p.org and t.academic_year_id = p.tahun
       and t.santri_id in (select student_id from santri_musammi)),
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.exam_attempts t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  union all
  select 'raport_settings + catatan + ujian lain',
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.raport_settings t, p where t.organization_id = p.org)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.raport_catatan t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.exam_assignments t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.monthly_exam_periods t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.rubric_versions t, p where t.organization_id = p.org and t.is_active),
    0,
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.monthly_exam_periods t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.rubric_versions t, p where t.organization_id = p.org and t.is_active),
    (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.raport_settings t, p where t.organization_id = p.org)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.raport_catatan t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.exam_assignments t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.monthly_exam_periods t, p where t.organization_id = p.org and t.academic_year_id = p.tahun)
  + (select coalesce(sum(octet_length(row_to_json(t)::text)),0) from public.rubric_versions t, p where t.organization_id = p.org and t.is_active)
),
lengkap as (   -- baris yang tidak berubah: sesudah = sebelum
  select bagian, sebelum,
         coalesce(admin_sesudah, sebelum) as admin_sesudah,
         coalesce(musammi_sesudah, coalesce(admin_sesudah, sebelum)) as musammi_sesudah,
         halaman_berat
  from b
),
hasil as (
  select bagian,
         round(sebelum / 1024.0, 1)          as sebelum_kb,
         round(admin_sesudah / 1024.0, 1)    as admin_sesudah_kb,
         round(musammi_sesudah / 1024.0, 1)  as musammi_sesudah_kb,
         round(halaman_berat / 1024.0, 1)    as halaman_berat_kb,
         0 as urut
  from lengkap
  union all
  select 'TOTAL', round(sum(sebelum) / 1024.0, 1), round(sum(admin_sesudah) / 1024.0, 1),
         round(sum(musammi_sesudah) / 1024.0, 1), round(sum(halaman_berat) / 1024.0, 1), 1
  from lengkap
)
select bagian, sebelum_kb, admin_sesudah_kb, musammi_sesudah_kb, halaman_berat_kb
from hasil
order by urut, sebelum_kb desc;

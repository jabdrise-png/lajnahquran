-- =====================================================================
-- Cek ulang: mutasi halaqah & kenaikan kelas
--
-- 1. rpc_promote_or_graduate_students: nama marhalah tujuan disimpan apa adanya
--    (sebelumnya marhalah selain Mutawassithah/Aliyah/Jamiah berubah menjadi "Mutawassithah"
--    — salah untuk lembaga lain). Lulus/mutasi keluar/berhenti → status santri 'non-aktif'
--    (sama dengan aturan Tahap 2; keanggotaan halaqahnya otomatis ditutup).
-- 2. rpc_mutate_halaqah_student: halaqah tujuan harus aktif & tidak diarsipkan, santri harus aktif;
--    keanggotaan lama berakhir sehari sebelum tanggal efektif (santri tidak tercatat di dua halaqah).
--
-- Prasyarat: 2026_12_04_02
-- Rollback: jalankan ulang definisi kedua fungsi dari supabase_v2_1_production_hardening.sql / 2026_11_27_07.
-- =====================================================================

begin;

CREATE OR REPLACE FUNCTION public.rpc_promote_or_graduate_students(
  p_source_academic_year_id bigint,
  p_target_academic_year_id bigint DEFAULT NULL,
  p_student_ids bigint[] DEFAULT ARRAY[]::bigint[],
  p_action text DEFAULT 'promoted',
  p_target_marhalah text DEFAULT NULL,
  p_target_kelas text DEFAULT NULL,
  p_master_marhalah_id uuid DEFAULT NULL,
  p_master_kelas_id uuid DEFAULT NULL,
  p_effective_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_src_ay public.academic_years%ROWTYPE;
  v_tgt_ay public.academic_years%ROWTYPE;
  v_sid bigint;
  v_processed integer := 0;
  v_action text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_src_ay FROM public.academic_years WHERE id = p_source_academic_year_id;
  IF v_src_ay.id IS NULL THEN
    RAISE EXCEPTION 'Tahun ajaran asal tidak ditemukan';
  END IF;

  v_org_id := v_src_ay.organization_id;
  IF NOT public.is_admin_of_org(v_org_id) THEN
    RAISE EXCEPTION 'Forbidden: Hanya Admin Lembaga yang dapat memproses promosi/kelulusan santri';
  END IF;

  v_action := CASE
    WHEN p_action IN ('promoted', 'graduated', 'transferred', 'withdrawn') THEN p_action
    ELSE 'promoted'
  END;

  IF v_action = 'promoted' THEN
    IF p_target_academic_year_id IS NULL THEN
      RAISE EXCEPTION 'Tahun ajaran tujuan wajib dipilih untuk promosi kelas';
    END IF;
    SELECT * INTO v_tgt_ay FROM public.academic_years WHERE id = p_target_academic_year_id AND organization_id = v_org_id;
    IF v_tgt_ay.id IS NULL THEN
      RAISE EXCEPTION 'Tahun ajaran tujuan tidak valid atau berasal dari organisasi berbeda';
    END IF;
    IF p_target_marhalah IS NULL OR TRIM(p_target_marhalah) = '' OR p_target_kelas IS NULL OR TRIM(p_target_kelas) = '' THEN
      RAISE EXCEPTION 'Marhalah dan Kelas tujuan wajib diisi untuk promosi kelas';
    END IF;
  END IF;


  FOREACH v_sid IN ARRAY COALESCE(p_student_ids, ARRAY[]::bigint[])
  LOOP
    -- Pastikan santri milik organisasi ini
    IF NOT EXISTS (SELECT 1 FROM public.santri WHERE id = v_sid AND organization_id = v_org_id) THEN
      RAISE EXCEPTION 'Santri % bukan milik organisasi ini', v_sid;
    END IF;

    -- 1. Rekam / perbarui status akhir pada tahun ajaran asal TANPA menghapus kelas tahun asal
    IF p_source_academic_year_id IS DISTINCT FROM p_target_academic_year_id OR v_action <> 'promoted' THEN
      UPDATE public.student_enrollments
      SET status = v_action,
          enrollment_status = v_action,
          left_at = COALESCE(p_effective_date, CURRENT_DATE),
          notes = COALESCE(p_notes, notes),
          updated_at = now()
      WHERE organization_id = v_org_id
        AND student_id = v_sid
        AND academic_year_id = p_source_academic_year_id;
    END IF;

    -- 2. Bila dipromosikan (naik kelas / penempatan tahun baru), buat/update enrollment aktif pada tahun ajaran tujuan
    IF v_action = 'promoted' AND p_target_academic_year_id IS NOT NULL THEN
      INSERT INTO public.student_enrollments (
        organization_id, student_id, santri_id, academic_year_id,
        master_marhalah_id, master_kelas_id, marhalah, kelas,
        status, enrollment_status, enrolled_at, left_at, notes
      ) VALUES (
        v_org_id, v_sid, v_sid, p_target_academic_year_id,
        p_master_marhalah_id, p_master_kelas_id, TRIM(p_target_marhalah), TRIM(p_target_kelas),
        'active', 'active', COALESCE(p_effective_date, CURRENT_DATE), NULL, p_notes
      )
      ON CONFLICT (organization_id, student_id, academic_year_id) DO UPDATE
      SET master_marhalah_id = EXCLUDED.master_marhalah_id,
          master_kelas_id = EXCLUDED.master_kelas_id,
          marhalah = EXCLUDED.marhalah,
          kelas = EXCLUDED.kelas,
          status = 'active',
          enrollment_status = 'active',
          enrolled_at = EXCLUDED.enrolled_at,
          left_at = NULL,
          notes = COALESCE(EXCLUDED.notes, public.student_enrollments.notes),
          updated_at = now();

      -- Hanya sinkronkan snapshot pada tabel master santri bila tahun ajaran tujuan adalah tahun ajaran aktif
      IF v_tgt_ay.is_active THEN
        UPDATE public.santri
        SET marhalah = TRIM(p_target_marhalah),
            kelas = TRIM(p_target_kelas),
            marhalah_id = p_master_marhalah_id,
            kelas_id = p_master_kelas_id,
            status = 'active'
        WHERE id = v_sid AND organization_id = v_org_id;
      END IF;
    ELSIF v_action IN ('graduated', 'transferred', 'withdrawn') THEN
      UPDATE public.santri
      SET status = 'non-aktif'
      WHERE id = v_sid AND organization_id = v_org_id;
    END IF;

    v_processed := v_processed + 1;
  END LOOP;

  INSERT INTO public.audit_logs (
    organization_id, actor_user_id, actor_id, actor_role, action, entity_type, resource_type, entity_id, resource_id, reason, after_state
  ) VALUES (
    v_org_id, auth.uid(), auth.uid(), COALESCE(public.get_role_for_org(v_org_id), 'admin'),
    'promote_or_graduate_students', 'student_enrollments', 'student_enrollments',
    COALESCE(p_target_academic_year_id, p_source_academic_year_id)::text,
    COALESCE(p_target_academic_year_id, p_source_academic_year_id)::text,
    COALESCE(p_notes, format('Proses %s untuk %s santri', v_action, v_processed)),
    jsonb_build_object(
      'source_academic_year_id', p_source_academic_year_id,
      'target_academic_year_id', p_target_academic_year_id,
      'action', v_action,
      'target_marhalah', p_target_marhalah,
      'target_kelas', p_target_kelas,
      'processed_count', v_processed
    )
  );

  RETURN jsonb_build_object(
    'processed_count', v_processed,
    'action', v_action,
    'source_academic_year_id', p_source_academic_year_id,
    'target_academic_year_id', p_target_academic_year_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mutate_halaqah_student(p_student_id bigint, p_from_halaqah_id bigint, p_to_halaqah_id bigint DEFAULT NULL::bigint, p_effective_date date DEFAULT CURRENT_DATE, p_action text DEFAULT 'mutasi'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_from_halaqah public.halaqah%ROWTYPE;
  v_to_halaqah public.halaqah%ROWTYPE;
  v_eff_date date := COALESCE(p_effective_date, CURRENT_DATE);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_from_halaqah FROM public.halaqah WHERE id = p_from_halaqah_id;
  IF v_from_halaqah.id IS NULL THEN
    RAISE EXCEPTION 'Halaqah asal tidak ditemukan';
  END IF;

  IF NOT public.is_admin_of_org(v_from_halaqah.organization_id) THEN
    RAISE EXCEPTION 'Forbidden: Hanya Admin Lembaga yang dapat memutasi anggota halaqah';
  END IF;

  IF p_action = 'mutasi' THEN
    IF p_to_halaqah_id IS NULL OR p_to_halaqah_id = p_from_halaqah_id THEN
      RAISE EXCEPTION 'Halaqah tujuan wajib dipilih dan berbeda dari halaqah asal';
    END IF;
    SELECT * INTO v_to_halaqah FROM public.halaqah WHERE id = p_to_halaqah_id AND organization_id = v_from_halaqah.organization_id;
    IF v_to_halaqah.id IS NULL THEN
      RAISE EXCEPTION 'Halaqah tujuan tidak ditemukan pada organisasi ini';
    END IF;
    IF NOT COALESCE(v_to_halaqah.is_active, true) OR COALESCE(v_to_halaqah.is_archived, false) THEN
      RAISE EXCEPTION 'Halaqah tujuan "%" tidak aktif / diarsipkan.', v_to_halaqah.nama USING errcode = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.santri s WHERE s.id = p_student_id AND NOT public.fn_status_santri_aktif(s.status)) THEN
      RAISE EXCEPTION 'Santri non-aktif tidak bisa dimutasi. Aktifkan dulu santrinya.' USING errcode = '22023';
    END IF;
  END IF;

  -- 1. Tutup membership aktif di halaqah asal
  UPDATE public.halaqah_student_memberships
  -- Tanggal efektif = hari pertama di halaqah tujuan / hari pertama tidak lagi anggota,
  -- sehingga hari terakhir di halaqah asal adalah sehari sebelumnya (tidak terhitung di dua halaqah).
  SET valid_to = GREATEST(valid_from, v_eff_date - 1),
      status = CASE WHEN p_action = 'mutasi' THEN 'transferred' ELSE 'removed' END,
      updated_at = now()
  WHERE organization_id = v_from_halaqah.organization_id
    AND halaqah_id = p_from_halaqah_id
    AND student_id = p_student_id
    AND valid_to IS NULL;


  -- 2. Jika mutasi, buat membership aktif baru di halaqah tujuan
  IF p_action = 'mutasi' AND p_to_halaqah_id IS NOT NULL THEN
    INSERT INTO public.halaqah_student_memberships (
      organization_id, academic_year_id, halaqah_id, student_id, valid_from, valid_to, status
    ) VALUES (
      v_from_halaqah.organization_id, v_to_halaqah.academic_year_id, p_to_halaqah_id, p_student_id, v_eff_date, NULL, 'active'
    )
    ON CONFLICT (organization_id, halaqah_id, student_id) WHERE valid_to IS NULL AND status = 'active'
    DO UPDATE SET valid_from = EXCLUDED.valid_from, updated_at = now();
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, actor_user_id, actor_id, actor_role, action, entity_type, resource_type, entity_id, resource_id, after_state
  ) VALUES (
    v_from_halaqah.organization_id, auth.uid(), auth.uid(), COALESCE(public.get_role_for_org(v_from_halaqah.organization_id), 'admin'),
    CASE WHEN p_action = 'mutasi' THEN 'transfer_halaqah_student' ELSE 'remove_halaqah_student' END,
    'halaqah_student_memberships', 'halaqah_student_memberships', p_student_id::text, p_student_id::text,
    jsonb_build_object(
      'student_id', p_student_id,
      'from_halaqah_id', p_from_halaqah_id,
      'to_halaqah_id', p_to_halaqah_id,
      'effective_date', v_eff_date,
      'action', p_action
    )
  );

  RETURN jsonb_build_object(
    'student_id', p_student_id,
    'from_halaqah_id', p_from_halaqah_id,
    'to_halaqah_id', p_to_halaqah_id,
    'effective_date', v_eff_date,
    'action', p_action
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rpc_promote_or_graduate_students(bigint, bigint, bigint[], text, text, text, uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_promote_or_graduate_students(bigint, bigint, bigint[], text, text, text, uuid, uuid, date, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.rpc_mutate_halaqah_student(bigint, bigint, bigint, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_mutate_halaqah_student(bigint, bigint, bigint, date, text) TO authenticated, service_role;

notify pgrst, 'reload schema';

commit;

/**
 * Tanggal semester Ganjil/Genap untuk tahun ajaran yang sedang dilihat (tabel semesters; cadangan pengaturan lama).
 * Dipakai Laporan Lembaga & Periode Evaluasi. Satu kueri kecil per tahun ajaran.
 */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSupabaseData } from './useSupabaseData';
import { rentangSemester, rentangTahun, type Rentang, type SemesterBaris } from '../lib/cakupanLaporan';

export function useRentangSemester(): { ganjil: Rentang; genap: Rentang; tahun: Rentang; termuat: boolean } {
  const { selectedAcademicYear, appSettings, getOrgId } = useSupabaseData();
  const [baris, setBaris] = useState<SemesterBaris[] | null>(null);
  useEffect(() => {
    if (!selectedAcademicYear?.id) return;
    let batal = false;
    (async () => {
      const orgId = await getOrgId();
      const { data } = await (supabase as any).from('semesters').select('academic_year_id,name,start_date,end_date')
        .eq('organization_id', orgId).eq('academic_year_id', selectedAcademicYear.id);
      if (!batal) setBaris((data as SemesterBaris[]) || []);
    })();
    return () => { batal = true; };
  }, [selectedAcademicYear?.id, getOrgId]);
  const peng = appSettings as { key: string; value: string }[];
  const ganjil = useMemo(() => rentangSemester(baris || [], peng, selectedAcademicYear?.id, 'Ganjil'), [baris, peng, selectedAcademicYear?.id]);
  const genap = useMemo(() => rentangSemester(baris || [], peng, selectedAcademicYear?.id, 'Genap'), [baris, peng, selectedAcademicYear?.id]);
  const tahun = useMemo(() => rentangTahun(ganjil, genap), [ganjil, genap]);
  return { ganjil, genap, tahun, termuat: baris !== null };
}

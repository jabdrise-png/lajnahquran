/**
 * Paket 33 (UI/UX) · Data Master › Referensi (pindahan dari Pengaturan › Metodologi & Referensi Akademik).
 * Daftar acuan yang dipakai Absensi, Setoran, dan Ujian. Menu daftar → halaman bagian.
 */
import React from 'react';
import { HalamanBermenu } from '../../components/ui/HalamanBermenu';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import {
  ReferensiJenisSetoran, ReferensiWaktuHalaqah, ReferensiStatusKehadiran, ReferensiKelancaran, ReferensiJenisHalaqah,
} from '../../components/ReferensiLembagaPanel';

const ringkas = (nama: string[], maks = 4) => (nama.length ? `${nama.slice(0, maks).join(', ')}${nama.length > maks ? ', …' : ''}` : 'Belum ada');

const ReferensiPage: React.FC = () => {
  const { recitationKinds, sessionSlots, attendanceStatuses, fluencyRules, halaqahTypes, selectedAcademicYear } = useSupabaseData();
  const aktif = <T extends { is_active?: boolean; name?: string }>(x: T[]) => x.filter((i) => i.is_active !== false).map((i) => String(i.name || ''));
  return (
    <HalamanBermenu
      dasar="/app/structure/referensi"
      judul="Referensi"
      ket="Daftar acuan yang dipakai Absensi, Setoran, dan Ujian."
      items={[
        { k: 'jenis-setoran', t: 'Jenis setoran', ket: ringkas(aktif(recitationKinds)), isi: () => <ReferensiJenisSetoran /> },
        { k: 'waktu-halaqah', t: 'Waktu halaqah', ket: `${sessionSlots.length} waktu · ${ringkas(aktif(sessionSlots), 3)}`, isi: () => <ReferensiWaktuHalaqah /> },
        { k: 'status-kehadiran', t: 'Status kehadiran', ket: ringkas(aktif(attendanceStatuses), 5), isi: () => <ReferensiStatusKehadiran /> },
        { k: 'kelancaran', t: 'Kelancaran', ket: `${fluencyRules.length} predikat dari jumlah khoto kabir & shoghir`, isi: () => <ReferensiKelancaran /> },
        { k: 'jenis-halaqah', t: 'Jenis halaqah', ket: `${selectedAcademicYear?.name ? `Tahun ajaran ${selectedAcademicYear.name}` : 'Tahun ajaran terpilih'} · ${halaqahTypes.length} jenis`, isi: () => <ReferensiJenisHalaqah /> },
      ]}
    />
  );
};

export default ReferensiPage;

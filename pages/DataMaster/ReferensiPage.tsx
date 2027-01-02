/**
 * Paket 33 (UI/UX) · Data Master › Referensi (pindahan dari Pengaturan › Metodologi & Referensi Akademik).
 * Daftar acuan yang dipakai Absensi, Setoran, dan Ujian. Menu daftar → halaman bagian.
 */
import React from 'react';
import { HalamanBermenu } from '../../components/ui/HalamanBermenu';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import {
  ReferensiJenisSetoran, ReferensiWaktuHalaqah, ReferensiStatusKehadiran, ReferensiJenisHalaqah,
} from '../../components/ReferensiLembagaPanel';
import { ReferensiPenilaian } from '../../components/penilaian/ReferensiPenilaian';

const ringkas = (nama: string[], maks = 4) => (nama.length ? `${nama.slice(0, maks).join(', ')}${nama.length > maks ? ', …' : ''}` : 'Belum ada');

const ReferensiPage: React.FC = () => {
  const { recitationKinds, sessionSlots, attendanceStatuses, komponenSetoran, predikatSetoran, halaqahTypes, selectedAcademicYear } = useSupabaseData();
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
        { k: 'penilaian', t: 'Penilaian setoran', ket: `${predikatSetoran.length} predikat · ${komponenSetoran.filter((x) => x.aktif).length} komponen`, isi: () => <ReferensiPenilaian /> },
        { k: 'jenis-halaqah', t: 'Jenis halaqah', ket: `${selectedAcademicYear?.name ? `Tahun ajaran ${selectedAcademicYear.name}` : 'Tahun ajaran terpilih'} · ${halaqahTypes.length} jenis`, isi: () => <ReferensiJenisHalaqah /> },
      ]}
    />
  );
};

export default ReferensiPage;

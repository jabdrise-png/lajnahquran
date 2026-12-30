/**
 * Notifikasi Telegram (Admin) — satu tab per jenis kiriman:
 *   Setoran (otomatis) · Kehadiran mingguan (manual) · Progres periode (manual, rinci sesuai form musammi')
 *   · Ringkasan harian (otomatis ke grup setelah absensi) · Pesan bebas · Wali & kode · Riwayat · Pengaturan.
 * Semua pesan dibuat server (notification_queue) dan dikirim Supabase Edge Function kirim-telegram
 * yang dipicu Database Webhook. Halaman ini tidak pernah memegang token bot.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { HalamanBermenu } from '../../components/ui/HalamanBermenu';
import { StatusBadge } from '../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import type { KonteksTab, PengaturanTelegram } from './telegram/bersama';
import TabSetoran from './telegram/TabSetoran';
import TabMingguan from './telegram/TabMingguan';
import TabPeriode from './telegram/TabPeriode';
import TabHarian from './telegram/TabHarian';
import TabPesanBebas from './telegram/TabPesanBebas';
import TabWali from './telegram/TabWali';
import TabRiwayat from './telegram/TabRiwayat';
import TabPengaturan from './telegram/TabPengaturan';

/** Paket 33 (UI/UX): 8 tab → menu daftar dua kelompok. "Pengaturan" berisi templat pesan → "Templat pesan". */
const BAGIAN: { k: string; t: string; ket: string; grup: string; C: React.FC<KonteksTab> }[] = [
  { k: 'setoran', t: 'Setoran', ket: 'Pesan otomatis ke wali setiap setoran', grup: 'Kirim laporan', C: TabSetoran },
  { k: 'mingguan', t: 'Kehadiran mingguan', ket: 'Rekap hadir sepekan ke wali', grup: 'Kirim laporan', C: TabMingguan },
  { k: 'periode', t: 'Progres periode', ket: 'Capaian santri tiap akhir periode', grup: 'Kirim laporan', C: TabPeriode },
  { k: 'harian', t: 'Ringkasan harian', ket: 'Ringkasan absensi ke grup lembaga', grup: 'Kirim laporan', C: TabHarian },
  { k: 'bebas', t: 'Pesan bebas', ket: 'Pengumuman ke wali terpilih', grup: 'Kirim laporan', C: TabPesanBebas },
  { k: 'wali', t: 'Wali & kode', ket: 'Kode tautan wali ke bot', grup: 'Lainnya', C: TabWali },
  { k: 'templat', t: 'Templat pesan', ket: 'Jenis pesan aktif dan isi tiap pesan', grup: 'Lainnya', C: TabPengaturan },
  { k: 'riwayat', t: 'Riwayat', ket: 'Pesan yang sudah terkirim', grup: 'Lainnya', C: TabRiwayat },
];
/** Alamat lama ?tab=… → bagian baru. */
const TAB_LAMA: Record<string, string> = { pengaturan: 'templat' };

const NotifikasiTelegramPage: React.FC = () => {
  const { getOrgId } = useSupabaseData();
  const [params] = useSearchParams();
  const tabLama = params.get('tab');

  const [status, setStatus] = useState<{ siap: boolean; tertaut: number; santri_aktif: number } | null>(null);
  const muatStatus = useCallback(async () => {
    try {
      const { data, error } = await (supabase as any).rpc('rpc_status_telegram');
      if (error) throw error;
      setStatus({ siap: Boolean(data?.siap), tertaut: Number(data?.tertaut || 0), santri_aktif: Number(data?.santri_aktif || 0) });
    } catch { setStatus(null); }
  }, []);
  useEffect(() => { muatStatus(); }, [muatStatus]);

  const [set, setSet] = useState<PengaturanTelegram | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const orgId = await getOrgId();
        const { data, error } = await (supabase as any).from('telegram_settings').select('*').eq('organization_id', orgId).maybeSingle();
        if (error) throw error;
        if (data) setSet(data);
      } catch (e) { tampilkanError(e, 'Gagal memuat pengaturan Telegram'); }
    })();
  }, [getOrgId]);
  const simpanSet = useCallback(async (patch: Partial<PengaturanTelegram>, pesanOk?: string) => {
    const lama = set;
    setSet((s) => (s ? { ...s, ...patch } : s));
    try {
      const orgId = await getOrgId();
      const { error } = await (supabase as any).from('telegram_settings').update(patch).eq('organization_id', orgId);
      if (error) throw error;
      if (pesanOk) NotificationStore.addNotification(pesanOk, 'success');
      return true;
    } catch (e) {
      setSet(lama);
      tampilkanError(e, 'Gagal menyimpan pengaturan');
      return false;
    }
  }, [getOrgId, set]);

  if (tabLama) {
    const k = TAB_LAMA[tabLama] || tabLama;
    if (BAGIAN.some((x) => x.k === k)) return <Navigate to={`/app/telegram/${k}`} replace />;
  }

  return (
    <HalamanBermenu
      dasar="/app/telegram"
      judul="Notifikasi Telegram"
      ket="Kirim laporan santri ke wali dan grup lewat bot lembaga."
      aksi={status && (status.siap
        ? <StatusBadge label={`Bot aktif · ${status.tertaut}/${status.santri_aktif} wali tertaut`} tone="success" dot />
        : <StatusBadge label="Bot belum diatur" tone="warning" dot />)}
      items={BAGIAN.map(({ k, t, ket, grup, C }) => ({
        k, t, ket, grup,
        isi: () => <C set={set} simpanSet={simpanSet} siap={status?.siap ?? null} muatStatus={muatStatus} />,
      }))}
    />
  );
};

export default NotifikasiTelegramPage;

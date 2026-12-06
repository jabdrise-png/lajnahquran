/**
 * Notifikasi Telegram (Admin) — satu tab per jenis kiriman:
 *   Setoran (otomatis) · Kehadiran mingguan (manual) · Progres periode (manual, rinci sesuai form musammi')
 *   · Ringkasan harian (otomatis ke grup setelah absensi) · Pesan bebas · Wali & kode · Riwayat · Pengaturan.
 * Semua pesan dibuat server (notification_queue) dan dikirim Supabase Edge Function kirim-telegram
 * yang dipicu Database Webhook. Halaman ini tidak pernah memegang token bot.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader, StatusBadge } from '../../components/ui/SaaSPrimitives';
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

const TAB: { k: string; t: string; C: React.FC<KonteksTab> }[] = [
  { k: 'setoran', t: 'Setoran', C: TabSetoran },
  { k: 'mingguan', t: 'Kehadiran mingguan', C: TabMingguan },
  { k: 'periode', t: 'Progres periode', C: TabPeriode },
  { k: 'harian', t: 'Ringkasan harian', C: TabHarian },
  { k: 'bebas', t: 'Pesan bebas', C: TabPesanBebas },
  { k: 'wali', t: 'Wali & kode', C: TabWali },
  { k: 'riwayat', t: 'Riwayat', C: TabRiwayat },
  { k: 'pengaturan', t: 'Pengaturan', C: TabPengaturan },
];

const NotifikasiTelegramPage: React.FC = () => {
  const { getOrgId } = useSupabaseData();
  const [params, setParams] = useSearchParams();
  const tab = TAB.find((x) => x.k === params.get('tab')) || TAB[0];
  const pilihTab = (k: string) => { const p = new URLSearchParams(params); p.set('tab', k); setParams(p, { replace: true }); };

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

  const Isi = tab.C;
  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Notifikasi Telegram"
        description="Kirim laporan santri ke wali dan grup lewat bot lembaga."
        actions={status && (status.siap
          ? <StatusBadge label={`Bot aktif · ${status.tertaut}/${status.santri_aktif} wali tertaut`} tone="success" dot />
          : <StatusBadge label="Bot belum diatur" tone="warning" dot />)}
      />
      <div className="space-y-4">
        <div className="tabs overflow-x-auto">
          {TAB.map((x) => (
            <button key={x.k} type="button" className={`tab ${x.k === tab.k ? 'tab-aktif' : ''}`} onClick={() => pilihTab(x.k)}>{x.t}</button>
          ))}
        </div>
        <Isi set={set} simpanSet={simpanSet} siap={status?.siap ?? null} muatStatus={muatStatus} />
      </div>
    </div>
  );
};

export default NotifikasiTelegramPage;

/**
 * Laporan & Wali › Laporan Wali Kelas: kabar kehadiran santri per kelas ke Telegram wali kelas.
 *   Tab 1 · Laporan periode (rentang tanggal bebas, kirim terpilih)
 *   Tab 2 · Laporan harian otomatis (dibuat saat absensi disimpan)
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import SambungTelegramWali from '../../components/wali/SambungTelegramWali';
import TabPeriode from './waliKelas/TabPeriode';
import TabHarian, { type SetelanWK } from './waliKelas/TabHarian';

type Tab = 'periode' | 'harian';

const LaporanWaliKelasPage: React.FC = () => {
  const { getOrgId, sessionSlots } = useSupabaseData() as unknown as {
    getOrgId: () => Promise<string | null>;
    sessionSlots?: { code: string; name: string; sort_order?: number; is_active?: boolean }[];
  };
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'harian' ? 'harian' : 'periode';
  const pilihTab = (t: Tab) => { const p = new URLSearchParams(params); p.set('tab', t); setParams(p, { replace: true }); };

  const [siap, setSiap] = useState<boolean | null>(null);
  const [set, setSet] = useState<SetelanWK | null>(null);
  const [sambung, setSambung] = useState<{ id: number; nama: string; kelas: string } | null>(null);
  const [segar, setSegar] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: { siap?: boolean } | null }> }).rpc('rpc_status_telegram');
        setSiap(Boolean(data?.siap));
      } catch { setSiap(null); }
      try {
        const orgId = await getOrgId();
        const { data, error } = await (supabase as any).from('telegram_settings')
          .select('wk_harian_aktif, wk_harian_mode, wk_harian_sesi, wk_harian_penutup, wk_harian_opsi')
          .eq('organization_id', orgId).maybeSingle();
        if (error) throw error;
        setSet(data || { wk_harian_aktif: false, wk_harian_mode: 'sesi', wk_harian_sesi: null, wk_harian_penutup: null, wk_harian_opsi: {} });
      } catch (e) { tampilkanError(e, 'Gagal memuat pengaturan laporan harian'); }
    })();
  }, [getOrgId]);

  const simpan = useCallback(async (patch: Partial<SetelanWK>, pesanOk?: string) => {
    const lama = set;
    setSet((s) => (s ? { ...s, ...patch } : s));
    try {
      const orgId = await getOrgId();
      const { data, error } = await (supabase as any).from('telegram_settings').update(patch).eq('organization_id', orgId).select('organization_id');
      if (error) throw error;
      if (!data || !data.length) throw new Error('Pengaturan Telegram lembaga belum ada. Buka Notifikasi Telegram sekali untuk menyiapkannya.');
      if (pesanOk) NotificationStore.addNotification(pesanOk, 'success');
      return true;
    } catch (e) {
      setSet(lama);
      tampilkanError(e, 'Gagal menyimpan pengaturan');
      return false;
    }
  }, [getOrgId, set]);

  const sesi = useMemo(() => (sessionSlots || []).filter((s) => s.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100)), [sessionSlots]);

  return (
    <div className="space-y-5 pb-12">
      <PageHeader kicker="Laporan & Wali" title="Laporan Wali Kelas" description="Kabar kehadiran santri untuk wali kelas, dikirim ke Telegram masing-masing." />
      <div className="tabs">
        <button type="button" className={`tab ${tab === 'periode' ? 'tab-aktif' : ''}`} onClick={() => pilihTab('periode')}>Laporan periode</button>
        <button type="button" className={`tab ${tab === 'harian' ? 'tab-aktif' : ''}`} onClick={() => pilihTab('harian')}>Laporan harian otomatis</button>
      </div>
      {tab === 'periode'
        ? <TabPeriode siap={siap} sambungkan={setSambung} segar={segar} />
        : <TabHarian set={set} simpan={simpan} sesi={sesi} siap={siap} sambungkan={setSambung} segar={segar} />}
      <SambungTelegramWali wali={sambung} onTutup={() => { setSambung(null); setSegar((x) => x + 1); }} />
    </div>
  );
};

export default LaporanWaliKelasPage;

/** Tab Wali & kode: kode unik per santri, status tertaut, undangan, buat ulang kode, putuskan, pesan uji. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Download, RefreshCw, Send, Unlink } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Checkbox, EmptyState, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { supabase } from '../../../lib/supabaseClient';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { exportToExcel } from '../../../lib/utils';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { statusSantriAktif } from '../../../lib/statusAktif';
import { pesanUndangan, tampilKode, tautanBot } from '../../../lib/telegramPesan';
import { useFilterAkademik } from '../../../components/FilterAkademik';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import { CekSemua, SelSantri, Toolbar, rpc, tglPendek, usePilihan, type KonteksTab } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

const salin = async (teks: string, label: string) => {
  try { await navigator.clipboard.writeText(teks); NotificationStore.addNotification(label, 'success'); }
  catch { NotificationStore.addNotification('Tidak bisa menyalin otomatis. Salin manual dari kotak teks.', 'error'); }
};

const TabWali: React.FC<KonteksTab> = ({ siap }) => {
  const { allSantri: allSantriCache, halaqah, appSettings, orgName, fetchData, getOrgId } = useSupabaseData();
  // Status tautan dibaca segar dari server: wali menautkan lewat bot, sehingga data santri
  // yang dimuat saat aplikasi dibuka bisa tertinggal (header 2/24, tabel 1/24).
  const [tautanSegar, setTautanSegar] = useState<Map<number, { chat: string | null; sejak: string | null }> | null>(null);
  const muatTautan = useCallback(async () => {
    try {
      const orgId = await getOrgId();
      if (!orgId) return;
      const { data, error } = await (supabase as any).from('santri')
        .select('id, telegram_chat_id, telegram_linked_at').eq('organization_id', orgId).limit(5000);
      if (error) return;
      const m = new Map<number, { chat: string | null; sejak: string | null }>();
      (data || []).forEach((r: { id: number; telegram_chat_id: string | null; telegram_linked_at: string | null }) =>
        m.set(Number(r.id), { chat: r.telegram_chat_id || null, sejak: r.telegram_linked_at || null }));
      setTautanSegar(m);
    } catch { /* tetap pakai data yang sudah dimuat */ }
  }, [getOrgId]);
  useEffect(() => {
    void muatTautan();
    // Admin sering kembali dari Telegram setelah wali menautkan: segarkan saat tab aktif lagi.
    const saatFokus = () => { if (document.visibilityState === 'visible') void muatTautan(); };
    document.addEventListener('visibilitychange', saatFokus);
    return () => document.removeEventListener('visibilitychange', saatFokus);
  }, [muatTautan]);
  const allSantri = useMemo(() => !tautanSegar ? allSantriCache : (allSantriCache as any[]).map((s) => {
    const t = tautanSegar.get(Number(s.id));
    return t ? { ...s, telegram_chat_id: t.chat || undefined, telegram_linked_at: t.sejak } : s;
  }), [allSantriCache, tautanSegar]);
  const username = (appSettings.find((s: any) => s.key === 'TELEGRAM_BOT_USERNAME')?.value || '').trim();
  const [status, setStatus] = useState('');
  const [cari, setCari] = useState('');
  const [undangan, setUndangan] = useState<{ judul: string; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const santriAktif = useMemo(() => (allSantri as any[]).filter((s) => statusSantriAktif(s.status))
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama))), [allSantri]);
  const halaqahSantri = useMemo(() => {
    const m = new Map<number, string>();
    (halaqah as any[]).forEach((h) => (h.santri || []).forEach((s: any) => m.set(Number(s.id), h.nama)));
    return m;
  }, [halaqah]);
  const fa = useFilterAkademik('santri', santriAktif);
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return santriAktif.filter((s) => fa.cocokSantri(s) && (!status || (status === 'tertaut') === Boolean(s.telegram_chat_id))
      && (!q || String(s.nama).toLowerCase().includes(q) || String(s.kode || '').toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [santriAktif, status, cari, fa.filter]);
  const p = usePilihan(useMemo(() => tampil.map((s) => s.id), [tampil]));
  const dipilih = tampil.filter((s) => p.ada(s.id));
  const tertaut = santriAktif.filter((s) => s.telegram_chat_id).length;

  const teksUndangan = (s: any) => pesanUndangan({ nama: s.nama, kode: s.kode_telegram, lembaga: orgName, username });
  const salinUndangan = () => {
    if (dipilih.length === 1) { setUndangan({ judul: `Undangan wali · ${dipilih[0].nama}`, teks: teksUndangan(dipilih[0]) }); return; }
    setUndangan({ judul: `Undangan ${dipilih.length} wali`, teks: dipilih.filter((s) => s.kode_telegram).map(teksUndangan).join('\n\n— — —\n\n') });
  };
  const buatUlang = async () => {
    if (!(await konfirmasi({ title: `Buat ulang kode ${dipilih.length} santri?`, description: 'Kode lama tidak bisa dipakai lagi. Wali yang sudah tertaut tetap menerima pesan.', confirmLabel: 'Buat ulang', tone: 'primary' }))) return;
    setSibuk(true);
    try {
      for (const s of dipilih) await rpc('rpc_buat_ulang_kode_telegram', { p_santri_id: s.id, p_putuskan: false });
      await Promise.all([fetchData(), muatTautan()]);
      NotificationStore.addNotification(`Kode baru untuk ${dipilih.length} santri dibuat.`, 'success');
    } catch (e) { tampilkanError(e, 'Gagal membuat ulang kode'); }
    finally { setSibuk(false); }
  };
  const putuskan = async (s: any) => {
    if (!(await konfirmasi({ title: `Putuskan Telegram wali ${s.nama}?`, description: 'Wali tidak lagi menerima pesan sampai mengirim kode lagi.', confirmLabel: 'Putuskan' }))) return;
    try {
      await rpc('rpc_putus_telegram', { p_santri_id: s.id });
      await Promise.all([fetchData(), muatTautan()]);
      NotificationStore.addNotification('Tautan Telegram diputus.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal memutus tautan'); }
  };
  const uji = async (s: any) => {
    try {
      await rpc('rpc_uji_telegram', { p_santri_id: s.id });
      await kirimAntrianSekarang({ tunggu: true });
      NotificationStore.addNotification(`Pesan uji untuk wali ${s.nama} dikirim. Cek statusnya di tab Riwayat.`, 'success');
    } catch (e) { tampilkanError(e, 'Gagal mengirim pesan uji'); }
  };
  const ekspor = () => exportToExcel((dipilih.length ? dipilih : tampil).map((s) => ({
    NIS: s.kode || '', Nama: s.nama, Kelas: s.kelas || '', Halaqah: halaqahSantri.get(Number(s.id)) || '',
    'Kode Telegram': tampilKode(s.kode_telegram), 'Tautan Bot': tautanBot(username, s.kode_telegram) || '',
    Status: s.telegram_chat_id ? 'Tertaut' : 'Belum',
  })), 'Kode_Telegram_Wali');

  return (
    <>
      {!username && (
        <div className="card card-body text-sm text-slate-600">Isi username bot di Pengaturan › Integrasi Telegram agar tautan undangan bisa dibuat.</div>
      )}
      <div className="panel-filter"><div className="grid-filter">
        <input className="kontrol kontrol-cari" placeholder="Cari nama / NIS…" value={cari} onChange={(e) => setCari(e.target.value)} />
        <SaringHp>{fa.kontrol}
        <select className="kontrol" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status wali">
          <option value="">Semua wali</option><option value="tertaut">Tertaut</option><option value="belum">Belum tertaut</option>
        </select></SaringHp>
      </div></div>
      {tampil.length === 0 ? <EmptyState title="Tidak ada santri" description="Tidak ada santri aktif yang cocok dengan filter." /> : (
        <div className="wadah-tabel">
          <Toolbar kiri={<><span className="font-medium text-slate-900">{p.terpilih.length} dipilih</span> dari {tampil.length} santri · {tertaut}/{santriAktif.length} wali tertaut</>}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void muatTautan()} title="Muat ulang status tautan wali"><RefreshCw /> Segarkan status</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={ekspor}><Download /> Unduh kode</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!dipilih.length || sibuk} onClick={buatUlang}><RefreshCw /> Buat ulang kode</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!dipilih.length} onClick={salinUndangan}><Copy /> Salin undangan ({dipilih.length})</button>
          </Toolbar>
          <div><TabelUrut className="tabel tabel-kartu">
            <thead><tr><th className="w-10"><CekSemua p={p} /></th><th>Santri</th><th>Kode</th><th>Status</th><th>Tertaut sejak</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {tampil.slice(0, 500).map((s) => (
                <tr key={s.id}>
                  <td data-label=""><Checkbox checked={p.ada(s.id)} onChange={(v) => p.ubah(s.id, v)} /></td>
                  <td data-label="Santri"><SelSantri nama={s.nama} ket={[s.kelas, halaqahSantri.get(Number(s.id))].filter(Boolean).join(' · ')} /></td>
                  <td data-label="Kode"><span className="font-mono text-slate-900">{tampilKode(s.kode_telegram)}</span></td>
                  <td data-label="Status">{s.telegram_chat_id ? <StatusBadge label="Tertaut" tone="success" /> : <StatusBadge label="Belum tertaut" tone="neutral" />}</td>
                  <td data-label="Tertaut sejak">{s.telegram_chat_id && s.telegram_linked_at ? tglPendek(s.telegram_linked_at) : '–'}</td>
                  <td data-label="Aksi" className="text-right whitespace-nowrap">
                    {s.telegram_chat_id ? (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={!siap} onClick={() => uji(s)}><Send /> Uji</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => putuskan(s)}><Unlink /> Putuskan</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={!s.kode_telegram} onClick={() => setUndangan({ judul: `Undangan wali · ${s.nama}`, teks: teksUndangan(s) })}><Copy /> Undangan</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TabelUrut></div>
          {tampil.length > 500 && <div className="px-4 py-2 keterangan">Menampilkan 500 dari {tampil.length}. Persempit dengan filter atau gunakan Unduh kode.</div>}
        </div>
      )}
      {undangan && (
        <Modal isOpen onClose={() => setUndangan(null)} title={undangan.judul} maxWidth="lg">
          <div className="space-y-4">
            <textarea readOnly rows={12} className="field" value={undangan.teks} onFocus={(e) => e.target.select()} />
            <div className="kaki-dialog flex-wrap">
              <a className="btn btn-secondary" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(undangan.teks)}`}>Bagikan via WhatsApp</a>
              <button type="button" className="btn btn-primary" onClick={() => salin(undangan.teks, 'Pesan undangan disalin.')}><Copy /> Salin</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default TabWali;

/**
 * Tab Ringkasan harian (fitur v1): ringkasan kehadiran per sesi ke grup Telegram (chat ID grup),
 * otomatis setelah absensi semua halaqah pada sesi itu disimpan.
 */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw, Send } from 'lucide-react';
import { Checkbox, EmptyState, LoadingState, StatusBadge, Switch } from '../../../components/ui/SaaSPrimitives';
import Modal from '../../../components/Modal';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { terjemahGalat } from '../../../lib/telegramPesan';
import { CekSemua, Toolbar, jamPendek, rpc, tglLokal, unik, usePilihan, type KonteksTab, type PengaturanTelegram } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

interface Baris {
  slot: string; marhalah: string | null; sesi: string; pesan: string; total: number; hadir: number;
  rincian: { kode: string; nama: string; n: number; hadir: boolean }[];
  jumlah_halaqah: number; selesai_halaqah: number;
  kiriman: { id: string; status: string; sent_at: string | null; created_at: string; last_error: string | null; berubah: boolean } | null;
}
const kunci = (b: Baris) => `${b.slot}|${b.marhalah || '*'}`;
const OPSI: { k: keyof PengaturanTelegram['harian_opsi']; t: string }[] = [
  { k: 'statistik', t: 'Statistik kehadiran' },
  { k: 'tidak_hadir', t: 'Daftar santri yang tidak hadir' },
  { k: 'terlambat', t: 'Santri terlambat' },
  { k: 'musammi', t: "Kehadiran musammi' dan badal" },
  { k: 'kelas', t: 'Kelas di depan nama' },
];
const CHAT_SAH = /^(-?[0-9]{5,20}|@[A-Za-z0-9_]{5,32})$/;

function statusBaris(b: Baris): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info' } {
  const k = b.kiriman;
  if (k?.status === 'gagal') return { label: `Gagal: ${terjemahGalat(k.last_error) || 'coba lagi'}`, tone: 'danger' };
  if (k && k.berubah) return { label: 'Absensi berubah setelah dikirim', tone: 'warning' };
  if (k?.status === 'terkirim') return { label: 'Terkirim', tone: 'success' };
  if (k && (k.status === 'antri' || k.status === 'proses')) return { label: 'Menunggu', tone: 'warning' };
  if (b.total === 0) return { label: 'Belum ada', tone: 'neutral' };
  if (b.selesai_halaqah < b.jumlah_halaqah) return { label: `Menunggu absensi ${b.selesai_halaqah}/${b.jumlah_halaqah} halaqah`, tone: 'neutral' };
  return { label: 'Belum dikirim', tone: 'neutral' };
}

const TabHarian: React.FC<KonteksTab> = ({ set, simpanSet, siap }) => {
  const { sessionSlots } = useSupabaseData();
  const [tanggal, setTanggal] = useState(tglLokal());
  const [sesi, setSesi] = useState('');
  const [marhalah, setMarhalah] = useState('');
  const [status, setStatus] = useState('');
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [chat, setChat] = useState(set?.harian_chat_id || '');
  useEffect(() => { setChat(set?.harian_chat_id || ''); }, [set?.harian_chat_id]);
  const [lihat, setLihat] = useState<{ b: Baris; teks: string } | null>(null);
  const [mengirim, setMengirim] = useState(false);

  const muat = useCallback(async () => {
    setBaris(null);
    try { setBaris((await rpc<Baris[]>('rpc_ringkasan_harian', { p_tanggal: tanggal })) || []); }
    catch (e) { tampilkanError(e, 'Gagal memuat ringkasan harian'); setBaris([]); }
  }, [tanggal]);
  useEffect(() => { muat(); }, [muat]);

  const tampil = useMemo(() => (baris || []).filter((b) => (!sesi || b.slot === sesi) && (!marhalah || (b.marhalah || '') === marhalah)
    && (!status || (status === 'gagal' ? b.kiriman?.status === 'gagal' : status === 'terkirim' ? b.kiriman?.status === 'terkirim' : !b.kiriman))), [baris, sesi, marhalah, status]);
  const bolehIds = useMemo(() => tampil.filter((b) => b.total > 0).map(kunci), [tampil]);
  const p = usePilihan(bolehIds);
  useEffect(() => {
    if (baris) p.setel(baris.filter((b) => b.kiriman?.status === 'gagal' || b.kiriman?.berubah).map(kunci));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris]);

  const opsi = set?.harian_opsi || {};
  const ubahOpsi = (k: string, v: boolean) => simpanSet({ harian_opsi: { ...opsi, [k]: v } });
  const simpanChat = async () => {
    const c = chat.trim();
    if ((set?.harian_chat_id || '') === c) return;
    if (c && !CHAT_SAH.test(c)) { NotificationStore.addNotification('Chat ID grup tidak valid. Contoh: -1001234567890', 'error'); return; }
    await simpanSet({ harian_chat_id: c || null }, 'Chat ID grup disimpan.');
  };
  const uji = async () => {
    try {
      await simpanChat();
      await rpc('rpc_uji_grup_telegram', { p_chat: chat.trim() || null });
      const r = await kirimAntrianSekarang({ tunggu: true });
      NotificationStore.addNotification(r.ok ? 'Pesan uji dikirim. Periksa grup Telegram.' : (r.error || 'Pesan uji masuk antrian.'), r.ok ? 'success' : 'error');
    } catch (e) { tampilkanError(e, 'Gagal mengirim pesan uji'); }
  };
  const kirimBanyak = async (daftar: { b: Baris; teks?: string }[]) => {
    setMengirim(true);
    try {
      for (const { b, teks } of daftar) {
        await rpc('rpc_kirim_ringkasan_harian', { p_tanggal: tanggal, p_slot: b.slot, p_marhalah: b.marhalah, p_pesan: teks ?? null });
      }
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${daftar.length} ringkasan masuk antrian.`, 'success');
      setLihat(null);
      await muat();
    } catch (e) { tampilkanError(e, 'Gagal mengirim ringkasan'); }
    finally { setMengirim(false); }
  };
  const gagal = (baris || []).filter((b) => b.kiriman?.status === 'gagal').length;
  const ada = (baris || []).filter((b) => b.total > 0).length;
  const contoh = (baris || []).find((b) => b.total > 0);
  const namaSesi = (kode: string) => sessionSlots.find((s: any) => s.code === kode)?.name || kode;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="card lg:col-span-3">
          <div className="card-header">
            <h3 className="judul-bagian">Grup penerima</h3>
            <p className="keterangan">Ringkasan dikirim ke grup setelah absensi semua halaqah pada satu sesi disimpan.</p>
          </div>
          <div className="card-body space-y-4">
            <Switch checked={Boolean(set?.harian_aktif)} disabled={!set} onChange={(v) => simpanSet({ harian_aktif: v })}
              label="Kirim otomatis setelah absensi disimpan"
              description="Satu pesan per sesi. Bila absensi diubah setelah terkirim, kirim ulang dari tabel di bawah." />
            <div>
              <label className="field-label" htmlFor="chat-grup">Chat ID grup</label>
              <div className="flex gap-2">
                <input id="chat-grup" className="field flex-1" placeholder="-1001234567890" value={chat}
                  onChange={(e) => setChat(e.target.value)} onBlur={simpanChat} />
                <button type="button" className="btn btn-secondary" disabled={!chat.trim() || !siap} onClick={uji}><Send /> Kirim pesan uji</button>
              </div>
              <p className="field-bantuan">Tambahkan bot ke grup, kirim satu pesan di grup, lalu ambil chat ID grup (diawali -100) dari @RawDataBot atau @getidsbot.</p>
            </div>
            <div className="space-y-2">
              <span className="field-label mb-0">Isi ringkasan</span>
              {OPSI.map((o) => (
                <div key={o.k}><Checkbox checked={opsi[o.k] !== false} disabled={!set} onChange={(v) => ubahOpsi(o.k, v)} label={o.t} /></div>
              ))}
            </div>
            <div>
              <label className="field-label" htmlFor="harian-per">Kirim untuk</label>
              <select id="harian-per" className="field" value={set?.harian_per || 'marhalah'} disabled={!set}
                onChange={(e) => simpanSet({ harian_per: e.target.value as 'marhalah' | 'gabung' })}>
                <option value="marhalah">Setiap marhalah (satu pesan per marhalah)</option>
                <option value="gabung">Semua marhalah (satu pesan gabungan)</option>
              </select>
            </div>
          </div>
        </div>
        <div className="card lg:col-span-2">
          <div className="card-header">
            <h3 className="judul-bagian">Contoh pesan</h3>
            <p className="keterangan">{contoh ? `${contoh.sesi}${contoh.marhalah ? ` · ${contoh.marhalah}` : ''}` : 'Belum ada absensi pada tanggal ini.'}</p>
          </div>
          <div className="card-body">
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 font-sans">
              {contoh?.pesan || 'Pesan muncul di sini setelah absensi tanggal ini disimpan.'}
            </pre>
          </div>
        </div>
      </div>

      <div className="panel-filter"><div className="grid-filter">
        <label className="kontrol-label"><span>Tanggal</span>
          <input type="date" className="kontrol-dalam" value={tanggal} max={tglLokal()} onChange={(e) => e.target.value && setTanggal(e.target.value)} />
        </label>
        <SaringHp><select className="kontrol" value={sesi} onChange={(e) => setSesi(e.target.value)} aria-label="Sesi">
          <option value="">Semua sesi</option>{unik((baris || []).map((b) => b.slot)).map((s) => <option key={s} value={s}>{namaSesi(s)}</option>)}
        </select>
        <select className="kontrol" value={marhalah} onChange={(e) => setMarhalah(e.target.value)} aria-label="Marhalah">
          <option value="">Semua marhalah</option>{unik((baris || []).map((b) => b.marhalah)).map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="kontrol" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Semua status</option><option value="terkirim">Terkirim</option><option value="gagal">Gagal</option><option value="belum">Belum dikirim</option>
        </select></SaringHp>
      </div></div>

      {baris === null ? <LoadingState rows={4} label="Memuat ringkasan…" /> : tampil.length === 0
        ? <EmptyState title="Tidak ada sesi" description="Belum ada sesi halaqah aktif yang cocok dengan filter." />
        : (
          <div className="wadah-tabel">
            <Toolbar kiri={<>{ada} ringkasan pada tanggal ini{gagal > 0 && <> · <span className="text-red-700">{gagal} gagal</span></>}</>}>
              <button type="button" className="btn btn-primary btn-sm" disabled={!p.terpilih.length || mengirim || !set?.harian_chat_id}
                onClick={() => kirimBanyak(tampil.filter((b) => p.ada(kunci(b))).map((b) => ({ b })))}>
                <RefreshCw /> {mengirim ? 'Mengirim…' : `Kirim ${p.terpilih.length} yang dipilih`}
              </button>
            </Toolbar>
            <div><TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="w-10"><CekSemua p={p} kosong={!bolehIds.length} /></th><th>Sesi</th><th>Marhalah</th><th>Kehadiran</th><th>Tidak hadir</th><th>Status</th><th className="w-24"></th></tr></thead>
              <tbody>
                {tampil.map((b) => {
                  const st = statusBaris(b);
                  const tdk = b.rincian.filter((r) => !r.hadir || r.kode === 'terlambat');
                  return (
                    <tr key={kunci(b)}>
                      <td data-label=""><Checkbox checked={p.ada(kunci(b))} disabled={b.total === 0} onChange={(v) => p.ubah(kunci(b), v)} /></td>
                      <td data-label="Sesi" className="whitespace-nowrap"><span className="font-medium text-slate-900">{b.sesi}{b.kiriman ? ` · ${jamPendek(b.kiriman.sent_at || b.kiriman.created_at)}` : ''}</span></td>
                      <td data-label="Marhalah">{b.marhalah || 'Semua'}</td>
                      <td data-label="Kehadiran" className="whitespace-nowrap">{b.total ? `${b.hadir}/${b.total} · ${String(Math.round((1000 * b.hadir) / b.total) / 10).replace('.', ',')}%` : '–'}</td>
                      <td data-label="Tidak hadir">{b.total === 0 ? 'Absensi belum disimpan' : tdk.length ? tdk.map((r) => `${r.nama} ${r.n}`).join(' · ') : 'Semua hadir'}</td>
                      <td data-label="Status"><StatusBadge label={st.label} tone={st.tone} /></td>
                      <td data-label="">{b.total > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLihat({ b, teks: b.pesan })}><Eye /> Lihat</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TabelUrut></div>
          </div>
        )}

      {lihat && (
        <Modal isOpen onClose={() => setLihat(null)} title={`Ringkasan ${lihat.b.sesi}${lihat.b.marhalah ? ` · ${lihat.b.marhalah}` : ''}`} maxWidth="xl">
          <div className="space-y-4">
            <div>
              <label className="field-label" htmlFor="isi-ringkasan">Isi pesan</label>
              <textarea id="isi-ringkasan" className="field leading-relaxed" rows={18} maxLength={4000} value={lihat.teks}
                onChange={(e) => setLihat({ ...lihat, teks: e.target.value })} />
              <p className="field-bantuan">Pesan ini dibuat dari absensi terbaru. Ubah bila perlu, lalu kirim ke grup.</p>
            </div>
            <div className="kaki-dialog flex-wrap">
              <button type="button" className="btn btn-secondary" onClick={() => setLihat(null)}>Batal</button>
              <button type="button" className="btn btn-primary" disabled={mengirim || !set?.harian_chat_id}
                onClick={() => kirimBanyak([{ b: lihat.b, teks: lihat.teks !== lihat.b.pesan ? lihat.teks : undefined }])}>
                <Send /> Kirim ke grup
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default TabHarian;

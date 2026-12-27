/** Tab Pengaturan: bot, jenis pesan aktif, templat pesan per jenis. */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Link2, RotateCcw, Send } from 'lucide-react';
import { StatusBadge, Switch } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { supabase } from '../../../lib/supabaseClient';
import { SupportSessionStore } from '../../../lib/permissions';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { TEMPLATE_BAWAAN, VARIABEL, contohVariabel, renderTemplate, variabelTakDikenal, type JenisPesan } from '../../../lib/telegramPesan';
import { rpc, type KonteksTab, type PengaturanTelegram } from './bersama';
import { HARI, hariKirimDariAkhir, hariAkhirDariKirim, teksTerakhirBerjalan, type StatusTugas } from '../../../lib/jadwalTelegram';


const JENIS: { k: JenisPesan; t: string; kolom: 'setoran_template' | 'mingguan_template' | 'periode_template' }[] = [
  { k: 'setoran', t: 'Setoran', kolom: 'setoran_template' },
  { k: 'mingguan', t: 'Kehadiran mingguan', kolom: 'mingguan_template' },
  { k: 'periode', t: 'Progres periode', kolom: 'periode_template' },
];

const TabPengaturan: React.FC<KonteksTab> = ({ set, simpanSet, siap, muatStatus }) => {
  const { appSettings } = useSupabaseData();
  const username = (appSettings.find((s: any) => s.key === 'TELEGRAM_BOT_USERNAME')?.value || '').trim().replace(/^@/, '');
  const [jenis, setJenis] = useState<JenisPesan>('setoran');
  const kolom = JENIS.find((j) => j.k === jenis)!.kolom;
  const [teks, setTeks] = useState('');
  useEffect(() => { if (set) setTeks(set[kolom]); }, [set, kolom]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const [menyambung, setMenyambung] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const kotor = Boolean(set) && teks !== set![kolom];
  const [statusTugas, setStatusTugas] = useState<StatusTugas | null>(null);
  useEffect(() => {
    let aktif = true;
    rpc<StatusTugas>('rpc_tugas_harian_status').then((d) => { if (aktif) setStatusTugas(d || {}); }).catch(() => { if (aktif) setStatusTugas({}); });
    return () => { aktif = false; };
  }, []);
  const asing = variabelTakDikenal(teks, jenis);

  const sisipkan = (v: string) => {
    const el = ref.current;
    const pos = el ? el.selectionStart : teks.length;
    setTeks(`${teks.slice(0, pos)}{${v}}${teks.slice(el ? el.selectionEnd : pos)}`);
    setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = pos + v.length + 2; } }, 0);
  };
  const simpanTemplat = async () => {
    if (teks.trim().length < 5) { NotificationStore.addNotification('Templat terlalu pendek.', 'error'); return; }
    setMenyimpan(true);
    await simpanSet({ [kolom]: teks } as Partial<PengaturanTelegram>, 'Templat disimpan.');
    setMenyimpan(false);
  };
  const sambungkan = async () => {
    setMenyambung(true);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch('/api/telegram-webhook/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data?.session?.access_token || ''}` },
        body: JSON.stringify({ webhookUrl: `${window.location.origin}/api/telegram-webhook`, organizationId: SupportSessionStore.getSession()?.organizationId || undefined }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`);
      NotificationStore.addNotification('Bot tersambung. Wali sekarang bisa menautkan dengan mengirim kode ke bot.', 'success');
      muatStatus();
    } catch (e) { tampilkanError(e, 'Gagal menyambungkan bot'); }
    finally { setMenyambung(false); }
  };
  const tesKirim = async () => {
    const r = await kirimAntrianSekarang({ tunggu: true });
    NotificationStore.addNotification(r.ok ? `Pengirim aktif. ${r.data?.terkirim ?? 0} pesan terkirim dari antrian.` : (r.error || 'Pengirim tidak menjawab.'), r.ok ? 'success' : 'error');
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="card">
        <div className="card-header">
          <h3 className="judul-bagian">Bot Telegram</h3>
          <p className="keterangan">Token disimpan di server dan tidak pernah dikirim ke browser.</p>
        </div>
        <div className="card-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
            <div>
              <div className="text-sm font-medium text-slate-900">{username ? `@${username}` : 'Username bot belum diisi'}</div>
              <div className="keterangan">{siap ? 'Token aktif · pengiriman lewat Edge Function kirim-telegram' : 'Token bot belum diatur atau dinonaktifkan'}</div>
            </div>
            <StatusBadge label={siap ? 'Aktif' : 'Belum aktif'} tone={siap ? 'success' : 'warning'} dot />
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/app/settings/integrations" className="btn btn-secondary">{siap ? 'Ganti token' : 'Atur token'}</Link>
            <button type="button" className="btn btn-secondary" disabled={!siap || menyambung} onClick={sambungkan}><Link2 /> {menyambung ? 'Menyambungkan…' : 'Sambungkan penautan wali'}</button>
            <button type="button" className="btn btn-ghost" disabled={!siap} onClick={tesKirim}><Send /> Tes pengiriman</button>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-sm font-medium text-slate-900">Tugas otomatis harian</div>
            <div className="keterangan">Setiap hari pukul 06.00 · Terakhir berjalan: {teksTerakhirBerjalan(statusTugas)}</div>
          </div>
          <p className="field-bantuan">Sambungkan penautan sekali setelah token disimpan atau diganti, agar wali bisa mengirim kode santri ke bot.</p>
        </div>
      </div>
      <div className="card">
        <div className="card-header">
          <h3 className="judul-bagian">Jenis pesan</h3>
          <p className="keterangan">Matikan jenis yang tidak ingin dikirim.</p>
        </div>
        <div className="card-body space-y-4">
          <Switch checked={Boolean(set?.setoran_aktif)} disabled={!set} onChange={(v) => simpanSet({ setoran_aktif: v })} label="Setoran" description="Otomatis ke wali setiap setoran disimpan." />
          <Switch checked={Boolean(set?.harian_aktif)} disabled={!set} onChange={(v) => simpanSet({ harian_aktif: v })} label="Ringkasan harian" description="Otomatis ke grup setiap absensi satu sesi lengkap disimpan." />
          <Switch checked={Boolean(set?.mingguan_aktif)} disabled={!set} onChange={(v) => simpanSet({ mingguan_aktif: v })} label="Kehadiran mingguan" description="Dikirim manual oleh Admin dari tabnya." />
          <div className="space-y-2">
            <Switch checked={Boolean(set?.mingguan_otomatis)} disabled={!set || !set.mingguan_aktif} onChange={(v) => simpanSet({ mingguan_otomatis: v })}
              label="Kehadiran mingguan otomatis" description="Kirim ke semua wali yang tersambung, 7 hari sampai kemarin." />
            {set?.mingguan_aktif && set.mingguan_otomatis && (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <span>Setiap</span>
                <select className="field h-9 w-auto" aria-label="Hari kirim mingguan" value={hariKirimDariAkhir(set.mingguan_hari ?? 5)}
                  onChange={(e) => simpanSet({ mingguan_hari: hariAkhirDariKirim(Number(e.target.value)) }, 'Hari kirim disimpan.')}>
                  {HARI.map((h, i) => <option key={h} value={i}>{h}</option>)}
                </select>
                <span>pukul 06.00</span>
              </div>
            )}
          </div>
          <Switch checked={Boolean(set?.periode_aktif)} disabled={!set} onChange={(v) => simpanSet({ periode_aktif: v })} label="Progres periode" description="Dikirim manual oleh Admin dari tabnya." />
          <Switch checked={Boolean(set?.periode_otomatis)} disabled={!set || !set.periode_aktif} onChange={(v) => simpanSet({ periode_otomatis: v })}
            label="Progres periode otomatis" description="Kirim langsung ke wali saat musammi' mengirim form periode." />
        </div>
      </div>
      <div className="card lg:col-span-2">
        <div className="card-header">
          <h3 className="judul-bagian">Templat pesan</h3>
          <p className="keterangan">Klik variabel untuk menyisipkannya. Variabel diganti dengan data santri saat dikirim.</p>
        </div>
        <div className="card-body grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <select className="field" value={jenis} onChange={(e) => setJenis(e.target.value as JenisPesan)} aria-label="Jenis templat">
              {JENIS.map((j) => <option key={j.k} value={j.k}>{j.t}</option>)}
            </select>
            <div className="flex flex-wrap gap-1.5">
              {VARIABEL[jenis].map((v) => <button key={v.nama} type="button" title={v.ket} className="badge badge-netral min-h-9 px-2.5 sm:min-h-0" onClick={() => sisipkan(v.nama)}>{`{${v.nama}}`}</button>)}
            </div>
            <textarea ref={ref} className="field leading-relaxed" rows={14} maxLength={2000} value={teks} onChange={(e) => setTeks(e.target.value)} />
            {asing.length > 0 && <p className="field-bantuan text-amber-700">Variabel tidak dikenal (tampil apa adanya): {asing.map((a) => `{${a}}`).join(', ')}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setTeks(TEMPLATE_BAWAAN[jenis])}><RotateCcw /> Kembalikan ke bawaan</button>
              <button type="button" className="btn btn-primary" disabled={!kotor || menyimpan} onClick={simpanTemplat}>{menyimpan ? 'Menyimpan…' : 'Simpan templat'}</button>
            </div>
          </div>
          <div>
            <span className="field-label">Contoh hasil</span>
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 font-sans">{renderTemplate(teks, contohVariabel(jenis))}</pre>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TabPengaturan;

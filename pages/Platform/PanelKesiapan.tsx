// Paket 11 · Konsol Superadmin › Audit & kesehatan: status migrasi database, galat aplikasi, dan Asisten AI.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bot, Bug, CheckCircle2, CircleHelp, Database, RotateCcw, Save } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { pesanErrorRamah } from '../../lib/pesanError';
import { DAFTAR_MIGRASI } from '../../lib/daftarMigrasi';
import { KUNCI_KUOTA_AI, KUNCI_PANDUAN_AI, KUOTA_AI_BAWAAN, PANDUAN_BAWAAN, type KuotaAi } from '../../lib/panduanAsisten';
import { Checkbox, StatCard } from '../../components/ui/SaaSPrimitives';
import { SpinnerRing } from '../../components/ui/IndikatorMuat';
import { konfirmasi } from '../../components/ui/Konfirmasi';
import TabelUrut from '../../components/ui/TabelUrut';

type Tab = 'migrasi' | 'galat' | 'ai';
interface BarisMigrasi { nama: string; status: 'tercatat' | 'terdeteksi' | 'tidak_terdeteksi' | 'belum'; dijalankan_pada: string | null; cara: string | null }
interface Galat { pesan: string; halaman: string | null; jumlah: number; pengguna: number; lembaga: string; terakhir: string; stack: string | null; perangkat: string | null }
interface RingkasAi {
  total: { permintaan: number; token_masuk: number; token_keluar: number; galat: number; ditolak: number; pengguna: number };
  harian: { tanggal: string; permintaan: number; token: number; galat: number }[];
  lembaga: { nama: string; permintaan: number; token: number; pengguna: number }[];
  pengguna: { nama: string; lembaga: string; peran: string; permintaan: number; token: number; terakhir: string }[];
}

const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw error;
  return data as T;
};
const waktu = (t?: string | null) => (t ? new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
const angka = (n: number) => Number(n || 0).toLocaleString('id-ID');
const belumAdaTabel = (e: unknown) => { const g = (e || {}) as { message?: string; code?: string }; return /does not exist|42883|42P01|PGRST202|Could not find the function/i.test(String(g.message || g.code || e)); };

const LABEL_MIGRASI: Record<BarisMigrasi['status'], { label: string; kelas: string }> = {
  tercatat: { label: 'Tercatat', kelas: 'badge-hijau' },
  terdeteksi: { label: 'Terdeteksi', kelas: 'badge-biru' },
  tidak_terdeteksi: { label: 'Tidak terdeteksi', kelas: 'badge-kuning' },
  belum: { label: 'Belum dijalankan', kelas: 'badge-merah' },
};

// Paket 31: status tugas otomatis harian (pg_cron 06.00 WIB)
interface StatusTugas { terjadwal?: boolean; terakhir?: string | null; galat?: string | null; pg_net?: boolean }
export function periksaTugasHarian(st: StatusTugas, sekarang = Date.now()): string | null {
  if (!st.terjadwal) return 'Tugas otomatis harian belum dijadwalkan. Aktifkan ekstensi pg_cron dan pg_net, lalu jalankan migrasi 2026_12_27_01_paket31_tugas_harian.sql.';
  if (!st.pg_net) return 'Ekstensi pg_net belum aktif, antrian pesan tidak disapu otomatis.';
  if (!st.terakhir) return 'Tugas otomatis harian belum pernah berjalan.';
  if (sekarang - new Date(st.terakhir).getTime() > 26 * 3600 * 1000) return `Tugas otomatis harian tidak berjalan lebih dari 26 jam (terakhir ${waktu(st.terakhir)}).`;
  if (st.galat) return `Tugas otomatis harian terakhir berjalan dengan galat: ${st.galat}`;
  return null;
}
const StatusTugasHarian: React.FC = () => {
  const [st, setSt] = useState<StatusTugas | null>(null);
  useEffect(() => { rpc<StatusTugas>('rpc_tugas_harian_status').then((d) => setSt(d || {})).catch(() => setSt(null)); }, []);
  if (!st) return null;
  const masalah = periksaTugasHarian(st);
  return (
    <div className={`flex items-start gap-2.5 rounded-lg border p-3 text-sm ${masalah ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
      {masalah ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />}
      <div>{masalah || <>Tugas otomatis harian berjalan normal (terakhir {waktu(st.terakhir)}).</>}</div>
    </div>
  );
};

// ---------------------------------------------------------------- Migrasi
const TabMigrasi: React.FC = () => {
  const [baris, setBaris] = useState<BarisMigrasi[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const muat = useCallback(async () => {
    setGalat(null);
    try {
      const db = await rpc<BarisMigrasi[]>('rpc_status_migrasi');
      const peta = new Map(db.map((r) => [r.nama, r]));
      const semua = [...new Set([...DAFTAR_MIGRASI, ...db.map((r) => r.nama)])].sort();
      setBaris(semua.map((n) => peta.get(n) || { nama: n, status: 'belum', dijalankan_pada: null, cara: null }));
    } catch (e) {
      setGalat(belumAdaTabel(e)
        ? 'Pemeriksa migrasi belum aktif. Jalankan migrasi 2026_12_09_02_kesiapan_produksi.sql di Supabase SQL Editor.'
        : pesanErrorRamah(e));
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const tandai = async (nama: string) => {
    if (!(await konfirmasi({ title: `Tandai ${nama} sudah dijalankan?`, description: 'Gunakan hanya bila Anda yakin file ini sudah dijalankan di database ini. Penandaan tercatat sebagai "manual".', confirmLabel: 'Tandai', tone: 'primary' }))) return;
    try { await rpc('rpc_tandai_migrasi', { p_nama: nama }); await muat(); NotificationStore.addNotification('Migrasi ditandai sudah dijalankan.', 'success'); }
    catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); }
  };

  if (galat) return <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{galat}</div>;
  if (!baris) return <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><SpinnerRing size="xs" /> Memeriksa database…</div>;
  const kurang = baris.filter((b) => b.status === 'belum' || b.status === 'tidak_terdeteksi');
  return (
    <div className="space-y-3">
      <StatusTugasHarian />
      <div className={`flex items-start gap-2.5 rounded-lg border p-3 text-sm ${kurang.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
        {kurang.length ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />}
        <div>{kurang.length
          ? <><b>{kurang.length} migrasi perlu diperiksa.</b> Jalankan file yang berstatus "Belum dijalankan" berurutan di Supabase SQL Editor. "Tidak terdeteksi" berarti penandanya tidak ditemukan; jalankan ulang file itu (aman, idempoten) atau tandai bila Anda yakin sudah.</>
          : <>Semua {baris.length} migrasi yang dibawa versi aplikasi ini sudah ada di database.</>}</div>
      </div>
      <div className="wadah-tabel max-h-[420px] overflow-auto">
        <TabelUrut className="tabel">
          <thead className="sticky top-0 bg-white"><tr><th className="text-left">File migrasi</th><th className="text-left">Status</th><th className="text-left">Dijalankan</th><th /></tr></thead>
          <tbody>{baris.map((b) => (
            <tr key={b.nama} className={b.status === 'belum' ? 'bg-red-50/40' : b.status === 'tidak_terdeteksi' ? 'bg-amber-50/40' : ''}>
              <td className="font-mono text-xs text-slate-700">{b.nama}</td>
              <td><span className={`badge ${LABEL_MIGRASI[b.status].kelas}`}>{LABEL_MIGRASI[b.status].label}</span></td>
              <td className="text-xs text-slate-500">{b.dijalankan_pada ? `${waktu(b.dijalankan_pada)}${b.cara === 'manual' ? ' · manual' : ''}` : b.status === 'terdeteksi' ? 'Sebelum pencatatan otomatis' : '–'}</td>
              <td className="text-right">{(b.status === 'tidak_terdeteksi' || b.status === 'belum') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => tandai(b.nama)}>Tandai sudah</button>}</td>
            </tr>
          ))}</tbody>
        </TabelUrut>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Galat aplikasi
const TabGalat: React.FC = () => {
  const [hari, setHari] = useState(7);
  const [data, setData] = useState<Galat[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [buka, setBuka] = useState<number | null>(null);
  useEffect(() => {
    setData(null); setGalat(null);
    rpc<Galat[]>('rpc_ringkasan_galat', { p_hari: hari }).then(setData)
      .catch((e) => setGalat(belumAdaTabel(e) ? 'Pencatatan galat belum aktif. Jalankan migrasi 2026_12_09_02_kesiapan_produksi.sql.' : pesanErrorRamah(e)));
  }, [hari]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Galat yang dialami pengguna di peramban. Galat yang sama dari halaman yang sama digabung.</p>
        <div className="tabs">{[1, 7, 30].map((h) => <button key={h} type="button" className={`tab ${hari === h ? 'tab-aktif' : ''}`} onClick={() => setHari(h)}>{h === 1 ? 'Hari ini' : `${h} hari`}</button>)}</div>
      </div>
      {galat ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{galat}</div>
        : !data ? <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><SpinnerRing size="xs" /> Memuat…</div>
        : data.length === 0 ? <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><CheckCircle2 size={18} /> Tidak ada galat tercatat pada rentang ini.</div>
        : (
          <div className="wadah-tabel max-h-[460px] overflow-auto">
            <TabelUrut className="tabel">
              <thead className="sticky top-0 bg-white"><tr><th className="text-left">Galat</th><th className="text-left">Halaman</th><th className="text-right">Kejadian</th><th className="text-right">Pengguna</th><th className="text-left">Lembaga</th><th className="text-left">Terakhir</th></tr></thead>
              <tbody>{data.map((g, i) => (
                <React.Fragment key={i}>
                  <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setBuka(buka === i ? null : i)}>
                    <td className="max-w-[360px] text-sm text-slate-800"><div className="line-clamp-2">{g.pesan}</div></td>
                    <td className="font-mono text-xs text-slate-500">{g.halaman || '–'}</td>
                    <td className="text-right tabular-nums">{angka(g.jumlah)}</td>
                    <td className="text-right tabular-nums">{angka(g.pengguna)}</td>
                    <td className="text-xs text-slate-600">{g.lembaga}</td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{waktu(g.terakhir)}</td>
                  </tr>
                  {buka === i && (
                    <tr><td colSpan={6} className="bg-slate-50">
                      <div className="space-y-1 text-xs text-slate-600"><div><b>Perangkat:</b> {g.perangkat || '–'}</div></div>
                      {g.stack && <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 text-[11px] text-slate-600 ring-1 ring-slate-200">{g.stack}</pre>}
                    </td></tr>
                  )}
                </React.Fragment>
              ))}</tbody>
            </TabelUrut>
          </div>
        )}
    </div>
  );
};

// ---------------------------------------------------------------- Asisten AI
const TabAi: React.FC = () => {
  const [hari, setHari] = useState(30);
  const [ringkas, setRingkas] = useState<RingkasAi | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [panduan, setPanduan] = useState('');
  const [panduanAsal, setPanduanAsal] = useState('');
  const [kuota, setKuota] = useState<KuotaAi>(KUOTA_AI_BAWAAN);
  const [kuotaAsal, setKuotaAsal] = useState<KuotaAi>(KUOTA_AI_BAWAAN);
  const [simpan, setSimpan] = useState(false);

  useEffect(() => {
    setRingkas(null); setGalat(null);
    rpc<RingkasAi>('rpc_ringkasan_ai', { p_hari: hari }).then(setRingkas)
      .catch((e) => setGalat(belumAdaTabel(e) ? 'Pencatatan pemakaian AI belum aktif. Jalankan migrasi 2026_12_09_02_kesiapan_produksi.sql.' : pesanErrorRamah(e)));
  }, [hari]);
  useEffect(() => {
    supabase.from('platform_konfigurasi' as never).select('kunci, nilai').in('kunci', [KUNCI_PANDUAN_AI, KUNCI_KUOTA_AI])
      .then(({ data }: { data: { kunci: string; nilai: Record<string, unknown> | null }[] | null }) => {
        const p = String(data?.find((r) => r.kunci === KUNCI_PANDUAN_AI)?.nilai?.teks || '') || PANDUAN_BAWAAN;
        const k = { ...KUOTA_AI_BAWAAN, ...(data?.find((r) => r.kunci === KUNCI_KUOTA_AI)?.nilai || {}) };
        setPanduan(p); setPanduanAsal(p); setKuota(k); setKuotaAsal(k);
      });
  }, []);

  const berubah = panduan !== panduanAsal || JSON.stringify(kuota) !== JSON.stringify(kuotaAsal);
  const simpanKonfig = async () => {
    setSimpan(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const isi = [
        { kunci: KUNCI_PANDUAN_AI, nilai: { teks: panduan.trim() === PANDUAN_BAWAAN.trim() ? '' : panduan }, diubah_pada: new Date().toISOString(), diubah_oleh: u.user?.id },
        { kunci: KUNCI_KUOTA_AI, nilai: kuota, diubah_pada: new Date().toISOString(), diubah_oleh: u.user?.id },
      ];
      const { error } = await supabase.from('platform_konfigurasi' as never).upsert(isi as never, { onConflict: 'kunci' });
      if (error) throw error;
      setPanduanAsal(panduan); setKuotaAsal(kuota);
      NotificationStore.addNotification('Pengaturan Asisten AI tersimpan. Berlaku paling lambat 5 menit lagi.', 'success');
    } catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); }
    finally { setSimpan(false); }
  };

  const maksHarian = useMemo(() => Math.max(1, ...(ringkas?.harian || []).map((h) => h.permintaan)), [ringkas]);
  const t = ringkas?.total;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Pemakaian Asisten AI oleh semua lembaga.</p>
        <div className="tabs">{[7, 30, 90].map((h) => <button key={h} type="button" className={`tab ${hari === h ? 'tab-aktif' : ''}`} onClick={() => setHari(h)}>{h} hari</button>)}</div>
      </div>
      {galat ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{galat}</div>
        : !ringkas ? <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><SpinnerRing size="xs" /> Memuat…</div>
        : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Pertanyaan" value={angka(t!.permintaan)} meta={`${angka(t!.pengguna)} pengguna`} />
              <StatCard label="Token dipakai" value={angka(t!.token_masuk + t!.token_keluar)} meta={`${angka(t!.token_masuk)} masuk · ${angka(t!.token_keluar)} keluar`} />
              <StatCard label="Gagal" value={angka(t!.galat)} tone={t!.galat ? 'warning' : 'success'} meta="Layanan AI menolak/terganggu" />
              <StatCard label="Ditolak kuota" value={angka(t!.ditolak)} tone={t!.ditolak ? 'warning' : 'neutral'} meta="Melewati batas harian" />
            </div>
            <div className="card p-4">
              <div className="mb-3 text-sm font-semibold text-slate-800">Pertanyaan per hari</div>
              {ringkas.harian.length === 0 ? <p className="text-sm text-slate-500">Belum ada pemakaian.</p> : (
                <div className="flex h-32 items-end gap-1" role="img" aria-label="Grafik pertanyaan per hari">
                  {ringkas.harian.map((h) => (
                    <div key={h.tanggal} className="group relative flex-1" style={{ height: '100%' }}>
                      <div className="absolute bottom-0 w-full rounded-t bg-blue-500" style={{ height: `${Math.max(3, (h.permintaan / maksHarian) * 100)}%` }} />
                      <div className="pointer-events-none absolute -top-8 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] text-white group-hover:block">
                        {h.tanggal}: {h.permintaan} pertanyaan
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="wadah-tabel"><TabelUrut className="tabel">
                <thead><tr><th className="text-left">Lembaga</th><th className="text-right">Pertanyaan</th><th className="text-right">Token</th><th className="text-right">Pengguna</th></tr></thead>
                <tbody>{ringkas.lembaga.length ? ringkas.lembaga.map((l) => <tr key={l.nama}><td>{l.nama}</td><td className="text-right tabular-nums">{angka(l.permintaan)}</td><td className="text-right tabular-nums">{angka(l.token)}</td><td className="text-right tabular-nums">{angka(l.pengguna)}</td></tr>)
                  : <tr><td colSpan={4} className="text-center text-sm text-slate-500">Belum ada data</td></tr>}</tbody>
              </TabelUrut></div>
              <div className="wadah-tabel"><TabelUrut className="tabel">
                <thead><tr><th className="text-left">Pengguna</th><th className="text-right">Pertanyaan</th><th className="text-left">Terakhir</th></tr></thead>
                <tbody>{ringkas.pengguna.length ? ringkas.pengguna.map((p, i) => <tr key={i}><td><div className="text-sm text-slate-800">{p.nama}</div><div className="text-xs text-slate-500">{p.lembaga} · {p.peran}</div></td><td className="text-right tabular-nums">{angka(p.permintaan)}</td><td className="text-xs text-slate-500">{waktu(p.terakhir)}</td></tr>)
                  : <tr><td colSpan={3} className="text-center text-sm text-slate-500">Belum ada data</td></tr>}</tbody>
              </TabelUrut></div>
            </div>
          </>
        )}

      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Pengaturan Asisten AI</h3>
            <p className="mt-0.5 text-sm text-slate-500">Panduan adalah pengetahuan asisten tentang aplikasi. Perbarui bila ada fitur baru. Aturan keselamatan (tidak bisa melihat data, tidak mengarang) selalu ditambahkan otomatis.</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" disabled={!berubah || simpan} onClick={simpanKonfig}>{simpan ? <SpinnerRing size="xs" /> : <Save size={14} />} Simpan</button>
        </div>
        <div className="space-y-4 p-5">
          <Checkbox checked={kuota.aktif} onChange={(v) => setKuota({ ...kuota, aktif: v })} label="Asisten AI aktif" description="Matikan untuk menghentikan sementara di semua lembaga." />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="kontrol-label"><span>Batas per pengguna / hari</span><input type="number" min={1} max={500} className="kontrol-dalam" value={kuota.perPenggunaHarian} onChange={(e) => setKuota({ ...kuota, perPenggunaHarian: Math.max(1, Number(e.target.value) || 1) })} /></label>
            <label className="kontrol-label"><span>Batas per lembaga / hari</span><input type="number" min={1} max={5000} className="kontrol-dalam" value={kuota.perLembagaHarian} onChange={(e) => setKuota({ ...kuota, perLembagaHarian: Math.max(1, Number(e.target.value) || 1) })} /></label>
          </div>
          <label className="block space-y-1.5">
            <span className="flex items-center justify-between text-sm font-medium text-slate-700">Panduan asisten
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanduan(PANDUAN_BAWAAN)}><RotateCcw size={13} /> Kembalikan bawaan</button>
            </span>
            <textarea className="kontrol min-h-[320px] w-full font-mono text-xs leading-relaxed" value={panduan} onChange={(e) => setPanduan(e.target.value)} maxLength={20000} />
            <span className="block text-xs text-slate-500">{panduan.length.toLocaleString('id-ID')} / 20.000 karakter. Panduan yang lebih panjang memakai lebih banyak token di setiap pertanyaan.</span>
          </label>
        </div>
      </div>
    </div>
  );
};

const PanelKesiapan: React.FC = () => {
  const [tab, setTab] = useState<Tab>('migrasi');
  const TABS: [Tab, string, typeof Database][] = [['migrasi', 'Migrasi database', Database], ['galat', 'Galat aplikasi', Bug], ['ai', 'Asisten AI', Bot]];
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2"><CircleHelp size={18} className="text-slate-400" /><h2 className="text-base font-semibold text-slate-900">Kesiapan produksi</h2></div>
        <div className="tabs">{TABS.map(([k, l, I]) => <button key={k} type="button" className={`tab inline-flex items-center gap-1.5 ${tab === k ? 'tab-aktif' : ''}`} onClick={() => setTab(k)}><I size={14} /> {l}</button>)}</div>
      </div>
      <div className="p-5">{tab === 'migrasi' ? <TabMigrasi /> : tab === 'galat' ? <TabGalat /> : <TabAi />}</div>
    </div>
  );
};

export default PanelKesiapan;

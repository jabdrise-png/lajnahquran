/**
 * Analitik & Laporan — gambaran kehadiran santri untuk pimpinan dan koordinator.
 * Semua angka dihitung di server (rpc_analitik_absensi). Koreksi data dilakukan di Buku Absensi;
 * kirim ke wali lewat Laporan & Wali.
 */
import SaringHp from '../../components/ui/SaringHp';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { tampilkanError } from '../../lib/pesanError';
import { geserHari, tglLokal, useAnalitik, type FilterAnalitik } from './analitik/bersama';
import TabRingkasan from './analitik/TabRingkasan';
import TabKelas from './analitik/TabKelas';
import TabSesi from './analitik/TabSesi';

type Tab = 'ringkasan' | 'kelas' | 'sesi';
type Periode = 'bulan_ini' | 'bulan_lalu' | '30' | '7' | 'pilih';
const TAB: { k: Tab; l: string }[] = [{ k: 'ringkasan', l: 'Ringkasan' }, { k: 'kelas', l: 'Per kelas' }, { k: 'sesi', l: 'Per sesi' }];

function rentang(p: Periode, dari: string, sampai: string): [string, string] {
  const hariIni = tglLokal();
  const d = new Date();
  if (p === 'bulan_ini') return [tglLokal(new Date(d.getFullYear(), d.getMonth(), 1)), hariIni];
  if (p === 'bulan_lalu') return [tglLokal(new Date(d.getFullYear(), d.getMonth() - 1, 1)), tglLokal(new Date(d.getFullYear(), d.getMonth(), 0))];
  if (p === '30') return [geserHari(hariIni, -29), hariIni];
  if (p === '7') return [geserHari(hariIni, -6), hariIni];
  return [dari, sampai];
}

interface Props { onNavigate?: (page: string) => void }

const LaporanRekapPage: React.FC<Props> = ({ onNavigate }) => {
  const { allSantri, sessionSlots, halaqahTypes, halaqah: daftarHalaqah } = useSupabaseData() as unknown as {
    allSantri?: { marhalah?: string; kelas?: string; status?: string }[];
    sessionSlots?: { code: string; name: string; sort_order?: number; is_active?: boolean }[];
    halaqahTypes?: { name: string; sort_order?: number; is_active?: boolean }[];
    halaqah?: { jenis?: string | null }[];
  };
  const [params, setParams] = useSearchParams();
  const awal = params.get('tab');
  const [tab, setTab] = useState<Tab>(awal === 'kelas' ? 'kelas' : awal === 'sesi' || awal === 'waktu' ? 'sesi' : 'ringkasan');
  const [periode, setPeriode] = useState<Periode>('30');
  const [dari, setDari] = useState(geserHari(tglLokal(), -29));
  const [sampai, setSampai] = useState(tglLokal());
  const [marhalah, setMarhalah] = useState('');
  const [kelas, setKelas] = useState('');
  const [slot, setSlot] = useState('');
  const [jenis, setJenis] = useState('');
  const isiRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = params.get('tab');
    if (t === 'kelas' || t === 'sesi' || t === 'ringkasan') setTab(t);
  }, [params]);
  const gantiTab = (t: Tab) => {
    setTab(t);
    const n = new URLSearchParams(params);
    n.set('tab', t);
    setParams(n, { replace: true });
  };

  const [mulai, selesai] = rentang(periode, dari, sampai);
  const f: FilterAnalitik = { mulai, selesai, marhalah, kelas, slot, jenis };
  const { data, memuat, gagal, muat } = useAnalitik(f);
  const kosong = !!data && !data.status.some((s) => s.n > 0);

  const daftarMarhalah = useMemo(() => [...new Set((allSantri || []).map((s) => s.marhalah || '').filter(Boolean))].sort(), [allSantri]);
  const daftarKelas = useMemo(() => [...new Set((allSantri || []).filter((s) => !marhalah || s.marhalah === marhalah)
    .map((s) => s.kelas || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true })), [allSantri, marhalah]);
  const sesi = useMemo(() => (sessionSlots || []).filter((s) => s.is_active !== false).sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100)), [sessionSlots]);
  // Jenis halaqah: dari referensi lembaga, ditambah jenis yang dipakai halaqah tetapi belum ada di referensi
  const daftarJenis = useMemo(() => {
    const kunci = (x?: string | null) => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const hasil: string[] = [];
    [...(halaqahTypes || []).filter((t) => t.is_active !== false).sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100)).map((t) => t.name),
      ...(daftarHalaqah || []).map((h) => h.jenis || '')]
      .forEach((n) => { if (kunci(n) && !hasil.some((x) => kunci(x) === kunci(n))) hasil.push(String(n).trim()); });
    return hasil;
  }, [halaqahTypes, daftarHalaqah]);
  const namaSesi = useCallback((c: string) => sesi.find((s) => s.code === c)?.name || c, [sesi]);
  const urutSesi = useCallback((c: string) => sesi.find((s) => s.code === c)?.sort_order ?? 100, [sesi]);

  const keBuku = (nama?: string) => {
    try {
      sessionStorage.setItem('bukuAbsensi:rekap', JSON.stringify({ cari: nama || '', mulai, selesai }));
    } catch { /* abaikan */ }
    onNavigate?.('Buku Absensi');
  };

  const unduh = async () => {
    if (!isiRef.current) return;
    try {
      const { default: html2canvas } = await import('html2canvas');
      const kanvas = await html2canvas(isiRef.current, { scale: 2, backgroundColor: '#f8fafc' });
      const a = document.createElement('a');
      a.href = kanvas.toDataURL('image/png');
      a.download = `Analitik_${TAB.find((t) => t.k === tab)?.l.replace(/\s/g, '_')}_${mulai}_${selesai}.png`;
      a.click();
    } catch (e) {
      tampilkanError(e, 'Gagal membuat gambar');
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <PageHeader title="Analitik & Laporan"
        description="Gambaran kehadiran santri untuk pimpinan dan koordinator. Koreksi data dilakukan di Buku Absensi."
        actions={<button type="button" className="btn btn-secondary" onClick={unduh} disabled={!data}><Download /> Unduh PNG</button>} />

      <div className="tabs">
        {TAB.map((t) => <button key={t.k} type="button" className={`tab ${tab === t.k ? 'tab-aktif' : ''}`} onClick={() => gantiTab(t.k)}>{t.l}</button>)}
      </div>

      <div className="panel-filter">
        {/* Paket 29 (C4): di HP 2 kolom (Periode satu baris penuh), seperti Sesi Halaqah */}
        <div className={`grid-filter max-sm:grid-cols-2 ${daftarJenis.length > 1 ? 'xl:grid-cols-5' : ''}`}>
          <label className="kontrol-label max-sm:col-span-2"><span>Periode</span>
            <select className="kontrol-dalam" value={periode} onChange={(e) => setPeriode(e.target.value as Periode)}>
              <option value="30">30 hari terakhir</option>
              <option value="7">7 hari terakhir</option>
              <option value="bulan_ini">Bulan ini</option>
              <option value="bulan_lalu">Bulan lalu</option>
              <option value="pilih">Pilih tanggal</option>
            </select>
          </label>
          <SaringHp><label className="kontrol-label"><span>Marhalah</span>
            <select className="kontrol-dalam" value={marhalah} onChange={(e) => { setMarhalah(e.target.value); setKelas(''); }}>
              <option value="">Semua marhalah</option>
              {daftarMarhalah.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="kontrol-label"><span>Kelas</span>
            <select className="kontrol-dalam" value={kelas} onChange={(e) => setKelas(e.target.value)}>
              <option value="">Semua kelas</option>
              {daftarKelas.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="kontrol-label"><span>Sesi</span>
            <select className="kontrol-dalam" value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="">Semua sesi</option>
              {sesi.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </label>
          {daftarJenis.length > 1 && (
            <label className="kontrol-label"><span>Jenis halaqah</span>
              <select className="kontrol-dalam" value={jenis} onChange={(e) => setJenis(e.target.value)}>
                <option value="">Semua jenis</option>
                {daftarJenis.map((j) => <option key={j} value={j}>{j}</option>)}
              </select>
            </label>
          )}
          {periode === 'pilih' && (
            <>
              <label className="kontrol-label"><span>Dari</span><input type="date" className="kontrol-dalam" value={dari} max={sampai} onChange={(e) => setDari(e.target.value)} /></label>
              <label className="kontrol-label"><span>Sampai</span><input type="date" className="kontrol-dalam" value={sampai} min={dari} max={tglLokal()} onChange={(e) => setSampai(e.target.value)} /></label>
            </>
          )}</SaringHp>
        </div>
      </div>

      <div ref={isiRef}>
        {memuat && !data ? <LoadingState label="Menghitung analitik…" rows={6} /> : gagal ? (
          <ErrorState title="Analitik gagal dimuat" message="Periksa koneksi internet, lalu coba lagi." onRetry={muat} />
        ) : kosong ? (
          <EmptyState title="Belum ada absensi" description="Belum ada catatan absensi santri pada rentang dan filter ini."
            actionLabel={periode === '30' ? undefined : 'Lihat 30 hari terakhir'} onAction={() => setPeriode('30')} />
        ) : data && (
          <div className={memuat ? 'opacity-60 transition-opacity' : ''}>
            {tab === 'ringkasan' && <TabRingkasan d={data} f={f} namaSesi={namaSesi} urutSesi={urutSesi} keBuku={keBuku} />}
            {tab === 'kelas' && <TabKelas d={data} satuMarhalah={!!marhalah || daftarMarhalah.length <= 1} />}
            {tab === 'sesi' && <TabSesi d={data} f={f} keBuku={keBuku} />}
          </div>
        )}
      </div>
    </div>
  );
};

export default LaporanRekapPage;

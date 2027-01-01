/**
 * Editor Website v2: daftar blok (kiri) · pratinjau langsung, klik untuk mengedit (tengah) · isian blok (kanan).
 * Tab SEO & bagikan, Lainnya (tema, footer, halaman custom, halaman login), riwayat terbit, pustaka blok.
 * Data tetap satu konfigurasi JSON di cms_landing_page (sama dengan versi sebelumnya).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Icons from 'lucide-react';
import {
  ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, History, Laptop, MoreHorizontal, Plus, RotateCcw, Smartphone,
  Tablet, Trash2, Wand2,
} from 'lucide-react';
import { StatusBadge, Switch } from '../components/ui/SaaSPrimitives';
import { Modal } from '../components/ui/Dialog';
import { konfirmasi } from '../components/ui/Konfirmasi';
import { supabase } from '../lib/supabaseClient';
import { tampilkanError } from '../lib/pesanError';
import { NotificationStore } from '../lib/NotificationStore';
import { defaultLandingPageConfig, type LandingPageConfig, type SectionConfig } from '../types/landingPage';
import LandingPage from './LandingPage';
import { SKEMA, blokBaru, isianKosong, menuBlok, skemaDari } from './LandingPage.skema';
import { BidangIsian } from './WebsiteEditorPage.isian';
import { Panel1 } from './WebsiteEditorPage.panel';
import type { WebsiteEditorPageLogika } from './WebsiteEditorPage.logika';

type Tab = 'konten' | 'seo' | 'lainnya';
type Perangkat = 'laptop' | 'tablet' | 'hp';
const LEBAR: Record<Perangkat, number> = { laptop: 1280, tablet: 820, hp: 390 };
const salin = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const IkonBlok: React.FC<{ jenis: string; ukuran?: number }> = ({ jenis, ukuran = 15 }) => {
  const nama = skemaDari(jenis)?.ikon || 'Square';
  const C = (Icons as unknown as Record<string, React.FC<{ size?: number }>>)[nama] || Icons.Square;
  return <C size={ukuran} />;
};

const namaBlok = (sec: SectionConfig, semua: SectionConfig[]) => {
  const dasar = skemaDari(sec.type)?.nama || sec.type;
  const sejenis = semua.filter((s) => s.type === sec.type);
  const judul = String((sec.data || {}).eyebrow || '').trim();
  if (sejenis.length > 1) return judul ? `${dasar} · ${judul}` : `${dasar} ${sejenis.indexOf(sec) + 1}`;
  return judul && sec.type !== 'hero' ? judul : dasar;
};

// --------------------------------------------------------------------------- Pratinjau
const Pratinjau: React.FC<{ cfg: LandingPageConfig; perangkat: Perangkat; aktif: string | null; pilih: (id: string) => void }> = ({ cfg, perangkat, aktif, pilih }) => {
  const luar = useRef<HTMLDivElement>(null);
  const [lebarLuar, setLebarLuar] = useState(800);
  useEffect(() => {
    if (!luar.current) return;
    const ro = new ResizeObserver(([e]) => setLebarLuar(e.contentRect.width));
    ro.observe(luar.current);
    return () => ro.disconnect();
  }, []);
  // Gulir ke blok yang dipilih dari daftar
  useEffect(() => {
    if (!aktif || !luar.current) return;
    const el = luar.current.querySelector(`[data-blok="${aktif}"]`) as HTMLElement | null;
    if (!el) return;
    const bingkai = luar.current;
    const r = el.getBoundingClientRect();
    const b = bingkai.getBoundingClientRect();
    if (r.top < b.top || r.top > b.bottom - 80) bingkai.scrollBy({ top: r.top - b.top - 48, behavior: 'smooth' });
  }, [aktif, perangkat]);
  const lebar = LEBAR[perangkat];
  const skala = Math.min(1, (lebarLuar - 48) / lebar);
  return (
    <div ref={luar} className="relative min-w-0 flex-1 overflow-y-auto bg-slate-100">
      <div className="pointer-events-none sticky top-3 z-10 flex h-0 justify-center">
        <span className="h-7 rounded-full bg-white/95 px-3 py-1 text-xs text-slate-500 ring-1 ring-slate-200">Pratinjau langsung · klik blok untuk mengedit</span>
      </div>
      <div className="mx-auto my-12 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200" style={{ width: lebar, zoom: skala } as React.CSSProperties}>
        <LandingPage configOverrides={cfg} pilihBlok={pilih} blokAktif={aktif} />
      </div>
    </div>
  );
};

// --------------------------------------------------------------------------- Pustaka & Riwayat
const Pustaka: React.FC<{ buka: boolean; tutup: () => void; tambah: (jenis: string) => void; setelah?: string }> = ({ buka, tutup, tambah, setelah }) => {
  const [cari, setCari] = useState('');
  const daftar = SKEMA.filter((s) => !cari || `${s.nama} ${s.ket}`.toLowerCase().includes(cari.toLowerCase()));
  return (
    <Modal isOpen={buka} onClose={tutup} title="Tambah blok" description={setelah ? `Blok ditambahkan setelah "${setelah}". Isinya contoh, tinggal diganti.` : 'Isinya contoh, tinggal diganti.'} maxWidthClass="max-w-4xl">
      <input className="kontrol kontrol-cari mb-4" placeholder="Cari blok" value={cari} onChange={(e) => setCari(e.target.value)} autoFocus />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {daftar.map((s) => (
          <button key={s.jenis} type="button" onClick={() => tambah(s.jenis)} className="rounded-lg border border-slate-200 p-3 text-left hover:border-blue-400 hover:bg-blue-50/40">
            <div className="mb-2.5 flex h-16 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-slate-100"><IkonBlok jenis={s.jenis} ukuran={20} /></div>
            <p className="text-sm font-semibold text-slate-900">{s.nama}{['teks', 'galeri', 'video'].includes(s.jenis) && <span className="badge badge-biru ml-1.5">Baru</span>}</p>
            <p className="keterangan mt-0.5">{s.ket}</p>
          </button>
        ))}
      </div>
    </Modal>
  );
};

interface Versi { id: string; alasan: string | null; penerbit_nama: string | null; created_at: string; jumlah_blok: number }
const Riwayat: React.FC<{ buka: boolean; tutup: () => void; pulihkan: (cfg: LandingPageConfig, v: Versi) => void; lihat: (cfg: LandingPageConfig) => void }> = ({ buka, tutup, pulihkan, lihat }) => {
  const [daftar, setDaftar] = useState<Versi[] | null>(null);
  useEffect(() => {
    if (!buka) return;
    setDaftar(null);
    (supabase as unknown as { rpc: (f: string) => Promise<{ data: Versi[] | null; error: { code?: string; message: string } | null }> }).rpc('rpc_cms_riwayat')
      .then(({ data, error }) => {
        if (error) {
          setDaftar([]);
          if (!['42883', 'PGRST202'].includes(error.code || '')) tampilkanError(error, 'Gagal memuat riwayat');
          else NotificationStore.addNotification('Riwayat aktif setelah migrasi 2026_12_07_03 dijalankan.', 'info');
          return;
        }
        setDaftar(data || []);
      });
  }, [buka]);
  const ambil = async (id: string) => {
    const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { single: () => Promise<{ data: { config: LandingPageConfig } | null; error: unknown }> } } } })
      .from('cms_landing_revisions').select('config').eq('id', id).single();
    if (error || !data) { tampilkanError(error, 'Gagal memuat versi'); return null; }
    return data.config;
  };
  const waktu = (v: string) => new Date(v).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <Modal isOpen={buka} onClose={tutup} title="Riwayat terbit" description="Setiap kali diterbitkan, satu versi disimpan (50 terakhir). Pulihkan menjadi draft, periksa, lalu terbitkan ulang." maxWidthClass="max-w-2xl">
      {daftar === null ? <p className="keterangan py-6 text-center">Memuat…</p> : daftar.length === 0 ? (
        <p className="keterangan py-6 text-center">Belum ada riwayat. Versi tersimpan mulai terbit berikutnya.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {daftar.map((v, i) => (
            <li key={v.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{v.alasan || 'Tanpa keterangan'} {i === 0 && <StatusBadge label="Sedang tayang" tone="success" dot />}</p>
                <p className="keterangan">{waktu(v.created_at)} · {v.penerbit_nama || 'Superadmin'} · {v.jumlah_blok} blok</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const c = await ambil(v.id); if (c) lihat(c); }}><Eye size={14} /> Lihat</button>
              {i > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { const c = await ambil(v.id); if (c) pulihkan(c, v); }}><RotateCcw size={14} /> Pulihkan</button>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};

// --------------------------------------------------------------------------- SEO
const PanelSeo: React.FC<{ cfg: LandingPageConfig; ubah: (seo: LandingPageConfig['seo']) => void }> = ({ cfg, ubah }) => {
  const seo = cfg.seo || { title: '', description: '', ogImage: '' };
  const gambar = seo.ogImage || '/og-image.png';
  const set = (p: Partial<LandingPageConfig['seo']>) => ubah({ ...seo, ...p });
  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-5 py-6 lg:grid-cols-5">
      <section className="card lg:col-span-3">
        <div className="card-header"><div><h2 className="judul-bagian">Tampil di Google</h2><p className="keterangan mt-0.5">Ditulis ke HTML saat build, jadi langsung terbaca Google & WhatsApp. Setelah terbit, klik Redeploy di Vercel.</p></div></div>
        <div className="space-y-4 p-5">
          <div>
            <label className="field-label" htmlFor="seo-judul">Judul halaman</label>
            <input id="seo-judul" className="field" value={seo.title} onChange={(e) => set({ title: e.target.value })} />
            <p className={`field-bantuan ${seo.title.length > 60 ? 'text-amber-700' : ''}`}>{seo.title.length} dari 60 karakter disarankan{seo.title.length > 60 ? ' · sedikit terpotong di Google' : ''}</p>
          </div>
          <div>
            <label className="field-label" htmlFor="seo-desk">Deskripsi</label>
            <textarea id="seo-desk" className="field" rows={3} value={seo.description} onChange={(e) => set({ description: e.target.value })} />
            <p className={`field-bantuan ${seo.description.length > 160 ? 'text-amber-700' : ''}`}>{seo.description.length} dari 160 karakter</p>
          </div>
          <BidangIsian isian={{ k: 'ogImage', l: 'Gambar pratinjau (1200 × 630)', jenis: 'gambar' }} id="seo-gambar" nilai={seo.ogImage} ubah={(v) => set({ ogImage: v })} />
          <Switch checked={seo.indeks !== false} onChange={(v) => set({ indeks: v })} label="Izinkan Google mengindeks halaman depan" description="Halaman login & aplikasi selalu tidak diindeks." />
        </div>
      </section>
      <div className="space-y-5 lg:col-span-2">
        <section className="card">
          <div className="card-header"><h2 className="judul-bagian">Pratinjau Google</h2></div>
          <div className="p-5">
            <div className="mb-1 flex items-center gap-2"><img src="/logo-lajnah.png" alt="" className="h-7 w-7 rounded-full bg-slate-100 p-1" /><div><p className="text-sm text-slate-800">{cfg.theme.appName}</p><p className="text-xs text-slate-500">https://lajnahquran.web.id</p></div></div>
            <p className="text-base leading-snug text-blue-800">{seo.title.length > 60 ? `${seo.title.slice(0, 58)} ...` : seo.title || '(judul kosong)'}</p>
            <p className="mt-1 text-sm text-slate-600">{seo.description.length > 155 ? `${seo.description.slice(0, 152)} ...` : seo.description}</p>
          </div>
        </section>
        <section className="card overflow-hidden">
          <div className="card-header"><h2 className="judul-bagian">Pratinjau WhatsApp</h2></div>
          <div className="bg-slate-100 p-5">
            <div className="ml-auto max-w-[300px] rounded-lg bg-emerald-50 p-1.5 ring-1 ring-emerald-100">
              <div className="overflow-hidden rounded-lg bg-white">
                <img src={gambar} alt="" className="aspect-[1200/630] w-full object-cover" />
                <div className="p-2"><p className="text-sm font-semibold leading-snug text-slate-900">{seo.title}</p><p className="text-xs text-slate-500">lajnahquran.web.id</p></div>
              </div>
              <p className="px-1 pt-1 text-sm text-blue-700">https://lajnahquran.web.id</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

// --------------------------------------------------------------------------- Editor
export const EditorV2: React.FC<{ s: WebsiteEditorPageLogika }> = ({ s }) => {
  const { localConfig, setLocalConfig, draftConfig, publishedConfig, isDirty, hasDraftChanges, isSaving, isPublishing, handleSaveDraft,
    setPublishModalOpen, setResetConfirmOpen, lastDraftSavedAt, lastPublishedAt, formatShortTime, setStatusFeedback, setActiveTab, activeTab } = s;
  const cfg = localConfig as LandingPageConfig;
  const [tab, setTab] = useState<Tab>('konten');
  const [perangkat, setPerangkat] = useState<Perangkat>('laptop');
  const [aktif, setAktif] = useState<string | null>(null);
  /** Paket 38: di HP satu bagian editor tampil bergantian (blok / isian / pratinjau) */
  const [hpBagian, setHpBagian] = useState<'daftar' | 'isian' | 'lihat'>('daftar');
  const [pustaka, setPustaka] = useState(false);
  const [riwayat, setRiwayat] = useState(false);
  const [lihatVersi, setLihatVersi] = useState<LandingPageConfig | null>(null);
  const [menuBuka, setMenuBuka] = useState<string | null>(null);
  const [seret, setSeret] = useState<number | null>(null);

  useEffect(() => { if (cfg && !aktif && cfg.sections[0]) setAktif(cfg.sections[0].id); }, [cfg, aktif]);
  useEffect(() => { if (tab === 'lainnya' && !['theme', 'footer', 'custom_pages', 'login_page'].includes(activeTab)) setActiveTab('theme'); }, [tab, activeTab, setActiveTab]);

  const terbit = (publishedConfig || defaultLandingPageConfig) as LandingPageConfig;
  const berubah = useMemo(() => new Set((cfg?.sections || []).filter((sec) => {
    const lama = terbit.sections.find((x) => x.id === sec.id);
    return !lama || JSON.stringify(lama) !== JSON.stringify(sec);
  }).map((x) => x.id)), [cfg, terbit]);
  const jumlahBerubah = berubah.size + (cfg && terbit && (cfg.sections.length !== terbit.sections.length || JSON.stringify(cfg.seo) !== JSON.stringify(terbit.seo) || JSON.stringify(cfg.theme) !== JSON.stringify(terbit.theme) || JSON.stringify(cfg.footer) !== JSON.stringify(terbit.footer)) ? 1 : 0);

  if (!cfg) return null;
  const sections = cfg.sections;
  const sec = sections.find((x) => x.id === aktif) || null;
  const sk = sec ? skemaDari(sec.type) : undefined;

  const setSections = (n: SectionConfig[]) => { setStatusFeedback(null); setLocalConfig({ ...cfg, sections: n }); };
  const ubahData = (id: string, k: string, v: unknown) => setSections(sections.map((x) => (x.id === id ? { ...x, data: { ...x.data, [k]: v } } : x)));
  const pindah = (dari: number, ke: number) => {
    if (ke < 0 || ke >= sections.length || dari === ke) return;
    const n = [...sections];
    const [x] = n.splice(dari, 1);
    n.splice(ke, 0, x);
    setSections(n);
  };
  const tambah = (jenis: string) => {
    const b = blokBaru(jenis, sections);
    const i = aktif ? sections.findIndex((x) => x.id === aktif) + 1 : sections.length;
    const n = [...sections];
    n.splice(i, 0, b);
    setSections(n);
    setAktif(b.id);
    setPustaka(false);
  };
  const duplikat = (id: string) => {
    const i = sections.findIndex((x) => x.id === id);
    const b = blokBaru(sections[i].type, sections);
    const salinan = { ...b, data: { ...salin(sections[i].data), ...('menu' in (sections[i].data || {}) ? { menu: '' } : {}) } };
    const n = [...sections];
    n.splice(i + 1, 0, salinan);
    setSections(n);
    setAktif(salinan.id);
  };
  const hapus = async (id: string) => {
    const x = sections.find((y) => y.id === id);
    if (!x || !(await konfirmasi({ title: `Hapus blok "${namaBlok(x, sections)}"?`, description: 'Blok hilang dari draft. Versi yang sudah terbit tidak berubah sampai Anda menerbitkan lagi.', confirmLabel: 'Hapus', tone: 'danger' }))) return;
    setSections(sections.filter((y) => y.id !== id));
    setAktif(null);
  };
  const isiContoh = async (id: string) => {
    const x = sections.find((y) => y.id === id);
    const contoh = defaultLandingPageConfig.sections.find((y) => y.id === id || y.type === x?.type);
    if (!x || !contoh || !(await konfirmasi({ title: 'Kembalikan isi contoh?', description: 'Isi blok ini diganti isi contoh bawaan.', confirmLabel: 'Kembalikan', tone: 'primary' }))) return;
    setSections(sections.map((y) => (y.id === id ? { ...y, data: salin(contoh.data) } : y)));
  };
  const terapkanSemua = async () => {
    if (!(await konfirmasi({
      title: 'Terapkan isi contoh ke semua bagian?',
      description: 'Semua blok diganti dengan isi & urutan desain baru (14 blok). Angka pengguna, Testimoni, dan Garansi berisi data contoh sehingga tetap disembunyikan sampai Anda isi data asli. Tema, footer, SEO, dan halaman custom tidak berubah. Belum tayang sampai Anda menerbitkan.',
      confirmLabel: 'Terapkan', tone: 'primary',
    }))) return;
    setStatusFeedback(null);
    setLocalConfig({
      ...cfg,
      theme: { ...cfg.theme, navCta: cfg.theme.navCta ?? defaultLandingPageConfig.theme.navCta, logoUrl: cfg.theme.logoUrl || defaultLandingPageConfig.theme.logoUrl },
      footer: { ...defaultLandingPageConfig.footer, ...cfg.footer, teleponTampil: cfg.footer.teleponTampil || defaultLandingPageConfig.footer.teleponTampil },
      sections: salin(defaultLandingPageConfig.sections),
    });
    setAktif('hero');
    NotificationStore.addNotification('Isi contoh diterapkan ke draft. Periksa pratinjau, lalu Simpan draft atau Terbitkan.', 'success');
  };

  const kosong = sec ? isianKosong(sec) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Bar atas */}
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight text-slate-900">Editor Website · Halaman depan</p>
          <p className="keterangan">
            {lastDraftSavedAt ? `Draft tersimpan ${formatShortTime(lastDraftSavedAt)}` : 'Belum ada draft'}
            {lastPublishedAt ? ` · terbit terakhir ${formatShortTime(lastPublishedAt)}` : ''}
          </p>
        </div>
        {isDirty ? <StatusBadge label="Ada perubahan belum disimpan" tone="warning" dot />
          : hasDraftChanges ? <StatusBadge label={`${jumlahBerubah || ''} perubahan belum terbit`.trim()} tone="warning" dot />
          : <StatusBadge label="Sama dengan yang tayang" tone="success" dot />}
        <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
          {tab === 'konten' && (
            <div className="tabs hidden lg:inline-flex">
              {([['laptop', Laptop], ['tablet', Tablet], ['hp', Smartphone]] as const).map(([k, I]) => (
                <button key={k} type="button" aria-label={k} className={`tab ${perangkat === k ? 'tab-aktif' : ''}`} onClick={() => setPerangkat(k)}><I size={15} /></button>
              ))}
            </div>
          )}
          <div className="tabs">
            {([['konten', 'Konten'], ['seo', 'SEO & bagikan'], ['lainnya', 'Tema & lainnya']] as const).map(([k, l]) => (
              <button key={k} type="button" className={`tab ${tab === k ? 'tab-aktif' : ''}`} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRiwayat(true)}><History size={15} /> Riwayat</button>
          {isDirty && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResetConfirmOpen(true)}><RotateCcw size={15} /> Batalkan</button>}
          <button type="button" className="btn btn-secondary btn-sm" disabled={!isDirty || isSaving || isPublishing} onClick={handleSaveDraft}>{isSaving ? 'Menyimpan…' : 'Simpan draft'}</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={isPublishing || isSaving} onClick={() => setPublishModalOpen(true)}>Terbitkan</button>
        </div>
      </header>

      {tab === 'konten' && (
        <div className="border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
          <div className="tabs w-full">
            {([['daftar', 'Blok'], ['isian', 'Isian'], ['lihat', 'Pratinjau']] as const).map(([k, t]) => (
              <button key={k} type="button" className={`tab flex-1 ${hpBagian === k ? 'tab-aktif' : ''}`} onClick={() => setHpBagian(k)}>{t}</button>
            ))}
          </div>
        </div>
      )}
      {tab === 'konten' && (
        <div className="flex shrink-0 overflow-hidden" style={{ height: 'calc(100vh - 8.5rem)', minHeight: 520 }}>
          {/* Daftar blok */}
          <aside className={`${hpBagian === 'daftar' ? 'flex' : 'hidden'} w-full shrink-0 flex-col border-r border-slate-200 bg-white lg:flex lg:w-[260px]`}>
            <div className="border-b border-slate-200 p-3">
              <button type="button" className="btn btn-primary btn-sm w-full justify-center" onClick={() => setPustaka(true)}><Plus size={15} /> Tambah blok</button>
            </div>
            <p className="px-4 pb-1 pt-3 text-xs font-semibold text-slate-500">Blok halaman · {sections.length}</p>
            <ul className="flex-1 overflow-y-auto px-2 pb-3">
              {sections.map((x, i) => (
                <li key={x.id} draggable onDragStart={() => setSeret(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (seret !== null) pindah(seret, i); setSeret(null); }}
                  className={`relative flex items-center gap-2 rounded-lg px-2 py-2 text-sm ${aktif === x.id ? 'bg-blue-50 text-blue-800 ring-1 ring-blue-200' : 'text-slate-700 hover:bg-slate-50'}`}>
                  <GripVertical size={14} className="cursor-grab text-slate-300" />
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => { setAktif(x.id); setHpBagian('isian'); }}>
                    <span className={x.isVisible ? 'text-slate-500' : 'text-slate-300'}><IkonBlok jenis={x.type} /></span>
                    <span className={`truncate ${x.isVisible ? '' : 'text-slate-400 line-through'}`}>{namaBlok(x, sections)}</span>
                  </button>
                  {berubah.has(x.id) && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title="Berubah sejak terbit terakhir" />}
                  <button type="button" title={x.isVisible ? 'Sembunyikan' : 'Tampilkan'} className="btn-icon-kecil"
                    onClick={() => setSections(sections.map((y) => (y.id === x.id ? { ...y, isVisible: !y.isVisible } : y)))}>
                    {x.isVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button type="button" title="Lainnya" className="btn-icon-kecil" onClick={() => setMenuBuka(menuBuka === x.id ? null : x.id)}><MoreHorizontal size={14} /></button>
                  {menuBuka === x.id && (
                    <div className="absolute right-1 top-9 z-20 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg" onMouseLeave={() => setMenuBuka(null)}>
                      <button type="button" className="menu-item" onClick={() => { pindah(i, i - 1); setMenuBuka(null); }} disabled={i === 0}><ArrowUp size={14} className="mr-2" /> Naikkan</button>
                      <button type="button" className="menu-item" onClick={() => { pindah(i, i + 1); setMenuBuka(null); }} disabled={i === sections.length - 1}><ArrowDown size={14} className="mr-2" /> Turunkan</button>
                      <button type="button" className="menu-item" onClick={() => { duplikat(x.id); setMenuBuka(null); }}><Copy size={14} className="mr-2" /> Duplikat</button>
                      <button type="button" className="menu-item" onClick={() => { setMenuBuka(null); isiContoh(x.id); }}><RotateCcw size={14} className="mr-2" /> Isi contoh</button>
                      <button type="button" className="menu-item text-red-600" onClick={() => { setMenuBuka(null); hapus(x.id); }}><Trash2 size={14} className="mr-2" /> Hapus</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="space-y-2 border-t border-slate-200 p-3">
              <button type="button" className="btn btn-secondary btn-sm h-auto w-full justify-center whitespace-normal py-2 text-center" onClick={terapkanSemua}><Wand2 size={14} className="shrink-0" /> Terapkan isi contoh ke semua bagian</button>
              <p className="flex items-center gap-2 text-xs text-slate-500"><i className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Berubah sejak terbit terakhir</p>
            </div>
          </aside>

          <div className={`${hpBagian === 'lihat' ? 'flex' : 'hidden'} min-w-0 flex-1 lg:flex`}><Pratinjau cfg={cfg} perangkat={perangkat} aktif={aktif} pilih={(id) => { setAktif(id); setHpBagian('isian'); }} /></div>

          {/* Isian blok */}
          <aside className={`${hpBagian === 'isian' ? 'flex' : 'hidden'} w-full shrink-0 flex-col border-l border-slate-200 bg-white lg:flex lg:w-[380px]`}>
            {sec && sk ? (
              <>
                <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                  <span className="text-slate-500"><IkonBlok jenis={sec.type} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{namaBlok(sec, sections)}</p>
                    <p className="keterangan">{sk.nama} · {sk.ket}</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" title="Duplikat" onClick={() => duplikat(sec.id)}><Copy size={15} /></button>
                  <button type="button" className="btn btn-ghost btn-sm" title="Isi contoh" onClick={() => isiContoh(sec.id)}><RotateCcw size={15} /></button>
                  <button type="button" className="btn btn-ghost btn-sm text-red-600" title="Hapus" onClick={() => hapus(sec.id)}><Trash2 size={15} /></button>
                </div>
                <div className="flex-1 space-y-4 overflow-y-auto p-4">
                  <Switch checked={sec.isVisible} onChange={(v) => setSections(sections.map((y) => (y.id === sec.id ? { ...y, isVisible: v } : y)))}
                    label="Tampilkan blok" description={menuBlok(sec, sections) ? `Di menu atas: ${menuBlok(sec, sections)} · #${sec.id}` : `Tautan blok: #${sec.id}`} />
                  {kosong.length > 0 && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Wajib diisi: {kosong.join(', ')}</p>}
                  {sk.isian.filter((f) => !f.syarat || f.syarat(sec.data || {})).map((f) => (
                    <BidangIsian key={`${sec.id}-${f.k}`} isian={f} id={`blk-${sec.id}-${f.k}`} nilai={(sec.data || {})[f.k]}
                      galat={kosong.includes(f.l)} ubah={(v) => ubahData(sec.id, f.k, v)} />
                  ))}
                </div>
              </>
            ) : sec ? (
              <p className="keterangan p-5">Jenis blok "{sec.type}" belum dikenal editor ini.</p>
            ) : (
              <p className="keterangan p-5">Pilih blok di daftar kiri atau klik bagian di pratinjau.</p>
            )}
          </aside>
        </div>
      )}

      {tab === 'seo' && (
        <div className="flex-1 overflow-y-auto bg-slate-50 px-4">
          <PanelSeo cfg={cfg} ubah={(seo) => { setStatusFeedback(null); setLocalConfig({ ...cfg, seo }); }} />
        </div>
      )}

      {tab === 'lainnya' && (
        <div className="flex-1 overflow-y-auto bg-slate-50 px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="tabs">
              {([['theme', 'Tema & logo'], ['footer', 'Footer & kontak'], ['custom_pages', 'Halaman custom'], ['login_page', 'Halaman login']] as const).map(([k, l]) => (
                <button key={k} type="button" className={`tab ${activeTab === k ? 'tab-aktif' : ''}`} onClick={() => setActiveTab(k)}>{l}</button>
              ))}
            </div>
            {activeTab === 'theme' && (
              <section className="card p-5 space-y-4">
                <div>
                  <label className="field-label" htmlFor="tema-cta">Teks tombol di menu atas</label>
                  <input id="tema-cta" className="field" value={cfg.theme.navCta ?? ''} onChange={(e) => setLocalConfig({ ...cfg, theme: { ...cfg.theme, navCta: e.target.value } })} />
                  <p className="field-bantuan">Tautannya sama dengan tombol utama Hero. Kosongkan untuk menyembunyikan.</p>
                </div>
              </section>
            )}
            {activeTab === 'footer' && (
              <section className="card p-5">
                <label className="field-label" htmlFor="footer-telp">Nomor yang ditampilkan di footer</label>
                <input id="footer-telp" className="field" value={cfg.footer.teleponTampil ?? ''} onChange={(e) => setLocalConfig({ ...cfg, footer: { ...cfg.footer, teleponTampil: e.target.value } })} placeholder="0812-0000-0000" />
              </section>
            )}
            <div className="card overflow-hidden"><Panel1 s={s} /></div>
          </div>
        </div>
      )}

      <Pustaka buka={pustaka} tutup={() => setPustaka(false)} tambah={tambah} setelah={sec ? namaBlok(sec, sections) : undefined} />
      <Riwayat buka={riwayat} tutup={() => setRiwayat(false)} lihat={(c) => setLihatVersi(c)}
        pulihkan={async (c, v) => {
          if (!(await konfirmasi({ title: 'Pulihkan versi ini menjadi draft?', description: `Draft diganti versi "${v.alasan || 'tanpa keterangan'}". Belum tayang sampai Anda menerbitkan.`, confirmLabel: 'Pulihkan', tone: 'primary' }))) return;
          setLocalConfig(salin(c));
          setRiwayat(false);
          setAktif(null);
          NotificationStore.addNotification('Versi lama dipulihkan ke draft. Periksa, lalu Simpan draft atau Terbitkan.', 'success');
        }} />
      <Modal isOpen={!!lihatVersi} onClose={() => setLihatVersi(null)} title="Lihat versi" maxWidthClass="max-w-6xl">
        <div className="max-h-[75vh] overflow-y-auto rounded-lg ring-1 ring-slate-200">
          {lihatVersi && <div style={{ zoom: 0.6 } as React.CSSProperties}><LandingPage configOverrides={lihatVersi} /></div>}
        </div>
      </Modal>
      {draftConfig === null && null}
    </div>
  );
};

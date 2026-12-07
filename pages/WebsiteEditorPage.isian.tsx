/**
 * Editor Website v2 · isian blok yang dibuat otomatis dari skema (LandingPage.skema.ts).
 */
import React, { useRef, useState } from 'react';
import * as Icons from 'lucide-react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, GripVertical, Plus, Trash2, Upload } from 'lucide-react';
import { Switch } from '../components/ui/SaaSPrimitives';
import { supabase } from '../lib/supabaseClient';
import { tampilkanError } from '../lib/pesanError';
import type { Isian } from './LandingPage.skema';

type Nilai = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const IKON_UMUM = ['FileText', 'MessageCircle', 'Clock', 'LineChart', 'BookOpen', 'PenLine', 'Send', 'ShieldCheck', 'Users', 'Building2',
  'UserCog', 'History', 'KeyRound', 'Smartphone', 'Wallet', 'CalendarCheck', 'ClipboardList', 'Bell', 'Star', 'Heart', 'Zap', 'Target',
  'Award', 'BarChart3', 'CheckCircle2', 'Globe', 'Lock', 'Layers', 'Sparkles', 'Mic', 'BookOpenCheck', 'Landmark', 'HeartHandshake'];

const IkonLucide: React.FC<{ nama?: string; ukuran?: number }> = ({ nama, ukuran = 16 }) => {
  const C = (nama && (Icons as unknown as Record<string, React.FC<{ size?: number }>>)[nama]) || null;
  return C ? <C size={ukuran} /> : <span className="text-xs text-slate-400">?</span>;
};

/** Kecilkan gambar (sisi terpanjang ≤ 1600px) dan ubah ke WebP sebelum diunggah. */
async function kompres(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file);
  const skala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * skala);
  c.height = Math.round(bmp.height * skala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise<Blob>((ok) => c.toBlob((b) => ok(b || file), 'image/webp', 0.85));
}

const IsianGambar: React.FC<{ id: string; nilai: string; ubah: (v: string) => void }> = ({ id, nilai, ubah }) => {
  const [rusak, setRusak] = useState(false);
  const [unggah, setUnggah] = useState(false);
  const [info, setInfo] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const pinterest = /pinimg\.com|pinterest\./i.test(nilai || '');

  const pilihBerkas = async (f?: File) => {
    if (!f) return;
    setUnggah(true);
    try {
      const blob = await kompres(f);
      const ext = blob.type === 'image/webp' ? 'webp' : (f.name.split('.').pop() || 'png');
      const nama = `${Date.now()}-${f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'gambar'}.${ext}`;
      const { error } = await supabase.storage.from('landing').upload(nama, blob, { contentType: blob.type || f.type, upsert: false });
      if (error) throw new Error(/bucket/i.test(error.message)
        ? 'Tempat unggah gambar belum disiapkan (jalankan migrasi 2026_12_07_03). Sementara itu, tempel URL gambar.'
        : error.message);
      const { data } = supabase.storage.from('landing').getPublicUrl(nama);
      ubah(data.publicUrl);
      setRusak(false);
      setInfo(`${Math.round(blob.size / 1024)} KB · ${blob.type.replace('image/', '').toUpperCase()}`);
    } catch (e) {
      tampilkanError(e, 'Gagal mengunggah gambar');
    } finally {
      setUnggah(false);
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); pilihBerkas(e.dataTransfer.files?.[0]); }}
      className="space-y-2">
      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
        <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-slate-50 ring-1 ring-slate-200">
          {nilai && !rusak ? <img src={nilai} alt="" className="h-full w-full object-cover" onError={() => setRusak(true)} onLoad={() => setRusak(false)} />
            : <span className="text-xs text-slate-400">{rusak ? 'Gagal' : 'Kosong'}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-slate-900">{nilai ? nilai.split('/').pop() : 'Belum ada gambar'}</p>
          <p className="keterangan">{unggah ? 'Mengunggah…' : info || 'Seret gambar ke sini, atau tempel URL di bawah'}</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={unggah} onClick={() => fileRef.current?.click()}><Upload size={14} /> Unggah</button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pilihBerkas(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <input id={id} className="field" placeholder="https://… (ImgBB, Cloudinary, dsb.) atau /landing/nama.webp" value={nilai || ''}
        onChange={(e) => { setRusak(false); setInfo(''); ubah(e.target.value); }} />
      {pinterest && <p className="field-bantuan text-amber-700">Alamat Pinterest sering berubah atau diblokir di situs lain, dan gambarnya biasanya milik orang lain. Sebaiknya pakai ImgBB/Cloudinary atau unggah langsung.</p>}
      {rusak && nilai && <p className="field-bantuan text-red-700">Gambar tidak bisa dimuat dari alamat ini. Periksa tautannya.</p>}
    </div>
  );
};

const IsianDaftar: React.FC<{ isian: Isian[]; judulButir: string; namaButir: string; nilai: Nilai[]; ubah: (v: Nilai[]) => void; idDasar: string }> = ({ isian, judulButir, namaButir, nilai, ubah, idDasar }) => {
  const [buka, setBuka] = useState<number | null>(0);
  const [seret, setSeret] = useState<number | null>(null);
  const daftar = Array.isArray(nilai) ? nilai : [];
  const pindah = (dari: number, ke: number) => {
    if (ke < 0 || ke >= daftar.length || dari === ke) return;
    const n = [...daftar];
    const [x] = n.splice(dari, 1);
    n.splice(ke, 0, x);
    ubah(n);
    setBuka(ke);
  };
  const kosong = () => Object.fromEntries(isian.map((i) => [i.k, i.jenis === 'boolean' ? false : i.jenis === 'daftarTeks' ? [] : '']));
  return (
    <div className="space-y-2">
      {daftar.map((item, i) => {
        const terbuka = buka === i;
        return (
          <div key={i} draggable onDragStart={() => setSeret(i)} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (seret !== null) pindah(seret, i); setSeret(null); }}
            className={`rounded-lg border ${terbuka ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-center gap-1.5 px-2.5 py-2">
              <GripVertical size={14} className="cursor-grab text-slate-300" />
              <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setBuka(terbuka ? null : i)}>
                {terbuka ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronRight size={14} className="text-slate-500" />}
                <span className="truncate text-sm font-medium text-slate-800">{String(item?.[judulButir] || '').trim() || `${namaButir} ${i + 1}`}</span>
              </button>
              <button type="button" className="rounded p-1 text-slate-400 hover:bg-white disabled:opacity-30" title="Naikkan" disabled={i === 0} onClick={() => pindah(i, i - 1)}><ArrowUp size={13} /></button>
              <button type="button" className="rounded p-1 text-slate-400 hover:bg-white disabled:opacity-30" title="Turunkan" disabled={i === daftar.length - 1} onClick={() => pindah(i, i + 1)}><ArrowDown size={13} /></button>
              <button type="button" className="rounded p-1 text-slate-400 hover:bg-white" title="Duplikat" onClick={() => { const n = [...daftar]; n.splice(i + 1, 0, JSON.parse(JSON.stringify({ ...item, id: String(Date.now()) }))); ubah(n); setBuka(i + 1); }}><Copy size={13} /></button>
              <button type="button" className="rounded p-1 text-red-500 hover:bg-white" title="Hapus" onClick={() => { ubah(daftar.filter((_, j) => j !== i)); setBuka(null); }}><Trash2 size={13} /></button>
            </div>
            {terbuka && (
              <div className="space-y-3 border-t border-blue-100 p-3">
                {isian.filter((f) => !f.syarat || f.syarat(item || {})).map((f) => (
                  <BidangIsian key={f.k} isian={f} id={`${idDasar}-${i}-${f.k}`} nilai={item?.[f.k]}
                    ubah={(v) => ubah(daftar.map((x, j) => (j === i ? { ...x, [f.k]: v } : x)))} />
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="btn btn-ghost btn-sm px-0" onClick={() => { ubah([...daftar, { id: String(Date.now()), ...kosong() }]); setBuka(daftar.length); }}>
        <Plus size={14} /> Tambah {namaButir}
      </button>
    </div>
  );
};

export const BidangIsian: React.FC<{ isian: Isian; id: string; nilai: Nilai; ubah: (v: Nilai) => void; galat?: boolean }> = ({ isian, id, nilai, ubah, galat }) => {
  const j = isian.jenis;
  if (j === 'boolean') return <Switch checked={!!nilai} onChange={ubah} label={isian.l} description={isian.bantuan} />;
  const label = (
    <label htmlFor={id} className="field-label">
      {isian.l}{isian.wajib && <span className="text-red-600"> *</span>}
    </label>
  );
  let kontrol: React.ReactNode;
  if (j === 'teks' || j === 'tautan') {
    kontrol = <input id={id} className={`field ${galat ? 'border-red-400' : ''}`} value={nilai ?? ''} onChange={(e) => ubah(e.target.value)} placeholder={j === 'tautan' ? 'https://… atau #blok' : ''} />;
  } else if (j === 'paragraf') {
    kontrol = <textarea id={id} className={`field ${galat ? 'border-red-400' : ''}`} rows={Math.min(8, Math.max(2, String(nilai ?? '').length / 48 + 1))} value={nilai ?? ''} onChange={(e) => ubah(e.target.value)} />;
  } else if (j === 'daftarTeks') {
    const d: string[] = Array.isArray(nilai) ? nilai : [];
    kontrol = (
      <div className="space-y-1.5">
        {d.map((t, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <input className="field" value={t} onChange={(e) => ubah(d.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`${isian.l} ${i + 1}`} />
            <button type="button" className="rounded p-1.5 text-slate-400 hover:text-red-600" title="Hapus" onClick={() => ubah(d.filter((_, k) => k !== i))}><Trash2 size={14} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm px-0" onClick={() => ubah([...d, ''])}><Plus size={14} /> Tambah poin</button>
      </div>
    );
  } else if (j === 'gambar') {
    kontrol = <IsianGambar id={id} nilai={nilai || ''} ubah={ubah} />;
  } else if (j === 'ikon') {
    kontrol = (
      <div className="flex items-center gap-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-blue-700 ring-1 ring-slate-200"><IkonLucide nama={nilai} /></span>
        <input id={id} className="field" list="lq-ikon" value={nilai ?? ''} onChange={(e) => ubah(e.target.value.trim())} placeholder="mis. ShieldCheck" />
        <datalist id="lq-ikon">{IKON_UMUM.map((n) => <option key={n} value={n} />)}</datalist>
      </div>
    );
  } else if (typeof j === 'object' && 'pilihan' in j) {
    kontrol = (
      <select id={id} className="field" value={nilai ?? j.pilihan[0]?.v} onChange={(e) => ubah(e.target.value)}>
        {j.pilihan.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
      </select>
    );
  } else if (typeof j === 'object' && 'daftar' in j) {
    return (
      <div>
        <p className="field-label">{isian.l} · {Array.isArray(nilai) ? nilai.length : 0}</p>
        <IsianDaftar isian={j.daftar} judulButir={j.judulButir} namaButir={j.namaButir} nilai={nilai} ubah={ubah} idDasar={id} />
      </div>
    );
  }
  return (
    <div>
      {label}
      {kontrol}
      {isian.bantuan && <p className="field-bantuan">{isian.bantuan}</p>}
    </div>
  );
};

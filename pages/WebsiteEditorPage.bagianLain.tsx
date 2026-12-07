// Editor Website: urutan & tampil/sembunyi semua bagian, serta penyunting umum untuk bagian tambahan.
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { NAMA_BAGIAN, isiContohBagian, type LandingPageConfig, type SectionConfig } from '../types/landingPage';
import type { WebsiteEditorPageLogika } from './WebsiteEditorPage.logika';
import { konfirmasi } from '../components/ui/Konfirmasi';

const KELAS_INPUT =
  'w-full rounded-[10px] border border-[#E1E7EF] bg-white px-3 py-2 text-sm text-[#101828] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15';

/** Bagian yang diedit lewat penyunting umum ini (bagian inti punya tab sendiri). */
export const BAGIAN_UMUM = ['stats', 'comparison', 'steps', 'audience', 'security', 'guarantee', 'onboarding', 'faq', 'testimonials'];

const LABEL: Record<string, string> = {
  eyebrow: 'Label kecil di atas judul',
  title: 'Judul',
  description: 'Deskripsi',
  items: 'Daftar',
  rows: 'Baris perbandingan',
  value: 'Angka',
  label: 'Keterangan',
  icon: 'Ikon (nama ikon Lucide, mis. ShieldCheck)',
  bullets: 'Poin (satu per baris)',
  before: 'Sebelum',
  after: 'Sesudah',
  beforeLabel: 'Judul kolom sebelum',
  afterLabel: 'Judul kolom sesudah',
  when: 'Waktu',
  question: 'Pertanyaan',
  answer: 'Jawaban',
  quote: 'Kutipan',
  name: 'Nama',
  role: 'Peran & lembaga',
  testimonials: 'Testimoni',
};
const PANJANG = ['description', 'answer', 'quote'];
const labelDari = (k: string) => LABEL[k] || k;

const kosongkan = (v: any): any => {
  if (Array.isArray(v)) return [];
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'id' ? String(Date.now()) : kosongkan(x)]));
  if (typeof v === 'boolean') return false;
  return '';
};

const Bidang: React.FC<{ nama: string; nilai: any; ubah: (v: any) => void; id: string }> = ({ nama, nilai, ubah, id }) => {
  if (nama === 'id') return null;
  const label = (
    <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-[#101828]">
      {labelDari(nama)}
    </label>
  );
  if (typeof nilai === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-sm text-[#101828]">
        <input type="checkbox" checked={nilai} onChange={(e) => ubah(e.target.checked)} />
        {labelDari(nama)}
      </label>
    );
  }
  if (Array.isArray(nilai) && nilai.every((x) => typeof x === 'string')) {
    return (
      <div>
        {label}
        <textarea id={id} rows={Math.max(3, nilai.length + 1)} value={nilai.join('\n')} onChange={(e) => ubah(e.target.value.split('\n'))} className={KELAS_INPUT} />
      </div>
    );
  }
  if (Array.isArray(nilai)) {
    const contoh = nilai[0] || {};
    return (
      <div className="grid gap-3">
        <p className="text-xs font-semibold text-[#101828]">{labelDari(nama)}</p>
        {nilai.map((item, i) => (
          <div key={item?.id || i} className="rounded-[12px] border border-[#E1E7EF] bg-[#F8FAFC]/60 p-3.5 grid gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#667085]">#{i + 1}</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Naikkan" disabled={i === 0} onClick={() => { const n = [...nilai]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; ubah(n); }} className="rounded-md p-1 text-[#667085] hover:bg-white disabled:opacity-30"><ArrowUp size={14} /></button>
                <button type="button" aria-label="Turunkan" disabled={i === nilai.length - 1} onClick={() => { const n = [...nilai]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; ubah(n); }} className="rounded-md p-1 text-[#667085] hover:bg-white disabled:opacity-30"><ArrowDown size={14} /></button>
                <button type="button" aria-label="Hapus" onClick={() => ubah(nilai.filter((_, j) => j !== i))} className="rounded-md p-1 text-rose-600 hover:bg-white"><Trash2 size={14} /></button>
              </div>
            </div>
            {Object.keys(item || {}).map((k) => (
              <Bidang key={k} nama={k} id={`${id}-${i}-${k}`} nilai={item[k]} ubah={(v) => ubah(nilai.map((x, j) => (j === i ? { ...x, [k]: v } : x)))} />
            ))}
          </div>
        ))}
        <button type="button" onClick={() => ubah([...nilai, kosongkan(contoh)])} className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-[#BFDBFE] px-3 py-2 text-xs font-semibold text-[#1557D5] hover:bg-[#E7F0FF]">
          <Plus size={14} /> Tambah
        </button>
      </div>
    );
  }
  return (
    <div>
      {label}
      {PANJANG.includes(nama) || String(nilai ?? '').length > 70 ? (
        <textarea id={id} rows={3} value={nilai ?? ''} onChange={(e) => ubah(e.target.value)} className={KELAS_INPUT} />
      ) : (
        <input id={id} type="text" value={nilai ?? ''} onChange={(e) => ubah(e.target.value)} className={KELAS_INPUT} />
      )}
    </div>
  );
};

/** Tab "Bagian & urutan": tampil/sembunyi, urutan, dan kembalikan isi contoh. */
export const PanelUrutan: React.FC<{ s: WebsiteEditorPageLogika }> = ({ s }) => {
  const { localConfig, setLocalConfig, setStatusFeedback } = s;
  const cfg = localConfig as LandingPageConfig;
  const set = (sections: SectionConfig[]) => {
    setStatusFeedback(null);
    setLocalConfig({ ...cfg, sections });
  };
  const geser = (i: number, arah: -1 | 1) => {
    const n = [...cfg.sections];
    [n[i + arah], n[i]] = [n[i], n[i + arah]];
    set(n);
  };
  return (
    <div className="grid gap-2">
      <p className="text-xs text-[#667085] mb-1">
        Atur bagian mana yang tampil dan urutannya. Bagian berisi data contoh (angka pengguna, testimoni, garansi) sengaja disembunyikan sampai diisi data asli.
      </p>
      {cfg.sections.map((sec, i) => (
        <div key={sec.id} className="flex items-center gap-2 rounded-[12px] border border-[#E1E7EF] bg-white px-3 py-2.5">
          <input type="checkbox" aria-label={`Tampilkan ${NAMA_BAGIAN[sec.id] || sec.id}`} checked={sec.isVisible} onChange={(e) => set(cfg.sections.map((x) => (x.id === sec.id ? { ...x, isVisible: e.target.checked } : x)))} />
          <span className={`flex-1 text-sm font-medium ${sec.isVisible ? 'text-[#101828]' : 'text-[#98A2B3]'}`}>{NAMA_BAGIAN[sec.id] || sec.id}</span>
          <button type="button" title="Pakai isi contoh" onClick={async () => {
            const c = isiContohBagian(sec.id);
            if (!c) return;
            const ok = await konfirmasi({
              title: `Pakai isi contoh untuk "${NAMA_BAGIAN[sec.id] || sec.id}"?`,
              description: 'Isi bagian ini diganti isi contoh bawaan. Perubahan baru tersimpan setelah Anda menekan Simpan draft.',
              confirmLabel: 'Pakai isi contoh',
            });
            if (ok) {
              set(cfg.sections.map((x) => (x.id === sec.id ? { ...c, isVisible: x.isVisible } : x)));
            }
          }} className="rounded-md p-1.5 text-[#667085] hover:bg-[#F3F6FB]"><RotateCcw size={14} /></button>
          <button type="button" aria-label="Naikkan" disabled={i === 0} onClick={() => geser(i, -1)} className="rounded-md p-1.5 text-[#667085] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowUp size={14} /></button>
          <button type="button" aria-label="Turunkan" disabled={i === cfg.sections.length - 1} onClick={() => geser(i, 1)} className="rounded-md p-1.5 text-[#667085] hover:bg-[#F3F6FB] disabled:opacity-30"><ArrowDown size={14} /></button>
        </div>
      ))}
    </div>
  );
};

/** Tab "Konten lain": penyunting umum untuk bagian tambahan. */
export const PanelKontenLain: React.FC<{ s: WebsiteEditorPageLogika }> = ({ s }) => {
  const { localConfig, updateSectionData } = s;
  const cfg = localConfig as LandingPageConfig;
  const daftar = cfg.sections.filter((x) => BAGIAN_UMUM.includes(x.id));
  const [pilih, setPilih] = useState(daftar[0]?.id || '');
  const sec = daftar.find((x) => x.id === pilih);
  return (
    <div className="grid gap-4">
      <div>
        <label htmlFor="cms-bagian-lain" className="mb-1.5 block text-xs font-semibold text-[#101828]">Bagian</label>
        <select id="cms-bagian-lain" value={pilih} onChange={(e) => setPilih(e.target.value)} className={KELAS_INPUT}>
          {daftar.map((x) => (
            <option key={x.id} value={x.id}>{NAMA_BAGIAN[x.id] || x.id}{x.isVisible ? '' : ' (disembunyikan)'}</option>
          ))}
        </select>
      </div>
      {sec && Object.keys(sec.data || {}).map((k) => (
        <Bidang key={`${sec.id}-${k}`} nama={k} id={`cms-${sec.id}-${k}`} nilai={sec.data[k]} ubah={(v) => updateSectionData(sec.id, { [k]: v })} />
      ))}
    </div>
  );
};

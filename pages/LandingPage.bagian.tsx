// Bagian-bagian tambahan landing page (diatur lewat Editor Website).
import React, { useState } from 'react';
import * as Icons from 'lucide-react';
import { Check, ChevronDown, FileText, ShieldCheck, X } from 'lucide-react';
import type { SectionConfig } from '../types/landingPage';

/** Satu butir isi bagian (kartu, langkah, baris perbandingan, tanya jawab, angka). */
export interface Butir {
  icon?: string;
  title?: string;
  description?: string;
  bullets?: string[];
  when?: string;
  question?: string;
  answer?: string;
  value?: string;
  label?: string;
  before?: string;
  after?: string;
}
/** Isi umum bagian tambahan landing page. */
export interface DataBagian {
  eyebrow?: string;
  title?: string;
  description?: string;
  beforeLabel?: string;
  afterLabel?: string;
  items?: Butir[];
  rows?: Butir[];
}

const Ikon: React.FC<{ nama?: string; className?: string }> = ({ nama, className = 'w-5 h-5' }) => {
  const C = (nama && (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[nama]) || FileText;
  return <C className={`${className} flex-shrink-0`} />;
};

export const Judul: React.FC<{ eyebrow?: string; title?: string; description?: string; kiri?: boolean }> = ({ eyebrow, title, description, kiri }) => (
  <div className={`${kiri ? '' : 'text-center mx-auto'} max-w-[680px] mb-12 md:mb-16`}>
    {eyebrow && <p className="text-primary text-[13px] font-semibold tracking-wide uppercase mb-3">{eyebrow}</p>}
    {title && <h2 className="text-[28px] md:text-[38px] font-bold tracking-tight text-slate-900 leading-tight">{title}</h2>}
    {description && <p className="mt-4 text-[15px] md:text-[17px] text-slate-500 leading-relaxed">{description}</p>}
  </div>
);

const Stats: React.FC<{ d: DataBagian }> = ({ d }) => (
  <section className="py-14 bg-white border-y border-slate-100">
    <div className="max-w-[1200px] mx-auto px-6">
      {d.title && <p className="text-center text-[14px] text-slate-500 mb-8">{d.title}</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        {(d.items || []).map((it: Butir, i: number) => (
          <div key={i} className="text-center">
            <div className="text-[32px] md:text-[40px] font-extrabold tracking-tight text-slate-900">{it.value}</div>
            <div className="text-[13px] text-slate-500 mt-1">{it.label}</div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Perbandingan: React.FC<{ d: DataBagian }> = ({ d }) => (
  <section className="py-24 bg-slate-50">
    <div className="max-w-[1000px] mx-auto px-6">
      <Judul eyebrow={d.eyebrow} title={d.title} description={d.description} />
      <div className="grid md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 md:p-8">
          <h3 className="text-[15px] font-semibold text-slate-500 mb-5">{d.beforeLabel}</h3>
          <ul className="space-y-4">
            {(d.rows || []).map((r: Butir, i: number) => (
              <li key={i} className="flex items-start gap-3 text-[14px] text-slate-500">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><X className="w-3 h-3" strokeWidth={3} /></span>
                {r.before}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border-2 border-primary bg-white p-6 md:p-8 shadow-[0_8px_30px_rgba(21,87,213,0.08)]">
          <h3 className="text-[15px] font-semibold text-primary mb-5">{d.afterLabel}</h3>
          <ul className="space-y-4">
            {(d.rows || []).map((r: Butir, i: number) => (
              <li key={i} className="flex items-start gap-3 text-[14px] font-medium text-slate-800">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-white"><Check className="w-3 h-3" strokeWidth={3} /></span>
                {r.after}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  </section>
);

const Langkah: React.FC<{ d: DataBagian }> = ({ d }) => (
  <section id="cara-kerja" className="py-24 bg-white scroll-mt-20">
    <div className="max-w-[1200px] mx-auto px-6">
      <Judul eyebrow={d.eyebrow} title={d.title} description={d.description} />
      <div className="grid md:grid-cols-3 gap-5">
        {(d.items || []).map((it: Butir, i: number) => (
          <div key={i} className="rounded-2xl border border-slate-200/70 bg-slate-50/60 p-6">
            <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center text-[15px] font-bold mb-5">{i + 1}</div>
            <h3 className="text-[16px] font-semibold text-slate-900 mb-2">{it.title}</h3>
            <p className="text-[14px] text-slate-500 leading-relaxed">{it.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Kartu: React.FC<{ d: DataBagian; id?: string; latar: string; kolom: string }> = ({ d, id, latar, kolom }) => (
  <section id={id} className={`py-24 ${latar} scroll-mt-20`}>
    <div className="max-w-[1200px] mx-auto px-6">
      <Judul eyebrow={d.eyebrow} title={d.title} description={d.description} />
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${kolom} gap-5`}>
        {(d.items || []).map((it: Butir, i: number) => (
          <div key={i} className="rounded-2xl border border-slate-200/70 bg-white p-6 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center mb-5">
              <Ikon nama={it.icon} />
            </div>
            <h3 className="text-[16px] font-semibold text-slate-900 mb-1.5">{it.title}</h3>
            <p className="text-[14px] text-slate-500 leading-relaxed">{it.description}</p>
            {Array.isArray(it.bullets) && it.bullets.length > 0 && (
              <ul className="mt-4 space-y-2">
                {it.bullets.filter(Boolean).map((b: string, j: number) => (
                  <li key={j} className="flex items-start gap-2 text-[13px] text-slate-700">
                    <Check className="w-4 h-4 mt-0.5 text-primary flex-shrink-0" strokeWidth={2.5} />
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Garansi: React.FC<{ d: DataBagian }> = ({ d }) => (
  <section className="pb-24 -mt-8 bg-slate-50">
    <div className="max-w-[900px] mx-auto px-6">
      <div className="flex flex-col sm:flex-row items-start gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
        <div className="w-11 h-11 rounded-xl bg-white text-emerald-600 flex items-center justify-center shadow-sm"><ShieldCheck className="w-6 h-6" /></div>
        <div>
          <h3 className="text-[16px] font-semibold text-slate-900">{d.title}</h3>
          <p className="mt-1 text-[14px] text-slate-600 leading-relaxed">{d.description}</p>
        </div>
      </div>
    </div>
  </section>
);

const Mulai: React.FC<{ d: DataBagian }> = ({ d }) => (
  <section className="py-24 bg-white">
    <div className="max-w-[1200px] mx-auto px-6">
      <Judul eyebrow={d.eyebrow} title={d.title} description={d.description} />
      <ol className="grid sm:grid-cols-2 md:grid-cols-4 gap-5">
        {(d.items || []).map((it: Butir, i: number) => (
          <li key={i} className="relative rounded-2xl border border-slate-200/70 bg-slate-50/60 p-6">
            <span className="inline-flex rounded-full bg-primary-soft text-primary text-[12px] font-semibold px-3 py-1 mb-4">{it.when}</span>
            <h3 className="text-[16px] font-semibold text-slate-900 mb-1.5">{it.title}</h3>
            <p className="text-[14px] text-slate-500 leading-relaxed">{it.description}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const Tanya: React.FC<{ d: DataBagian }> = ({ d }) => {
  const [buka, setBuka] = useState<number | null>(0);
  return (
    <section id="tanya-jawab" className="py-24 bg-slate-50 scroll-mt-20">
      <div className="max-w-[800px] mx-auto px-6">
        <Judul eyebrow={d.eyebrow} title={d.title} description={d.description} />
        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {(d.items || []).map((it: Butir, i: number) => (
            <div key={i}>
              <button
                type="button"
                aria-expanded={buka === i}
                onClick={() => setBuka(buka === i ? null : i)}
                className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left text-[15px] font-semibold text-slate-900"
              >
                {it.question}
                <ChevronDown className={`w-5 h-5 text-slate-400 flex-shrink-0 transition-transform ${buka === i ? 'rotate-180' : ''}`} />
              </button>
              {buka === i && <p className="px-6 pb-5 -mt-1 text-[14px] text-slate-600 leading-relaxed">{it.answer}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

/** Menampilkan bagian tambahan sesuai jenisnya; null bila jenis tidak dikenal. */
export const BagianTambahan: React.FC<{ sec: SectionConfig }> = ({ sec }) => {
  const d: DataBagian = sec.data || {};
  switch (sec.type) {
    case 'stats':
      return <Stats d={d} />;
    case 'comparison':
      return <Perbandingan d={d} />;
    case 'steps':
      return <Langkah d={d} />;
    case 'audience':
      return <Kartu d={d} id="untuk-siapa" latar="bg-slate-50" kolom="lg:grid-cols-4" />;
    case 'security':
      return <Kartu d={d} latar="bg-white" kolom="lg:grid-cols-4" />;
    case 'guarantee':
      return <Garansi d={d} />;
    case 'onboarding':
      return <Mulai d={d} />;
    case 'faq':
      return <Tanya d={d} />;
    default:
      return null;
  }
};

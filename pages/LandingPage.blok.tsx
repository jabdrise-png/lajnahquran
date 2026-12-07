/**
 * Tampilan blok landing page (desain kanvas). Satu komponen per jenis blok; isinya dari CMS.
 * Data lama (sebelum v2) tetap didukung: kolom yang tidak ada memakai bentuk lamanya.
 */
import React from 'react';
import * as Icons from 'lucide-react';
import type { SectionConfig } from '../types/landingPage';
import { Centang, MockSetoran, PesanBot, VisualFitur } from './LandingPage.visual';

type D = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type AksiTautan = (link?: string) => void;

const WADAH = 'mx-auto max-w-[1180px] px-6';
const SEKSI = 'py-16 md:py-24';

const Ikon: React.FC<{ nama?: string }> = ({ nama }) => {
  const C = ((nama && (Icons as unknown as Record<string, React.FC<{ size?: number; color?: string; strokeWidth?: number }>>)[nama]) || Icons.FileText);
  return <C size={22} strokeWidth={2} />;
};

const Kepala: React.FC<{ d: D; tengah?: boolean; gelap?: boolean }> = ({ d, tengah, gelap }) => {
  if (!d.eyebrow && !d.title && !d.description) return null;
  return (
    <div className={`flex max-w-[760px] flex-col gap-3.5 ${tengah ? 'mx-auto items-center text-center' : ''}`}>
      {d.eyebrow && <span className={`text-[14px] font-semibold uppercase tracking-[.06em] ${gelap ? 'text-[#93b4f2]' : 'text-primary'}`}>{d.eyebrow}</span>}
      {d.title && <h2 className={`whitespace-pre-line text-[30px] font-bold leading-[1.15] tracking-[-0.02em] md:text-[40px] ${gelap ? 'text-white' : 'text-slate-900'}`}>{d.title}</h2>}
      {d.description && <p className="whitespace-pre-line text-[17px] leading-[1.65] text-slate-600 md:text-[18px]">{d.description}</p>}
    </div>
  );
};

const Poin: React.FC<{ isi?: string[]; besar?: boolean }> = ({ isi, besar }) => {
  const daftar = (isi || []).filter((x) => String(x || '').trim());
  if (!daftar.length) return null;
  return (
    <ul className={`m-0 flex list-none flex-col gap-2.5 p-0 text-slate-700 ${besar ? 'text-[16px]' : 'text-[15px]'}`}>
      {daftar.map((b, i) => <li key={i} className="flex gap-2.5 leading-[1.6]"><Centang /><span>{b}</span></li>)}
    </ul>
  );
};

const Tombol: React.FC<{ teks?: string; link?: string; utama?: boolean; besar?: boolean; aksi: AksiTautan; terang?: boolean }> = ({ teks, link, utama, besar, aksi, terang }) => {
  if (!teks?.trim()) return null;
  const ukuran = besar ? 'px-[26px] py-4 text-[17px]' : 'px-4 py-2.5 text-[15px]';
  const gaya = terang ? 'bg-white text-primary font-bold'
    : utama ? 'bg-primary text-white font-semibold hover:opacity-95' : 'border border-slate-300 bg-white font-medium text-slate-900 hover:bg-slate-50';
  return <button type="button" onClick={() => aksi(link)} className={`inline-flex items-center justify-center rounded-xl transition ${ukuran} ${gaya}`}>{teks}</button>;
};

// ---------------------------------------------------------------- blok
const Hero: React.FC<{ d: D; aksi: AksiTautan }> = ({ d, aksi }) => {
  const baris = String(d.headline || '').split('\n');
  const sorot = d.sorotBarisAkhir !== false && baris.length > 1;
  const gambar = d.gambar || (Array.isArray(d.heroImages) ? d.heroImages[0] : '');
  const visual = d.visual || (gambar ? 'gambar' : 'mockup');
  return (
    <section className="border-b border-slate-200 bg-slate-50">
      <div className={`${WADAH} flex flex-wrap items-center gap-14 pb-16 pt-12 md:pb-[88px] md:pt-20`}>
        <div className="flex min-w-0 flex-[1_1_500px] flex-col gap-[26px]">
          {d.badgeText && <span className="bg-primary-soft text-primary self-start rounded-full px-3.5 py-1.5 text-[14px] font-semibold">{d.badgeText}</span>}
          <h1 className="text-[38px] font-bold leading-[1.06] tracking-[-0.03em] text-slate-900 md:text-[56px]">
            {baris.map((b, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {sorot && i === baris.length - 1 ? <span className="text-primary">{b}</span> : b}
              </React.Fragment>
            ))}
          </h1>
          {d.subheadline && <p className="max-w-[580px] whitespace-pre-line text-[18px] leading-[1.6] text-slate-600 md:text-[20px]">{d.subheadline}</p>}
          <div className="flex flex-wrap gap-3">
            <Tombol teks={d.buttonText} link={d.buttonLink} utama besar aksi={aksi} />
            <Tombol teks={d.secondaryButtonText} link={d.secondaryButtonLink || '#steps'} besar aksi={aksi} />
          </div>
          {Array.isArray(d.trustPoints) && d.trustPoints.some((t: string) => t?.trim()) && (
            <div className="flex flex-wrap gap-5 text-[15px] text-slate-600">
              {d.trustPoints.filter((t: string) => t?.trim()).map((t: string, i: number) => <span key={i} className="flex gap-1.5"><Centang />{t}</span>)}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-[1_1_440px] flex-wrap items-end justify-center gap-6">
          {visual === 'gambar' && gambar ? (
            <img src={gambar} alt="" className="w-full rounded-[20px] border border-slate-200 bg-white" />
          ) : (
            <>
              <MockSetoran />
              <div className="mb-7 flex flex-col gap-3.5">
                <span className="text-[13px] font-semibold text-slate-500">Beberapa detik kemudian</span>
                <PesanBot />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

const Angka: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-b border-slate-200 bg-white">
    <div className={`${WADAH} flex flex-wrap items-center justify-between gap-8 py-9`}>
      {d.title && <p className="max-w-[360px] text-[15px] text-slate-500">{d.title}</p>}
      <div className="flex flex-wrap gap-10">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i}><div className="text-[30px] font-bold text-slate-900">{x.value}</div><div className="text-[14px] text-slate-500">{x.label}</div></div>
        ))}
      </div>
    </div>
  </section>
);

const KartuIkon: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-5">
        {(d.features || d.items || []).map((x: D, i: number) => (
          <div key={x.id || i} className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-6">
            {x.icon && <span className="bg-primary-soft text-primary flex h-11 w-11 items-center justify-center rounded-xl"><Ikon nama={x.icon} /></span>}
            <h3 className="text-[18px] font-semibold text-slate-900">{x.title}</h3>
            <p className="whitespace-pre-line leading-[1.65] text-slate-600">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Perbandingan: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} tengah />
      <div className="mx-auto w-full max-w-[960px] overflow-hidden rounded-[20px] border border-slate-200 bg-white">
        <div className="grid grid-cols-2 font-semibold">
          <div className="px-5 py-[18px] text-slate-900">{d.beforeLabel}</div>
          <div className="bg-primary px-5 py-[18px] text-white">{d.afterLabel}</div>
        </div>
        {(d.rows || []).map((r: D, i: number) => (
          <div key={i} className="grid grid-cols-2 border-t border-slate-200">
            <div className="flex gap-2.5 px-5 py-4 text-slate-600"><Icons.X size={18} color="#dc2626" strokeWidth={2.5} className="mt-[3px] shrink-0" /><span>{r.before}</span></div>
            <div className="flex gap-2.5 bg-[#f5f8fe] px-5 py-4 text-slate-900"><Centang /><span>{r.after}</span></div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Langkah: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-3.5 rounded-[18px] border border-slate-200 bg-white p-7">
            <span className="bg-primary flex h-11 w-11 items-center justify-center rounded-xl text-[18px] font-bold text-white">{i + 1}</span>
            <h3 className="text-[21px] font-semibold text-slate-900">{x.title}</h3>
            <p className="whitespace-pre-line leading-[1.65] text-slate-600">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const BarisFitur: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="flex flex-col gap-16 md:gap-20">
        {(d.items || []).map((x: D, i: number) => (
          <div key={x.id || i} className="flex flex-wrap items-center gap-10 md:gap-14">
            <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-[18px]">
              {x.label && <span className="text-primary text-[14px] font-semibold">{x.label}</span>}
              <h3 className="text-[26px] font-bold leading-[1.2] tracking-[-0.01em] text-slate-900 md:text-[30px]">{x.title}</h3>
              {x.description && <p className="whitespace-pre-line text-[17px] leading-[1.7] text-slate-600">{x.description}</p>}
              <Poin isi={x.bullets} besar />
            </div>
            <div className="min-w-0 flex-[1_1_440px]"><VisualFitur visual={x.visual} gambar={x.imageUrl} alt={x.title} /></div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Peran: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-3.5 rounded-[18px] border border-slate-200 bg-white p-7">
            {x.icon && <span className="bg-primary-soft text-primary flex h-11 w-11 items-center justify-center rounded-xl"><Ikon nama={x.icon} /></span>}
            <h3 className="text-[20px] font-semibold text-slate-900">{x.title}</h3>
            {x.description && <p className="leading-[1.6] text-slate-600">{x.description}</p>}
            <Poin isi={x.bullets} />
          </div>
        ))}
      </div>
    </div>
  </section>
);

const TeksKartu: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-wrap items-center gap-14`}>
      <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-[18px]">
        {d.eyebrow && <span className="text-primary text-[14px] font-semibold uppercase tracking-[.06em]">{d.eyebrow}</span>}
        {d.title && <h2 className="whitespace-pre-line text-[30px] font-bold leading-[1.2] text-slate-900 md:text-[36px]">{d.title}</h2>}
        {d.description && <p className="whitespace-pre-line text-[17px] leading-[1.7] text-slate-600">{d.description}</p>}
      </div>
      <div className="grid min-w-0 flex-[1_1_440px] grid-cols-1 gap-4 sm:grid-cols-2">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-[18px] font-semibold text-slate-900">{x.title}</h3>
            <p className="leading-[1.65] text-slate-600">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Testimoni: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-slate-900">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} gelap />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5">
        {(d.testimonials || []).map((x: D, i: number) => (
          <div key={x.id || i} className="flex flex-col gap-[18px] rounded-[18px] border border-slate-700 p-7">
            <p className="text-[18px] leading-[1.6] text-slate-200">“{x.quote}”</p>
            <div><div className="font-semibold text-white">{x.name}</div><div className="text-[14px] text-slate-400">{x.role}</div></div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const per = (p?: string) => (p ? ` ${p.startsWith('/') ? `/ ${p.slice(1).trim()}` : p}` : '');
const Harga: React.FC<{ d: D; aksi: AksiTautan; adaGaransi: boolean }> = ({ d, aksi, adaGaransi }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${adaGaransi ? 'pb-8 pt-16 md:pt-24' : SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} tengah />
      <div className="mx-auto grid w-full max-w-[900px] grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6">
        {(d.plans || []).map((p: D, i: number) => (
          <div key={p.id || i} className={`flex flex-col gap-[22px] rounded-[22px] bg-white p-8 ${p.isRecommended ? 'border-primary border-2' : 'border border-slate-200'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[24px] font-semibold text-slate-900">{p.name}</h3>
                {(p.capacityLabel || p.description) && <p className="mt-1 text-slate-600">{p.capacityLabel || p.description}</p>}
              </div>
              {p.isRecommended && p.recommendedLabel && <span className="bg-primary-soft text-primary whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold">{p.recommendedLabel}</span>}
            </div>
            <div>
              <span className="text-[40px] font-bold text-slate-900 md:text-[44px]">{p.currency}{p.price}</span>
              <span className="text-slate-500">{per(p.period)}</span>
              {p.yearlyText && <div className="mt-1 text-[14px] text-slate-500">{p.yearlyText}</div>}
            </div>
            <Poin isi={p.features} />
            <div className="mt-auto">
              <button type="button" onClick={() => aksi(p.buttonLink)}
                className={`w-full rounded-xl px-5 py-3.5 text-[16px] font-semibold transition ${p.isRecommended ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'}`}>
                {p.buttonText || 'Pilih paket'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Garansi: React.FC<{ d: D; setelahHarga: boolean }> = ({ d, setelahHarga }) => (
  <section className={setelahHarga ? 'bg-slate-50' : 'bg-white'}>
    <div className={`${WADAH} ${setelahHarga ? 'pb-16 md:pb-24' : 'py-12'}`}>
      <div className="mx-auto flex max-w-[960px] items-start gap-4 rounded-[18px] border border-[#c9d8f6] bg-[#f5f8fe] px-6 py-5">
        <span className="bg-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white"><Icons.Shield size={22} /></span>
        <div>
          <div className="text-[17px] font-semibold text-slate-900">{d.title}</div>
          {d.description && <p className="mt-1 text-[15px] leading-[1.6] text-slate-600">{d.description}</p>}
        </div>
      </div>
    </div>
  </section>
);

const Linimasa: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-6">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="border-primary flex flex-col gap-2.5 border-t-[3px] pt-[18px]">
            <span className="text-primary text-[14px] font-semibold">{x.when}</span>
            <h3 className="text-[19px] font-semibold text-slate-900">{x.title}</h3>
            <p className="leading-[1.6] text-slate-600">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const TanyaJawab: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="max-w-[860px] border-t border-slate-200">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="border-b border-slate-200 py-[22px]">
            <h3 className="text-[18px] font-semibold text-slate-900">{x.question}</h3>
            <p className="mt-2 whitespace-pre-line leading-[1.65] text-slate-600">{x.answer}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Ajakan: React.FC<{ d: D; aksi: AksiTautan }> = ({ d, aksi }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI}`}>
      <div className="bg-primary flex flex-wrap items-center justify-between gap-9 rounded-[28px] px-7 py-12 text-white md:px-12 md:py-16">
        <div className="flex flex-[1_1_460px] flex-col gap-3.5">
          <h2 className="whitespace-pre-line text-[30px] font-bold leading-[1.15] tracking-[-0.02em] md:text-[40px]">{d.title}</h2>
          {d.description && <p className="whitespace-pre-line text-[17px] leading-[1.65] text-[#dbe6fb] md:text-[18px]">{d.description}</p>}
        </div>
        <div className="flex flex-col items-start gap-3">
          <div className="flex flex-wrap gap-3">
            {d.buttonText && <button type="button" onClick={() => aksi(d.buttonLink)} className="text-primary rounded-[14px] bg-white px-7 py-[18px] text-[18px] font-bold">{d.buttonText}</button>}
            {d.secondaryButtonText && <button type="button" onClick={() => aksi(d.secondaryButtonLink)} className="rounded-[14px] border border-white/50 px-7 py-[18px] text-[18px] font-semibold text-white">{d.secondaryButtonText}</button>}
          </div>
          {d.note && <span className="text-[14px] text-[#dbe6fb]">{d.note}</span>}
        </div>
      </div>
    </div>
  </section>
);

const TeksBebas: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-6 ${d.rata === 'tengah' ? 'items-center text-center' : ''}`}>
      <Kepala d={{ eyebrow: d.eyebrow, title: d.title }} tengah={d.rata === 'tengah'} />
      <div className="flex max-w-[760px] flex-col gap-4 text-[17px] leading-[1.75] text-slate-700">
        {String(d.body || '').split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
      </div>
    </div>
  </section>
);

const Galeri: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} flex flex-col gap-12`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
        {(d.items || []).filter((x: D) => x.imageUrl).map((x: D, i: number) => (
          <figure key={i} className="m-0 flex flex-col gap-2">
            <img src={x.imageUrl} alt={x.caption || ''} loading="lazy" className="aspect-[4/3] w-full rounded-2xl border border-slate-200 bg-slate-50 object-cover" />
            {x.caption && <figcaption className="text-[14px] text-slate-500">{x.caption}</figcaption>}
          </figure>
        ))}
      </div>
    </div>
  </section>
);

export const idYoutube = (url?: string) => {
  const m = String(url || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  return m ? m[1] : null;
};
const Video: React.FC<{ d: D }> = ({ d }) => {
  const id = idYoutube(d.url);
  return (
    <section className="bg-white">
      <div className={`${WADAH} ${SEKSI} flex flex-col gap-10`}>
        <Kepala d={d} tengah />
        <div className="mx-auto aspect-video w-full max-w-[960px] overflow-hidden rounded-[20px] border border-slate-200 bg-slate-100">
          {id ? <iframe className="h-full w-full" src={`https://www.youtube.com/embed/${id}`} title={d.title || 'Video'} allowFullScreen
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
            : <div className="flex h-full items-center justify-center text-sm text-slate-400">Isi tautan YouTube di editor</div>}
        </div>
      </div>
    </section>
  );
};

/** Satu blok sesuai jenisnya. `sebelumnya` = jenis blok tampil sebelum ini (untuk menyatukan Harga + Garansi). */
export const BlokLanding: React.FC<{ sec: SectionConfig; aksi: AksiTautan; sebelumnya?: string; sesudahnya?: string }> = ({ sec, aksi, sebelumnya, sesudahnya }) => {
  const d = (sec.data || {}) as D;
  switch (sec.type) {
    case 'hero': return <Hero d={d} aksi={aksi} />;
    case 'stats': return <Angka d={d} />;
    case 'features': return <KartuIkon d={d} />;
    case 'comparison': return <Perbandingan d={d} />;
    case 'steps': return <Langkah d={d} />;
    case 'details': return <BarisFitur d={d} />;
    case 'audience': return <Peran d={d} />;
    case 'security': return <TeksKartu d={d} />;
    case 'testimonials': return <Testimoni d={d} />;
    case 'pricing': return <Harga d={d} aksi={aksi} adaGaransi={sesudahnya === 'guarantee'} />;
    case 'guarantee': return <Garansi d={d} setelahHarga={sebelumnya === 'pricing'} />;
    case 'onboarding': return <Linimasa d={d} />;
    case 'faq': return <TanyaJawab d={d} />;
    case 'cta': return <Ajakan d={d} aksi={aksi} />;
    case 'teks': return <TeksBebas d={d} />;
    case 'galeri': return <Galeri d={d} />;
    case 'video': return <Video d={d} />;
    default: return null;
  }
};

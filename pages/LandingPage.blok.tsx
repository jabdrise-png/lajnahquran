/**
 * Tampilan blok landing page (desain kanvas). Satu komponen per jenis blok; isinya dari CMS.
 * Data lama (sebelum v2) tetap didukung: kolom yang tidak ada memakai bentuk lamanya.
 */
import React from 'react';
import { Plus, X, Shield } from 'lucide-react';
import { IkonLanding } from '../lib/ikonLanding';
import type { SectionConfig } from '../types/landingPage';
import { Centang, MockBeranda, MockSetoran, PesanBot, VisualFitur } from './LandingPage.visual';

type D = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type AksiTautan = (link?: string) => void;

const WADAH = 'mx-auto max-w-[1120px] px-5 sm:px-6';
const SEKSI = 'lq-seksi';

const Ikon: React.FC<{ nama?: string }> = ({ nama }) => <IkonLanding nama={nama} size={22} strokeWidth={2} />;

const Kepala: React.FC<{ d: D; tengah?: boolean; gelap?: boolean }> = ({ d, tengah, gelap }) => {
  if (!d.eyebrow && !d.title && !d.description) return null;
  return (
    <div className={`flex flex-col gap-4 ${tengah ? 'mx-auto max-w-[680px] items-center text-center' : 'max-w-[720px]'}`}>
      {d.eyebrow && <span className={`text-[14px] font-medium ${gelap ? 'text-slate-400' : 'text-primary'}`}>{d.eyebrow}</span>}
      {d.title && <h2 className={`lq-h2 whitespace-pre-line ${gelap ? 'text-white' : 'text-slate-900'}`}>{d.title}</h2>}
      {d.description && <p className={`whitespace-pre-line text-[17px] leading-[1.6] ${gelap ? 'text-slate-400' : 'text-slate-500'}`}>{d.description}</p>}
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

const Tombol: React.FC<{ teks?: string; link?: string; utama?: boolean; besar?: boolean; aksi: AksiTautan }> = ({ teks, link, utama, besar, aksi }) => {
  if (!teks?.trim()) return null;
  const gaya = utama ? 'bg-primary text-white hover:opacity-90' : 'border border-slate-200 bg-white text-slate-900 hover:bg-slate-50';
  return <button type="button" onClick={() => aksi(link)} className={`inline-flex items-center justify-center rounded-lg font-medium transition ${besar ? 'h-11 px-4 text-[15px] sm:px-5' : 'h-9 px-4 text-[14px]'} ${gaya}`}>{teks}</button>;
};

// ---------------------------------------------------------------- blok
const Hero: React.FC<{ d: D; aksi: AksiTautan }> = ({ d, aksi }) => {
  const baris = String(d.headline || '').split('\n');
  const sorot = d.sorotBarisAkhir !== false && baris.length > 1;
  const gambar = d.gambar || (Array.isArray(d.heroImages) ? d.heroImages[0] : '');
  const visual = d.visual || (gambar ? 'gambar' : 'mockup');
  return (
    <section className="overflow-hidden border-b border-slate-200 bg-white">
      <div className={`${WADAH} lq-hero`}>
        <div className="flex max-w-[820px] flex-col items-start gap-6">
          {d.badgeText && <span className="text-[14px] font-medium text-slate-500">{d.badgeText}</span>}
          <h1 className="lq-h1 text-slate-900">
            {baris.map((b, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {sorot && i === baris.length - 1 ? <span className="text-primary">{b}</span> : b}
              </React.Fragment>
            ))}
          </h1>
          {d.subheadline && <p className="max-w-[620px] whitespace-pre-line text-[18px] leading-[1.6] text-slate-500">{d.subheadline}</p>}
          <div className="flex flex-wrap gap-2.5">
            <Tombol teks={d.buttonText} link={d.buttonLink} utama besar aksi={aksi} />
            <Tombol teks={d.secondaryButtonText} link={d.secondaryButtonLink || '#steps'} besar aksi={aksi} />
          </div>
          {Array.isArray(d.trustPoints) && d.trustPoints.some((t: string) => t?.trim()) && (
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[14px] text-slate-500">
              {d.trustPoints.filter((t: string) => t?.trim()).map((t: string, i: number) => <span key={i} className="flex gap-1.5"><Centang warna="#a3a3a3" />{t}</span>)}
            </div>
          )}
        </div>
        {visual === 'gambar' && gambar ? (
          <img src={gambar} alt="" className="mt-12 w-full rounded-xl border border-slate-200 bg-white" />
        ) : (
          <div className="lq-panggung" aria-hidden="true">
            <div className="lq-layar"><MockBeranda /></div>
            <div className="lq-ponsel"><MockSetoran /></div>
          </div>
        )}
      </div>
    </section>
  );
};

const Angka: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-b border-slate-200 bg-white">
    <div className={`${WADAH} flex flex-col gap-8 py-12`}>
      {d.title && <p className="text-[15px] text-slate-500">{d.title}</p>}
      <div className="lq-4">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i}><div className="text-[32px] font-semibold tracking-[-0.02em] text-slate-900">{x.value}</div><div className="mt-1 text-[14px] text-slate-500">{x.label}</div></div>
        ))}
      </div>
    </div>
  </section>
);

const KartuIkon: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="lq-4 lq-garis">
        {(d.features || d.items || []).map((x: D, i: number) => (
          <div key={x.id || i} className="flex flex-col gap-2">
            {x.icon && <span className="mb-2 text-slate-400"><Ikon nama={x.icon} /></span>}
            <h3 className="text-[16px] font-semibold text-slate-900">{x.title}</h3>
            <p className="whitespace-pre-line text-[15px] leading-[1.6] text-slate-500">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Perbandingan: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-[15px]">
        <div className="grid grid-cols-2 font-medium">
          <div className="px-4 py-3.5 text-slate-500 sm:px-6">{d.beforeLabel}</div>
          <div className="text-primary border-l border-slate-200 px-4 py-3.5 font-semibold sm:px-6">{d.afterLabel}</div>
        </div>
        {(d.rows || []).map((r: D, i: number) => (
          <div key={i} className="grid grid-cols-2 border-t border-slate-200">
            <div className="flex gap-2.5 px-4 py-3.5 text-slate-500 sm:px-6"><X size={16} className="mt-1 shrink-0 text-slate-400" /><span>{r.before}</span></div>
            <div className="flex gap-2.5 border-l border-slate-200 px-4 py-3.5 text-slate-900 sm:px-6"><Centang /><span>{r.after}</span></div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Langkah: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-white">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="lq-3 lq-garis">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-2">
            <span className="text-primary mb-2 text-[15px] font-semibold tabular-nums">{i + 1}</span>
            <h3 className="text-[18px] font-semibold text-slate-900">{x.title}</h3>
            <p className="whitespace-pre-line text-[15px] leading-[1.6] text-slate-500">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

/** Kotak fitur: kotak pertama (dan kotak terakhir bila jumlahnya genap) selebar penuh, sisanya dua-dua. */
const BarisFitur: React.FC<{ d: D }> = ({ d }) => {
  const items = (d.items || []) as D[];
  const lebar = (i: number) => i === 0 || (items.length % 2 === 0 && i === items.length - 1);
  return (
    <section className="border-t border-slate-200 bg-white">
      <div className={`${WADAH} ${SEKSI}`}>
        <Kepala d={d} />
        <div className="lq-kotak">
          {items.map((x, i) => (
            <div key={x.id || i} className={`lq-fitur ${lebar(i) ? 'lq-fitur-lebar' : ''}`}>
              <div className="lq-fitur-teks">
                {x.label && <span className="text-[14px] font-medium text-slate-500">{x.label}</span>}
                <h3 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.015em] text-slate-900">{x.title}</h3>
                {x.description && <p className="whitespace-pre-line text-[15px] leading-[1.6] text-slate-500">{x.description}</p>}
                <Poin isi={x.bullets} />
              </div>
              <div className="lq-fitur-gambar"><VisualFitur visual={x.visual} gambar={x.imageUrl} alt={x.title} /></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

const Peran: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="lq-4 lq-garis">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-3">
            {x.icon && <span className="text-slate-400"><Ikon nama={x.icon} /></span>}
            <h3 className="text-[16px] font-semibold text-slate-900">{x.title}</h3>
            {x.description && <p className="text-[15px] leading-[1.6] text-slate-500">{x.description}</p>}
            <Poin isi={x.bullets} />
          </div>
        ))}
      </div>
    </div>
  </section>
);

const TeksKartu: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-slate-950">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} gelap />
      <div className="lq-4 lq-garis lq-garis-gelap">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-2">
            <h3 className="text-[16px] font-semibold text-white">{x.title}</h3>
            <p className="text-[15px] leading-[1.6] text-slate-400">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Testimoni: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-white">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="lq-3">
        {(d.testimonials || []).map((x: D, i: number) => (
          <div key={x.id || i} className="flex flex-col justify-between gap-6 rounded-xl border border-slate-200 p-6">
            <p className="text-[17px] leading-[1.55] text-slate-900">“{x.quote}”</p>
            <div className="text-[14px]"><div className="font-semibold text-slate-900">{x.name}</div><div className="text-slate-500">{x.role}</div></div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const per = (p?: string) => (p ? ` ${p.startsWith('/') ? `/ ${p.slice(1).trim()}` : p}` : '');
const Harga: React.FC<{ d: D; aksi: AksiTautan; adaGaransi: boolean }> = ({ d, aksi, adaGaransi }) => (
  <section className="border-t border-slate-200 bg-white">
    <div className={`${WADAH} ${SEKSI} ${adaGaransi ? '!pb-8' : ''}`}>
      <Kepala d={d} />
      <div className="lq-2">
        {(d.plans || []).map((p: D, i: number) => (
          <div key={p.id || i} className={`flex flex-col gap-6 rounded-xl border p-6 sm:p-8 ${p.isRecommended ? 'border-primary bg-white' : 'border-slate-200 bg-white'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[18px] font-semibold text-slate-900">{p.name}</h3>
                {(p.capacityLabel || p.description) && <p className="mt-0.5 text-[15px] text-slate-500">{p.capacityLabel || p.description}</p>}
              </div>
              {p.isRecommended && p.recommendedLabel && <span className="bg-primary-soft text-primary whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-medium">{p.recommendedLabel}</span>}
            </div>
            <div>
              <span className="text-[36px] font-semibold tracking-[-0.025em] text-slate-900">{p.currency}{p.price}</span>
              <span className="text-[15px] text-slate-500">{per(p.period)}</span>
              {p.yearlyText && <div className="mt-1 text-[14px] text-slate-500">{p.yearlyText}</div>}
            </div>
            <button type="button" onClick={() => aksi(p.buttonLink)}
              className={`h-11 w-full rounded-lg text-[15px] font-medium transition ${p.isRecommended ? 'bg-primary text-white hover:opacity-90' : 'border border-slate-200 bg-white text-slate-900 hover:bg-slate-50'}`}>
              {p.buttonText || 'Pilih paket'}
            </button>
            <Poin isi={p.features} />
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Garansi: React.FC<{ d: D; setelahHarga: boolean }> = ({ d, setelahHarga }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${setelahHarga ? 'pb-16' : 'py-12'}`}>
      <div className="flex items-start gap-3 rounded-xl bg-slate-50 px-5 py-4">
        <Shield size={20} className="text-primary mt-0.5 shrink-0" />
        <div>
          <div className="text-[15px] font-semibold text-slate-900">{d.title}</div>
          {d.description && <p className="mt-0.5 text-[15px] leading-[1.6] text-slate-500">{d.description}</p>}
        </div>
      </div>
    </div>
  </section>
);
const Linimasa: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="lq-4 lq-garis">
        {(d.items || []).map((x: D, i: number) => (
          <div key={i} className="flex flex-col gap-2">
            <span className="text-primary mb-1 text-[14px] font-medium">{x.when}</span>
            <h3 className="text-[16px] font-semibold text-slate-900">{x.title}</h3>
            <p className="text-[15px] leading-[1.6] text-slate-500">{x.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const TanyaJawab: React.FC<{ d: D }> = ({ d }) => (
  <section className="border-t border-slate-200 bg-white">
    <div className={`${WADAH} ${SEKSI} lq-faq`}>
      <Kepala d={d} />
      <div className="min-w-0 border-t border-slate-200">
        {(d.items || []).map((x: D, i: number) => (
          <details key={i} className="group border-b border-slate-200" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
              {x.question}<Plus size={18} className="shrink-0 text-slate-400 transition-transform group-open:rotate-45" />
            </summary>
            <p className="whitespace-pre-line pb-5 pr-8 text-[15px] leading-[1.65] text-slate-500">{x.answer}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
);

const Ajakan: React.FC<{ d: D; aksi: AksiTautan }> = ({ d, aksi }) => (
  <section className="border-t border-slate-200 bg-slate-50">
    <div className={`${WADAH} ${SEKSI} items-center text-center`}>
      <div className="flex max-w-[680px] flex-col items-center gap-5">
        <h2 className="lq-h2 whitespace-pre-line text-slate-900">{d.title}</h2>
        {d.description && <p className="whitespace-pre-line text-[17px] leading-[1.6] text-slate-500">{d.description}</p>}
        <div className="flex flex-wrap justify-center gap-2.5">
          <Tombol teks={d.buttonText} link={d.buttonLink} utama besar aksi={aksi} />
          <Tombol teks={d.secondaryButtonText} link={d.secondaryButtonLink} besar aksi={aksi} />
        </div>
        {d.note && <span className="text-[14px] text-slate-500">{d.note}</span>}
      </div>
    </div>
  </section>
);

const TeksBebas: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI} ${d.rata === 'tengah' ? 'items-center text-center' : ''}`}>
      <Kepala d={{ eyebrow: d.eyebrow, title: d.title }} tengah={d.rata === 'tengah'} />
      <div className="flex max-w-[760px] flex-col gap-4 text-[17px] leading-[1.75] text-slate-700">
        {String(d.body || '').split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
      </div>
    </div>
  </section>
);

const Galeri: React.FC<{ d: D }> = ({ d }) => (
  <section className="bg-white">
    <div className={`${WADAH} ${SEKSI}`}>
      <Kepala d={d} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
        {(d.items || []).filter((x: D) => x.imageUrl).map((x: D, i: number) => (
          <figure key={i} className="m-0 flex flex-col gap-2">
            <img src={x.imageUrl} alt={x.caption || ''} loading="lazy" className="aspect-[4/3] w-full rounded-xl border border-slate-200 bg-slate-50 object-cover" />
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
      <div className={`${WADAH} ${SEKSI}`}>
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

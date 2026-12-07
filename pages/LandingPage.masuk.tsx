// Panel promosi di sisi kanan halaman masuk (desktop). Memakai tiruan aplikasi dari landing page.
import React from 'react';
import { Check } from 'lucide-react';
import { LandingPageConfig } from '../types/landingPage';
import { MockSetoran, PesanBot } from './LandingPage.visual';

// Kutipan contoh lama (bukan pengguna sungguhan) tidak ditampilkan.
const kutipanContoh = (q?: string) => /^"?Platform ini mengubah total/.test(String(q || '').trim());

const POIN = [
  'Catat setoran dalam hitungan detik di HP',
  'Rekap periode & raport tersusun otomatis',
  'Kabar ke wali lewat Telegram, tanpa akun',
];

export const PanelMasuk: React.FC<{ config: LandingPageConfig }> = ({ config }) => {
  const warna = config.theme?.primaryColor || '#1557D5';
  const lp = config.loginPage;
  const testimoni = lp && lp.quoteText?.trim() && lp.authorName?.trim() && !kutipanContoh(lp.quoteText) ? lp : null;

  return (
    <aside className="relative hidden flex-1 overflow-hidden text-white lg:flex" style={{ backgroundColor: warna, '--primary-color': warna } as React.CSSProperties}>
      <style>{`
        .lq-panel-masuk .bg-primary { background-color: var(--primary-color) !important; }
        .lq-panel-masuk .text-primary { color: var(--primary-color) !important; }
        .lq-panel-masuk .bg-primary-soft { background-color: color-mix(in srgb, var(--primary-color) 10%, white) !important; }
      `}</style>
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/5" />
      <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-white/5" />
      <div className="lq-panel-masuk relative z-10 mx-auto flex w-full max-w-[620px] flex-col justify-center gap-10 px-14 py-16">
        <div className="flex flex-col gap-4">
          <span className="self-start rounded-full bg-white/15 px-3 py-1 text-sm font-medium">{config.theme?.appName || 'Lajnah Quran'}</span>
          <h2 className="text-[38px] font-bold leading-[1.1] tracking-[-0.02em]">Musammi' fokus menyimak.<br />Rekap jadi sendiri.</h2>
          <p className="text-[17px] leading-relaxed text-white/80">Absensi, setoran, rekap periode, dan laporan wali dalam satu aplikasi untuk halaqah.</p>
        </div>
        <div className="-mt-16 flex items-end gap-5 text-slate-900" aria-hidden="true">
          <div className="origin-bottom-left scale-[0.82]"><MockSetoran /></div>
          <div className="-ml-10 mb-8 text-slate-900"><PesanBot /></div>
        </div>
        <ul className="grid gap-2.5 text-[15px] text-white/90">
          {POIN.map((t) => (
            <li key={t} className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20"><Check size={13} strokeWidth={3} /></span>{t}
            </li>
          ))}
        </ul>
        {testimoni && (
          <figure className="border-t border-white/20 pt-6">
            <blockquote className="text-[15px] leading-relaxed text-white/90">{testimoni.quoteText}</blockquote>
            <figcaption className="mt-3 flex items-center gap-3 text-sm">
              {testimoni.authorAvatarUrl && <img src={testimoni.authorAvatarUrl} alt="" className="h-9 w-9 rounded-full bg-white/20 object-cover" />}
              <span><span className="block font-semibold">{testimoni.authorName}</span>{testimoni.authorRole && <span className="text-white/70">{testimoni.authorRole}</span>}</span>
            </figcaption>
          </figure>
        )}
      </div>
    </aside>
  );
};

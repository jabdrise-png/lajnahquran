/**
 * Landing page publik (desain kanvas). Isi dari CMS (Editor Website); tiap blok ditampilkan oleh
 * LandingPage.blok.tsx sesuai jenisnya. Dipakai juga sebagai pratinjau langsung di editor.
 */
import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { useLandingPageContent } from "../hooks/useLandingPageContent";
import { LandingPageConfig, logoAplikasi } from "../types/landingPage";
import { BlokLanding } from "./LandingPage.blok";
import { menuBlok } from "./LandingPage.skema";

interface LandingPageProps {
  onLoginClick?: () => void;
  configOverrides?: LandingPageConfig;
  /** Editor: klik blok untuk memilihnya */
  pilihBlok?: (id: string) => void;
  blokAktif?: string | null;
}

const LandingPage: React.FC<LandingPageProps> = ({ onLoginClick, configOverrides, pilihBlok, blokAktif }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeCustomPageSlug, setActiveCustomPageSlug] = useState<string | null>(null);
  // Paket 24: halaman tambahan dikelompokkan di menu "Lainnya" agar navbar selalu satu baris
  const [lainnyaBuka, setLainnyaBuka] = useState(false);
  const lainnyaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!lainnyaBuka) return;
    const klikLuar = (e: MouseEvent) => { if (lainnyaRef.current && !lainnyaRef.current.contains(e.target as Node)) setLainnyaBuka(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setLainnyaBuka(false); };
    document.addEventListener('mousedown', klikLuar);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', klikLuar); document.removeEventListener('keydown', esc); };
  }, [lainnyaBuka]);
  const { publishedConfig, loading } = useLandingPageContent();
  const isEmbeddedPreview = Boolean(configOverrides);

  useEffect(() => {
    if (!isEmbeddedPreview && publishedConfig && publishedConfig.seo) {
      if (publishedConfig.seo.title) document.title = publishedConfig.seo.title;
      const set = (sel: string, v?: string) => { const el = document.querySelector(sel); if (el && v) el.setAttribute("content", v); };
      set('meta[name="description"]', publishedConfig.seo.description);
      set('meta[property="og:title"]', publishedConfig.seo.title);
      set('meta[property="og:description"]', publishedConfig.seo.description);
    }
  }, [publishedConfig, isEmbeddedPreview]);

  if (loading && !configOverrides) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
    </div>;
  }

  const config = JSON.parse(JSON.stringify(configOverrides || publishedConfig)) as LandingPageConfig;
  const primaryColor = config.theme?.primaryColor || '#1557D5';
  const tampil = config.sections.filter((s) => s.isVisible);
  const hero = config.sections.find((s) => s.type === 'hero');
  const tautanUtama = hero?.data?.buttonLink as string | undefined;
  const menu = tampil.map((s) => ({ id: s.id, label: menuBlok(s, config.sections) })).filter((m) => m.label);
  const halamanTambahan = config.customPages || [];
  const halamanAktif = halamanTambahan.find((p) => p.slug === activeCustomPageSlug) || null;

  const keBlok = (id: string) => {
    setActiveCustomPageSlug(null);
    setMobileMenuOpen(false);
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };
  // Tombol: #blok di halaman ini, halaman masuk, alamat di aplikasi, atau tautan luar (tab baru)
  const aksi = (link?: string) => {
    if (pilihBlok) return;
    const l = String(link || "").trim();
    if (l.startsWith("#")) return keBlok(l.slice(1));
    if (!l || l.includes("login")) { if (onLoginClick) onLoginClick(); else window.location.href = "/login"; return; }
    if (l.startsWith("/")) { window.location.href = l; return; }
    window.open(l, "_blank", "noopener");
  };
  const keLogin = () => { if (onLoginClick) onLoginClick(); else window.location.href = "/login"; };

  const Logo = ({ kecil }: { kecil?: boolean }) => (
    <button type="button" onClick={() => setActiveCustomPageSlug(null)} className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap font-bold text-slate-900 ${kecil ? "text-[16px]" : "text-[18px]"}`}>
      <img src={logoAplikasi(config.theme.logoUrl)} alt="" className={kecil ? "h-7 w-7 object-contain" : "h-[34px] w-[34px] object-contain"} />
      {config.theme.appName}
    </button>
  );

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 relative isolate" style={{ '--primary-color': primaryColor } as React.CSSProperties}>
      <style>{`
        .bg-primary { background-color: var(--primary-color) !important; }
        .text-primary { color: var(--primary-color) !important; }
        .border-primary { border-color: var(--primary-color) !important; }
        .bg-primary-soft { background-color: color-mix(in srgb, var(--primary-color) 10%, white) !important; }
        .lq-blok-edit { cursor: pointer; position: relative; }
        .lq-blok-edit:hover { outline: 3px dashed color-mix(in srgb, var(--primary-color) 45%, white); outline-offset: -3px; }
        .lq-blok-aktif { outline: 4px solid var(--primary-color) !important; outline-offset: -4px; }
      `}</style>

      <header className={`${isEmbeddedPreview ? "relative" : "sticky top-0"} z-40 border-b border-slate-200 bg-white/95 backdrop-blur`}>
        <nav className="mx-auto flex max-w-[1180px] items-center gap-6 px-6 py-4">
          <Logo />
          <div className="hidden min-w-0 flex-1 flex-nowrap items-center justify-center gap-6 text-[15px] md:flex">
            {menu.map((m) => <button key={m.id} type="button" onClick={() => keBlok(m.id)} className="whitespace-nowrap text-slate-600 hover:text-slate-900">{m.label}</button>)}
            {halamanTambahan.length === 1 && halamanTambahan.map((p) => (
              <button key={p.id} type="button" onClick={() => setActiveCustomPageSlug(p.slug)} className={`whitespace-nowrap ${activeCustomPageSlug === p.slug ? "text-primary" : "text-slate-600 hover:text-slate-900"}`}>{p.menuTitle || p.title}</button>
            ))}
            {halamanTambahan.length > 1 && (
              <div ref={lainnyaRef} className="relative">
                <button type="button" aria-haspopup="menu" aria-expanded={lainnyaBuka} onClick={() => setLainnyaBuka((b) => !b)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap ${halamanAktif ? "text-primary" : lainnyaBuka ? "text-slate-900" : "text-slate-600 hover:text-slate-900"}`}>
                  {halamanAktif ? (halamanAktif.menuTitle || halamanAktif.title) : "Lainnya"}
                  <ChevronDown size={14} className={`transition-transform ${lainnyaBuka ? "rotate-180" : ""}`} />
                </button>
                {lainnyaBuka && (
                  <div role="menu" className="absolute left-1/2 top-full z-50 mt-3 w-60 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                    {halamanTambahan.map((p) => (
                      <button key={p.id} type="button" role="menuitem" onClick={() => { setActiveCustomPageSlug(p.slug); setLainnyaBuka(false); }}
                        className={`block w-full rounded-lg px-3 py-2.5 text-left text-[15px] font-medium ${activeCustomPageSlug === p.slug ? "bg-primary-soft text-primary" : "text-slate-900 hover:bg-slate-50"}`}>
                        {p.menuTitle || p.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="ml-auto hidden shrink-0 gap-3 md:flex">
            <button type="button" onClick={keLogin} className="whitespace-nowrap rounded-[10px] border border-slate-300 px-4 py-2.5 text-[15px] font-medium text-slate-900 hover:bg-slate-50">Masuk</button>
            {config.theme.navCta !== '' && (
              <button type="button" onClick={() => aksi(tautanUtama)} className="bg-primary whitespace-nowrap rounded-[10px] px-4 py-2.5 text-[15px] font-semibold text-white">{config.theme.navCta || "Jadwalkan demo"}</button>
            )}
          </div>
          <button type="button" className="ml-auto p-2 text-slate-600 md:hidden" aria-label="Menu" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </nav>
        {mobileMenuOpen && (
          <div className="flex flex-col gap-1 border-t border-slate-200 bg-white px-6 py-4 md:hidden">
            {menu.map((m) => <button key={m.id} type="button" onClick={() => keBlok(m.id)} className="border-b border-slate-100 py-2.5 text-left text-[15px] font-medium text-slate-700">{m.label}</button>)}
            {(config.customPages || []).map((p) => (
              <button key={p.id} type="button" onClick={() => { setActiveCustomPageSlug(p.slug); setMobileMenuOpen(false); }} className="border-b border-slate-100 py-2.5 text-left text-[15px] font-medium text-slate-700">{p.menuTitle || p.title}</button>
            ))}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={keLogin} className="rounded-[10px] border border-slate-300 py-2.5 text-[15px] font-medium">Masuk</button>
              <button type="button" onClick={() => { setMobileMenuOpen(false); aksi(tautanUtama); }} className="bg-primary rounded-[10px] py-2.5 text-[15px] font-semibold text-white">{config.theme.navCta || "Jadwalkan demo"}</button>
            </div>
          </div>
        )}
      </header>

      {activeCustomPageSlug ? (() => {
         const activePage = (config.customPages || []).find(p => p.slug === activeCustomPageSlug);
         if (!activePage) return <div className="pt-32 pb-20 text-center text-slate-500">Halaman tidak ditemukan.</div>;
         
         // Backward compatibility for old single-content pages
         const sections = (activePage.sections && activePage.sections.length > 0) ? activePage.sections : [
           { id: 'default', title: '', subtitle: '', content: (activePage as any).content || '', mediaUrl: (activePage as any).mediaUrl || '' }
         ];

          return (
            <article className={`${isEmbeddedPreview ? 'pt-12 pb-20 md:pt-16 md:pb-24' : 'pt-32 pb-20 md:pt-40 md:pb-32'} px-6 max-w-[800px] mx-auto min-h-screen`}>
             <div className="mb-10 text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
               {activePage.subtitle && <p className="text-primary font-semibold tracking-wide text-sm mb-3 uppercase">{activePage.subtitle}</p>}
               <h1 className="text-3xl md:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">{activePage.title}</h1>
             </div>
             
             {sections.map((sec, sIdx) => {
                const hasMedia = !!sec.mediaUrl;
                const isYouTube = hasMedia && (sec.mediaUrl!.includes('youtube.com') || sec.mediaUrl!.includes('youtu.be'));
                
                return (
                  <section key={sec.id} className={`animate-in fade-in slide-in-from-bottom-8 duration-700 ${sIdx > 0 ? 'mt-16 pt-10 border-t border-slate-100' : ''}`} style={{animationDelay: `${sIdx * 100}ms`}}>
                    {(sec.title || sec.subtitle) && (
                      <div className="mb-8">
                        {sec.title && <h2 className="text-2xl md:text-3xl font-bold text-slate-800 mb-2">{sec.title}</h2>}
                        {sec.subtitle && <p className="text-lg text-slate-500">{sec.subtitle}</p>}
                      </div>
                    )}
                    
                    {hasMedia && (
                      <div className="rounded-2xl overflow-hidden aspect-[16/9] shadow-lg mb-8 border border-slate-200/50 bg-slate-50">
                        {isYouTube ? (
                          <iframe 
                            className="w-full h-full"
                            src={`https://www.youtube.com/embed/${sec.mediaUrl!.includes('v=') ? sec.mediaUrl!.split('v=')[1].split('&')[0] : sec.mediaUrl!.split('youtu.be/')[1]}`} 
                            title={sec.title || "Video"}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                            allowFullScreen
                          ></iframe>
                        ) : (
                          <img src={sec.mediaUrl} alt={sec.title || ""} className="w-full h-full object-cover" />
                        )}
                      </div>
                    )}
                    
                    {sec.content && (
                      <div className="prose prose-slate prose-lg max-w-none text-slate-700 prose-headings:text-slate-900 prose-a:text-primary preserve-whitespace">
                        {sec.content.split('\n').map((para, i) => (
                          para.trim() ? <p key={i}>{para}</p> : <br key={i} />
                        ))}
                      </div>
                    )}
                  </section>
                )
             })}
           </article>
         );
      })() : (
        tampil.map((sec, i) => (
          <div key={sec.id} id={sec.id} data-blok={sec.id} className={`scroll-mt-20 ${pilihBlok ? `lq-blok-edit ${blokAktif === sec.id ? "lq-blok-aktif" : ""}` : ""}`}
            onClickCapture={pilihBlok ? (e) => { e.preventDefault(); e.stopPropagation(); pilihBlok(sec.id); } : undefined}>
            <BlokLanding sec={sec} aksi={aksi} sebelumnya={tampil[i - 1]?.type} sesudahnya={tampil[i + 1]?.type} />
          </div>
        ))
      )}

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-[1180px] flex-wrap justify-between gap-10 px-6 py-12">
          <div className="flex max-w-[340px] flex-col gap-2.5">
            <Logo kecil />
            <p className="text-[15px] leading-[1.6] text-slate-500">{config.footer.description}</p>
          </div>
          <div className="flex flex-wrap gap-14 text-[15px]">
            {menu.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="font-semibold text-slate-900">Produk</span>
                {(menu.filter((m) => ['details', 'pricing', 'faq'].includes(config.sections.find((x) => x.id === m.id)?.type || '')).length ? menu.filter((m) => ['details', 'pricing', 'faq'].includes(config.sections.find((x) => x.id === m.id)?.type || '')) : menu.slice(0, 3)).map((m) => <button key={m.id} type="button" onClick={() => keBlok(m.id)} className="text-left text-slate-600 hover:text-slate-900">{m.label}</button>)}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <span className="font-semibold text-slate-900">Kontak</span>
              {config.footer.whatsapp && <a href={config.footer.whatsapp} target="_blank" rel="noreferrer" className="text-slate-600 hover:text-slate-900">{config.footer.teleponTampil || "WhatsApp"}</a>}
              {config.footer.email && <a href={`mailto:${config.footer.email}`} className="text-slate-600 hover:text-slate-900">{config.footer.email}</a>}
              {config.footer.instagram && config.footer.instagram !== "https://instagram.com/" && <a href={config.footer.instagram} target="_blank" rel="noreferrer" className="text-slate-600 hover:text-slate-900">Instagram</a>}
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-[1180px] px-6 pb-8 text-[13px] text-slate-400">© {new Date().getFullYear()} {config.theme.appName} · lajnahquran.web.id</div>
      </footer>
    </div>
  );
};

export default LandingPage;

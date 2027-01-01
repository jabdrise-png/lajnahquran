/**
 * Paket 14 · Pengaturan kop surat & blok tanda tangan Laporan Lembaga (Pengaturan › Lembaga).
 *  - Susun kop (logo kiri/kanan, baris teks, garis, warna) atau unggah gambar kop jadi.
 *  - Penanda tangan 1–3 orang (jabatan, nama, keterangan/NIY, gambar tanda tangan opsional).
 *  - Pratinjau langsung + "Coba cetak" (PDF mendatar / tegak) sebelum disimpan.
 *  - Disimpan lewat rpc_simpan_kop_laporan (admin); gambar diperkecil di peramban.
 */
import React, { useEffect, useState } from 'react';
import { FileDown, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { NotificationStore } from '../lib/NotificationStore';
import { tampilkanError } from '../lib/pesanError';
import { KOP_BAWAAN, TTD_BAWAAN, ambilGambarDariUrl, kecilkanGambar, normalisasiKop, type DataKopLaporan, type KopSurat, type PenandaTangan } from '../lib/kopLaporan';

type Rpc = { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }> };
const rpc = supabase as unknown as Rpc;

const UnggahGambar: React.FC<{ label: string; nilai: string | null; maks: number; jenis?: 'png' | 'jpeg'; onUbah: (v: string | null) => void; kecil?: boolean; urlCepat?: { label: string; url: string } | null }> = ({ label, nilai, maks, jenis, onUbah, kecil, urlCepat }) => {
  const [cara, setCara] = useState<'unggah' | 'url'>('unggah');
  const [url, setUrl] = useState('');
  const [mengambil, setMengambil] = useState(false);
  const j: 'png' | 'jpeg' = jenis === 'jpeg' ? 'jpeg' : 'png';
  const ambil = async (alamat: string) => {
    setMengambil(true);
    try { onUbah(await ambilGambarDariUrl(alamat, maks, j)); setUrl(''); NotificationStore.addNotification('Gambar diambil dari URL.', 'success'); }
    catch (er) { tampilkanError(er, 'Gambar dari URL gagal diambil'); } finally { setMengambil(false); }
  };
  // Paket 33 (UI/UX): logo kop = kotak rapi (gambar · nama · tombol); "Pakai tautan" menggantikan sakelar Unggah/URL yang sempit
  if (kecil) return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-start gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-200 bg-slate-50">
          {nilai ? <img src={nilai} alt={label} className="max-h-full max-w-full object-contain" /> : <span className="px-1 text-center text-xs leading-tight text-slate-400">Belum ada</span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">{label}</p>
          <p className="mt-0.5 text-xs text-slate-500">PNG atau JPG, sebaiknya persegi.</p>
          {cara === 'unggah' ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="btn btn-secondary btn-sm cursor-pointer">
                {nilai ? 'Ganti' : 'Pilih gambar'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = '';
                  if (!f) return;
                  try { onUbah(await kecilkanGambar(f, maks, j)); } catch (er) { tampilkanError(er, 'Gambar tidak bisa dipakai'); }
                }} />
              </label>
              {urlCepat && <button type="button" className="btn btn-secondary btn-sm" disabled={mengambil} onClick={() => ambil(urlCepat.url)}>{urlCepat.label}</button>}
              {nilai && <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => onUbah(null)}>Hapus</button>}
              <button type="button" className="btn-tautan text-xs font-medium text-blue-700" onClick={() => setCara('url')}>Pakai tautan</button>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <input className="field" placeholder="https://… (tautan gambar)" value={url} onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) { e.preventDefault(); ambil(url); } }} />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-secondary btn-sm" disabled={!url.trim() || mengambil} onClick={() => ambil(url)}>{mengambil ? 'Mengambil…' : 'Ambil gambar'}</button>
                <button type="button" className="btn-tautan text-xs font-medium text-blue-700" onClick={() => setCara('unggah')}>Unggah file</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="field-label mb-0">{label}</span>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
          {(['unggah', 'url'] as const).map((c) => (
            <button key={c} type="button" onClick={() => setCara(c)}
              className={`rounded-lg px-2.5 py-1 font-semibold ${cara === c ? 'bg-white text-slate-900 ring-1 ring-slate-200' : 'text-slate-500'}`}>{c === 'unggah' ? 'Unggah' : 'URL'}</button>
          ))}
        </div>
      </div>
      <div className={`flex items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-2 ${kecil ? '' : 'min-h-[88px]'}`}>
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ${kecil ? 'h-14 w-14' : 'h-16 w-28'}`}>
          {nilai ? <img src={nilai} alt={label} className="max-h-full max-w-full object-contain" /> : <ImagePlus size={18} className="text-slate-400" />}
        </div>
        {cara === 'unggah' ? (
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-secondary btn-sm cursor-pointer">
              {nilai ? 'Ganti' : 'Pilih gambar'}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (!f) return;
                try { onUbah(await kecilkanGambar(f, maks, j)); } catch (er) { tampilkanError(er, 'Gambar tidak bisa dipakai'); }
              }} />
            </label>
            {urlCepat && <button type="button" className="btn btn-secondary btn-sm" disabled={mengambil} onClick={() => ambil(urlCepat.url)}>{urlCepat.label}</button>}
            {nilai && <button type="button" className="btn btn-secondary btn-sm text-red-600" onClick={() => onUbah(null)}>Hapus</button>}
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <input className="field w-full py-1.5 text-sm" placeholder="https://… (tautan gambar)" value={url} onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) { e.preventDefault(); ambil(url); } }} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary btn-sm" disabled={!url.trim() || mengambil} onClick={() => ambil(url)}>{mengambil ? 'Mengambil…' : 'Ambil gambar'}</button>
              {nilai && <button type="button" className="btn btn-secondary btn-sm text-red-600" onClick={() => onUbah(null)}>Hapus</button>}
            </div>
          </div>
        )}
      </div>
      {cara === 'url' && <p className="mt-1 text-xs text-slate-500">Gambar disalin saat diambil, jadi PDF tetap tercetak walau tautannya berubah. Tautan berbagi Google Drive bisa dipakai (akses: siapa saja yang punya link).</p>}
    </div>
  );
};

/** Pratinjau kop di layar (meniru tata letak PDF). */
export const PratinjauKop: React.FC<{ kop: KopSurat }> = ({ kop }) => {
  if (kop.mode === 'gambar') {
    return kop.gambar ? <img src={kop.gambar} alt="Kop surat" className="w-full" /> : <p className="py-6 text-center text-sm text-slate-400">Belum ada gambar kop.</p>;
  }
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="flex w-16 shrink-0 justify-start">{kop.logo_kiri && <img src={kop.logo_kiri} alt="" className="max-h-16 max-w-16 object-contain" />}</div>
        <div className="min-w-0 flex-1 text-center" style={{ color: kop.warna }}>
          {kop.atas && <div className="text-xs">{kop.atas.toUpperCase()}</div>}
          <div className="text-base font-semibold leading-tight">{(kop.nama || 'NAMA LEMBAGA').toUpperCase()}</div>
          {kop.sub && <div className="text-xs font-semibold">{kop.sub}</div>}
          {kop.alamat && <div className="mt-0.5 text-xs text-slate-600">{kop.alamat}</div>}
          {kop.kontak && <div className="text-xs text-slate-600">{kop.kontak}</div>}
        </div>
        <div className="flex w-16 shrink-0 justify-end">{kop.logo_kanan && <img src={kop.logo_kanan} alt="" className="max-h-16 max-w-16 object-contain" />}</div>
      </div>
      {kop.garis !== 'tanpa' && (
        <div className="mt-2">
          <div style={{ borderTop: `${kop.garis === 'ganda' ? 3 : 2}px solid ${kop.warna}` }} />
          {kop.garis === 'ganda' && <div className="mt-[2px]" style={{ borderTop: `1px solid ${kop.warna}` }} />}
        </div>
      )}
    </div>
  );
};

export const PengaturanKopLaporan: React.FC<{ namaLembaga: string; logoLembaga?: string | null; tanpaJudul?: boolean }> = ({ namaLembaga, logoLembaga, tanpaJudul }) => {
  const [data, setData] = useState<DataKopLaporan>({ kop: { ...KOP_BAWAAN, nama: namaLembaga }, ttd: TTD_BAWAAN });
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [berubah, setBerubah] = useState(false);
  const [belumMigrasi, setBelumMigrasi] = useState(false);

  useEffect(() => {
    let batal = false;
    (async () => {
      const { data: d, error } = await rpc.rpc('rpc_kop_laporan');
      if (batal) return;
      if (error) setBelumMigrasi(true);
      else setData(normalisasiKop(d, namaLembaga));
      setMemuat(false);
    })();
    return () => { batal = true; };
  }, [namaLembaga]);

  const ubahKop = (p: Partial<KopSurat>) => { setData((d) => ({ ...d, kop: { ...d.kop, ...p } })); setBerubah(true); };
  const ubahTtd = (p: Partial<DataKopLaporan['ttd']>) => { setData((d) => ({ ...d, ttd: { ...d.ttd, ...p } })); setBerubah(true); };
  const ubahPenanda = (i: number, p: Partial<PenandaTangan>) => ubahTtd({ penanda: data.ttd.penanda.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  const simpan = async () => {
    setMenyimpan(true);
    try {
      const { error } = await rpc.rpc('rpc_simpan_kop_laporan', { p_data: data });
      if (error) throw new Error(error.message || 'Gagal menyimpan.');
      setBerubah(false);
      NotificationStore.addNotification('Kop surat & tanda tangan tersimpan.', 'success');
    } catch (e) { tampilkanError(e, 'Kop surat belum tersimpan'); } finally { setMenyimpan(false); }
  };

  const cobaCetak = async (orientasi: 'mendatar' | 'tegak') => {
    const [{ jsPDF }, kopLib] = await Promise.all([import('jspdf'), import('../lib/kopLaporan')]);
    const doc = new jsPDF({ orientation: orientasi === 'tegak' ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' });
    const w = doc.internal.pageSize.getWidth();
    const y = kopLib.gambarKopPdf(doc, data.kop, 14, 10, w - 28);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.text('LAPORAN BULANAN TAHFIDZ', w / 2, y + 5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Contoh cetak kop surat & tanda tangan', w / 2, y + 10, { align: 'center' });
    kopLib.gambarTtdPdf(doc, data.ttd, 14, y + 40, w - 28, new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }));
    window.open(URL.createObjectURL(doc.output('blob')), '_blank');
  };

  return (
    <section id="kop-laporan" className="card scroll-mt-16 overflow-hidden">
      <div className={`card-header ${tanpaJudul ? 'hidden' : ''}`}>
        <div>
          <h2 className="judul-bagian">Kop surat &amp; tanda tangan laporan</h2>
          <p className="mt-1 text-xs text-slate-500">Dipakai di PDF Laporan Lembaga (halaman pertama), mendatar maupun tegak.</p>
        </div>
      </div>
      {belumMigrasi ? (
        <p className="p-5 text-sm text-amber-800">Fitur ini butuh migrasi <code>2026_12_12_01_kop_laporan.sql</code>. Jalankan di SQL Editor Supabase terlebih dahulu.</p>
      ) : memuat ? <p className="p-5 text-sm text-slate-500">Memuat…</p> : (
        <div className="space-y-6 p-5">
          {/* Kop */}
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="tabs inline-flex">
                <button type="button" className={`tab ${data.kop.mode === 'susun' ? 'tab-aktif' : ''}`} onClick={() => ubahKop({ mode: 'susun' })}>Susun kop</button>
                <button type="button" className={`tab ${data.kop.mode === 'gambar' ? 'tab-aktif' : ''}`} onClick={() => ubahKop({ mode: 'gambar' })}>Unggah gambar kop</button>
              </div>
              {data.kop.mode === 'gambar' ? (
                <div className="space-y-2">
                  <UnggahGambar label="Gambar kop jadi" nilai={data.kop.gambar} maks={2000} jenis="jpeg" onUbah={(v) => ubahKop({ gambar: v })} />
                  <p className="text-xs text-slate-500">Pakai kop dari Word/desainer: simpan sebagai gambar (PNG/JPG) selebar kertas, latar putih, tanpa margin berlebih. Diperkecil otomatis.</p>
                </div>
              ) : (
                <>
                  <div className="grid gap-3">
                    <UnggahGambar kecil label="Logo kiri" nilai={data.kop.logo_kiri} maks={400} onUbah={(v) => ubahKop({ logo_kiri: v })}
                      urlCepat={logoLembaga && !data.kop.logo_kiri ? { label: 'Pakai logo lembaga', url: logoLembaga } : null} />
                    <UnggahGambar kecil label="Logo kanan (opsional)" nilai={data.kop.logo_kanan} maks={400} onUbah={(v) => ubahKop({ logo_kanan: v })} />
                  </div>
                  {([
                    ['atas', 'Baris atas', 'Contoh: Yayasan Al-Faruq Kalibagor'],
                    ['nama', 'Nama lembaga', "Contoh: Ma'had Al-Faruq Assalafy"],
                    ['sub', 'Baris tambahan (opsional)', "Contoh: Lajnah Al-Qur'an"],
                    ['alamat', 'Alamat', 'Jalan, desa, kecamatan, kabupaten, kode pos'],
                    ['kontak', 'Kontak (opsional)', 'Telp/WA · email · situs'],
                  ] as const).map(([k, l, ph]) => (
                    <label key={k} className="block">
                      <span className="field-label">{l}</span>
                      <input className="field" value={data.kop[k]} placeholder={ph} onChange={(e) => ubahKop({ [k]: e.target.value } as Partial<KopSurat>)} />
                    </label>
                  ))}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="field-label">Garis bawah</span>
                      <select className="field" value={data.kop.garis} onChange={(e) => ubahKop({ garis: e.target.value as KopSurat['garis'] })}>
                        <option value="ganda">Ganda (tebal + tipis)</option><option value="tunggal">Tunggal</option><option value="tanpa">Tanpa garis</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="field-label">Warna teks &amp; garis</span>
                      <input type="color" className="field h-10 p-1" value={data.kop.warna} onChange={(e) => ubahKop({ warna: e.target.value })} />
                    </label>
                  </div>
                </>
              )}
            </div>
            <div className="self-start lg:sticky lg:top-4">
              <span className="field-label">Pratinjau</span>
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <PratinjauKop kop={data.kop} />
                <div className="mt-4 text-center text-sm font-semibold text-slate-900">LAPORAN BULANAN TAHFIDZ</div>
                <div className="mt-3 space-y-1.5">{[90, 75, 82].map((w) => <div key={w} className="h-2 rounded bg-slate-100" style={{ width: `${w}%` }} />)}</div>
              </div>
            </div>
          </div>

          {/* Tanda tangan */}
          <div className="border-t border-slate-200 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">Blok tanda tangan</h3>
                <p className="text-xs text-slate-500">Muncul di akhir laporan. Tanggal = tanggal cetak.</p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input type="checkbox" className="sakelar" checked={data.ttd.aktif} onChange={(e) => ubahTtd({ aktif: e.target.checked })} /> Tampilkan di PDF
              </label>
            </div>
            {data.ttd.aktif && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3"><label className="block">
                  <span className="field-label">Kota</span>
                  <input className="field" value={data.ttd.kota} placeholder="Contoh: Banyumas" onChange={(e) => ubahTtd({ kota: e.target.value })} />
                </label></div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {data.ttd.penanda.map((p, i) => (
                    <div key={i} className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500">Penanda tangan {i + 1}</span>
                        {data.ttd.penanda.length > 1 && (
                          <button type="button" className="btn-icon btn-icon-bahaya" aria-label="Hapus penanda tangan" onClick={() => ubahTtd({ penanda: data.ttd.penanda.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                        )}
                      </div>
                      <label className="block"><span className="field-label">Jabatan</span>
                        <textarea className="field" rows={2} value={p.jabatan} placeholder={'Mengetahui,\nMudir'} onChange={(e) => ubahPenanda(i, { jabatan: e.target.value })} /></label>
                      <label className="block"><span className="field-label">Nama</span>
                        <input className="field" value={p.nama} placeholder="Nama lengkap" onChange={(e) => ubahPenanda(i, { nama: e.target.value })} /></label>
                      <label className="block"><span className="field-label">Keterangan (opsional)</span>
                        <input className="field" value={p.keterangan} placeholder="NIY / NIP" onChange={(e) => ubahPenanda(i, { keterangan: e.target.value })} /></label>
                      <UnggahGambar kecil label="Gambar tanda tangan (opsional)" nilai={p.ttd} maks={600} onUbah={(v) => ubahPenanda(i, { ttd: v })} />
                    </div>
                  ))}
                  {data.ttd.penanda.length < 3 && (
                    <button type="button" className="flex min-h-[120px] items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                      onClick={() => ubahTtd({ penanda: [...data.ttd.penanda, { jabatan: '', nama: '', keterangan: '', ttd: null }] })}>
                      <Plus size={16} /> Tambah penanda tangan
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {!belumMigrasi && !memuat && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button type="button" className="btn btn-secondary" onClick={() => cobaCetak('mendatar')}><FileDown size={15} /> Coba cetak mendatar</button>
          <button type="button" className="btn btn-secondary" onClick={() => cobaCetak('tegak')}><FileDown size={15} /> Coba cetak tegak</button>
          <button type="button" className="btn btn-primary" disabled={menyimpan || !berubah} onClick={simpan}>{menyimpan ? 'Menyimpan…' : 'Simpan kop & tanda tangan'}</button>
        </div>
      )}
    </section>
  );
};

export default PengaturanKopLaporan;

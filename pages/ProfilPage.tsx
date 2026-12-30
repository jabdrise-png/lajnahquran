// Paket 11 · Profil saya: data diri, sapaan, ganti kata sandi, dan perangkat/sesi.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Laptop, LogOut, Mail, Phone, ShieldCheck, Smartphone, User } from 'lucide-react';
import { supabase, tetapMasuk } from '../lib/supabaseClient';
import { NotificationStore } from '../lib/NotificationStore';
import { pesanErrorRamah } from '../lib/pesanError';
import { LoadingState } from '../components/ui/SaaSPrimitives';
import { SpinnerRing } from '../components/ui/IndikatorMuat';
import { konfirmasi } from '../components/ui/Konfirmasi';
import { kekuatanSandi, muatProfilSaya, namaDenganSapaan, namaPerangkat, type ProfilSaya, type Sapaan } from '../lib/profilSaya';

const LABEL_PERAN: Record<string, string> = { superadmin: 'Superadmin', admin: 'Admin lembaga', musammi: "Musammi'" };
const inisial = (nama: string) => nama.replace(/^(ustadzah|ustadz)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || 'P';

const Kolom: React.FC<{ label: string; ikon: typeof User; nilai: string; ubah?: (v: string) => void; bantuan?: string; kunci?: boolean; sandi?: boolean; auto?: string }> = ({ label, ikon: Ikon, nilai, ubah, bantuan, kunci, sandi, auto }) => {
  const [lihat, setLihat] = useState(false);
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <div className={`flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-1 focus-within:border-blue-500 ${kunci ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-300 bg-white'}`}>
        <Ikon size={16} className="shrink-0 text-slate-400" />
        <input className="h-9 w-full bg-transparent text-sm outline-none" value={nilai} readOnly={kunci} autoComplete={auto}
          type={sandi && !lihat ? 'password' : 'text'} onChange={(e) => ubah?.(e.target.value)} />
        {sandi && (
          <button type="button" className="btn-icon -mr-2" onClick={() => setLihat((v) => !v)} aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}>
            {lihat ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
        )}
      </div>
      {bantuan && <span className="block text-xs text-slate-500">{bantuan}</span>}
    </label>
  );
};

const Kartu: React.FC<{ judul: string; ket?: string; aksi?: React.ReactNode; children: React.ReactNode }> = ({ judul, ket, aksi, children }) => (
  <section className="card">
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div><h2 className="text-base font-semibold text-slate-900">{judul}</h2>{ket && <p className="mt-0.5 text-sm text-slate-500">{ket}</p>}</div>
      {aksi}
    </div>
    <div className="space-y-4 p-5">{children}</div>
  </section>
);

const ProfilPage: React.FC = () => {
  const navigate = useNavigate();
  const [profil, setProfil] = useState<ProfilSaya | null>(null);
  const [gagal, setGagal] = useState(false);
  const [nama, setNama] = useState('');
  const [sapaan, setSapaan] = useState<Sapaan>('');
  const [hp, setHp] = useState('');
  const [simpanData, setSimpanData] = useState(false);
  const [punyaSandi, setPunyaSandi] = useState(true);
  const [sandiLama, setSandiLama] = useState('');
  const [sandiBaru, setSandiBaru] = useState('');
  const [sandiUlang, setSandiUlang] = useState('');
  const [simpanSandi, setSimpanSandi] = useState(false);

  useEffect(() => {
    void muatProfilSaya(true).then((p) => {
      if (!p) { setGagal(true); return; }
      setProfil(p); setNama(p.nama || ''); setSapaan(p.sapaan ?? (/^(ustadzah|ustazah)\b/i.test(p.nama || '') ? 'Ustadzah' : 'Ustadz')); setHp(p.no_hp || '');
    });
    void supabase.auth.getUser().then(({ data }) => {
      const prov = (data.user?.app_metadata?.providers as string[] | undefined) || [data.user?.app_metadata?.provider as string];
      setPunyaSandi(prov.includes('email'));
    });
  }, []);

  if (gagal) return <div className="card mx-auto max-w-xl p-6 text-sm text-slate-600">Profil belum bisa dimuat. Pastikan migrasi 2026_12_09_02_kesiapan_produksi.sql sudah dijalankan, lalu muat ulang halaman.</div>;
  if (!profil) return <LoadingState label="Memuat profil…" />;

  const dataBerubah = nama !== (profil.nama || '') || profil.sapaan === null || sapaan !== profil.sapaan || hp !== (profil.no_hp || '');
  const kuat = kekuatanSandi(sandiBaru);

  const simpanProfil = async () => {
    setSimpanData(true);
    try {
      const { error } = await supabase.rpc('rpc_ubah_profil_saya' as never, { p_nama: nama, p_sapaan: sapaan, p_no_hp: hp } as never);
      if (error) throw error;
      const p = await muatProfilSaya(true);
      if (p) setProfil(p);
      NotificationStore.addNotification('Profil tersimpan.', 'success');
    } catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); }
    finally { setSimpanData(false); }
  };

  const gantiSandi = async () => {
    if (sandiBaru.length < 8) return NotificationStore.addNotification('Kata sandi baru minimal 8 karakter.', 'error');
    if (sandiBaru !== sandiUlang) return NotificationStore.addNotification('Ulangan kata sandi baru tidak sama.', 'error');
    setSimpanSandi(true);
    try {
      if (punyaSandi) {
        // Pastikan pemilik akun yang mengganti: periksa kata sandi sekarang dulu.
        const { error: salah } = await supabase.auth.signInWithPassword({ email: profil.email || '', password: sandiLama });
        if (salah) throw new Error('Kata sandi sekarang salah.');
        if (sandiLama === sandiBaru) throw new Error('Kata sandi baru harus berbeda dari yang sekarang.');
      }
      const { error } = await supabase.auth.updateUser({ password: sandiBaru });
      if (error) throw error;
      await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
      setSandiLama(''); setSandiBaru(''); setSandiUlang(''); setPunyaSandi(true);
      NotificationStore.addNotification('Kata sandi diganti. Perangkat lain diminta masuk ulang.', 'success');
    } catch (e) { NotificationStore.addNotification(pesanErrorRamah(e), 'error'); }
    finally { setSimpanSandi(false); }
  };

  const keluarSemua = async () => {
    if (!(await konfirmasi({ title: 'Keluar dari semua perangkat?', description: 'Semua perangkat, termasuk perangkat ini, harus masuk ulang dengan email dan kata sandi.', confirmLabel: 'Keluar dari semua' }))) return;
    await supabase.auth.signOut({ scope: 'global' }).catch(() => undefined);
    navigate('/login', { replace: true });
  };

  const hpPerangkat = /Android|iPhone|iPad/.test(navigator.userAgent);
  const namaTampil = namaDenganSapaan(profil.nama || 'Pengguna', profil.sapaan ?? sapaan);

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-10">
      <div className="flex items-center gap-2">
        <button type="button" className="btn-icon -ml-2 lg:hidden" onClick={() => navigate(-1)} aria-label="Kembali"><ArrowLeft size={20} /></button>
        <div><h1 className="judul-halaman hidden md:block">Profil saya</h1><p className="deskripsi-halaman">Data akun, kata sandi, dan perangkat yang sedang masuk.</p></div>
      </div>

      <div className="card flex items-center gap-4 p-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-600 text-base font-semibold text-white">{inisial(profil.nama || '')}</div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-slate-900 break-words">{namaTampil}</div>
          <div className="truncate text-sm text-slate-500">{profil.email}</div>
          {profil.peran.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profil.peran.map((p, i) => <span key={i} className={`badge max-w-full whitespace-normal text-left leading-snug ${p.peran === 'admin' ? 'badge-biru' : 'badge-netral'}`}>{LABEL_PERAN[p.peran] || p.peran}{p.lembaga ? ` · ${p.lembaga}` : ''}</span>)}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Kartu judul="Data diri" ket="Nama dipakai di sapaan, absensi, dan dokumen."
          aksi={<button type="button" className="btn btn-primary btn-sm" disabled={!dataBerubah || simpanData || nama.trim().length < 2} onClick={simpanProfil}>{simpanData ? <SpinnerRing size="xs" className="text-white" /> : null} Simpan</button>}>
          <Kolom label="Nama lengkap" ikon={User} nilai={nama} ubah={setNama} auto="name" />
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Sapaan</span>
            <div className="tabs">
              {([['Ustadz', 'Ustadz'], ['Ustadzah', 'Ustadzah'], ['', 'Tanpa sapaan']] as [Sapaan, string][]).map(([v, l]) => (
                <button key={l} type="button" className={`tab ${sapaan === v ? 'tab-aktif' : ''}`} onClick={() => setSapaan(v)}>{l}</button>
              ))}
            </div>
          </div>
          <Kolom label="Nomor HP" ikon={Phone} nilai={hp} ubah={setHp} auto="tel" bantuan="Opsional. Hanya terlihat oleh Admin lembaga." />
          <Kolom label="Email masuk" ikon={Mail} nilai={profil.email || ''} kunci bantuan="Untuk mengganti email, hubungi Admin lembaga." />
        </Kartu>

        <Kartu judul={punyaSandi ? 'Kata sandi' : 'Buat kata sandi'} ket={punyaSandi ? 'Minimal 8 karakter. Setelah diganti, perangkat lain diminta masuk ulang.' : 'Akun ini masuk dengan Google. Buat kata sandi agar bisa juga masuk dengan email.'}>
          {punyaSandi && <Kolom label="Kata sandi sekarang" ikon={KeyRound} nilai={sandiLama} ubah={setSandiLama} sandi auto="current-password" />}
          <Kolom label="Kata sandi baru" ikon={KeyRound} nilai={sandiBaru} ubah={setSandiBaru} sandi auto="new-password" />
          {sandiBaru && (
            <div className="space-y-1.5" aria-live="polite">
              <div className="flex gap-1">{[1, 2, 3, 4].map((i) => <div key={i} className={`h-1.5 flex-1 rounded ${i <= kuat ? (kuat >= 3 ? 'bg-emerald-500' : kuat === 2 ? 'bg-amber-500' : 'bg-red-500') : 'bg-slate-200'}`} />)}</div>
              <div className={`text-xs ${kuat >= 3 ? 'text-emerald-700' : kuat === 2 ? 'text-amber-700' : 'text-red-700'}`}>{['', 'Terlalu lemah', 'Cukup', 'Cukup kuat', 'Kuat'][kuat]}</div>
            </div>
          )}
          <Kolom label="Ulangi kata sandi baru" ikon={KeyRound} nilai={sandiUlang} ubah={setSandiUlang} sandi auto="new-password"
            bantuan={sandiUlang && sandiUlang !== sandiBaru ? 'Belum sama dengan kata sandi baru.' : undefined} />
          <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={gantiSandi}
            disabled={simpanSandi || sandiBaru.length < 8 || sandiBaru !== sandiUlang || (punyaSandi && !sandiLama)}>
            {simpanSandi && <SpinnerRing size="xs" className="text-white" />} {punyaSandi ? 'Ganti kata sandi' : 'Buat kata sandi'}
          </button>
        </Kartu>
      </div>

      <Kartu judul="Perangkat & sesi" ket="Akun Anda sedang masuk di perangkat ini.">
        <div className="flex items-center gap-3">
          {hpPerangkat ? <Smartphone size={20} className="shrink-0 text-slate-500" /> : <Laptop size={20} className="shrink-0 text-slate-500" />}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900">Perangkat ini · {namaPerangkat()}</div>
            <div className="text-xs text-slate-500">Tetap masuk: {tetapMasuk() ? 'aktif' : 'tidak (keluar saat peramban ditutup)'}</div>
          </div>
          <span className="badge badge-hijau"><CheckCircle2 size={12} /> Sedang dipakai</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2.5 text-sm text-slate-600"><ShieldCheck size={18} className="shrink-0 text-slate-500" /> HP hilang atau pernah masuk di komputer orang lain?</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={keluarSemua}><LogOut size={14} /> Keluar dari semua perangkat</button>
        </div>
      </Kartu>
    </div>
  );
};

export default ProfilPage;

import React, { useState } from 'react';
import { ArrowLeft, Building2, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, MapPin, MessageCircle, Phone, User, Users, AlertCircle } from 'lucide-react';
import { supabase, tetapMasuk, aturTetapMasuk } from '../lib/supabaseClient';
import { useLandingPageContent } from '../hooks/useLandingPageContent';
import { Checkbox } from '../components/ui/SaaSPrimitives';
import { PanelMasuk } from './LandingPage.masuk';
import { LandingPageConfig, logoAplikasi } from '../types/landingPage';

interface LoginProps {
  onBack?: () => void;
  configOverrides?: LandingPageConfig;
}

type Mode = 'login' | 'register' | 'lupa';
type Pesan = { type: 'error' | 'success'; text: string } | null;

// Pesan galat Supabase → kalimat yang menjelaskan apa yang perlu dilakukan.
const ramahkan = (m: string): string => {
  if (/invalid login credentials/i.test(m)) return 'Email atau kata sandi belum cocok. Periksa lagi, atau atur ulang lewat "Lupa kata sandi?".';
  if (/email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Buka tautan konfirmasi di kotak masuk (atau folder spam) Anda.';
  if (/already registered|already exists/i.test(m)) return 'Email ini sudah terdaftar. Silakan masuk, atau atur ulang kata sandi bila lupa.';
  if (/rate|seconds|too many/i.test(m)) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  if (/failed to fetch|network/i.test(m)) return 'Tidak ada koneksi ke server. Periksa internet Anda lalu coba lagi.';
  return m;
};

const Google = () => (
  <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
);

const Kolom: React.FC<{
  id: string; label: string; ikon: React.ReactNode; value: string; onChange: (v: string) => void;
  type?: string; placeholder?: string; autoComplete?: string; required?: boolean; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  aksiLabel?: React.ReactNode; kanan?: React.ReactNode;
}> = ({ id, label, ikon, value, onChange, type = 'text', placeholder, autoComplete, required, inputMode, aksiLabel, kanan }) => (
  <div>
    <div className="flex items-center justify-between">
      <label htmlFor={id} className="field-label">{label}</label>
      {aksiLabel}
    </div>
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">{ikon}</span>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        autoComplete={autoComplete} required={required} inputMode={inputMode} className={`field pl-10 ${kanan ? 'pr-11' : ''}`} />
      {kanan && <span className="absolute inset-y-0 right-1.5 flex items-center">{kanan}</span>}
    </div>
  </div>
);

const TombolLihat: React.FC<{ lihat: boolean; ubah: () => void }> = ({ lihat, ubah }) => (
  <button type="button" onClick={ubah} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
    aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} title={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}>
    {lihat ? <EyeOff size={18} /> : <Eye size={18} />}
  </button>
);

const Putar = () => (
  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
);

const Login: React.FC<LoginProps> = ({ onBack, configOverrides }) => {
  const { publishedConfig: dbConfig } = useLandingPageContent();
  const publishedConfig = configOverrides || dbConfig;
  const appName = publishedConfig.theme?.appName || 'Lajnah Quran';

  const [mode, setModeMentah] = useState<Mode>(() => {
    if (typeof window === 'undefined') return 'login';
    const q = new URLSearchParams(window.location.search);
    // ?daftar=1 dipakai tombol "Daftarkan lembaga" di halaman depan.
    return q.get('lupa') ? 'lupa' : q.get('daftar') ? 'register' : 'login';
  });
  const [regType, setRegType] = useState<'create' | 'join'>('create');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Pesan>(null);
  const [lupaTerkirim, setLupaTerkirim] = useState(false);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [ingat, setIngat] = useState<boolean>(() => tetapMasuk());

  // Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mahadName, setMahadName] = useState('');
  // Fase 8 · data antrean pendaftaran lembaga + persetujuan kebijakan privasi
  const [noHp, setNoHp] = useState('');
  const [kota, setKota] = useState('');
  const [perkiraanSantri, setPerkiraanSantri] = useState('');
  const [setujuPrivasi, setSetujuPrivasi] = useState(false);
  const [orgId, setOrgId] = useState('');

  const setMode = (m: Mode) => { setModeMentah(m); setMessage(null); setLupaTerkirim(false); setLihatSandi(false); };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      aturTetapMasuk(ingat);
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      // App.tsx handles redirect
    } catch (error: any) {
      setMessage({ type: 'error', text: ramahkan(String(error?.error_description || error?.message || error)) });
    } finally {
      setLoading(false);
    }
  };

  // Fase 7 · lupa sandi: kirim tautan atur ulang. Pesan sengaja sama untuk email terdaftar/tidak.
  const handleLupa = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      if (error && !/not found|user/i.test(error.message || '')) throw error;
      setLupaTerkirim(true);
    } catch (error: any) {
      setMessage({ type: 'error', text: ramahkan(String(error?.message || error)) });
    } finally {
      setLoading(false);
    }
  };

  // Fase 7 · masuk dengan Google (akun harus sudah diundang/terdaftar di lembaga dengan email yang sama).
  const handleGoogle = async () => {
    setMessage(null);
    aturTetapMasuk(ingat);
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/app/dashboard` } });
    if (error) setMessage({ type: 'error', text: /provider is not enabled|unsupported provider/i.test(error.message || '') ? 'Masuk dengan Google belum diaktifkan oleh pengelola aplikasi.' : ramahkan(error.message) });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!fullName.trim()) return setMessage({ type: 'error', text: 'Nama lengkap wajib diisi.' });
    if (regType === 'create' && !mahadName.trim()) return setMessage({ type: 'error', text: "Nama ma'had wajib diisi." });
    if (regType === 'create' && !noHp.trim()) return setMessage({ type: 'error', text: 'Nomor HP wajib diisi agar pengelola bisa menghubungi Anda.' });
    if (regType === 'join' && !orgId.trim()) return setMessage({ type: 'error', text: 'ID Organisasi wajib diisi untuk bergabung. Mintalah kepada Admin lembaga.' });
    if (password.length < 8) return setMessage({ type: 'error', text: 'Kata sandi minimal 8 karakter.' });
    if (!setujuPrivasi) return setMessage({ type: 'error', text: 'Centang persetujuan Kebijakan Privasi untuk melanjutkan.' });

    setLoading(true);
    setMessage(null);

    try {
      const metaData: Record<string, string> = {
        full_name: fullName.trim(),
        role: 'pending', // Always pending until approved
      };

      if (regType === 'create') {
        metaData.mahad_name = mahadName.trim();
        metaData.no_hp = noHp.trim();
        metaData.kota = kota.trim();
        metaData.perkiraan_santri = perkiraanSantri.trim();
      } else {
        metaData.target_organization_id = orgId.trim();
      }

      const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: metaData } });
      if (error) throw error;

      setMessage({
        type: 'success',
        text: regType === 'create'
          ? 'Pendaftaran terkirim. Periksa email untuk konfirmasi, lalu tunggu persetujuan pengelola aplikasi (biasanya 1×24 jam).'
          : 'Pendaftaran terkirim. Periksa email untuk konfirmasi, lalu minta Admin lembaga mengaktifkan akun Anda.',
      });
      setPassword('');
      setTimeout(() => { setModeMentah('login'); setLihatSandi(false); }, 4000);
    } catch (error: any) {
      setMessage({ type: 'error', text: ramahkan(String(error?.message || error)) });
    } finally {
      setLoading(false);
    }
  };

  const kembali = (
    <button type="button" onClick={() => setMode('login')} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
      <ArrowLeft size={15} /> Kembali ke masuk
    </button>
  );

  const kotakPesan = message && (
    <div role={message.type === 'error' ? 'alert' : 'status'}
      className={`mt-5 flex gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${message.type === 'error' ? 'border-red-100 bg-red-50 text-red-700' : 'border-emerald-100 bg-emerald-50 text-emerald-800'}`}>
      {message.type === 'error' ? <AlertCircle size={18} className="mt-px shrink-0" /> : <CheckCircle2 size={18} className="mt-px shrink-0" />}
      <span>{message.text}</span>
    </div>
  );

  const sandiKanan = <TombolLihat lihat={lihatSandi} ubah={() => setLihatSandi((v) => !v)} />;

  return (
    <div className="flex min-h-screen bg-white selection:bg-blue-100 selection:text-blue-900">
      <main className="flex w-full flex-col lg:w-[46%] lg:min-w-[520px]">
        <header className="flex items-center justify-between px-6 py-5 sm:px-10">
          <a href="/" onClick={(e) => { if (onBack) { e.preventDefault(); onBack(); } }} className="flex items-center gap-2.5 text-base font-semibold text-slate-900">
            <img src={logoAplikasi(publishedConfig.theme?.logoUrl)} alt="" className="h-8 w-8 object-contain" />
            {appName}
          </a>
          <a href="/" onClick={(e) => { if (onBack) { e.preventDefault(); onBack(); } }} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft size={15} /> Beranda
          </a>
        </header>

        <div className="flex flex-1 items-center justify-center px-6 py-8 sm:px-10">
          <div className={`w-full ${mode === 'register' ? 'max-w-[480px]' : 'max-w-[400px]'}`}>

            {mode === 'login' && (
              <div className="animate-in fade-in duration-300">
                <h1 className="text-xl font-semibold text-slate-900">Masuk</h1>
                <p className="mt-1.5 text-sm text-slate-500">Gunakan email yang didaftarkan Admin lembaga Anda.</p>
                {kotakPesan}
                <form className="mt-7 space-y-4" onSubmit={handleLogin}>
                  <Kolom id="email" label="Email" ikon={<Mail size={18} />} type="email" autoComplete="email" required
                    value={email} onChange={setEmail} placeholder="nama@lembaga.sch.id" />
                  <Kolom id="password" label="Kata sandi" ikon={<Lock size={18} />} type={lihatSandi ? 'text' : 'password'} autoComplete="current-password" required
                    value={password} onChange={setPassword} placeholder="Kata sandi" kanan={sandiKanan}
                    aksiLabel={<button type="button" onClick={() => setMode('lupa')} className="mb-1.5 text-sm font-medium text-blue-700 hover:text-blue-800">Lupa kata sandi?</button>} />
                  <Checkbox checked={ingat} onChange={setIngat} label="Tetap masuk di perangkat ini" />
                  <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full justify-center">
                    {loading ? <><Putar /> Memproses…</> : 'Masuk'}
                  </button>
                </form>
                <div className="my-6 flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />atau<span className="h-px flex-1 bg-slate-200" /></div>
                <button type="button" onClick={handleGoogle} className="btn btn-secondary btn-lg w-full justify-center"><Google /> Masuk dengan Google</button>
                <p className="mt-8 text-center text-sm text-slate-500">
                  Belum terdaftar?{' '}
                  <button type="button" onClick={() => setMode('register')} className="font-medium text-blue-700 hover:text-blue-800">Daftarkan lembaga →</button>
                </p>
              </div>
            )}

            {mode === 'lupa' && (
              <div className="animate-in fade-in duration-300">
                {kembali}
                <h1 className="text-xl font-semibold text-slate-900">Lupa kata sandi</h1>
                <p className="mt-1.5 text-sm text-slate-500">Masukkan email akun Anda. Kami kirim tautan untuk membuat kata sandi baru.</p>
                {lupaTerkirim && (
                  <div role="status" className="mt-6 flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-800">
                    <CheckCircle2 size={20} className="shrink-0" />
                    <div>
                      <p className="font-semibold">Tautan sudah dikirim</p>
                      <p className="mt-0.5">Jika email tersebut terdaftar, periksa kotak masuk atau folder spam.</p>
                    </div>
                  </div>
                )}
                {kotakPesan}
                <form className="mt-5 space-y-4" onSubmit={handleLupa}>
                  <Kolom id="email-lupa" label="Email" ikon={<Mail size={18} />} type="email" autoComplete="email" required
                    value={email} onChange={setEmail} placeholder="nama@lembaga.sch.id" />
                  <button type="submit" disabled={loading} className={`btn btn-lg w-full justify-center ${lupaTerkirim ? 'btn-secondary' : 'btn-primary'}`}>
                    {loading ? <><Putar /> Mengirim…</> : lupaTerkirim ? 'Kirim ulang tautan' : 'Kirim tautan atur ulang'}
                  </button>
                </form>
              </div>
            )}

            {mode === 'register' && (
              <div className="animate-in fade-in duration-300">
                {kembali}
                <h1 className="text-xl font-semibold text-slate-900">Daftarkan lembaga</h1>
                <p className="mt-1.5 text-sm text-slate-500">Lembaga aktif setelah disetujui pengelola aplikasi, biasanya 1×24 jam.</p>
                <div className="tabs mt-6 w-full" role="tablist">
                  <button type="button" role="tab" aria-selected={regType === 'create'} onClick={() => { setRegType('create'); setMessage(null); }}
                    className={`tab flex-1 justify-center ${regType === 'create' ? 'tab-aktif' : ''}`}>Ma'had baru</button>
                  <button type="button" role="tab" aria-selected={regType === 'join'} onClick={() => { setRegType('join'); setMessage(null); }}
                    className={`tab flex-1 justify-center ${regType === 'join' ? 'tab-aktif' : ''}`}>Bergabung ke ma'had</button>
                </div>
                {kotakPesan}
                <form className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={handleRegister}>
                  <div className="sm:col-span-2"><Kolom id="nama" label="Nama lengkap" ikon={<User size={18} />} autoComplete="name" required value={fullName} onChange={setFullName} placeholder="Nama Anda" /></div>
                  {regType === 'create' ? (
                    <>
                      <div className="sm:col-span-2"><Kolom id="mahad" label="Nama ma'had" ikon={<Building2 size={18} />} value={mahadName} onChange={setMahadName} placeholder="mis. Ma'had Al-Faruq" /></div>
                      <Kolom id="hp" label="No. HP" ikon={<Phone size={18} />} type="tel" autoComplete="tel" value={noHp} onChange={setNoHp} placeholder="08xx" />
                      <Kolom id="kota" label="Kota" ikon={<MapPin size={18} />} value={kota} onChange={setKota} placeholder="Kota/kabupaten" />
                      <div className="sm:col-span-2"><Kolom id="santri" label="Perkiraan jumlah santri" ikon={<Users size={18} />} inputMode="numeric" value={perkiraanSantri} onChange={setPerkiraanSantri} placeholder="mis. 150" /></div>
                    </>
                  ) : (
                    <div className="sm:col-span-2">
                      <Kolom id="org" label="ID Organisasi" ikon={<KeyRound size={18} />} value={orgId} onChange={setOrgId} placeholder="Minta ke Admin lembaga" />
                    </div>
                  )}
                  <div className="border-t border-slate-100 pt-4 sm:col-span-2">
                    <Kolom id="email-daftar" label="Email" ikon={<Mail size={18} />} type="email" autoComplete="email" required value={email} onChange={setEmail} placeholder="nama@lembaga.sch.id" />
                  </div>
                  <div className="sm:col-span-2">
                    <Kolom id="sandi-daftar" label="Kata sandi" ikon={<Lock size={18} />} type={lihatSandi ? 'text' : 'password'} autoComplete="new-password" required
                      value={password} onChange={setPassword} placeholder="Minimal 8 karakter" kanan={sandiKanan} />
                  </div>
                  <label className="flex items-start gap-2.5 text-sm text-slate-600 sm:col-span-2">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600" checked={setujuPrivasi} onChange={(e) => setSetujuPrivasi(e.target.checked)} />
                    <span>Saya menyetujui <a href="/syarat" target="_blank" rel="noopener" className="font-medium text-blue-700 underline">Syarat Layanan</a>, <a href="/privasi" target="_blank" rel="noopener" className="font-medium text-blue-700 underline">Kebijakan Privasi</a> dan bertanggung jawab memperoleh persetujuan wali sebelum mengunggah data santri.</span>
                  </label>
                  <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full justify-center sm:col-span-2">
                    {loading ? <><Putar /> Mendaftarkan…</> : 'Kirim pendaftaran'}
                  </button>
                </form>
                <p className="mt-4 text-center text-xs text-slate-400">Tidak ada masa uji coba; harga sesuai paket jumlah santri.</p>
              </div>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-6 py-5 text-xs text-slate-400 sm:px-10">
          <span>© {new Date().getFullYear()} {appName}</span>
          <span className="flex gap-4">
            <a href="/privasi" target="_blank" rel="noopener" className="hover:text-slate-600">Kebijakan privasi</a>
            <a href="/syarat" target="_blank" rel="noopener" className="hover:text-slate-600">Syarat layanan</a>
            <a href="/#faq" className="inline-flex items-center gap-1 hover:text-slate-600"><MessageCircle size={13} /> Bantuan</a>
          </span>
        </footer>
      </main>

      <PanelMasuk config={publishedConfig} />
    </div>
  );
};

export default Login;

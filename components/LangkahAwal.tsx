/**
 * Paket 30 · Kartu "Langkah awal" di Beranda Admin. Status tiap langkah dihitung dari data (lib/langkahAwal).
 * Hilang sendiri bila semua langkah wajib selesai; bisa disembunyikan (tersimpan per lembaga di perangkat ini).
 * HP: ringkas (cincin + langkah berikutnya), ketuk "Lanjut" untuk membuka daftar lengkap.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { useHp } from '../hooks/useHp';
import { hitungLangkah, ringkasLangkah, type Langkah } from '../lib/langkahAwal';

const kunciSembunyi = (org: string) => `lq-langkah-awal-sembunyi:${org}`;
const bacaSembunyi = (org: string) => { try { return localStorage.getItem(kunciSembunyi(org)) === '1'; } catch { return false; } };

const Cincin: React.FC<{ n: number; total: number }> = ({ n, total }) => {
  const r = 20; const k = 2 * Math.PI * r;
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" className="shrink-0" aria-hidden="true">
      <circle cx="26" cy="26" r={r} fill="none" stroke="#e5e5e5" strokeWidth="5" />
      <circle cx="26" cy="26" r={r} fill="none" stroke="#10b981" strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${(n / total) * k} ${k}`} transform="rotate(-90 26 26)" />
      <text x="26" y="30" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">{n}/{total}</text>
    </svg>
  );
};

const BarisLangkah: React.FC<{ l: Langkah; no: number; buka: boolean; onToggle: () => void }> = ({ l, no, buka, onToggle }) => (
  <li className="py-3 border-t border-slate-100">
    <div className="flex items-start gap-3">
      <div className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold ${l.selesai ? 'bg-emerald-600 text-white' : 'border-2 border-slate-200 text-slate-500'}`}>
        {l.selesai ? <Check size={14} strokeWidth={3} /> : no}
      </div>
      <button type="button" onClick={onToggle} className="flex-1 min-w-0 text-left" aria-expanded={buka}>
        <div className={`text-sm font-semibold ${l.selesai ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
          {l.judul}{l.opsional && <span className="ml-1.5 text-xs font-normal text-slate-500 no-underline">(opsional)</span>}
        </div>
        <div className="text-xs text-slate-500 mt-0.5">
          {l.ket}{l.info && <> · <span className="text-slate-700 font-medium">{l.info}</span></>}
        </div>
      </button>
      {!l.selesai && (
        <Link to={l.tujuan} className={`btn btn-sm shrink-0 ${buka ? 'btn-primary' : 'btn-secondary'}`}>Buka</Link>
      )}
    </div>
    {buka && (
      <div className="mt-2.5 ml-10 rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm text-slate-600 space-y-1.5">
        <div className="font-semibold text-slate-800">Cara mengerjakan · {l.lokasi}</div>
        {l.cara.map((c, i) => <div key={i}>{i + 1}. {c}</div>)}
        <div className="text-xs text-slate-500 pt-1">{l.syarat}</div>
      </div>
    )}
  </li>
);

const LangkahAwal: React.FC = () => {
  const d = useSupabaseData();
  const hp = useHp();
  // id lembaga diambil dari getOrgId (profil tidak memuatnya), agar pilihan "Sembunyikan" benar-benar tersimpan
  const { getOrgId } = d;
  const [org, setOrg] = useState<string | null>(null);
  useEffect(() => {
    let batal = false;
    getOrgId().then((id) => { if (!batal) setOrg(id || ''); }).catch(() => { if (!batal) setOrg(''); });
    return () => { batal = true; };
  }, [getOrgId]);
  const tersimpan = useMemo(() => (org ? bacaSembunyi(org) : false), [org]);
  const [ditutup, setDitutup] = useState(false);
  const sembunyi = tersimpan || ditutup;
  const [buka, setBuka] = useState<string | null>(null);
  const [lengkapHp, setLengkapHp] = useState(false);

  const langkah = useMemo(() => hitungLangkah({
    orgName: d.orgName, orgLogo: d.orgLogo,
    tahunAktif: d.selectedAcademicYear || null,
    jumlahKelas: Math.max((d.masterKelasRelasi || []).length, (d.masterKelas || []).length),
    jumlahSantri: (d.santri || []).length,
    musammi: (d.musammi || []).map((m) => ({ id: m.id, user_id: m.user_id })),
    halaqah: (d.halaqah || []).map((h) => ({
      musammiId: h.musammi?.id ?? null,
      jumlahAnggota: (h.active_santri || h.santri || []).length,
      jumlahWaktu: (h.waktu || []).length,
    })),
    jumlahPeriode: (d.evaluationPeriods || []).length,
    jumlahTarget: (d.classTargets || []).length,
    telegramTersambung: (d.appSettings || []).some((s) => ['TELEGRAM_BOT_USERNAME', 'TELEGRAM_BOT_TOKEN'].includes(s.key) && String(s.value || '').trim()),
    adaAbsensi: (d.attendance || []).length > 0 || (d.setoranHarian || []).length > 0,
  }), [d.orgName, d.orgLogo, d.selectedAcademicYear, d.masterKelasRelasi, d.masterKelas, d.santri, d.musammi, d.halaqah,
    d.evaluationPeriods, d.classTargets, d.appSettings, d.attendance, d.setoranHarian]);

  const r = ringkasLangkah(langkah);
  if (d.userProfile?.role !== 'admin' || org === null || sembunyi || r.semuaWajibSelesai) return null;

  const sembunyikan = () => {
    try { if (org) localStorage.setItem(kunciSembunyi(org), '1'); } catch { /* abaikan */ }
    setDitutup(true);
  };

  if (hp && !lengkapHp) {
    return (
      <div className="card p-4 flex items-center gap-3">
        <Cincin n={r.selesai} total={r.total} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-slate-900">Langkah awal belum selesai</div>
          {r.berikutnya && <div className="text-xs text-slate-500 truncate">Berikutnya: {r.berikutnya.judul}</div>}
        </div>
        <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => { setLengkapHp(true); setBuka(r.berikutnya?.id || null); }}>Lanjut</button>
      </div>
    );
  }

  return (
    <section className="card p-4 sm:p-5" aria-label="Langkah awal">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Langkah awal</h2>
          <p className="text-sm text-slate-500">{r.selesai} dari {r.total} selesai · ikuti urutannya agar data saling tersambung</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {hp && <button type="button" className="btn-tautan text-xs" onClick={() => setLengkapHp(false)}><ChevronDown size={14} className="rotate-180 inline" /> Ringkas</button>}
          <button type="button" className="btn-tautan text-xs text-slate-500" onClick={sembunyikan}>Sembunyikan</button>
        </div>
      </div>
      <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(r.selesai / r.total) * 100}%` }} />
      </div>
      <ol className="mt-3">
        {langkah.map((l, i) => (
          <BarisLangkah key={l.id} l={l} no={i + 1} buka={buka === l.id} onToggle={() => setBuka(buka === l.id ? null : l.id)} />
        ))}
      </ol>
    </section>
  );
};

export default LangkahAwal;

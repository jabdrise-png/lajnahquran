/**
 * Cek keaslian raport (publik, /verify/:kode) — Paket 30: tampilan baru berbahasa sehari-hari.
 * Tiga keadaan: raport asli (published), versi lama (amended/archived), tidak ditemukan.
 * Sidik digital (SHA-256) tetap ada di "Detail teknis". Nama santri disensor server untuk publik.
 */
import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Check, Clock, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { angkaId } from '../lib/tampilanMusammi';

export interface HasilCek {
  valid?: boolean; is_superseded?: boolean; status?: string; version_no?: number;
  organization_name?: string; santri_nama?: string; marhalah?: string; kelas?: string;
  academic_year_name?: string; academic_year?: string; semester_name?: string;
  final_score?: number | string | null; predikat?: string | null; snapshot_hash?: string | null;
  verification_code?: string | null; published_at?: string | null; amendment_reason?: string | null;
  error?: string; message?: string;
}

export type KeadaanCek = 'asli' | 'lama' | 'tidak';
export const keadaanCek = (h: HasilCek): KeadaanCek => (h.valid ? 'asli' : h.is_superseded ? 'lama' : 'tidak');

const tglPendek = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';

const GAYA: Record<KeadaanCek, { warna: string; latar: string; judul: string; sub: string; Ikon: typeof Check }> = {
  asli: { warna: '#15803d', latar: '#f0fdf4', judul: 'Raport asli', sub: 'Terbit resmi dari lembaga dan isinya belum diubah.', Ikon: Check },
  lama: { warna: '#b45309', latar: '#fffbeb', judul: 'Versi lama', sub: 'Raport ini asli, tetapi sudah diganti versi yang lebih baru.', Ikon: Clock },
  tidak: { warna: '#b91c1c', latar: '#fef2f2', judul: 'Tidak ditemukan', sub: 'Kode ini tidak terdaftar sebagai raport resmi.', Ikon: X },
};

const Baris: React.FC<{ l: string; children: React.ReactNode }> = ({ l, children }) => (
  <div className="flex justify-between gap-3 py-2.5 border-t border-slate-100 text-sm">
    <span className="text-slate-500">{l}</span>
    <span className="font-semibold text-slate-900 text-right">{children}</span>
  </div>
);

const VerifyReportPage: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialCode = routeCode || searchParams.get('code') || '';
  const [inputCode, setInputCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<HasilCek | null>(null);

  const runVerification = async (codeToVerify: string) => {
    const clean = codeToVerify.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const { data, error } = await (supabase as any).rpc('rpc_verify_report_card', { p_code: clean });
      setHasil(error ? { valid: false } : (data || { valid: false }));
    } catch {
      setHasil({ valid: false, message: 'Layanan cek sedang tidak dapat diakses. Coba lagi beberapa saat.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) { setInputCode(initialCode); runVerification(initialCode); }
  }, [initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const k = inputCode.trim();
    if (!k) return;
    navigate(`/verify/${encodeURIComponent(k)}`, { replace: true });
    runVerification(k);
  };

  const keadaan = hasil ? keadaanCek(hasil) : null;
  const g = keadaan ? GAYA[keadaan] : null;
  const tahun = hasil?.academic_year_name || hasil?.academic_year;
  const nilai = hasil?.final_score === null || hasil?.final_score === undefined || hasil?.final_score === '' ? null : angkaId(hasil.final_score, 2);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-100 py-6 sm:py-10 px-4">
      <div className="max-w-md mx-auto space-y-3">
        <div className="card p-4 sm:p-5 space-y-2.5">
          <h1 className="text-base font-semibold text-slate-900">Cek keaslian raport</h1>
          <p className="text-sm text-slate-500 leading-relaxed">Pindai QR di raport, atau ketik kode yang tertulis di bawah QR.</p>
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text" value={inputCode} onChange={(e) => setInputCode(e.target.value)}
              placeholder="LQ-…" aria-label="Kode raport" autoCapitalize="characters"
              className="field flex-1 min-w-0 font-mono"
            />
            <button type="submit" disabled={loading || !inputCode.trim()} className="btn btn-primary shrink-0">
              {loading ? 'Memeriksa…' : 'Cek'}
            </button>
          </form>
        </div>

        {hasil && g && !loading && (
          <div className="card p-4 sm:p-5" role="status">
            <div className="flex flex-col items-center text-center py-5 rounded-xl" style={{ background: g.latar }}>
              <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: g.warna }}>
                <g.Ikon size={28} color="#fff" strokeWidth={3} />
              </div>
              <div className="mt-3 text-base font-semibold" style={{ color: g.warna }}>{g.judul}</div>
              <div className="text-sm text-slate-600 mt-0.5 px-4">{hasil.message && keadaan === 'tidak' ? hasil.message : g.sub}</div>
            </div>

            {keadaan !== 'tidak' && (
              <>
                <div className="mt-3 text-center">
                  <div className="text-base font-semibold text-slate-900">{hasil.santri_nama || '-'}</div>
                  <div className="text-sm text-slate-500">
                    {[hasil.organization_name, hasil.kelas ? `Kelas ${hasil.kelas}` : null].filter(Boolean).join(' · ') || '-'}
                  </div>
                </div>
                <div className="mt-3">
                  {(tahun || hasil.semester_name) && <Baris l="Tahun ajaran">{[tahun, hasil.semester_name].filter(Boolean).join(' · ')}</Baris>}
                  {keadaan === 'asli' ? (
                    <>
                      <Baris l="Nilai akhir">{nilai ?? '-'}{hasil.predikat ? ` · ${hasil.predikat}` : ''}</Baris>
                      <Baris l="Diterbitkan">{tglPendek(hasil.published_at)}</Baris>
                      <Baris l="Kode"><span className="font-mono">{hasil.verification_code || '-'}</span></Baris>
                    </>
                  ) : (
                    <>
                      <Baris l="Versi ini">v{hasil.version_no || 1} · {tglPendek(hasil.published_at)}</Baris>
                      {hasil.amendment_reason && <Baris l="Alasan perubahan">{hasil.amendment_reason}</Baris>}
                    </>
                  )}
                </div>
                {keadaan === 'lama' && (
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">Minta raport terbaru dari lembaga, lalu pindai QR-nya.</p>
                )}
                {hasil.snapshot_hash && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-semibold text-blue-700">Detail teknis (sidik digital)</summary>
                    <p className="mt-2 text-xs text-slate-500">Sidik digital SHA-256 dari isi raport saat diterbitkan. Isi yang diubah menghasilkan sidik berbeda.</p>
                    <div className="mt-1.5 rounded-lg bg-slate-50 border border-slate-200 p-2.5 font-mono text-xs break-all text-slate-700">{hasil.snapshot_hash}</div>
                  </details>
                )}
              </>
            )}

            {keadaan === 'tidak' && (
              <div className="mt-3 text-sm text-slate-600 space-y-1.5 leading-relaxed">
                <div>• Periksa lagi huruf dan angkanya (O dan 0 sering tertukar).</div>
                <div>• Kode diawali <span className="font-mono">LQ-</span> dan tertulis di bawah QR.</div>
                <div>• Masih ragu? Tanyakan langsung ke lembaga penerbit raport.</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyReportPage;

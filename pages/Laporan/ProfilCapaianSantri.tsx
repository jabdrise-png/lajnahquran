/**
 * Profil Capaian Santri (Paket 16 · urutan 4): seluruh capaian satu santri pada satu tahun ajaran.
 *  - Halaman /app/capaian/:studentId untuk admin & musammi' (data aplikasi).
 *  - Dipakai juga di "Kelas Saya" wali kelas (data dari rpc_kelas_saya, hanya lihat).
 * Menggantikan detail santri lama di Progres Evaluasi (yang membaca data model lama).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Send, Share2 } from 'lucide-react';
import { useHp } from '../../hooks/useHp';
import { useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSupabaseData, useDataBerat } from '../../hooks/useSupabaseData';
import { useRentangSemester } from '../../hooks/useRentangSemester';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { kirimAntrianSekarang } from '../../lib/antrianPesan';
import { StatCard, EmptyState, LoadingState } from '../../components/ui/SaaSPrimitives';
import { Kartu } from './analitik/bersama';
import { WARNA } from '../../lib/warnaMudir';
import { bacaAturanMurojaah, fmtA, targetHafalanSantri, targetMurojaahSantri, type TargetKelasMasuk } from '../../lib/analisisMudir';
import { LABEL_PROYEKSI, sisaBulan } from '../../lib/analisisLanjut';
import { teksKelancaran } from '../../lib/penilaianSetoran';
import { periodeTahun, labelSumbu } from '../../lib/cakupanLaporan';
import { normalisasiKop } from '../../lib/kopLaporan';
import {
  pesanCapaian, profilSantri, semesterBerjalan,
  type AnggotaCapaian, type DataCapaian, type HalaqahCapaian, type RiwayatKelas, type SantriCapaian,
} from '../../lib/profilSantri';
import type { EvaluationPeriod, PeriodRecap } from '../../lib/rekapAdapter';
import type { PercobaanUjian } from '../../lib/ujian';
import TabelUrut from '../../components/ui/TabelUrut';

/** Angka asli periode, hanya bila berbeda dari angka per bulan (periode tidak tepat satu bulan). */
const asli = (v: number, a: number | null | undefined, satuan: string, hari?: number) => (a === null || a === undefined || a === v ? '' : ` (asli ${fmtA(a)} ${satuan} dalam ${hari} hari)`);
type TitikProfil = { ziyadah: number | null; murojaah_juz: number | null; hari: number };
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tg = (d?: string | null) => { if (!d) return '-'; const t = new Date(`${d}T12:00:00`); return `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`; };
const SUMBU = { fontSize: 11, fill: WARNA.teksLemah };

/** Tampilan profil — data diberikan pemanggil (admin/musammi' atau wali kelas). */
export const ProfilCapaianSantri: React.FC<{
  santriId: number; data: DataCapaian; riwayatKelas: RiwayatKelas[]; namaLembaga: string;
  onKembali?: () => void; bolehKirim?: boolean;
}> = ({ santriId, data, riwayatKelas, namaLembaga, onKembali, bolehKirim = false }) => {
  const s = data.santri.find((x) => Number(x.id) === santriId);
  const hari = new Date().toISOString().slice(0, 10);
  const semester = semesterBerjalan(data, hari);
  const [sibuk, setSibuk] = useState<'pdf' | 'kirim' | null>(null);
  const hp = useHp();
  // HP: PDF bisa langsung dibagikan (WhatsApp, dll.) bila peramban mendukung berbagi berkas
  const bisaBagikan = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
    && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] });
  const hMap = useMemo(() => new Map(data.halaqah.map((h) => [Number(h.id), h])), [data.halaqah]);
  const prof = useMemo(() => {
    if (!s) return null;
    const ps = periodeTahun(data.periode, data.tahunId, data.tahun);
    const akhir = (semester === 'Genap' ? data.genap.selesai : data.ganjil.selesai) || null;
    return profilSantri({
      santriId, periode: ps, recaps: data.recaps,
      namaHalaqah: (id) => (id === null ? '-' : hMap.get(id)?.nama || `Halaqah #${id}`),
      target_hafalan: targetHafalanSantri(s, data.target, semester),
      sisaBulan: akhir ? sisaBulan(hari, akhir) : null, predikat: data.predikat,
    });
  }, [s, data, semester, hMap, santriId, hari]);
  const ujian = useMemo(() => data.ujian
    .filter((u) => Number(u.santri_id) === santriId && String(u.academic_year_id) === String(data.tahunId) && u.status !== 'voided')
    .sort((a, b) => String(b.semester_name).localeCompare(String(a.semester_name)) || (b.attempt_no || 0) - (a.attempt_no || 0)), [data, santriId]);
  const halaqahRiw = useMemo(() => data.anggota.filter((m) => Number(m.student_id) === santriId)
    .sort((a, b) => b.valid_from.localeCompare(a.valid_from)), [data.anggota, santriId]);

  if (!s) return <EmptyState title="Santri tidak ditemukan" description="Santri ini tidak ada pada tahun ajaran yang dilihat." />;
  // halaqah sekarang: keanggotaan terbuka di halaqah yang masih aktif (boleh lebih dari satu, jenis berbeda)
  const hSekarang = halaqahRiw.filter((m) => !m.valid_to).map((m) => hMap.get(Number(m.halaqah_id))).filter((x): x is NonNullable<typeof x> => !!x && x.is_active !== false);
  const identitas = [s.marhalah, s.kelas && `Kelas ${s.kelas}`,
    hSekarang.length === 1 ? `${/^halaqah/i.test(hSekarang[0].nama) ? '' : 'Halaqah '}${hSekarang[0].nama}${hSekarang[0].musammi?.nama ? ` (${hSekarang[0].musammi.nama})` : ''}` : hSekarang.length ? `Halaqah ${hSekarang.map((x) => x.nama).join(', ')}` : null,
  ].filter(Boolean).join(' · ');
  const targetMj = prof ? targetMurojaahSantri(s.marhalah, prof.total_juz, bacaAturanMurojaah(data.aturanMurojaah ?? undefined)) : null;
  const adaKel = !!prof?.riwayat.some((b) => b.kelancaran);
  const riwayatGabung = [
    ...riwayatKelas.map((k) => ({ jenis: 'Kelas' as const, nama: [k.marhalah_name, k.class_name].filter(Boolean).join(' ') || '-', mulai: k.berlaku_mulai, sampai: k.berlaku_sampai })),
    ...halaqahRiw.map((m) => ({ jenis: 'Halaqah' as const, nama: hMap.get(Number(m.halaqah_id))?.nama || `#${m.halaqah_id}`, mulai: m.valid_from, sampai: m.valid_to })),
  ];

  const unduh = async (bagikan = false) => {
    if (!prof) return;
    setSibuk('pdf');
    try {
      const { data: k } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc('rpc_kop_laporan');
      const { buatPdfProfil } = await import('../../lib/profilSantriPdf');
      const doc = buatPdfProfil({ lembaga: namaLembaga, nama: s.nama, identitas: `${identitas} · NIS ${s.nis || s.kode || '-'}`, tahun: data.tahunNama, semester, prof, ujian, riwayat: riwayatGabung, kop: normalisasiKop(k, namaLembaga) });
      const namaBerkas = `Profil_Capaian_${s.nama.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`;
      if (bagikan) {
        const berkas = new File([doc.output('blob')], namaBerkas, { type: 'application/pdf' });
        try { await navigator.share({ files: [berkas], title: `Profil capaian ${s.nama}` }); } catch { /* dibatalkan pengguna */ }
      } else doc.save(namaBerkas);
    } catch (e) { tampilkanError(e, 'Gagal membuat PDF'); } finally { setSibuk(null); }
  };
  const kirim = async () => {
    if (!prof || !s.telegram_chat_id) return;
    setSibuk('kirim');
    try {
      // Paket 27 (S1): lewat antrian Telegram (riwayat & kirim ulang di Notifikasi Telegram)
      const { data: hasil, error } = await (supabase as any).rpc('rpc_kirim_pesan_santri', {
        p_items: [{ santri_id: Number(s.id), pesan: pesanCapaian(s.nama, data.tahunNama, prof, prof.proyeksi ? LABEL_PROYEKSI[prof.proyeksi.status] : null) }],
        p_sumber: 'profil_capaian',
      });
      if (error) throw error;
      const ok = Number(hasil?.antri || 0) > 0;
      if (ok) kirimAntrianSekarang();
      NotificationStore.addNotification(ok ? 'Ringkasan capaian masuk antrian dan terkirim ke wali dalam beberapa detik.' : 'Pesan tidak masuk antrian: wali belum menautkan Telegram atau bot belum aktif.', ok ? 'success' : 'error');
    } catch (e) { tampilkanError(e, 'Gagal mengirim pesan'); } finally { setSibuk(null); }
  };

  return (
    <div className="space-y-4 pb-12">
      <div className="card p-4 sm:p-5">
        {onKembali && <button type="button" onClick={onKembali} className="btn-tautan mb-3 gap-1 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft size={15} /> Kembali</button>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900">{s.nama}</h1>
            <p className="mt-1 text-sm text-slate-600">{identitas}</p>
            <p className="text-xs text-slate-500">Tahun ajaran {data.tahunNama} · NIS {s.nis || s.kode || '-'}</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            {bolehKirim && (
              <button type="button" className="btn btn-secondary" onClick={kirim} disabled={!prof || !s.telegram_chat_id || sibuk !== null}
                title={s.telegram_chat_id ? 'Kirim ringkasan ke Telegram wali santri' : 'Telegram wali santri belum tertaut'}>
                <Send size={15} /> {sibuk === 'kirim' ? 'Mengirim…' : 'Kirim ke wali santri'}
              </button>
            )}
            {hp && bisaBagikan && <button type="button" className="btn btn-secondary" onClick={() => unduh(true)} disabled={!prof || sibuk !== null}><Share2 size={15} /> Bagikan PDF</button>}
            <button type="button" className="btn btn-primary" onClick={() => unduh()} disabled={!prof || sibuk !== null}><Download size={15} /> {sibuk === 'pdf' ? 'Membuat PDF…' : 'Unduh PDF'}</button>
          </div>
        </div>
      </div>

      {!prof || !prof.riwayat.length ? <EmptyState title="Belum ada rekap" description="Santri ini belum punya rekap periode pada tahun ajaran ini." /> : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total hafalan" value={prof.total_juz === null ? '-' : `${fmtA(prof.total_juz)} juz`} meta={prof.target_hafalan ? `target ${fmtA(prof.target_hafalan)} juz · ${prof.proyeksi ? LABEL_PROYEKSI[prof.proyeksi.status].toLowerCase() : `${prof.capaian}%`}` : 'target kelas belum diatur'} />
          <StatCard label="Ziyadah per bulan" value={prof.ziyadah_per_bulan === null ? '-' : `${fmtA(prof.ziyadah_per_bulan)} hal`} meta={`total ${fmtA(prof.ziyadah_total)} hal tahun ini`} />
          <StatCard label="Murojaah per bulan" value={prof.murojaah_juz_per_bulan === null ? '-' : `${fmtA(prof.murojaah_juz_per_bulan)} juz`} meta="rata-rata tahun ini" />
          <StatCard label="Kehadiran" value={fmtA(prof.kehadiran, '%')} meta="seluruh periode tahun ini" />
        </div>

        {prof.proyeksi && prof.proyeksi.status === 'diperkirakan_belum' && (
          <div className="card p-4 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{LABEL_PROYEKSI[prof.proyeksi.status]}</span>
            {prof.proyeksi.perlu_hal !== null && ` · perlu sekitar ${fmtA(prof.proyeksi.perlu_hal)} halaman per bulan sampai akhir semester ${semester} (sekarang ${fmtA(prof.proyeksi.laju_hal)} hal/bulan).`}
          </div>
        )}

        <Kartu judul="Perkembangan hafalan" ket="Garis: total hafalan (juz) · Batang: ziyadah disetarakan per bulan (halaman)">
          <div className={hp ? 'h-[190px]' : 'h-[240px]'}>
            <ResponsiveContainer>
              <ComposedChart data={prof.grafik} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={WARNA.grid} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={prof.grafik.length > 6 ? Math.ceil(prof.grafik.length / 6) - 1 : 0} height={34}
                  tick={({ x, y, payload }: { x: number; y: number; payload: { value: string } }) => (
                    <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={WARNA.teksLemah}>{labelSumbu(payload.value).map((b, i) => <tspan key={i} x={x} dy={i ? 12 : 0}>{b}</tspan>)}</text>
                  )} />
                <YAxis yAxisId="juz" tick={SUMBU} tickLine={false} axisLine={false} />
                <YAxis yAxisId="hal" orientation="right" hide />
                <Tooltip formatter={(v: number, k: string, p: { payload?: TitikProfil }) => (k === 'total_juz' ? [`${fmtA(v)} juz`, 'Total hafalan'] : [`${fmtA(v)} hal/bulan${asli(v, p.payload?.ziyadah, 'hal', p.payload?.hari)}`, 'Ziyadah'])} />
                <Bar yAxisId="hal" dataKey="ziyadah_bln" fill={WARNA.ziyadah} fillOpacity={0.35} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                <Line yAxisId="juz" dataKey="total_juz" stroke={WARNA.ziyadah} strokeWidth={2} dot={{ r: 4 }} connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Kartu>

        <div className="grid grid-cols-1 gap-4">
          <Kartu judul="Murojaah per periode" ket={`Disetarakan per bulan (juz)${targetMj ? ` · garis putus: target ${fmtA(targetMj)} juz` : ''}`}>
            <div className={hp ? 'h-[170px]' : 'h-[200px]'}>
              {!prof.grafik.some((g) => g.murojaah_juz_bln !== null) ? <div className="flex h-full items-center justify-center text-sm text-slate-500">Belum ada data murojaah</div> : (
              <ResponsiveContainer>
                <BarChart data={prof.grafik} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={WARNA.grid} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} interval={prof.grafik.length > 6 ? Math.ceil(prof.grafik.length / 6) - 1 : 0} height={34}
                    tick={({ x, y, payload }: { x: number; y: number; payload: { value: string } }) => (
                      <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={WARNA.teksLemah}>{labelSumbu(payload.value).map((b, i) => <tspan key={i} x={x} dy={i ? 12 : 0}>{b}</tspan>)}</text>
                    )} />
                  <YAxis tick={SUMBU} tickLine={false} axisLine={false} allowDecimals={false} domain={[0, (m: number) => Math.ceil(Math.max(m, targetMj ?? 0) * 1.1)]} />
                  <Tooltip formatter={(v: number, _k: string, p: { payload?: TitikProfil }) => [`${fmtA(v)} juz/bulan${asli(v, p.payload?.murojaah_juz, 'juz', p.payload?.hari)}`, 'Murojaah']} />
                  {targetMj && <ReferenceLine y={targetMj} stroke={WARNA.rujukan} strokeDasharray="4 4" label={{ value: 'target', position: 'insideTopRight', fontSize: 11, fill: WARNA.teksLemah }} />}
                  <Bar dataKey="murojaah_juz_bln" fill={WARNA.murojaah} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>)}
            </div>
          </Kartu>
          <Kartu judul="Kehadiran per periode" ket="% hadir">
            <div className={hp ? 'h-[170px]' : 'h-[200px]'}>
              <ResponsiveContainer>
                <LineChart data={prof.grafik} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={WARNA.grid} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} interval={prof.grafik.length > 6 ? Math.ceil(prof.grafik.length / 6) - 1 : 0} height={34} padding={{ left: 12, right: 12 }}
                    tick={({ x, y, payload }: { x: number; y: number; payload: { value: string } }) => (
                      <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={WARNA.teksLemah}>{labelSumbu(payload.value).map((b, i) => <tspan key={i} x={x} dy={i ? 12 : 0}>{b}</tspan>)}</text>
                    )} />
                  <YAxis tick={SUMBU} tickLine={false} axisLine={false} domain={[0, 100]} />
                  <Tooltip formatter={(v: number) => [`${fmtA(v)}%`, 'Kehadiran']} />
                  <Line dataKey="kehadiran" stroke={WARNA.hadir} strokeWidth={2} dot={{ r: 4, fill: WARNA.hadir }} connectNulls={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Kartu>
        </div>

        <Kartu judul="Riwayat per periode" tanpaPadding>
          {hp ? (
            <ul className="divide-y divide-slate-100">
              {prof.riwayat.map((b) => (
                <li key={b.periode.id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-slate-900">{b.label}</span>
                    <span className="text-sm tabular-nums text-slate-900">{b.total_juz === null ? '-' : `${fmtA(b.total_juz)} juz`}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {[b.halaqah, b.ziyadah !== null && `ziyadah ${fmtA(b.ziyadah)} hal`, b.murojaah !== null && `murojaah ${fmtA(b.murojaah)} hal`, b.kehadiran !== null && `hadir ${b.kehadiran}%`, b.kelancaran && teksKelancaran(b.kelancaran, b.kelancaran_nilai)].filter(Boolean).join(' · ')}
                  </div>
                  {b.catatan && <div className="mt-0.5 text-xs text-slate-500">{b.catatan}</div>}
                </li>
              ))}
            </ul>
          ) : (
          <div className="overflow-x-auto">
            <TabelUrut className="tabel tabel-kartu">
              <thead><tr>
                <th className="text-left">Periode</th><th className="text-left">Halaqah</th><th className="text-right">Ziyadah</th><th className="text-right">Murojaah</th>
                <th className="text-right">Hadir</th>{adaKel && <th className="text-left">Kelancaran</th>}<th className="text-right">Total hafalan</th>
              </tr></thead>
              <tbody>
                {prof.riwayat.map((b) => (
                  <tr key={b.periode.id}>
                    <td className="font-medium text-slate-900">{b.label}{b.catatan && <div className="text-xs font-normal text-slate-500">{b.catatan}</div>}</td>
                    <td data-label="Halaqah">{b.halaqah}</td>
                    <td data-label="Ziyadah" className="text-right tabular-nums">{b.ziyadah === null ? '-' : `${fmtA(b.ziyadah)} hal`}</td>
                    <td data-label="Murojaah" className="text-right tabular-nums">{b.murojaah === null ? '-' : `${fmtA(b.murojaah)} hal`}</td>
                    <td data-label="Hadir" className="text-right tabular-nums">{fmtA(b.kehadiran, '%')}</td>
                    {adaKel && <td data-label="Kelancaran" className="whitespace-nowrap">{teksKelancaran(b.kelancaran, b.kelancaran_nilai)}</td>}
                    <td data-label="Total hafalan" className="text-right tabular-nums">{b.total_juz === null ? '-' : `${fmtA(b.total_juz)} juz`}</td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut>
          </div>
          )}
        </Kartu>
      </>)}

      <div className="grid grid-cols-1 gap-4">
        <Kartu judul="Ujian" tanpaPadding>
          {!ujian.length ? <p className="p-4 text-sm text-slate-500">Belum ada nilai ujian tahun ini.</p> : hp ? (
            <ul className="divide-y divide-slate-100">
              {ujian.map((u) => (
                <li key={u.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{u.exam_type === 'semester' ? 'Ujian semester' : 'Ujian bulanan'} {u.semester_name}{u.is_remedial ? ' (remedial)' : ''}</div>
                    <div className="text-xs text-slate-500">{u.predikat || '-'} · {u.passed ? 'lulus' : 'belum lulus'}</div>
                  </div>
                  <span className="text-base font-semibold tabular-nums text-slate-900">{fmtA(u.final_score)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <TabelUrut className="tabel tabel-kartu">
              <thead><tr><th className="text-left">Ujian</th><th className="text-right">Nilai</th><th className="text-left">Hasil</th></tr></thead>
              <tbody>
                {ujian.map((u) => (
                  <tr key={u.id}>
                    <td className="font-medium text-slate-900">{u.exam_type === 'semester' ? 'Ujian semester' : 'Ujian bulanan'} {u.semester_name}{u.is_remedial ? ' (remedial)' : ''}</td>
                    <td data-label="Nilai" className="text-right tabular-nums">{fmtA(u.final_score)}</td>
                    <td data-label="Hasil">{u.predikat || '-'} · {u.passed ? 'lulus' : 'belum lulus'}</td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut>
          )}
        </Kartu>
        <Kartu judul="Riwayat kelas & halaqah">
          {!riwayatGabung.length ? <p className="text-sm text-slate-500">Belum ada riwayat.</p> : (
            <ul className="space-y-2 text-sm">
              {riwayatGabung.map((r) => (
                <li key={`${r.jenis}-${r.nama}-${r.mulai}`} className="flex justify-between gap-3"><span>{r.nama.toLowerCase().startsWith(r.jenis.toLowerCase()) ? r.nama : `${r.jenis} ${r.nama}`}</span><span className="shrink-0 text-slate-500">{tg(r.mulai)} – {r.sampai ? tg(r.sampai) : 'sekarang'}</span></li>
              ))}
            </ul>
          )}
        </Kartu>
      </div>
    </div>
  );
};

/** Halaman /app/capaian/:studentId (admin & musammi'). */
const ProfilCapaianSantriPage: React.FC<{ santriId?: number; onKembali?: () => void }> = ({ santriId: idProp, onKembali }) => {
  const params = useParams();
  const navigate = useNavigate();
  const santriId = idProp ?? Number(params.studentId);
  const { loading, santri, halaqah, evaluationPeriods, periodRecaps, classTargets, examAttempts, halaqahMemberships, selectedAcademicYear, appSettings, orgName, getOrgId, predikatSetoran } = useSupabaseData();
  const { dataBeratTermuat } = useDataBerat();
  const { tahun, ganjil, genap } = useRentangSemester();
  const [riwayatKelas, setRiwayatKelas] = useState<RiwayatKelas[]>([]);
  const [lain, setLain] = useState<HalaqahCapaian[]>([]);

  useEffect(() => {
    if (!santriId) return;
    let batal = false;
    (async () => {
      const { data } = await (supabase as unknown as { rpc: (f: string, a: object) => Promise<{ data: unknown }> }).rpc('rpc_riwayat_kelas_santri', { p_student_id: santriId });
      if (!batal) setRiwayatKelas(((data as (RiwayatKelas & { academic_year_id: number })[]) || []).filter((r) => String(r.academic_year_id) === String(selectedAcademicYear?.id)));
    })();
    return () => { batal = true; };
  }, [santriId, selectedAcademicYear?.id]);

  // nama halaqah lama (tahun lain / sudah dihapus) diambil seperlunya
  const idLain = useMemo(() => {
    const ada = new Set((halaqah as { id: number }[]).map((h) => Number(h.id)));
    const ids = new Set<number>();
    (periodRecaps as unknown as PeriodRecap[]).forEach((r) => { if (Number(r.santri_id) === santriId && r.halaqah_id && !ada.has(Number(r.halaqah_id))) ids.add(Number(r.halaqah_id)); });
    ((halaqahMemberships || []) as unknown as AnggotaCapaian[]).forEach((m) => { if (Number(m.student_id) === santriId && !ada.has(Number(m.halaqah_id))) ids.add(Number(m.halaqah_id)); });
    return [...ids].sort((a, b) => a - b);
  }, [halaqah, periodRecaps, halaqahMemberships, santriId]);
  useEffect(() => {
    if (!idLain.length) { setLain([]); return; }
    let batal = false;
    (async () => {
      const orgId = await getOrgId();
      const { data } = await (supabase as any).from('halaqah').select('id,nama').eq('organization_id', orgId).in('id', idLain.slice(0, 200));
      if (!batal) setLain((data as HalaqahCapaian[]) || []);
    })();
    return () => { batal = true; };
  }, [idLain.join(','), getOrgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const data: DataCapaian = useMemo(() => ({
    tahunId: selectedAcademicYear?.id ?? null, tahunNama: selectedAcademicYear?.name || '-',
    santri: santri as unknown as SantriCapaian[],
    halaqah: [...lain, ...(halaqah as unknown as HalaqahCapaian[])],
    periode: evaluationPeriods as unknown as EvaluationPeriod[], recaps: periodRecaps as unknown as PeriodRecap[],
    target: classTargets as unknown as TargetKelasMasuk[], ujian: examAttempts as PercobaanUjian[],
    anggota: (halaqahMemberships || []) as unknown as AnggotaCapaian[],
    ganjil, genap, tahun,
    predikat: predikatSetoran,
    aturanMurojaah: (appSettings as { key: string; value: string }[]).find((x) => x.key === 'TARGET_MUROJAAH_GLOBAL')?.value ?? null,
  }), [selectedAcademicYear, santri, lain, halaqah, evaluationPeriods, periodRecaps, classTargets, examAttempts, halaqahMemberships, ganjil, genap, tahun, appSettings, predikatSetoran]);

  if ((loading && !santri.length) || !dataBeratTermuat) return <LoadingState label="Memuat profil capaian…" />;
  return <ProfilCapaianSantri santriId={santriId} data={data} riwayatKelas={riwayatKelas} namaLembaga={orgName || 'Lembaga'} bolehKirim
    onKembali={onKembali ?? (() => navigate(-1))} />;
};

export default ProfilCapaianSantriPage;

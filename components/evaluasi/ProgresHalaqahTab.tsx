/**
 * Tab "Progres Halaqah" di Progres & Evaluasi: capaian, kehadiran, setoran, dan kuesioner musammi' per halaqah.
 */
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { nilaiKelancaran, teksKelancaran } from '../../lib/penilaianSetoran';
import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { EmptyState, StatCard } from '../ui/SaaSPrimitives';
import { exportToExcel } from '../../lib/utils';
import { jawabanKuesioner, teksJawaban, type RingkasanProgresHalaqah } from '../../lib/progresHalaqah';
import { STATUS_FORM_LABEL, type PeriodForm, type PeriodFormField } from '../../lib/rekapAdapter';
import TabelUrut from '../ui/TabelUrut';

const badge: Record<string, string> = {
  belum_diisi: 'bg-slate-100 text-slate-600 border-slate-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  submitted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};
const tampil = (v: number | null | undefined, sat = '') => (v === null || v === undefined ? '-' : `${v}${sat}`);

export const ProgresHalaqahTab: React.FC<{
  baris: RingkasanProgresHalaqah[];
  forms: PeriodForm[];
  fields: PeriodFormField[];
  periodId: string;
  namaPeriode: string;
}> = ({ baris, forms, fields, periodId, namaPeriode }) => {
  const { predikatSetoran } = useSupabaseData();
  const [dipilih, setDipilih] = useState<number | null>(null);
  const aktif = baris.find((b) => b.halaqahId === dipilih) || null;
  const form = aktif ? forms.find((f) => f.period_id === periodId && Number(f.halaqah_id) === aktif.halaqahId) : null;
  const kuesioner = useMemo(() => jawabanKuesioner(fields, form), [fields, form]);
  // Pertanyaan kuesioner musammi' (aktif) sebagai kolom tabel
  const pertanyaan = useMemo(() => jawabanKuesioner(fields, null), [fields]);
  const formPeta = useMemo(() => new Map(forms.filter((f) => f.period_id === periodId).map((f) => [Number(f.halaqah_id), f])), [forms, periodId]);
  const jawab = (hid: number, fid: string) => {
    const f = formPeta.get(hid);
    return f && f.status !== 'belum_diisi' ? teksJawaban(f.activity_answers?.[fid]) : '';
  };

  const total = useMemo(() => ({
    santri: baris.reduce((n, b) => n + b.jumlahSantri, 0),
    ziyadah: Math.round(baris.reduce((n, b) => n + b.ziyadah, 0) * 100) / 100,
    setoran: baris.reduce((n, b) => n + b.jumlahSetoran, 0),
  }), [baris]);

  const ekspor = () => exportToExcel(baris.map((b, i) => ({
    No: i + 1, Halaqah: b.nama, Marhalah: b.marhalah, Jenis: b.jenis, "Musammi'": b.musammi, Santri: b.jumlahSantri,
    'Ziyadah (hal)': b.ziyadah, 'Murojaah (hal)': b.murojaah, 'Kehadiran (%)': b.kehadiranPersen ?? '',
    'Jumlah setoran': b.jumlahSetoran, 'Hari ada setoran': b.hariSetoran, 'Status form': STATUS_FORM_LABEL[b.statusForm],
    ...Object.fromEntries(pertanyaan.map((q) => [q.pertanyaan, jawab(b.halaqahId, q.id)])),
  })), `Progres_Halaqah_${namaPeriode.replace(/\s+/g, '_')}`);

  if (baris.length === 0) return <EmptyState title="Tidak ada halaqah" description="Tidak ada halaqah aktif yang cocok dengan filter." />;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Halaqah" value={baris.length} />
        <StatCard label="Santri" value={total.santri} />
        <StatCard label="Ziyadah (hal)" value={total.ziyadah} />
        <StatCard label="Setoran tercatat" value={total.setoran} />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={ekspor} className="btn btn-secondary btn-sm"><Download size={13} /> Ekspor Excel</button>
      </div>
      <div className="wadah-tabel overflow-x-auto">
        <TabelUrut className="tabel tabel-kartu">
          <thead><tr>
            <th className="min-w-[180px]">Halaqah</th><th>Musammi'</th><th className="text-right">Santri</th><th className="text-right">Ziyadah</th>
            <th className="text-right">Murojaah</th><th className="text-right">Kehadiran</th><th className="text-right">Setoran</th><th>Form</th>
            {pertanyaan.map((q) => <th key={q.id} className="min-w-40">{q.pertanyaan}</th>)}
          </tr></thead>
          <tbody>
            {baris.map((b) => (
              <tr key={b.halaqahId} onClick={() => setDipilih(b.halaqahId === dipilih ? null : b.halaqahId)}
                className={`cursor-pointer ${b.halaqahId === dipilih ? 'bg-blue-50' : ''}`}>
                <td data-label="Halaqah" className="font-medium">{b.nama}<div className="text-xs text-slate-500">{[b.marhalah, b.jenis].filter(Boolean).join(' · ')}</div></td>
                <td data-label="Musammi'">{b.musammi || '-'}</td>
                <td data-label="Santri" className="text-right tabular-nums">{b.jumlahSantri}</td>
                <td data-label="Ziyadah" className="text-right tabular-nums">{b.ziyadah}</td>
                <td data-label="Murojaah" className="text-right tabular-nums">{b.murojaah}</td>
                <td data-label="Kehadiran" className="text-right tabular-nums">{tampil(b.kehadiranPersen, '%')}</td>
                <td data-label="Setoran" className="text-right tabular-nums">{b.jumlahSetoran} <span className="text-xs text-slate-500">({b.hariSetoran} hari)</span></td>
                <td data-label="Form"><span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${badge[b.statusForm]}`}>{STATUS_FORM_LABEL[b.statusForm]}</span></td>
                {pertanyaan.map((q) => <td key={q.id} data-label={q.pertanyaan} className="text-sm">{jawab(b.halaqahId, q.id) || <span className="text-slate-400">-</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </TabelUrut>
      </div>

      {aktif ? (
        <div className="card space-y-4 p-4">
          <h3 className="text-base font-semibold">{aktif.nama}</h3>
          <section>
            <h4 className="mb-2 text-sm font-semibold text-slate-700">Kuesioner musammi'</h4>
            {kuesioner.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada pertanyaan kuesioner. Admin dapat menambahkannya di Pengaturan Evaluasi.</p>
            ) : !form || form.status === 'belum_diisi' ? (
              <p className="text-sm text-slate-500">Musammi' belum mengisi form periode ini.</p>
            ) : (
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {kuesioner.map((k) => (
                  <div key={k.id} className="rounded-lg bg-slate-50 p-2.5">
                    <dt className="text-xs text-slate-500">{k.pertanyaan}</dt>
                    <dd className="text-sm font-medium">{k.jawaban || <span className="font-normal text-slate-400">Belum dijawab</span>}</dd>
                  </div>
                ))}
              </dl>
            )}
            {form && form.status === 'draft' && <p className="mt-1 text-xs text-amber-700">Form masih Draft; jawaban bisa berubah.</p>}
          </section>
          <section>
            <h4 className="mb-2 text-sm font-semibold text-slate-700">Santri ({aktif.santri.length})</h4>
            <div className="wadah-tabel overflow-x-auto">
              <TabelUrut className="tabel tabel-kartu">
                <thead><tr><th>Nama</th><th>Kelas</th><th className="text-right">Ziyadah</th><th className="text-right">Murojaah</th><th className="text-right">Kehadiran</th><th>Kelancaran</th></tr></thead>
                <tbody>
                  {aktif.santri.length === 0 && <tr><td colSpan={6} className="text-center text-slate-500">Belum ada rekap untuk halaqah ini.</td></tr>}
                  {aktif.santri.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Nama">{s.nama}</td><td data-label="Kelas">{s.kelas || '-'}</td>
                      <td data-label="Ziyadah" className="text-right tabular-nums">{tampil(s.ziyadah)}</td>
                      <td data-label="Murojaah" className="text-right tabular-nums">{tampil(s.murojaah)}</td>
                      <td data-label="Kehadiran" className="text-right tabular-nums">{tampil(s.kehadiranPersen, '%')}</td>
                      <td data-label="Kelancaran">{teksKelancaran(s.kelancaran, nilaiKelancaran(s, predikatSetoran))}</td>
                    </tr>
                  ))}
                </tbody>
              </TabelUrut>
            </div>
          </section>
        </div>
      ) : (
        <p className="text-xs text-slate-500">Jawaban kuesioner musammi' tampil di kolom kanan tabel. Klik satu halaqah untuk melihat rincian santrinya.</p>
      )}
    </div>
  );
};

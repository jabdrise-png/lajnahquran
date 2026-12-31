/**
 * Analitik · Ringkasan: angka utama dengan pembanding, tren harian (dibanding periode lalu, tombol
 * Perbesar), komposisi status, peta hari × sesi, kelengkapan absensi, santri perlu perhatian.
 */
import React, { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, BookOpen, Clock, Maximize2 } from 'lucide-react';
import { EmptyState, ProgressBar, StatCard, StatusBadge } from '../../../components/ui/SaaSPrimitives';
import Modal from '../../../components/Modal';
import {
  AXIS, BatangKomposisi, Kartu, Legenda, fAngka, fPersen, fSelisih, persen, tglPendek, warnaStatus,
  type DataAnalitik, type FilterAnalitik,
} from './bersama';
import ModalTren from './ModalTren';
import TabelUrut from '../../../components/ui/TabelUrut';

const HARI = [
  { dow: 6, l: 'Sab' }, { dow: 0, l: 'Ahad' }, { dow: 1, l: 'Sen' }, { dow: 2, l: 'Sel' },
  { dow: 3, l: 'Rab' }, { dow: 4, l: 'Kam' }, { dow: 5, l: 'Jum' },
];

const TabRingkasan: React.FC<{
  d: DataAnalitik; f: FilterAnalitik; namaSesi: (slot: string) => string; urutSesi: (slot: string) => number;
  keBuku: (nama?: string) => void;
}> = ({ d, f, namaSesi, urutSesi, keBuku }) => {
  const [besar, setBesar] = useState(false);
  const [semuaBelum, setSemuaBelum] = useState(false);

  const total = d.status.reduce((a, s) => a + s.n, 0);
  const totalLalu = d.status.reduce((a, s) => a + s.n_lalu, 0);
  const hadir = d.status.filter((s) => s.hadir).reduce((a, s) => a + s.n, 0);
  const hadirLalu = d.status.filter((s) => s.hadir).reduce((a, s) => a + s.n_lalu, 0);
  const pHadir = persen(hadir, total);
  const selisih = (n: number, nl: number) => (totalLalu > 0 ? Math.round(10 * (persen(n, total) - persen(nl, totalLalu))) / 10 : null);
  const absen = d.status.filter((s) => !s.hadir).slice(0, 3);

  const tren = useMemo(() => {
    const lalu = new Map<number, { total: number; hadir: number }>(d.harian_lalu.map((x) => [x.i, x]));
    return d.harian.map((x) => {
      const l = lalu.get(x.i);
      return { t: tglPendek(x.tgl), ini: persen(x.hadir, x.total), lalu: l ? persen(l.hadir, l.total) : null };
    });
  }, [d]);

  const slotPeta = useMemo(() => [...new Set(d.peta.map((p) => p.slot))].sort((a, b) => urutSesi(a) - urutSesi(b)), [d.peta, urutSesi]);
  const nilaiPeta = d.peta.filter((p) => p.total > 0).map((p) => persen(p.hadir, p.total));
  const minP = Math.min(...nilaiPeta, 100);
  const maxP = Math.max(...nilaiPeta, 0);
  const sel = (dow: number, slot: string) => d.peta.find((p) => p.dow === dow && p.slot === slot);
  const terendah = d.peta.filter((p) => p.total > 0).sort((a, b) => persen(a.hadir, a.total) - persen(b.hadir, b.total))[0];

  const k = d.kelengkapan;
  const pLengkap = persen(k.tercatat, k.diharapkan);

  if (total === 0) {
    return <EmptyState title="Belum ada absensi" description="Belum ada catatan absensi santri pada rentang dan filter ini." />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Kehadiran" value={fPersen(pHadir)} tone="success"
          meta={`${fAngka(hadir)} dari ${fAngka(total)} catatan${totalLalu ? ` · ${fSelisih(Math.round(10 * (pHadir - persen(hadirLalu, totalLalu))) / 10)} dari periode lalu` : ''}`} />
        {absen.map((s) => (
          <StatCard key={s.kode} label={s.nama} value={fPersen(persen(s.n, total))} tone={s.kode === 'alpa' ? 'danger' : 'neutral'}
            meta={`${fAngka(s.n)} catatan${totalLalu ? ` · ${fSelisih(selisih(s.n, s.n_lalu))}` : ''}`} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Kartu className="lg:col-span-2" judul="Tren kehadiran harian" ket="Persentase hadir (termasuk terlambat) per hari, dibanding periode lalu"
          aksi={<div className="flex items-center gap-3">
            <Legenda item={[{ k: 'Periode ini', c: '#2F6FE4' }, { k: 'Periode lalu', c: '#a1a1a1', dash: true }]} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBesar(true)}><Maximize2 /> Perbesar</button>
          </div>}>
          <div className="h-[240px]">
            <ResponsiveContainer>
              <LineChart data={tren} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="t" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis domain={[(min: number) => Math.max(0, Math.floor((min - 5) / 5) * 5), 100]} tick={AXIS} tickLine={false} axisLine={false} unit="%" />
                <Tooltip formatter={(v: number, n: string) => [fPersen(v), n === 'ini' ? 'Periode ini' : 'Periode lalu']} />
                <Line dataKey="lalu" stroke="#a1a1a1" strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
                <Line dataKey="ini" stroke="#2F6FE4" strokeWidth={2} dot={tren.length < 3} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Kartu>

        <Kartu judul="Komposisi status" ket={`${fAngka(total)} catatan absensi santri`}>
          <BatangKomposisi bagian={d.status} />
          <ul className="mt-5 divide-y divide-slate-100 text-sm">
            {d.status.map((s) => (
              <li key={s.kode} className="flex items-center gap-3 py-2">
                <span className="flex-1 inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: warnaStatus(s.kode) }} />{s.nama}</span>
                <span className="tabular-nums text-slate-500">{fAngka(s.n)}</span>
                <span className="w-16 text-right tabular-nums font-semibold text-slate-900">{fPersen(persen(s.n, total))}</span>
              </li>
            ))}
          </ul>
        </Kartu>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Kartu className="lg:col-span-2" judul="Peta kehadiran: hari × sesi" ket="Semakin pucat, semakin rendah kehadirannya. Tanda – berarti tidak ada absensi.">
          <div className="overflow-x-auto">
            <div className="grid min-w-[420px] gap-[3px] text-xs" style={{ gridTemplateColumns: 'auto repeat(7, minmax(44px, 1fr))' }}>
              <span />
              {HARI.map((h) => <span key={h.dow} className="pb-1 text-center font-medium text-slate-500">{h.l}</span>)}
              {slotPeta.map((slot) => (
                <React.Fragment key={slot}>
                  <span className="pr-3 self-center font-medium text-slate-600 whitespace-nowrap">{namaSesi(slot)}</span>
                  {HARI.map((h) => {
                    const c = sel(h.dow, slot);
                    const v = c && c.total > 0 ? persen(c.hadir, c.total) : null;
                    const a = v === null ? 0 : maxP > minP ? 0.15 + (0.85 * (v - minP)) / (maxP - minP) : 0.7;
                    return (
                      <div key={h.dow} className="h-10 rounded-lg flex items-center justify-center tabular-nums font-semibold"
                        title={v === null ? 'Tidak ada absensi' : `${fAngka(c!.hadir)} dari ${fAngka(c!.total)}`}
                        style={{ background: v === null ? '#f8fafc' : `rgba(21,87,213,${a.toFixed(2)})`, color: a > 0.55 ? '#fff' : '#334155' }}>
                        {v === null ? '–' : `${Math.round(v)}%`}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
          {terendah && (
            <p className="keterangan mt-3">
              Terendah: {namaSesi(terendah.slot)} hari {HARI.find((h) => h.dow === terendah.dow)?.l} ({fPersen(persen(terendah.hadir, terendah.total))}).
            </p>
          )}
        </Kartu>

        <Kartu judul="Kelengkapan absensi" ket="Sesi halaqah yang sudah diabsen, dari sesi yang berjalan">
          <div className="flex items-end justify-between">
            <span className="text-xl font-semibold tabular-nums text-slate-900">{fPersen(pLengkap)}</span>
            <span className="keterangan">{fAngka(k.tercatat)} dari {fAngka(k.diharapkan)} sesi</span>
          </div>
          <ProgressBar value={pLengkap} tone={pLengkap >= 95 ? 'primary' : 'warning'} size="md" className="mt-2" />
          {k.belum.length > 0 ? (
            <>
              <p className="text-xs font-semibold text-slate-700 mt-5 mb-1">Belum diabsen (terbaru)</p>
              <ul className="divide-y divide-slate-100 text-sm">
                {k.belum.slice(0, 3).map((b, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-2">
                    <span className="flex items-center gap-2 min-w-0"><Clock size={14} className="text-amber-600 shrink-0" /><span className="truncate">{b.halaqah}</span></span>
                    <span className="keterangan whitespace-nowrap">{tglPendek(b.tgl)} · {namaSesi(b.slot)}</span>
                  </li>
                ))}
              </ul>
              {k.diharapkan - k.tercatat > 3 && (
                <button type="button" className="btn btn-ghost btn-sm mt-1 px-0" onClick={() => setSemuaBelum(true)}>
                  Lihat semua {fAngka(k.diharapkan - k.tercatat)} sesi <ArrowRight />
                </button>
              )}
            </>
          ) : (
            <p className="keterangan mt-5">Semua sesi yang berjalan sudah diabsen.</p>
          )}
        </Kartu>
      </div>

      <Kartu judul="Santri perlu perhatian" ket="Kehadiran di bawah 80% atau alpa 2 sesi berturut-turut" tanpaPadding
        aksi={<button type="button" className="btn btn-secondary btn-sm" onClick={() => keBuku()}><BookOpen /> Buka Buku Absensi</button>}>
        {d.perhatian.length === 0 ? (
          <p className="keterangan p-4 sm:p-5">Alhamdulillah, tidak ada santri yang perlu perhatian khusus pada rentang ini.</p>
        ) : (
          <div className="wadah-tabel">
            <TabelUrut className="tabel tabel-kartu">
              <thead><tr><th>Santri</th><th>Kelas · halaqah</th><th className="w-56">Kehadiran</th><th>Alpa beruntun</th><th>Alpa terakhir</th><th /></tr></thead>
              <tbody>
                {d.perhatian.slice(0, 20).map((x) => (
                  <tr key={x.santri_id}>
                    <td data-label="Santri" className="font-medium text-slate-900">{x.nama}</td>
                    <td data-label="Kelas · halaqah">{x.kelas}{x.halaqah ? ` · ${x.halaqah}` : ''}</td>
                    <td data-label="Kehadiran">
                      <div className="flex items-center gap-2">
                        <ProgressBar value={x.persen} tone={x.persen < 75 ? 'danger' : 'warning'} className="max-w-[120px]" />
                        <span className="tabular-nums font-semibold">{fPersen(x.persen)}</span>
                      </div>
                    </td>
                    <td data-label="Alpa beruntun">{x.beruntun >= 2 ? <StatusBadge label={`${x.beruntun} sesi`} tone="danger" dot /> : <span className="text-slate-400">–</span>}</td>
                    <td data-label="Alpa terakhir" className="text-slate-500">{x.alpa_tgl ? `${tglPendek(x.alpa_tgl)}, ${namaSesi(x.alpa_slot || '')}` : '–'}</td>
                    <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => keBuku(x.nama)}>Detail <ArrowRight /></button></td>
                  </tr>
                ))}
              </tbody>
            </TabelUrut>
          </div>
        )}
      </Kartu>

      <ModalTren buka={besar} onTutup={() => setBesar(false)} f={f} />

      <Modal isOpen={semuaBelum} onClose={() => setSemuaBelum(false)} title="Sesi halaqah belum diabsen" maxWidth="lg">
        <p className="keterangan mb-3">Menampilkan {Math.min(50, k.belum.length)} terbaru dari {fAngka(k.diharapkan - k.tercatat)} sesi.</p>
        <ul className="divide-y divide-slate-100 text-sm max-h-[60vh] overflow-y-auto">
          {k.belum.map((b, i) => (
            <li key={i} className="flex items-center justify-between gap-2 py-2">
              <span className="truncate">{b.halaqah}</span>
              <span className="keterangan whitespace-nowrap">{tglPendek(b.tgl)} · {namaSesi(b.slot)}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
};

export default TabRingkasan;

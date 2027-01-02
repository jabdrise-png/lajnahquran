/**
 * Fase 3 · daftar setoran (sudah sah) dengan aksi Admin: koreksi (alasan), batalkan (alasan), riwayat revisi.
 * Tidak ada lagi tombol validasi.
 */
import { tanggalId } from '../../lib/bisnis';
import React, { useState } from 'react';
import { angkaId, rentangTanggal } from '../../lib/tampilanMusammi';
import { MenuLainnya, type ItemMenu } from '../ActionDropdown';
import type { Halaqah, Santri } from '../../types';
import { isiSetoran, type SetoranRow } from '../../lib/v2Adapter';
import { teksPenilaian } from '../../lib/penilaianSetoran';
import { supabase } from '../../lib/supabaseClient';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { tampilkanError } from '../../lib/pesanError';
import { NotificationStore } from '../../lib/NotificationStore';
import Modal from '../Modal';
import AlasanDialog from '../ui/AlasanDialog';
import FormSetoranRingkas from './FormSetoranRingkas';

interface Props {
  rows: SetoranRow[];
  isAdmin: boolean;
  halaqahOptions: Halaqah[];
  santriList: Santri[];
  showDate?: boolean;
  emptyText?: string;
  /** UI v2: tanpa kartu sendiri bila sudah berada di dalam wadah-tabel. */
  tanpaBingkai?: boolean;
}

const rentang = (r: SetoranRow) =>
  r.surat_mulai === r.surat_selesai ? `${r.surat_mulai} ${r.ayat_mulai}–${r.ayat_selesai}` : `${r.surat_mulai} ${r.ayat_mulai} – ${r.surat_selesai} ${r.ayat_selesai}`;

const DaftarSetoran: React.FC<Props> = ({ rows, isAdmin, halaqahOptions, santriList, showDate, emptyText, tanpaBingkai }) => {
  const { deleteSetoranHarianRecord, komponenSetoran } = useSupabaseData();
  const [koreksi, setKoreksi] = useState<SetoranRow | null>(null);
  const [batal, setBatal] = useState<SetoranRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [riwayat, setRiwayat] = useState<{ row: SetoranRow; items: any[] } | null>(null);

  const nama = (id: number) => santriList.find((s) => Number(s.id) === id)?.nama || `Santri ${id}`;
  const halaqahNama = (id: number | null) => halaqahOptions.find((h) => h.id === id)?.nama || '';

  const bukaRiwayat = async (row: SetoranRow) => {
    const { data, error } = await (supabase as any)
      .from('recitation_revisions').select('*').eq('entry_id', row.v2_id).order('revision_no', { ascending: true });
    if (error) { tampilkanError(error, 'Gagal memuat riwayat'); return; }
    setRiwayat({ row, items: data || [] });
  };

  const tindakan = (r: SetoranRow): ItemMenu[] => [
    { label: 'Koreksi', onClick: () => setKoreksi(r) },
    { label: 'Riwayat revisi', onClick: () => bukaRiwayat(r) },
    ...(isAdmin ? [{ label: 'Batalkan setoran', bahaya: true, onClick: () => setBatal(r) }] : []),
  ];

  if (rows.length === 0) return <p className="text-sm sm:text-xs text-slate-500 py-3">{emptyText || 'Belum ada setoran.'}</p>;

  return (
    <>
      {/* Laptop: tabel */}
      <div className={`${tanpaBingkai ? '' : 'card '}hidden overflow-x-auto md:block`}>
        <table className="tabel">
          <thead><tr>{showDate && <th>Tanggal</th>}<th>Santri</th><th>Jenis</th><th>Surat &amp; ayat</th><th className="text-right">Halaman</th><th>Penilaian</th><th>Predikat</th><th className="w-12"><span className="sr-only">Tindakan</span></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                {showDate && <td className="whitespace-nowrap"><div className="text-slate-700">{rentangTanggal(r.tanggal)}</div><div className="text-xs text-slate-500">{r.waktu}</div></td>}
                <td className="whitespace-nowrap"><div className="font-medium text-slate-900">{nama(r.santri_id)}</div><div className="text-xs text-slate-500">{halaqahNama(r.halaqah_id)}</div></td>
                <td>{r.skema}</td>
                <td>{r.tanpa_rentang ? (r.keterangan || '-') : rentang(r)}</td>
                <td className="text-right tabular-nums">{r.tanpa_rentang ? '-' : angkaId(r.jumlah_halaman)}</td>
                <td className="min-w-[200px] text-xs text-slate-600">{r.tanpa_rentang ? '-' : teksPenilaian(r, komponenSetoran)}</td>
                <td className="whitespace-nowrap">{!r.tanpa_rentang && (r.is_repeat ? <span className="badge badge-merah">{r.nilai || '-'} · ulang</span> : <span className="text-slate-700">{r.nilai || '-'}</span>)}</td>
                <td className="text-right"><MenuLainnya items={tindakan(r)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* HP: baris ringkas */}
      <ul className={`${tanpaBingkai ? '' : 'card '}divide-y divide-slate-100 md:hidden`}>
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2.5 pl-4 pr-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-slate-900">{nama(r.santri_id)}</span>
                {!r.tanpa_rentang && (r.is_repeat ? <span className="badge badge-merah shrink-0">{r.nilai || '-'} · ulang</span> : <span className="shrink-0 text-xs text-slate-600">{r.nilai || '-'}</span>)}
              </div>
              <div className="text-xs text-slate-600">{r.skema} · {isiSetoran(r, rentang(r), angkaId(r.jumlah_halaman))}</div>
              <div className="text-xs text-slate-500">{showDate && <>{rentangTanggal(r.tanggal)} {r.waktu} · </>}{!r.tanpa_rentang && <>{teksPenilaian(r, komponenSetoran)}</>}</div>
            </div>
            <MenuLainnya items={tindakan(r)} />
          </li>
        ))}
      </ul>

      <Modal isOpen={Boolean(koreksi)} onClose={() => setKoreksi(null)} title="Koreksi setoran" maxWidth="lg">
        {koreksi && (
          <FormSetoranRingkas
            halaqahOptions={halaqahOptions}
            initialHalaqahId={koreksi.halaqah_id}
            editEntry={koreksi}
            bolehBatal={isAdmin}
            onDone={() => setKoreksi(null)}
          />
        )}
      </Modal>

      <AlasanDialog
        isOpen={Boolean(batal)}
        title="Batalkan setoran"
        danger
        busy={busy}
        description={batal ? <>Setoran <b>{nama(batal.santri_id)}</b> ({rentang(batal)}, {tanggalId(batal.tanggal)}) dibatalkan dan tidak dihitung lagi. Tindakan ini tercatat di riwayat.</> : null}
        confirmLabel="Batalkan setoran"
        onCancel={() => setBatal(null)}
        onConfirm={async (alasan) => {
          if (!batal) return;
          setBusy(true);
          try {
            await deleteSetoranHarianRecord(batal.id, alasan);
            NotificationStore.addNotification('Setoran dibatalkan.', 'info');
            setBatal(null);
          } catch (e) {
            tampilkanError(e, 'Gagal membatalkan setoran');
          } finally {
            setBusy(false);
          }
        }}
      />

      <Modal isOpen={Boolean(riwayat)} onClose={() => setRiwayat(null)} title="Riwayat revisi setoran" maxWidth="lg">
        {riwayat && (
          <ol className="space-y-2 text-sm">
            {riwayat.items.length === 0 && <li className="text-slate-500 text-sm sm:text-xs">Belum ada riwayat.</li>}
            {riwayat.items.map((it) => (
              <li key={it.id} className="border border-slate-200 rounded-lg px-3 py-2">
                <div className="font-semibold text-slate-800">
                  #{it.revision_no} · {it.action === 'create' || it.action?.startsWith('create') ? 'Dicatat' : it.action === 'void' ? 'Dibatalkan' : it.action === 'correct' ? 'Dikoreksi' : it.action}
                  <span className="font-normal text-slate-500"> · {new Date(it.created_at).toLocaleString('id-ID')}</span>
                </div>
                {it.reason && <div className="text-sm sm:text-xs text-slate-600">Alasan: {it.reason}</div>}
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </>
  );
};

export default DaftarSetoran;

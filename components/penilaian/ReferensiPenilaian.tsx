/**
 * Paket 40 (Tahap 1) · Data Master › Referensi › Penilaian setoran: menghubungkan panel & dialog ke database.
 * Semua perubahan lewat RPC (hanya Admin); setelah berhasil data lembaga dimuat ulang.
 */
import React, { useCallback, useEffect, useState } from 'react';
import Modal from '../Modal';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { konfirmasi, konfirmasiHapus } from '../ui/Konfirmasi';
import {
  TEMPLAT_PENILAIAN, kelompokJenis, komponenDariServer,
  type KelompokSetoran, type KomponenPenilaian, type PredikatKelancaran,
} from '../../lib/penilaianSetoran';
import { PenilaianSetoranPanel } from './PenilaianSetoranPanel';
import { DialogKomponen } from './DialogKomponen';
import { DialogPredikat } from './DialogPredikat';
import { HubungkanIsianLama } from './HubungkanIsianLama';

interface IsianServer { id: string; label: string; peta: Record<string, string> | null; mirip: boolean; dipindah: number; belum: number; angka?: number; jawaban: { teks: string; jumlah: number }[] }
const panggil = async (nama: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await (supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: any; error: unknown }> }).rpc(nama, args);
  if (error) throw error;
  return data;
};
const keDb = (k: Partial<KomponenPenilaian>) => ({ kelompok: k.kelompok, nama: k.nama, jenis: k.jenis, satuan: k.satuan || 'per_halaman', skala: k.skala || null, di_rekap: k.diRekap !== false });
const judul = (k: KelompokSetoran) => (k === 'ziyadah' ? 'Ziyadah' : 'Murojaah');

export const ReferensiPenilaian: React.FC = () => {
  const { komponenSetoran, predikatSetoran, recitationKinds, userProfile, fetchData } = useSupabaseData();
  const siap = komponenDariServer(komponenSetoran);
  const isAdmin = siap && ['admin', 'superadmin', 'super_admin'].includes(String(userProfile?.role || '').toLowerCase());
  const [pakai, setPakai] = useState<Record<string, number>>({});
  const [isian, setIsian] = useState<IsianServer[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [dk, setDk] = useState<{ kel: KelompokSetoran; k?: KomponenPenilaian } | null>(null);
  const [dp, setDp] = useState<{ p?: PredikatKelancaran } | null>(null);
  const [templat, setTemplat] = useState<KelompokSetoran | null>(null);
  const [hubung, setHubung] = useState(false);

  const muat = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [p, i] = await Promise.all([panggil('rpc_pakai_komponen'), panggil('rpc_isian_kelancaran_lama')]);
      setPakai(p || {}); setIsian(i || []);
    } catch (e) { tampilkanError(e, 'Gagal memuat penilaian setoran'); }
  }, [isAdmin]);
  useEffect(() => { muat(); }, [muat]);

  const jalankan = async (fn: () => Promise<string>) => {
    setSibuk(true);
    try {
      const pesan = await fn();
      await Promise.all([fetchData(), muat()]);
      NotificationStore.addNotification(pesan, 'success');
      return true;
    } catch (e) { tampilkanError(e, 'Gagal menyimpan'); return false; }
    finally { setSibuk(false); }
  };

  const komponen = komponenSetoran.map((k) => ({ ...k, dipakai: Number(pakai[k.id] || 0) }));
  const urutPred = [...predikatSetoran].sort((a, b) => a.urutan - b.urutan).filter((p) => !p.ulang);
  const gantiSemua = async (ke: KelompokSetoran, apa: string, baru: Record<string, unknown>[]) => {
    const setuju = await konfirmasi({
      title: `Ganti komponen ${ke}?`, confirmLabel: 'Ganti', tone: 'primary',
      description: `Komponen ${ke} diganti dengan ${apa}. Komponen lama yang sudah dipakai diarsipkan; data setorannya tidak hilang.`,
    });
    if (setuju) await jalankan(async () => { await panggil('rpc_ganti_komponen', { p_kelompok: ke, p_komponen: baru }); return `Komponen ${ke} diganti.`; });
  };
  const salinDari = (ke: KelompokSetoran) => {
    const asal = komponen.filter((k) => k.kelompok !== ke && k.aktif).sort((a, b) => a.urutan - b.urutan);
    if (!asal.length) { NotificationStore.addNotification('Belum ada komponen yang bisa disalin.', 'error'); return; }
    gantiSemua(ke, `salinan dari ${judul(ke === 'ziyadah' ? 'murojaah' : 'ziyadah')}`, asal.map((k) => ({ ...keDb(k), batas: urutPred.map((p) => p.batas[k.id] ?? null) })));
  };
  const pakaiTemplat = (ke: KelompokSetoran, kode: string) => {
    const t = TEMPLAT_PENILAIAN.find((x) => x.kode === kode)!;
    setTemplat(null);
    const batas = t.predikat.filter((p) => !p.ulang).map((p) => p.batas);
    let i = -1;
    gantiSemua(ke, `templat "${t.nama}"`, t.komponen.map((k) => { if (k.jenis === 'kesalahan') i += 1; const n = i; return { ...keDb(k), batas: k.jenis === 'kesalahan' ? batas.map((b) => b[n] ?? null) : [] }; }));
  };

  // Isian lama yang mirip "kelancaran / kualitas hafalan" dan belum pernah diputuskan Admin
  const belum = isian.filter((x) => x.mirip && !x.peta).reduce((t, x) => t + Number(x.belum || 0), 0);
  const terhubung = isian.find((x) => x.peta);
  const fokus = belum > 0 ? isian.find((x) => x.mirip && !x.peta) : terhubung;
  const namaPred = (id: unknown) => predikatSetoran.find((p) => p.id === id)?.nama || null;

  return (
    <>
      {!siap && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Pengaturan ini belum aktif di database (jalankan migrasi 2027_01_02_01). Yang tampil adalah aturan bawaan.
        </p>
      )}
      <PenilaianSetoranPanel komponen={komponen} predikat={predikatSetoran} isAdmin={isAdmin}
        jenisMurojaah={recitationKinds.filter((k) => k.is_active && kelompokJenis(k) === 'murojaah').map((k) => k.name)}
        isianLamaBelum={belum}
        isianTerhubung={terhubung ? { nama: terhubung.label, jumlah: isian.filter((x) => x.peta).reduce((t, x) => t + Number(x.dipindah || 0), 0) } : null}
        onTambahKomponen={(kel) => setDk({ kel })} onUbahKomponen={(k) => setDk({ kel: k.kelompok, k })}
        onArsipKomponen={async (k) => {
          const setuju = k.dipakai
            ? await konfirmasi({ title: `Arsipkan "${k.nama}"?`, description: 'Komponen ini tidak diisi lagi. Data setoran lama tetap tersimpan dan bisa dipulihkan.', confirmLabel: 'Arsipkan' })
            : await konfirmasiHapus(`"${k.nama}"`, 'Komponen ini belum pernah dipakai.');
          if (setuju) jalankan(async () => `"${k.nama}" ${await panggil('rpc_hapus_komponen', { p_id: k.id })}.`);
        }}
        onPulihkanKomponen={(k) => jalankan(async () => { await panggil('rpc_simpan_komponen', { p_id: k.id, p_data: { ...keDb(k), aktif: true } }); return `"${k.nama}" dipakai lagi.`; })}
        onTambahPredikat={() => setDp({})} onUbahPredikat={(p) => setDp({ p })}
        onHapusPredikat={async (p) => {
          if (await konfirmasiHapus(`predikat "${p.nama}"`, 'Predikat ini tidak dipilih lagi untuk setoran baru. Setoran lama tetap memakai nama dan nilainya.')) {
            jalankan(async () => { await panggil('rpc_hapus_predikat', { p_id: p.id }); return `Predikat "${p.nama}" tidak dipakai lagi.`; });
          }
        }}
        onPakaiTemplat={setTemplat} onSalinDari={salinDari}
        onHubungkanIsianLama={() => setHubung(true)}
        onBatalkanIsianLama={async () => {
          if (!terhubung) return;
          if (await konfirmasi({ title: 'Batalkan hubungan isian lama?', description: `Kelancaran yang berasal dari "${terhubung.label}" dikosongkan lagi. Isian aslinya tidak berubah.`, confirmLabel: 'Batalkan hubungan', cancelLabel: 'Tutup' })) {
            jalankan(async () => { await panggil('rpc_hubungkan_isian_lama', { p_isian: terhubung.id, p_peta: null }); return 'Hubungan isian lama dibatalkan.'; });
          }
        }} />

      {dk && (
        <DialogKomponen isOpen kelompok={dk.kel} komponen={dk.k} sibuk={sibuk} onClose={() => setDk(null)}
          namaTerpakai={komponen.filter((x) => x.kelompok === dk.kel && x.aktif).map((x) => x.nama)}
          onSimpan={async (v) => {
            if (await jalankan(async () => { await panggil('rpc_simpan_komponen', { p_id: dk.k?.id ?? null, p_data: keDb(v) }); return `Komponen "${v.nama}" disimpan.${!dk.k && v.jenis === 'kesalahan' ? ' Isi batasnya di tiap predikat (menu Ubah).' : ''}`; })) setDk(null);
          }} />
      )}
      {dp && (
        <DialogPredikat isOpen predikat={dp.p} sibuk={sibuk} onClose={() => setDp(null)}
          kesalahan={komponen.filter((k) => k.aktif && k.jenis === 'kesalahan')} lain={predikatSetoran.filter((x) => x.id !== dp.p?.id)}
          onSimpan={async (v) => {
            if (await jalankan(async () => { await panggil('rpc_simpan_predikat', { p_id: dp.p?.id ?? null, p_nama: v.nama, p_nilai: v.nilai, p_batas: v.batas }); return `Predikat "${v.nama}" disimpan.`; })) setDp(null);
          }} />
      )}
      <Modal isOpen={!!templat} onClose={() => setTemplat(null)} title={`Pakai templat untuk ${templat || ''}`} maxWidth="md">
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {TEMPLAT_PENILAIAN.map((t) => (
            <button key={t.kode} type="button" className="block w-full px-4 py-3 text-left hover:bg-slate-50" onClick={() => pakaiTemplat(templat!, t.kode)}>
              <span className="block text-sm font-medium text-slate-900">{t.nama}</span><span className="keterangan block">{t.ket}</span>
            </button>
          ))}
        </div>
      </Modal>
      {hubung && isian.length > 0 && (
        <HubungkanIsianLama isOpen onClose={() => setHubung(false)} sibuk={sibuk} isian={isian} predikat={predikatSetoran} isianAwal={(fokus || isian[0]).id}
          petaAwal={fokus?.peta ? Object.fromEntries(Object.entries(fokus.peta).map(([j, id]) => [j, namaPred(id)])) : undefined}
          onPindahkan={async (id, peta) => {
            const kirim = Object.fromEntries(Object.entries(peta).flatMap(([j, nama]) => { const p = predikatSetoran.find((x) => x.nama === nama); return p ? [[j, p.id]] : []; }));
            if (await jalankan(async () => `${Number(await panggil('rpc_hubungkan_isian_lama', { p_isian: id, p_peta: kirim })).toLocaleString('id-ID')} jawaban dipindah ke Kelancaran.`)) setHubung(false);
          }} />
      )}
    </>
  );
};
export default ReferensiPenilaian;

/**
 * Analitik · Per sesi · Riwayat absensi per sesi (seperti v1), tiga tingkat:
 *   1. daftar sesi (tanggal × waktu) — rpc_analitik_sesi_daftar, berhalaman
 *   2. klik sesi → ringkasan per kelas — rpc_analitik_sesi_kelas
 *   3. klik kelas → daftar santri — rpc_analitik_sesi_santri
 * Paket 29: satu santri dihitung sekali per tanggal × waktu (lihat fn_absensi_basis).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import Modal from '../../../components/Modal';
import { LoadingState } from '../../../components/ui/SaaSPrimitives';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { BatangKomposisi, Kartu, Legenda, fAngka, fPersen, persen, rpc, warnaStatus, type FilterAnalitik, type StatusAgr } from './bersama';
import { teksMusammi, teksRingkasanSesi, tglRingkas, tglSesi, type BarisSantri, type BarisSesi, type DataKelas, type Hitung } from '../../../lib/riwayatSesi';
import TabelUrut from '../../../components/ui/TabelUrut';

const PER_HALAMAN = 20;

async function salin(teks: string, pesan: string) {
  try {
    await navigator.clipboard.writeText(teks);
    NotificationStore.addNotification(pesan, 'success');
  } catch (e) {
    tampilkanError(e, 'Gagal menyalin');
  }
}

const Angka: React.FC<{ n?: number; kode: string }> = ({ n, kode }) =>
  n ? <td className={`text-right tabular-nums ${kode === 'alpa' ? 'font-semibold text-red-600' : ''}`}>{fAngka(n)}</td>
    : <td className="text-right tabular-nums text-slate-300">–</td>;

const Kehadiran: React.FC<{ status: Hitung | null; hadir: number; total: number }> = ({ status, hadir, total }) => (
  <div className="flex items-center gap-2">
    <div className="w-24 shrink-0"><BatangKomposisi tinggi="h-2" bagian={Object.entries(status || {}).map(([kode, n]) => ({ kode, n }))} /></div>
    <span className="tabular-nums font-semibold">{fPersen(persen(hadir, total))}</span>
  </div>
);

const Ringkas: React.FC<{ status: StatusAgr[]; hitung: Hitung }> = ({ status, hitung }) => (
  <div className="grid grid-cols-3 gap-2 mb-4 sm:grid-cols-6">
    {status.map((s) => (
      <div key={s.kode} className="card p-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-500"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: warnaStatus(s.kode) }} />{s.nama}</div>
        <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{fAngka(hitung[s.kode] || 0)}</div>
      </div>
    ))}
  </div>
);

const RiwayatSesi: React.FC<{ f: FilterAnalitik; status: StatusAgr[]; keBuku?: (nama?: string) => void }> = ({ f, status, keBuku }) => {
  const [baris, setBaris] = useState<BarisSesi[] | null>(null);
  const [total, setTotal] = useState(0);
  const [memuatLagi, setMemuatLagi] = useState(false);
  const [pilih, setPilih] = useState<BarisSesi | null>(null);

  const argumen = useMemo(() => ({
    p_mulai: f.mulai, p_selesai: f.selesai, p_marhalah: f.marhalah || null, p_kelas: f.kelas || null,
    p_slot: f.slot || null, p_jenis: f.jenis || null,
  }), [f.mulai, f.selesai, f.marhalah, f.kelas, f.slot, f.jenis]);

  useEffect(() => {
    let batal = false;
    setBaris(null);
    rpc<{ total: number; baris: BarisSesi[] }>('rpc_analitik_sesi_daftar', { ...argumen, p_batas: PER_HALAMAN, p_lewati: 0 })
      .then((r) => { if (!batal) { setBaris(r?.baris || []); setTotal(r?.total || 0); } })
      .catch((e) => { if (!batal) { setBaris([]); tampilkanError(e, 'Gagal memuat riwayat sesi'); } });
    return () => { batal = true; };
  }, [argumen]);

  const muatLagi = async () => {
    if (!baris) return;
    setMemuatLagi(true);
    try {
      const r = await rpc<{ total: number; baris: BarisSesi[] }>('rpc_analitik_sesi_daftar', { ...argumen, p_batas: PER_HALAMAN, p_lewati: baris.length });
      setBaris([...baris, ...(r?.baris || [])]);
      setTotal(r?.total || 0);
    } catch (e) {
      tampilkanError(e, 'Gagal memuat riwayat sesi');
    } finally {
      setMemuatLagi(false);
    }
  };

  return (
    <Kartu judul="Riwayat absensi per sesi" ket="Setiap sesi per tanggal. Klik baris untuk melihat ringkasan per kelas."
      aksi={<Legenda item={status.map((s) => ({ k: s.nama, c: warnaStatus(s.kode) }))} />} tanpaPadding>
      {!baris ? <div className="p-4"><LoadingState label="Memuat riwayat sesi…" rows={4} /></div>
        : !baris.length ? <p className="px-4 py-6 text-sm text-slate-500 sm:px-5">Belum ada absensi pada rentang dan filter ini.</p>
        : (
          <>
            <div className="wadah-tabel">
              <TabelUrut className="tabel tabel-kartu">
                <thead>
                  <tr>
                    <th>Tanggal</th><th>Sesi</th><th className="text-right">Catatan</th>
                    {status.map((s) => <th key={s.kode} className="text-right">{s.nama}</th>)}
                    <th className="w-44">Kehadiran</th><th>Halaqah tercatat</th><th>Musammi'</th><th aria-label="Buka" />
                  </tr>
                </thead>
                <tbody>
                  {baris.map((b) => {
                    const lengkap = !b.halaqah || b.halaqah.tercatat >= b.halaqah.diharapkan;
                    return (
                      <tr key={`${b.tgl}|${b.slot}`} className="cursor-pointer" tabIndex={0} onClick={() => setPilih(b)}
                        onKeyDown={(e) => { if (e.key === 'Enter') setPilih(b); }}>
                        <td data-label="Tanggal" className="font-semibold text-slate-900 whitespace-nowrap">{tglSesi(b.tgl)}</td>
                        <td data-label="Sesi">{b.nama}</td>
                        <td data-label="Catatan" className="text-right tabular-nums">{fAngka(b.total)}</td>
                        {status.map((s) => <Angka key={s.kode} kode={s.kode} n={b.status?.[s.kode]} />)}
                        <td data-label="Kehadiran"><Kehadiran status={b.status} hadir={b.hadir} total={b.total} /></td>
                        <td data-label="Halaqah tercatat">
                          {b.halaqah && b.halaqah.diharapkan > 0
                            ? <span className={`badge ${lengkap ? 'badge-hijau' : 'badge-kuning'}`}>{b.halaqah.tercatat}/{b.halaqah.diharapkan}{lengkap ? '' : ' · belum lengkap'}</span>
                            : <span className="text-slate-400">–</span>}
                        </td>
                        <td data-label="Musammi'" className="text-xs text-slate-500 whitespace-nowrap">{teksMusammi(b.musammi, status) || '–'}</td>
                        <td className="text-slate-400"><ChevronRight size={16} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </TabelUrut>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 text-sm text-slate-500 sm:px-5">
              <span>Menampilkan {fAngka(baris.length)} dari {fAngka(total)} sesi</span>
              {baris.length < total && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={muatLagi} disabled={memuatLagi}>
                  {memuatLagi ? 'Memuat…' : 'Muat lebih banyak'}
                </button>
              )}
            </div>
          </>
        )}
      <ModalSesi sesi={pilih} f={f} status={status} onTutup={() => setPilih(null)} keBuku={keBuku} />
    </Kartu>
  );
};

const ModalSesi: React.FC<{ sesi: BarisSesi | null; f: FilterAnalitik; status: StatusAgr[]; onTutup: () => void; keBuku?: (nama?: string) => void }> = ({ sesi, f, status, onTutup, keBuku }) => {
  const [data, setData] = useState<DataKelas | null>(null);
  const [kelas, setKelas] = useState<DataKelas['kelas'][number] | null>(null);
  const [santri, setSantri] = useState<BarisSantri[] | null>(null);

  useEffect(() => {
    setData(null); setKelas(null); setSantri(null);
    if (!sesi) return;
    let batal = false;
    rpc<DataKelas>('rpc_analitik_sesi_kelas', {
      p_tgl: sesi.tgl, p_slot: sesi.slot, p_marhalah: f.marhalah || null, p_kelas: f.kelas || null, p_jenis: f.jenis || null,
    }).then((r) => { if (!batal) setData(r); })
      .catch((e) => { if (!batal) tampilkanError(e, 'Gagal memuat ringkasan sesi'); });
    return () => { batal = true; };
  }, [sesi, f.marhalah, f.kelas, f.jenis]);

  const bukaKelas = useCallback((k: DataKelas['kelas'][number]) => {
    if (!sesi) return;
    setKelas(k); setSantri(null);
    rpc<BarisSantri[]>('rpc_analitik_sesi_santri', {
      p_tgl: sesi.tgl, p_slot: sesi.slot, p_marhalah: k.marhalah, p_kelas: k.kelas || '-', p_jenis: f.jenis || null,
    }).then((r) => setSantri(r || []))
      .catch((e) => tampilkanError(e, 'Gagal memuat daftar santri'));
  }, [sesi, f.jenis]);

  if (!sesi) return null;
  const satuMarhalah = new Set((data?.kelas || []).map((k) => k.marhalah)).size <= 1;
  const labelKelas = (k: DataKelas['kelas'][number]) => `${k.kelas || '-'}${satuMarhalah ? '' : ` · ${k.marhalah || '-'}`}`;
  const totalKelas = (data?.kelas || []).reduce<Hitung>((acc, k) => {
    Object.entries(k.status || {}).forEach(([kode, n]) => { acc[kode] = (acc[kode] || 0) + n; });
    return acc;
  }, {});
  const sum = (h: Hitung) => Object.values(h).reduce((a, b) => a + b, 0);
  const judul = kelas ? `Kelas ${kelas.kelas || '-'} · ${tglSesi(sesi.tgl, true)} · ${sesi.nama}` : `${tglSesi(sesi.tgl, true)} · ${sesi.nama}`;
  const nama = (kode: string) => status.find((s) => s.kode === kode)?.nama || kode;

  return (
    <Modal isOpen onClose={onTutup} title={judul} maxWidth="4xl">
      {!kelas ? (
        !data ? <LoadingState label="Memuat ringkasan sesi…" rows={4} /> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <p className="keterangan">
                {fAngka(sesi.total)} catatan
                {data.halaqah && data.halaqah.diharapkan > 0 && ` · ${data.halaqah.tercatat} dari ${data.halaqah.diharapkan} halaqah tercatat`}
              </p>
              <button type="button" className="btn btn-secondary" onClick={() => salin(teksRingkasanSesi(sesi, data, status), 'Ringkasan disalin')}>
                <Copy size={16} /> Salin ringkasan
              </button>
            </div>
            <Ringkas status={status} hitung={sesi.status || {}} />
            {data.halaqah && data.halaqah.tercatat < data.halaqah.diharapkan && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 mb-3">
                {data.halaqah.diharapkan - data.halaqah.tercatat} halaqah belum mengisi absen sesi ini, jadi angka masih bisa berubah:{' '}
                <span className="font-semibold">{data.halaqah.belum.join(', ')}</span>.
                {keBuku && <> <button type="button" className="font-semibold underline" onClick={() => keBuku()}>Buka Buku Absensi</button></>}
              </div>
            )}
            {teksMusammi(data.musammi, status) && (
              <p className="text-sm text-slate-600 mb-4"><span className="font-semibold text-slate-900">Musammi'</span> · {teksMusammi(data.musammi, status)}</p>
            )}
            <div className="wadah-tabel">
              <TabelUrut className="tabel tabel-kartu">
                <thead>
                  <tr>
                    <th>Kelas{satuMarhalah && data.kelas[0]?.marhalah ? ` (${data.kelas[0].marhalah})` : ''}</th>
                    <th className="text-right">Catatan</th>
                    {status.map((s) => <th key={s.kode} className="text-right">{s.nama}</th>)}
                    <th className="w-40">Kehadiran</th><th aria-label="Buka" />
                  </tr>
                </thead>
                <tbody>
                  {data.kelas.map((k) => (
                    <tr key={`${k.marhalah}|${k.kelas}`} className="cursor-pointer" tabIndex={0} onClick={() => bukaKelas(k)}
                      onKeyDown={(e) => { if (e.key === 'Enter') bukaKelas(k); }}>
                      <td data-label="Kelas" className="font-semibold text-slate-900">{labelKelas(k)}</td>
                      <td data-label="Catatan" className="text-right tabular-nums">{fAngka(k.total)}</td>
                      {status.map((s) => <Angka key={s.kode} kode={s.kode} n={k.status?.[s.kode]} />)}
                      <td data-label="Kehadiran"><Kehadiran status={k.status} hadir={k.hadir} total={k.total} /></td>
                      <td className="text-slate-400"><ChevronRight size={16} /></td>
                    </tr>
                  ))}
                  {data.kelas.length > 1 && (
                    <tr className="bg-slate-50 font-semibold">
                      <td className="text-slate-900">Total</td>
                      <td className="text-right tabular-nums">{fAngka(sum(totalKelas))}</td>
                      {status.map((s) => <td key={s.kode} className="text-right tabular-nums">{totalKelas[s.kode] ? fAngka(totalKelas[s.kode]) : '–'}</td>)}
                      <td className="tabular-nums">{fPersen(persen(sesi.hadir, sesi.total))}</td><td />
                    </tr>
                  )}
                </tbody>
              </TabelUrut>
            </div>
          </>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-ghost btn-sm -ml-2" onClick={() => { setKelas(null); setSantri(null); }}>
                <ChevronLeft size={16} /> Kembali ke {sesi.nama}, {tglRingkas(sesi.tgl)}
              </button>
              <span className="keterangan">{kelas.marhalah || '-'} · {fAngka(kelas.total)} catatan</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary" disabled={!santri}
                onClick={() => santri && salin([
                  `Absensi ${sesi.nama} · ${tglSesi(sesi.tgl, true)} · Kelas ${kelas.kelas || '-'}`,
                  ...status.filter((s) => s.kode !== 'hadir').map((s) => {
                    const n = santri.filter((x) => x.kode === s.kode).map((x) => x.nama);
                    return n.length ? `${s.nama} (${n.length}): ${n.join(', ')}` : '';
                  }).filter(Boolean),
                  `Hadir: ${santri.filter((x) => x.kode === 'hadir').length}`,
                ].join('\n'), 'Daftar disalin')}>
                <Copy size={16} /> Salin daftar
              </button>
              {keBuku && <button type="button" className="btn btn-secondary" onClick={() => keBuku()}>Buka di Buku Absensi</button>}
            </div>
          </div>
          <Ringkas status={status} hitung={kelas.status || {}} />
          {!santri ? <LoadingState label="Memuat daftar santri…" rows={4} /> : (
            [
              { judul: 'Tidak hadir tepat waktu', isi: santri.filter((x) => x.kode !== 'hadir') },
              { judul: 'Hadir', isi: santri.filter((x) => x.kode === 'hadir') },
            ].filter((g) => g.isi.length).map((g) => (
              <div key={g.judul} className="mb-4">
                <h4 className="text-sm font-semibold text-slate-900 mb-2">{g.judul} <span className="badge badge-netral">{g.isi.length}</span></h4>
                <div className="wadah-tabel">
                  <TabelUrut className="tabel tabel-kartu">
                    <thead><tr><th>Santri</th><th>Status</th><th>Halaqah</th><th>Musammi'</th><th>Dicatat oleh</th></tr></thead>
                    <tbody>
                      {g.isi.map((x, i) => (
                        <tr key={`${x.santri_id}-${x.halaqah}-${i}`}>
                          <td data-label="Santri" className="font-semibold text-slate-900">{x.nama}</td>
                          <td data-label="Status">
                            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: warnaStatus(x.kode) }} />{nama(x.kode)}</span>
                          </td>
                          <td data-label="Halaqah">{x.halaqah || '–'}</td>
                          <td data-label="Musammi'">{x.musammi || '–'}</td>
                          <td data-label="Dicatat oleh" className="text-slate-500">{x.dicatat_oleh || '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </TabelUrut>
                </div>
              </div>
            ))
          )}
        </>
      )}
    </Modal>
  );
};

export default RiwayatSesi;

/** Tab Pesan bebas: pengumuman ke wali terpilih, dengan variabel nama santri. */
import SaringHp from '../../../components/ui/SaringHp';
import React, { useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Checkbox, EmptyState } from '../../../components/ui/SaaSPrimitives';
import { useSupabaseData } from '../../../hooks/useSupabaseData';
import { NotificationStore } from '../../../lib/NotificationStore';
import { tampilkanError } from '../../../lib/pesanError';
import { kirimAntrianSekarang } from '../../../lib/antrianPesan';
import { statusSantriAktif } from '../../../lib/statusAktif';
import { renderTemplate } from '../../../lib/telegramPesan';
import { konfirmasi } from '../../../components/ui/Konfirmasi';
import { CekSemua, SelSantri, SelWali, Toolbar, rpc, unik, usePilihan, type KonteksTab } from './bersama';
import TabelUrut from '../../../components/ui/TabelUrut';

const VAR = ['nama_santri', 'kelas', 'halaqah', 'lembaga'];

const TabPesanBebas: React.FC<KonteksTab> = ({ siap }) => {
  const { allSantri, halaqah: daftarHalaqah, orgName } = useSupabaseData();
  const [pesan, setPesan] = useState('');
  const [kelas, setKelas] = useState('');
  const [halaqah, setHalaqah] = useState('');
  const [taut, setTaut] = useState('tertaut');
  const [cari, setCari] = useState('');
  const [mengirim, setMengirim] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  const halaqahSantri = useMemo(() => {
    const m = new Map<number, string>();
    (daftarHalaqah as any[]).forEach((h) => (h.santri || []).forEach((s: any) => m.set(Number(s.id), h.nama)));
    return m;
  }, [daftarHalaqah]);
  const santri = useMemo(() => (allSantri as any[]).filter((s) => statusSantriAktif(s.status))
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama))), [allSantri]);
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return santri.filter((s) => (!kelas || s.kelas === kelas) && (!halaqah || halaqahSantri.get(Number(s.id)) === halaqah)
      && (!taut || (taut === 'tertaut') === Boolean(s.telegram_chat_id)) && (!q || String(s.nama).toLowerCase().includes(q)));
  }, [santri, kelas, halaqah, taut, cari, halaqahSantri]);
  const bolehIds = useMemo(() => tampil.filter((s) => s.telegram_chat_id).map((s) => s.id), [tampil]);
  const p = usePilihan(bolehIds);

  const sisipkan = (v: string) => {
    const el = ref.current;
    const pos = el ? el.selectionStart : pesan.length;
    setPesan(`${pesan.slice(0, pos)}{${v}}${pesan.slice(el ? el.selectionEnd : pos)}`);
    setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = pos + v.length + 2; } }, 0);
  };
  const contoh = tampil.find((s) => p.ada(s.id)) || tampil[0];
  const kirim = async () => {
    if (pesan.trim().length < 2) { NotificationStore.addNotification('Tulis isi pesan dulu.', 'error'); return; }
    if (!(await konfirmasi({ title: `Kirim pesan ke ${p.terpilih.length} wali?`, description: 'Pesan tidak bisa ditarik setelah terkirim.', confirmLabel: 'Kirim', tone: 'primary' }))) return;
    setMengirim(true);
    try {
      const r = await rpc<{ antri: number }>('rpc_kirim_pesan_bebas', { p_santri: p.terpilih.map(Number), p_pesan: pesan });
      kirimAntrianSekarang();
      NotificationStore.addNotification(`${r.antri} pesan masuk antrian.`, 'success');
      p.ubahSemua(false);
    } catch (e) { tampilkanError(e, 'Gagal mengirim pesan'); }
    finally { setMengirim(false); }
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="card lg:col-span-3">
          <div className="card-header">
            <h3 className="judul-bagian">Isi pesan</h3>
            <p className="keterangan">Klik variabel untuk menyisipkannya. Variabel diganti dengan data tiap santri.</p>
          </div>
          <div className="card-body space-y-3">
            <div className="flex flex-wrap gap-1.5">{VAR.map((v) => <button key={v} type="button" className="badge badge-netral" onClick={() => sisipkan(v)}>{`{${v}}`}</button>)}</div>
            <textarea ref={ref} className="field leading-relaxed" rows={8} maxLength={3500} value={pesan} onChange={(e) => setPesan(e.target.value)}
              placeholder={'Assalamu\'alaikum, Bapak/Ibu wali {nama_santri}.\n\n…'} />
            <p className="field-bantuan">{pesan.length}/3.500 karakter</p>
          </div>
        </div>
        <div className="card lg:col-span-2">
          <div className="card-header">
            <h3 className="judul-bagian">Contoh pesan</h3>
            <p className="keterangan">{contoh ? `Untuk wali ${contoh.nama}` : 'Pilih santri'}</p>
          </div>
          <div className="card-body">
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 font-sans min-h-[6rem]">
              {pesan.trim() ? renderTemplate(pesan, { nama_santri: contoh?.nama, kelas: contoh?.kelas || '-', halaqah: contoh ? halaqahSantri.get(Number(contoh.id)) || '-' : '-', lembaga: orgName || '' }) : 'Tulis pesan di samping.'}
            </pre>
          </div>
        </div>
      </div>
      <div className="panel-filter"><div className="grid-filter">
        <SaringHp><select className="kontrol" value={kelas} onChange={(e) => setKelas(e.target.value)} aria-label="Kelas">
          <option value="">Semua kelas</option>{unik(santri.map((s) => s.kelas)).map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="kontrol" value={halaqah} onChange={(e) => setHalaqah(e.target.value)} aria-label="Halaqah">
          <option value="">Semua halaqah</option>{unik([...halaqahSantri.values()]).map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="kontrol" value={taut} onChange={(e) => setTaut(e.target.value)} aria-label="Wali">
          <option value="tertaut">Wali tertaut</option><option value="">Semua wali</option><option value="belum">Belum tertaut</option>
        </select></SaringHp>
        <input className="kontrol kontrol-cari" placeholder="Cari nama santri…" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div></div>
      {tampil.length === 0 ? <EmptyState title="Tidak ada santri" description="Tidak ada santri yang cocok dengan filter." /> : (
        <div className="wadah-tabel">
          <Toolbar kiri={<><span className="font-medium text-slate-900">{p.terpilih.length} dipilih</span> dari {tampil.length} santri</>}>
            <button type="button" className="btn btn-primary btn-sm" disabled={!p.terpilih.length || mengirim || !pesan.trim() || !siap} onClick={kirim}>
              <Send /> {mengirim ? 'Mengirim…' : `Kirim ke ${p.terpilih.length} wali`}
            </button>
          </Toolbar>
          <div><TabelUrut className="tabel tabel-kartu">
            <thead><tr><th className="w-10"><CekSemua p={p} kosong={!bolehIds.length} /></th><th>Santri</th><th>Halaqah</th><th>Wali</th></tr></thead>
            <tbody>
              {tampil.slice(0, 500).map((s) => (
                <tr key={s.id}>
                  <td data-label=""><Checkbox checked={p.ada(s.id)} disabled={!s.telegram_chat_id} onChange={(v) => p.ubah(s.id, v)} /></td>
                  <td data-label="Santri"><SelSantri nama={s.nama} ket={s.kelas} /></td>
                  <td data-label="Halaqah">{halaqahSantri.get(Number(s.id)) || '–'}</td>
                  <td data-label="Wali"><SelWali tertaut={Boolean(s.telegram_chat_id)} /></td>
                </tr>
              ))}
            </tbody>
          </TabelUrut></div>
          {tampil.length > 500 && <div className="px-4 py-2 keterangan">Menampilkan 500 dari {tampil.length}. Pilih semua tetap mencakup seluruh hasil filter.</div>}
        </div>
      )}
    </>
  );
};

export default TabPesanBebas;

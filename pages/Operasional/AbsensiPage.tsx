/**
 * Fase 3 · satu layar Absensi.
 *  - Admin (termasuk petugas keliling di tablet): semua halaqah yang terjadwal pada waktu terpilih.
 *  - Musammi': hanya halaqah yang ia pegang (termasuk saat menjadi badal).
 * Waktu yang bisa dipilih mengikuti jadwal halaqah (BUG-11). Sesi tercatat saat absensi pertama disimpan.
 * Fase 8c: tata letak sama dengan Sesi Halaqah (KPI -> filter penuh -> kartu dengan dropdown status).
 */
import { tanggalId } from '../../lib/bisnis';
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Save, RefreshCw } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { supabase } from '../../lib/supabaseClient';
import { normalizeRole } from '../../lib/permissions';
import { PageHeader, LoadingState, EmptyState, StatCard } from '../../components/ui/SaaSPrimitives';
import AbsensiHalaqahCard, { type ApiKartu } from '../../components/absensi/AbsensiHalaqahCard';
import AlasanDialog from '../../components/ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { hariIni, halaqahSaya, halaqahPadaWaktu, opsiWaktu, statusHadir } from '../../lib/sesiHalaqah';
import FilterSesi, { saringHalaqah, unik } from '../../components/absensi/FilterSesi';
import { findStatus } from '../../lib/v2Adapter';
import MusammiAbsensi from '../../components/musammi/MusammiAbsensi';
import { useBilahAksi } from '../../lib/penjagaPerubahan';

interface Bentrok { jenis: string; nama: string; waktu: string; halaqah_nama: string[] }

const AbsensiPage: React.FC = () => {
  const {
    halaqah, attendance, attendanceStatuses, sessionSlots, musammi, allSantri, userProfile, loading,
    addAttendanceRecords, getOrgId,
  } = useSupabaseData();
  const { pastikanTanggal } = useSupabaseData();
  const [params, setParams] = useSearchParams();
  const role = normalizeRole(userProfile?.role);
  const isAdmin = role === 'admin' || role === 'superadmin';
  const today = hariIni();

  const [date, setDate] = useState(params.get('date') || today);
  useEffect(() => { pastikanTanggal(date); }, [date, pastikanTanggal]); // Fase 7
  const [search, setSearch] = useState('');
  const [marhalah, setMarhalah] = useState('');
  const [jenis, setJenis] = useState('');
  const [halaqahId, setHalaqahId] = useState<number | null>(null);
  const [sinyalTandai, setSinyalTandai] = useState(0);
  const [bentrok, setBentrok] = useState<Bentrok[]>([]);

  // Simpan satu kali untuk semua halaqah: tiap kartu mendaftarkan API-nya ke sini
  const apiKartu = React.useRef(new Map<number, ApiKartu>());
  const [jumlahPerKartu, setJumlahPerKartu] = useState<Record<number, number>>({});
  const [menyimpan, setMenyimpan] = useState(false);
  const [mintaAlasan, setMintaAlasan] = useState(false);
  const daftarKartu = React.useCallback((id: number, api: ApiKartu | null) => {
    if (api) apiKartu.current.set(id, api);
    else {
      apiKartu.current.delete(id);
      setJumlahPerKartu((m) => { if (!(id in m)) return m; const n = { ...m }; delete n[id]; return n; });
    }
  }, []);
  const laporKartu = React.useCallback((id: number, jumlah: number) => {
    setJumlahPerKartu((m) => (m[id] === jumlah || (!jumlah && !(id in m)) ? m : { ...m, [id]: jumlah }));
  }, []);
  const totalBerubah = Object.keys(jumlahPerKartu).map((k) => jumlahPerKartu[Number(k)]).reduce((a, b) => a + b, 0);
  const kartuBerubah = Object.keys(jumlahPerKartu).map((k) => jumlahPerKartu[Number(k)]).filter((n) => n > 0).length;

  const simpanSemua = async (reason?: string) => {
    const semua = Array.from<ApiKartu>(apiKartu.current.values());
    const galat = semua.map((a) => a.galat()).find(Boolean);
    if (galat) { NotificationStore.addNotification(galat, 'error'); return; }
    const payload = semua.flatMap((a) => a.kumpulkan());
    if (payload.length === 0) return;
    setMenyimpan(true);
    try {
      await addAttendanceRecords(payload as never, reason);
      semua.forEach((a) => a.reset());
      setMintaAlasan(false);
      NotificationStore.addNotification(`Absensi ${kartuBerubah} halaqah (${slot}) tersimpan.`, 'success');
    } catch (e) {
      tampilkanError(e, 'Gagal menyimpan absensi');
    } finally {
      setMenyimpan(false);
    }
  };
  const klikSimpanSemua = () => {
    const koreksi = Array.from<ApiKartu>(apiKartu.current.values()).some((a) => a.mengubahTersimpan);
    if (date < today && koreksi) {
      if (!isAdmin) {
        NotificationStore.addNotification('Absensi tanggal yang sudah lewat hanya bisa dikoreksi Admin.', 'error');
        return;
      }
      setMintaAlasan(true);
      return;
    }
    simpanSemua();
  };
  const batalSemua = () => Array.from<ApiKartu>(apiKartu.current.values()).forEach((a) => a.reset());

  const myMusammiIds = useMemo(
    () => musammi.filter((m) => userProfile?.id && m.user_id === userProfile.id).map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );
  const badalHalaqahIds = useMemo(
    () => attendance.filter((a) => a.date === date && a.isBadal && myMusammiIds.includes(Number(a.badalMusammiId)))
      .map((a) => Number(a.halaqahId)),
    [attendance, date, myMusammiIds]
  );
  const mine = useMemo(
    () => halaqahSaya(halaqah, { role, userId: userProfile?.id, myMusammiIds, badalHalaqahIds }),
    [halaqah, role, userProfile?.id, myMusammiIds, badalHalaqahIds]
  );
  const waktuList = useMemo(() => opsiWaktu(mine, sessionSlots), [mine, sessionSlots]);
  const [slot, setSlot] = useState(params.get('slot') || '');
  useEffect(() => {
    // Saat data masih dimuat daftar waktu kosong: jangan ganti pilihan dari tautan (mis. ?slot=Ashar).
    if (loading || waktuList.length === 0) return;
    if (!slot || !waktuList.includes(slot)) setSlot(waktuList[0]);
  }, [waktuList, slot, loading]);

  useEffect(() => {
    const p = new URLSearchParams(params);
    p.set('date', date);
    if (slot) p.set('slot', slot);
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, slot]);

  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      const orgId = await getOrgId();
      if (!orgId) return;
      const { data } = await (supabase as any).rpc('rpc_jadwal_bentrok', { p_org: orgId });
      setBentrok(Array.isArray(data) ? data : []);
    })();
  }, [isAdmin, halaqah, getOrgId]);

  const visible = useMemo(() => {
    return saringHalaqah(halaqahPadaWaktu(mine, slot), { marhalah, jenis, cari: search })
      .filter((h) => !halaqahId || h.id === halaqahId)
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama));
  }, [mine, slot, search, marhalah, jenis, halaqahId]);
  const halaqahOpsi = useMemo(
    () => saringHalaqah(halaqahPadaWaktu(mine, slot), { marhalah, jenis })
      .sort((a, b) => (a.no_urut || 999) - (b.no_urut || 999) || a.nama.localeCompare(b.nama)),
    [mine, slot, marhalah, jenis]
  );
  useEffect(() => { if (halaqahId && !halaqahOpsi.some((h) => h.id === halaqahId)) setHalaqahId(null); }, [halaqahOpsi, halaqahId]);
  // nama santri yang dicari: baris santri di kartu ikut tersaring, kecuali yang dicari nama halaqah/musammi'
  const cariSantri = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return '';
    return visible.some((h) => (h.santri || []).some((s) => (s.nama || '').toLowerCase().includes(q))) ? search : '';
  }, [visible, search]);

  const ringkasan = useMemo(() => {
    const rec = attendance.filter((a) => a.date === date && a.waktu === slot && a.peran === 'Santri' && visible.some((h) => h.id === a.halaqahId));
    const total = visible.reduce((n, h) => n + (h.santri?.length || 0), 0);
    const hadir = rec.filter((a) => findStatus(attendanceStatuses, a.status as string)?.counts_as_present).length;
    return { terisi: rec.length, total, hadir };
  }, [attendance, date, slot, visible, attendanceStatuses]);

  // Paket 27 (U1): tombol chat naik di atas bilah "Simpan semua"
  useBilahAksi(role !== 'musammi' && !loading && visible.length > 0, 72);

  if (role === 'musammi') return <MusammiAbsensi />;
  if (loading) return <LoadingState label="Memuat absensi…" />;

  return (
    <div className="space-y-4 pb-24">
      <PageHeader
        title="Absensi"
        description={isAdmin
          ? 'Hanya halaqah yang punya jadwal pada waktu terpilih. Ganti waktu untuk melihat halaqah lain. Status yang diisi Musammi\' juga terlihat di sini dan sebaliknya.'
          : 'Absensi halaqah yang Anda pegang.'}
      />

      {/* Paket 27 (U3): 2 kolom di HP, keterangan satu baris; jadwal bentrok ikut jadi kartu */}
      <div className={isAdmin && bentrok.length > 0 ? 'grid grid-cols-2 gap-3 sm:grid-cols-4' : 'grid grid-cols-3 gap-3'}>
        <StatCard label="Halaqah" value={visible.length}
          meta={mine.length > visible.length ? `dari ${mine.length} · ${sessionSlots.find((x) => x.code === slot)?.name || slot || 'waktu ini'}` : (sessionSlots.find((x) => x.code === slot)?.name || slot || undefined)} />
        <StatCard label="Terisi" value={`${ringkasan.terisi}/${ringkasan.total}`} meta="santri" tone={ringkasan.total && ringkasan.terisi >= ringkasan.total ? 'success' : 'neutral'} />
        <StatCard label="Hadir" value={ringkasan.hadir} meta={`dari ${ringkasan.terisi} terisi`} tone={ringkasan.terisi ? 'success' : 'neutral'} />
        {isAdmin && bentrok.length > 0 && <StatCard label="Bentrok" value={bentrok.length} meta="jadwal · rincian di bawah" tone="warning" />}
      </div>

      <FilterSesi
        cari={search} setCari={setSearch}
        cariPlaceholder="Cari santri / halaqah / musammi'…"
        marhalahOpsi={unik(mine.map((h) => h.marhalah as string))} marhalah={marhalah} setMarhalah={setMarhalah}
        jenisOpsi={unik(mine.map((h) => h.jenis as string))} jenis={jenis} setJenis={setJenis}
        halaqahOpsi={halaqahOpsi} halaqahId={halaqahId} setHalaqahId={setHalaqahId} semuaHalaqah
        date={date} setDate={setDate} today={today}
        slot={slot} setSlot={setSlot}
        slotOpsi={waktuList.map((w) => ({ value: w, label: sessionSlots.find((s) => s.code === w)?.name || w }))}
        onTandai={visible.length ? () => setSinyalTandai((n) => n + 1) : undefined}
        labelTandai={`Tandai semua ${statusHadir(attendanceStatuses)?.name?.toLowerCase() || 'hadir'}`}
      />

      {isAdmin && bentrok.length > 0 && (
        <details className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <summary className="cursor-pointer font-semibold flex items-center gap-2">
            <AlertTriangle size={16} /> {bentrok.length} jadwal bentrok (orang yang sama di dua halaqah pada waktu yang sama)
          </summary>
          <ul className="mt-2 space-y-1 text-sm sm:text-xs">
            {bentrok.map((b, i) => (
              <li key={i}>
                {b.jenis === 'musammi' ? "Musammi'" : 'Santri'} <b>{b.nama}</b> — {b.waktu}: {b.halaqah_nama.join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title="Tidak ada halaqah pada waktu ini"
          description={isAdmin ? 'Atur waktu halaqah di Data Master > Halaqah.' : 'Anda belum ditugaskan di halaqah yang terjadwal pada waktu ini.'}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visible.map((h) => (
            <AbsensiHalaqahCard
              key={`${h.id}-${date}-${slot}`}
              halaqah={h}
              date={date}
              slot={slot}
              today={today}
              isAdmin={isAdmin}
              statuses={attendanceStatuses}
              attendance={attendance}
              allSantri={allSantri}
              musammiList={musammi}
              onSave={(records, reason) => addAttendanceRecords(records as any, reason)}
              massal
              daftar={daftarKartu}
              lapor={laporKartu}
              defaultOpen
              sinyalTandai={sinyalTandai}
              cari={cariSantri}
            />
          ))}
        </div>
      )}

      {visible.length > 0 && (
        <div className="card bilah-simpan px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="hidden sm:block text-xs text-slate-500">
            {totalBerubah > 0
              ? `${totalBerubah} perubahan di ${kartuBerubah} halaqah belum disimpan.`
              : date < today
                ? 'Tanggal sudah lewat: perubahan catatan tersimpan = koreksi Admin dengan alasan.'
                : 'Isi status semua halaqah, lalu simpan sekaligus.'}
          </span>
          <div className="flex flex-1 sm:flex-none items-center gap-2">
            {totalBerubah > 0 && (
              <button type="button" onClick={batalSemua}
                className="btn btn-secondary">
                <RefreshCw size={13} /> Batal
              </button>
            )}
            <button type="button" disabled={menyimpan || totalBerubah === 0} onClick={klikSimpanSemua}
              className="btn btn-primary btn-lg flex-1 sm:flex-none justify-center">
              <Save size={15} /> {menyimpan ? 'Menyimpan…' : `Simpan semua${totalBerubah ? ` (${totalBerubah})` : ''}`}
            </button>
          </div>
        </div>
      )}

      <AlasanDialog
        isOpen={mintaAlasan}
        title={`Koreksi absensi ${tanggalId(date)}`}
        description={<>Anda mengubah absensi yang sudah tersimpan pada tanggal yang sudah lewat ({slot}). Alasan dicatat di log audit.</>}
        confirmLabel="Simpan koreksi"
        busy={menyimpan}
        onCancel={() => setMintaAlasan(false)}
        onConfirm={(alasan) => simpanSemua(alasan)}
      />
    </div>
  );
};

export default AbsensiPage;

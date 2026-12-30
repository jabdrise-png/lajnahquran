import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { EmptyState, LoadingState } from '../ui/SaaSPrimitives';
import type { AttendanceRecord, Santri } from '../../types';
import type { AttendanceStatusRef } from '../../lib/v2Adapter';
import {
  hariIni,
  halaqahSaya,
  rosterPadaTanggal,
  statusHadir,
  hitungPerubahan,
} from '../../lib/sesiHalaqah';
import {
  bacaHalaqahMusammi,
  simpanHalaqahMusammi,
  identitasHalaqah,
  formatTanggalMasehi,
  hitungSesiHariIni,
} from '../../lib/musammiWorkspace';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { mintaPindah, useBilahAksi, useDaftarPerubahan } from '../../lib/penjagaPerubahan';
import { useDrafHp } from '../../lib/drafHp';
import TabelUrut from '../ui/TabelUrut';

const kelasStatus = (st?: AttendanceStatusRef) =>
  !st ? '' : st.counts_as_present ? 'st-hadir' : st.code === 'alpa' ? 'st-alpa' : 'st-lain';

const formatKelasHp = (kelas?: string | null) => {
  const k = (kelas || '').trim();
  if (!k || k === '-') return '';
  return /^kelas\b/i.test(k) ? k : `Kelas ${k}`;
};

const MusammiAbsensi: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const {
    halaqah,
    attendance,
    attendanceStatuses,
    sessionSlots,
    recitationKinds,
    setoranHarian,
    musammi,
    allSantri,
    userProfile,
    loading,
    addAttendanceRecords,
    pastikanTanggal,
  } = useSupabaseData();

  const today = hariIni();
  const [date, setDate] = useState(params.get('date') || today);
  useEffect(() => {
    pastikanTanggal(date);
  }, [date, pastikanTanggal]);

  const myMusammiIds = useMemo(
    () =>
      musammi
        .filter((m) => userProfile?.id && m.user_id === userProfile.id)
        .map((m) => Number(m.id)),
    [musammi, userProfile?.id]
  );

  const badalHalaqahIds = useMemo(
    () =>
      attendance
        .filter((a) => a.date === date && a.isBadal && myMusammiIds.includes(Number(a.badalMusammiId)))
        .map((a) => Number(a.halaqahId)),
    [attendance, date, myMusammiIds]
  );

  const mine = useMemo(
    () => halaqahSaya(halaqah, { role: 'musammi', userId: userProfile?.id, myMusammiIds, badalHalaqahIds }),
    [halaqah, userProfile?.id, myMusammiIds, badalHalaqahIds]
  );

  const paramHalaqahId = Number(params.get('halaqahId')) || null;
  const [halaqahId, setHalaqahId] = useState<number | null>(
    () => paramHalaqahId || bacaHalaqahMusammi()
  );

  const activeHalaqah = useMemo(
    () => mine.find((h) => Number(h.id) === Number(halaqahId)) || mine[0] || null,
    [mine, halaqahId]
  );

  useEffect(() => {
    if (activeHalaqah) {
      simpanHalaqahMusammi(Number(activeHalaqah.id));
    }
  }, [activeHalaqah]);

  const rosterBase = useMemo(
    () => (activeHalaqah ? rosterPadaTanggal(activeHalaqah, date, allSantri) : []),
    [activeHalaqah, date, allSantri]
  );

  const { sesiBerjalan } = useMemo(
    () =>
      hitungSesiHariIni({
        halaqah: activeHalaqah,
        rosterIds: rosterBase.map((s) => Number(s.id)),
        date,
        sessionSlots,
        recitationKinds,
        attendance,
        attendanceStatuses,
        setoranHarian,
      }),
    [activeHalaqah, rosterBase, date, sessionSlots, recitationKinds, attendance, attendanceStatuses, setoranHarian]
  );

  const slotOptions = useMemo(() => {
    const w = (activeHalaqah?.waktu || []).map(String).filter(Boolean);
    return w.length ? w : sessionSlots.filter((s) => s.is_active).map((s) => s.code);
  }, [activeHalaqah, sessionSlots]);

  const [slot, setSlot] = useState<string>(params.get('slot') || '');
  useEffect(() => {
    if (slotOptions.length === 0) return; // data belum termuat: pertahankan ?slot dari tautan
    if (!slot || !slotOptions.includes(slot)) {
      const def = sesiBerjalan?.info.code;
      setSlot(def && slotOptions.includes(def) ? def : slotOptions[0] || '');
    }
  }, [slotOptions, slot, sesiBerjalan?.info.code]);

  useEffect(() => {
    const p = new URLSearchParams(params);
    if (activeHalaqah) p.set('halaqahId', String(activeHalaqah.id));
    p.set('date', date);
    if (slot) p.set('slot', slot);
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHalaqah?.id, date, slot]);

  const aktifStatuses = useMemo(
    () => attendanceStatuses.filter((s) => s.is_active),
    [attendanceStatuses]
  );
  const byName = useMemo(
    () => new Map(attendanceStatuses.map((s) => [s.name, s])),
    [attendanceStatuses]
  );

  const records = useMemo(
    () =>
      attendance.filter(
        (a) =>
          a.date === date &&
          a.waktu === slot &&
          Number(a.halaqahId) === Number(activeHalaqah?.id)
      ),
    [attendance, date, slot, activeHalaqah?.id]
  );

  const santriRecords = useMemo(
    () =>
      new Map<number, AttendanceRecord>(
        records
          .filter((r) => r.peran === 'Santri')
          .map((r) => [Number(r.personId), r] as [number, AttendanceRecord])
      ),
    [records]
  );

  const musammiRecord = useMemo(
    () => records.find((r) => r.peran === 'Musammi'),
    [records]
  );

  const roster = useMemo(() => {
    const ids = new Set(rosterBase.map((s) => Number(s.id)));
    const extra = Array.from<number>(santriRecords.keys())
      .filter((id) => !ids.has(id))
      .map(
        (id) =>
          allSantri.find((s) => Number(s.id) === id) ||
          ({ id, nama: santriRecords.get(id)?.nama || `Santri ${id}` } as Santri)
      );
    return [...rosterBase, ...extra];
  }, [rosterBase, santriRecords, allSantri]);

  const existing = useMemo(() => {
    const m: Record<string, string | undefined> = {};
    roster.forEach((s) => {
      m[`s:${s.id}`] = santriRecords.get(Number(s.id))?.status as string | undefined;
    });
    m['m'] = musammiRecord?.status as string | undefined;
    return m;
  }, [roster, santriRecords, musammiRecord]);

  const [draft, setDraft] = useState<Record<string, string | undefined>>({});
  const [badal, setBadal] = useState<{ on: boolean; id: number | null }>({ on: false, id: null });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({});
    setBadal({
      on: Boolean(musammiRecord?.isBadal),
      id: musammiRecord?.badalMusammiId ?? null,
    });
  }, [date, slot, activeHalaqah?.id, musammiRecord?.id, musammiRecord?.isBadal, musammiRecord?.badalMusammiId]);
  // Paket 30 (A1): draf absensi disimpan di HP dan dipulihkan bila tab tertutup sebelum Simpan
  useDrafHp(activeHalaqah?.id && slot ? `absen:${activeHalaqah.id}:${date}:${slot}` : null, draft, setDraft,
    { pesan: 'Isian absensi yang belum tersimpan dipulihkan. Periksa lalu tekan Simpan.' });

  const nilai = (k: string) => draft[k] ?? existing[k];
  const badalBerubah =
    Boolean(musammiRecord) &&
    (badal.on !== Boolean(musammiRecord?.isBadal) ||
      (badal.id ?? null) !== (musammiRecord?.badalMusammiId ?? null));
  const { berubah, mengubahTersimpan } = hitungPerubahan(existing, draft);
  const jumlahBerubah = berubah.length + (badalBerubah && !berubah.includes('m') ? 1 : 0);
  const namaSlotPenjaga = sessionSlots.find((x) => x.code === slot)?.name || slot;

  const terisi = roster.filter((s) => Boolean(nilai(`s:${s.id}`))).length;
  const belumDiisi = Math.max(0, roster.length - terisi);
  const hadirRef = statusHadir(attendanceStatuses);
  const musammiUtama = activeHalaqah?.musammi;

  const tandaiSemuaHadir = () => {
    if (!hadirRef) return;
    const next = { ...draft };
    if (musammiUtama?.id && !nilai('m')) {
      next['m'] = hadirRef.name;
    }
    roster.forEach((s) => {
      if (!nilai(`s:${s.id}`)) {
        next[`s:${s.id}`] = hadirRef.name;
      }
    });
    setDraft(next);
  };

  const simpan = async (): Promise<boolean> => {
    if (!activeHalaqah) return false;
    if (date < today && (mengubahTersimpan || badalBerubah)) {
      NotificationStore.addNotification(
        'Absensi tanggal yang sudah lewat hanya bisa dikoreksi Admin.',
        'error'
      );
      return false;
    }
    if (badal.on && !badal.id) {
      NotificationStore.addNotification("Pilih musammi' pengganti (badal) dulu.", 'error');
      return false;
    }

    const payload: {
      peran: 'Santri' | 'Musammi';
      personId: number;
      date: string;
      waktu: string;
      status: string;
      halaqahId: number;
      isBadal?: boolean;
      badalMusammiId?: number | null;
    }[] = [];

    roster.forEach((s) => {
      const k = `s:${s.id}`;
      const st = draft[k];
      if (st && st !== existing[k]) {
        payload.push({
          peran: 'Santri',
          personId: Number(s.id),
          date,
          waktu: slot,
          status: st,
          halaqahId: Number(activeHalaqah.id),
        });
      }
    });

    const mStatus = nilai('m');
    if (
      musammiUtama?.id &&
      mStatus &&
      ((draft['m'] !== undefined && draft['m'] !== existing['m']) ||
        badalBerubah ||
        (!musammiRecord && badal.on))
    ) {
      payload.push({
        peran: 'Musammi',
        personId: Number(musammiUtama.id),
        date,
        waktu: slot,
        status: mStatus,
        halaqahId: Number(activeHalaqah.id),
        isBadal: badal.on,
        badalMusammiId: badal.on ? badal.id : null,
      });
    }

    if (payload.length === 0) return true;

    setSaving(true);
    try {
      await addAttendanceRecords(payload as never);
      setDraft({});
      NotificationStore.addNotification(
        `Absensi ${activeHalaqah.nama} (${slot}) tersimpan.`,
        'success'
      );
      return true;
    } catch (e) {
      tampilkanError(e, 'Gagal menyimpan absensi');
      return false;
    } finally {
      setSaving(false);
    }
  };

  useDaftarPerubahan(jumlahBerubah, `absensi ${namaSlotPenjaga}`, simpan);
  useBilahAksi(!loading && mine.length > 0, 76);
  // Ganti halaqah/tanggal/waktu: tanya dulu bila ada isian yang belum disimpan.
  const gantiKonteks = (fn: () => void) => mintaPindah(fn);

  if (loading) return <LoadingState label="Memuat absensi…" />;

  if (mine.length === 0 || !activeHalaqah) {
    return (
      <div className="space-y-4">
        <h1 className="judul-halaman hidden md:block">Absensi</h1>
        <EmptyState
          title="Belum ada halaqah"
          description="Anda belum ditugaskan di halaqah aktif pada tahun ajaran ini."
        />
      </div>
    );
  }

  const infoHalaqah = identitasHalaqah(activeHalaqah);
  const tglPendek = formatTanggalMasehi(date, true);

  const renderSelectStatus = (k: string, label: string) => {
    const v = nilai(k);
    return (
      <select
        aria-label={`Status ${label}`}
        value={v || ''}
        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value || undefined }))}
        className={`pilih-status ${kelasStatus(v ? byName.get(v) : undefined)}`}
      >
        <option value="" disabled>
          Pilih…
        </option>
        {aktifStatuses.map((st) => (
          <option key={st.code} value={st.name}>
            {st.name}
          </option>
        ))}
        {v && !aktifStatuses.some((st) => st.name === v) && <option value={v}>{v}</option>}
      </select>
    );
  };

  return (
    <div className="space-y-4">
      {/* =====================================================================
          1. KEPALA & PEMILIH WAKTU DI HP
         ===================================================================== */}
      <div className="lg:hidden space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => mintaPindah(() => navigate('/app/dashboard'))}
              className="btn-icon -ml-2"
              aria-label="Kembali ke Beranda"
            >
              <ChevronLeft size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">Absensi</h1>
              <p className="text-xs text-slate-500 truncate">
                {infoHalaqah.kode} · {tglPendek}
              </p>
            </div>
          </div>
          <span className="text-base font-medium text-slate-500 tabular-nums shrink-0">
            {terisi}/{roster.length}
          </span>
        </div>

        {mine.length > 1 && (
          <label className="kontrol-label">
            <span>Halaqah</span>
            <select
              value={activeHalaqah.id}
              onChange={(e) => { const v = Number(e.target.value); gantiKonteks(() => setHalaqahId(v)); }}
              className="kontrol-dalam font-medium"
            >
              {mine.map((h) => {
                const idh = identitasHalaqah(h);
                return (
                  <option key={h.id} value={h.id}>
                    {idh.labelLengkap}
                  </option>
                );
              })}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <label className="kontrol-label">
            <span>Waktu</span>
            <select
              value={slot}
              onChange={(e) => { const v = e.target.value; gantiKonteks(() => setSlot(v)); }}
              className="kontrol-dalam font-medium"
            >
              {slotOptions.map((w) => (
                <option key={w} value={w}>
                  {sessionSlots.find((s) => s.code === w)?.name || w}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={tandaiSemuaHadir}
            className="btn btn-soft w-full justify-center"
          >
            Semua hadir
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. KEPALA & PANEL FILTER DI DESKTOP
         ===================================================================== */}
      <div className="hidden lg:block space-y-4">
        <div>
          <h1 className="judul-halaman hidden md:block">Absensi</h1>
          <p className="deskripsi-halaman">
            Isi status kehadiran santri dan diri sendiri, lalu simpan.
          </p>
        </div>

        <div className="panel-filter">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
            <label className="kontrol-label">
              <span>Halaqah</span>
              <select
                value={activeHalaqah.id}
                onChange={(e) => { const v = Number(e.target.value); gantiKonteks(() => setHalaqahId(v)); }}
                className="kontrol-dalam font-medium"
              >
                {mine.map((h) => {
                  const idh = identitasHalaqah(h);
                  return (
                    <option key={h.id} value={h.id}>
                      {idh.labelLengkap}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="kontrol-label">
              <span>Tanggal</span>
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => { const v = e.target.value || today; gantiKonteks(() => setDate(v)); }}
                className="kontrol-dalam font-medium"
              />
            </label>

            <label className="kontrol-label">
              <span>Waktu</span>
              <select
                value={slot}
                onChange={(e) => { const v = e.target.value; gantiKonteks(() => setSlot(v)); }}
                className="kontrol-dalam font-medium"
              >
                {slotOptions.map((w) => (
                  <option key={w} value={w}>
                    {sessionSlots.find((s) => s.code === w)?.name || w}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={tandaiSemuaHadir}
              className="btn btn-soft w-full justify-center"
            >
              Tandai semua hadir
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          3. DAFTAR ABSENSI DI HP (DROPDOWN PER BARIS)
         ===================================================================== */}
      <div className="md:hidden card divide-y divide-slate-100 overflow-hidden">
        {musammiUtama?.id && (
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {musammiUtama.nama}
                </div>
                <span className="badge badge-biru mt-1">Musammi'</span>
              </div>
              {renderSelectStatus('m', musammiUtama.nama)}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  className="rounded border-slate-300"
                  checked={badal.on}
                  onChange={(e) =>
                    setBadal({ on: e.target.checked, id: e.target.checked ? badal.id : null })
                  }
                />
                <span>Digantikan (badal)</span>
              </label>
              {badal.on && (
                <select
                  value={badal.id ?? ''}
                  onChange={(e) =>
                    setBadal({ on: true, id: e.target.value ? Number(e.target.value) : null })
                  }
                  className="kontrol h-8 w-auto text-xs"
                >
                  <option value="">Pilih musammi' pengganti…</option>
                  {musammi
                    .filter((m) => Number(m.id) !== Number(musammiUtama.id))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nama}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>
        )}

        {roster.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-slate-500">
            Belum ada santri aktif di halaqah ini.
          </div>
        ) : (
          roster.map((s) => {
            const k = `s:${s.id}`;
            const labelKelas = formatKelasHp(s.kelas);
            return (
              <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-snug text-slate-900 break-words">{s.nama}</div>
                  {labelKelas && (
                    <div className="text-xs text-slate-500 truncate mt-0.5">{labelKelas}</div>
                  )}
                </div>
                {renderSelectStatus(k, s.nama)}
              </div>
            );
          })
        )}
      </div>

      {/* =====================================================================
          4. TABEL ABSENSI DI DESKTOP
         ===================================================================== */}
      <div className="hidden md:block wadah-tabel">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <span className="text-sm text-slate-600">
            <span className="font-semibold text-slate-900 tabular-nums">{terisi}</span> dari{' '}
            <span className="tabular-nums">{roster.length}</span> santri sudah diisi
          </span>
          <span className="text-xs text-slate-500">Status mengikuti pengaturan lembaga</span>
        </div>

        <div>
          <TabelUrut className="tabel">
            <thead>
              <tr>
                <th className="pl-5 w-14">No</th>
                <th>Nama</th>
                <th className="w-36">Kelas</th>
                <th className="w-48 pr-5">Status</th>
              </tr>
            </thead>
            <tbody>
              {musammiUtama?.id && (
                <tr>
                  <td className="pl-5 text-slate-400">—</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{musammiUtama.nama}</span>
                      <span className="badge badge-biru">Musammi'</span>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 ml-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="rounded border-slate-300"
                          checked={badal.on}
                          onChange={(e) =>
                            setBadal({
                              on: e.target.checked,
                              id: e.target.checked ? badal.id : null,
                            })
                          }
                        />
                        <span>Badal</span>
                      </label>
                      {badal.on && (
                        <select
                          value={badal.id ?? ''}
                          onChange={(e) =>
                            setBadal({
                              on: true,
                              id: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="kontrol h-8 w-48 text-xs"
                        >
                          <option value="">Pilih pengganti…</option>
                          {musammi
                            .filter((m) => Number(m.id) !== Number(musammiUtama.id))
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nama}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </td>
                  <td className="text-slate-400">—</td>
                  <td className="pr-5">{renderSelectStatus('m', musammiUtama.nama)}</td>
                </tr>
              )}

              {roster.map((s, idx) => (
                <tr key={s.id}>
                  <td className="pl-5 text-slate-500 tabular-nums">{idx + 1}</td>
                  <td className="font-medium text-slate-900">{s.nama}</td>
                  <td className="text-slate-600">
                    {s.kelas && s.kelas !== '-' ? s.kelas : '—'}
                  </td>
                  <td className="pr-5">{renderSelectStatus(`s:${s.id}`, s.nama)}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </div>

      {/* =====================================================================
          5. BILAH SIMPAN ABSENSI (HP & DESKTOP)
         ===================================================================== */}
      <div className="card px-4 py-3 flex items-center justify-between gap-3 sticky z-20"
        style={{ bottom: 'calc(var(--tinggi-nav-bawah, 0px) + 0.75rem)' }}>
        <span className="text-xs sm:text-sm text-slate-600 min-w-0">
          {[
            jumlahBerubah > 0 ? `${jumlahBerubah} perubahan` : '',
            belumDiisi > 0 ? `${belumDiisi} santri belum diisi` : jumlahBerubah === 0 ? 'Semua santri sudah diisi' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <button
          type="button"
          disabled={saving || jumlahBerubah === 0}
          onClick={simpan}
          className="btn btn-primary"
        >
          {saving ? 'Menyimpan…' : 'Simpan absensi'}
        </button>
      </div>
    </div>
  );
};

export default MusammiAbsensi;

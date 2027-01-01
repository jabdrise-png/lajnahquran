/**
 * Referensi lembaga (Data Master › Referensi). Fase 2 memindahkan referensi dari app_settings ke tabel:
 *   - Jenis setoran (recitation_kinds) + "menambah hafalan" / "dihitung murojaah" / "tanpa ayat"
 *   - Waktu halaqah (session_slots) + jenis setoran bawaan & jam mulai
 *   - Status kehadiran (attendance_statuses) + "dihitung hadir" / "boleh setor"
 *   - Kelancaran (fluency_rules) — predikat otomatis dari khoto kabir/shoghir (Fase 3)
 *   - Jenis halaqah (halaqah_types) — per tahun ajaran; bisa disalin dari tahun sebelumnya (rpc_salin_jenis_halaqah)
 * Paket 33 (UI/UX): tiap referensi = daftar baris ringkas (nama + label) dengan tombol Edit yang membuka
 * formulir di bawah baris itu (satu baris terbuka dalam satu waktu). Tidak ada lagi deretan kotak centang
 * tanpa label, dan perubahan baru tersimpan setelah tombol Simpan.
 * Hanya Admin yang bisa mengubah (dijaga RLS). Data yang sudah dipakai tidak bisa dihapus, hanya
 * dinonaktifkan (dijaga trigger database).
 */
import React, { useState } from 'react';
import { Plus, Copy } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { NotificationStore } from '../lib/NotificationStore';
import { slug } from '../lib/v2Adapter';
import { hitungPredikat } from '../lib/kelancaran';
import { konfirmasiHapus } from './ui/Konfirmasi';
import { Switch } from './ui/SaaSPrimitives';

/** Baris referensi dari tabel (bentuk kolom berbeda-beda per tabel). */
type Baris = Record<string, any>;

type TableName = 'recitation_kinds' | 'session_slots' | 'attendance_statuses' | 'halaqah_types' | 'fluency_rules';

/** Logika bersama: simpan, hapus, tambah (dengan notifikasi & muat ulang data). */
function useReferensi() {
  const data = useSupabaseData();
  const { getOrgId, fetchData, userProfile, recitationKinds, sessionSlots } = data;
  const isAdmin = ['admin', 'superadmin', 'super_admin'].includes(String(userProfile?.role || '').toLowerCase());
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      const res = (await fn()) as { error?: unknown } | null;
      if (res?.error) throw res.error;
      await fetchData();
      NotificationStore.addNotification(ok, 'success');
      return true;
    } catch (e) {
      NotificationStore.addNotification(`Gagal: ${(e as Error)?.message || e}`, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const update = (table: TableName, id: string | undefined, patch: Baris) =>
    Object.keys(patch).length === 0
      ? Promise.resolve(true)
      : run(() => (supabase as any).from(table).update(patch).eq('id', id), 'Perubahan referensi disimpan.');

  const remove = async (table: TableName, id: string | undefined, name: string) => {
    // Paket 29: jenis setoran yang masih jadi "jenis bawaan" suatu waktu halaqah → pesan jelas, tanpa galat teknis
    if (table === 'recitation_kinds') {
      const kode = recitationKinds.find((k) => k.id === id)?.code;
      const pakai = sessionSlots.filter((sl) => kode && sl.default_kind_code === kode).map((sl) => sl.name);
      if (pakai.length) {
        NotificationStore.addNotification(`"${name}" masih dipakai sebagai jenis setoran bawaan waktu ${pakai.join(', ')}. Ganti dulu jenis bawaannya di Waktu halaqah.`, 'error');
        return false;
      }
    }
    if (!(await konfirmasiHapus(`"${name}"`, 'Referensi yang masih dipakai tidak bisa dihapus; nonaktifkan saja bila tidak dipakai lagi.'))) return false;
    return run(() => (supabase as any).from(table).delete().eq('id', id), `"${name}" dihapus.`);
  };

  const insert = async (table: TableName, row: Baris, ok: string) => {
    const orgId = await getOrgId();
    return run(() => (supabase as any).from(table).insert({ ...row, organization_id: orgId }), ok);
  };

  const nextSort = (list: { sort_order?: number }[]) => Math.max(0, ...list.map((x) => Number(x.sort_order) || 0)) + 1;

  return { ...data, isAdmin, busy, run, update, remove, insert, nextSort };
}

/** Hanya kolom yang berubah. */
const beda = (awal: Baris, kini: Baris) =>
  Object.fromEntries(Object.entries(kini).filter(([k, v]) => (awal[k] ?? null) !== (v ?? null)));

// ───────────────────────── Komponen tampilan ─────────────────────────

/** Paket 29: penanda data bawaan sistem (tidak bisa dihapus) */
const Bawaan: React.FC = () => (
  <span className="ml-2 text-xs font-normal text-slate-400" title="Bawaan sistem: tidak bisa dihapus, bisa dinonaktifkan atau diganti namanya.">bawaan</span>
);

const NADA = { biru: 'badge-biru', hijau: 'badge-hijau', kuning: 'badge-kuning', netral: 'badge-netral' } as const;
const Label: React.FC<{ t: string; nada?: 'biru' | 'hijau' | 'kuning' | 'netral' }> = ({ t, nada = 'netral' }) => (
  nada === 'kuning' ? <span className={`badge ${NADA[nada]}`}>{t}</span> : <span className="text-xs text-slate-500 [&+span:not(.badge)]:before:mr-1.5 [&+span:not(.badge)]:before:content-['·']">{t}</span>
);
const LabelAktif: React.FC<{ aktif: boolean }> = ({ aktif }) => (aktif ? null : <Label t="Nonaktif" nada="kuning" />);

const Isian: React.FC<{ label: string; bantuan?: string; children: React.ReactNode }> = ({ label, bantuan, children }) => (
  <label className="block">
    <span className="field-label">{label}</span>
    {children}
    {bantuan && <span className="field-bantuan">{bantuan}</span>}
  </label>
);

const DaftarSakelar: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">{children}</div>
);
const Sakelar: React.FC<{ label: string; bantuan?: string; nilai: boolean; onUbah: (v: boolean) => void; mati?: boolean }> = ({ label, bantuan, nilai, onUbah, mati }) => (
  <Switch className="px-4 py-3" checked={nilai} onChange={onUbah} label={label} description={bantuan} disabled={mati} />
);

/**
 * Daftar baris ringkas + tombol Edit. Edit membuka formulir tepat di bawah barisnya;
 * "Tambah" membuka formulir yang sama di bawah daftar.
 */
function DaftarEdit<T, D extends Baris>(p: {
  items: T[];
  kunci: (t: T) => string;
  nama: (t: T) => React.ReactNode;
  label: (t: T) => React.ReactNode;
  bawaan?: (t: T) => boolean;
  bisaUbah?: (t: T) => boolean;
  bisaHapus?: (t: T) => boolean;
  awal: (t: T | null) => D;
  form: (d: D, ubah: (patch: Partial<D>) => void, t: T | null) => React.ReactNode;
  sahkan?: (d: D) => boolean;
  simpan: (d: D, t: T | null) => Promise<boolean | undefined>;
  hapus?: (t: T) => Promise<boolean | undefined>;
  tambahLabel?: string;
  isAdmin: boolean;
  busy: boolean;
  kosong?: React.ReactNode;
  catatan?: React.ReactNode;
}) {
  const [buka, setBuka] = useState<string | null>(null);
  const [draf, setDraf] = useState<D | null>(null);
  const bukaForm = (t: T | null) => { setBuka(t ? p.kunci(t) : '__baru'); setDraf(p.awal(t)); };
  const tutup = () => { setBuka(null); setDraf(null); };
  const ubah = (patch: Partial<D>) => setDraf((d) => (d ? { ...d, ...patch } : d));
  const sah = (d: D | null) => Boolean(d) && (p.sahkan ? p.sahkan(d as D) : true);

  const form = (t: T | null) => (draf ? (
    <div className="space-y-4 border-t border-slate-200 bg-slate-50 px-4 pb-4 pt-4">
      {p.form(draf, ubah, t)}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {t && p.bawaan?.(t) && <span className="text-xs text-slate-500">Bawaan sistem: tidak bisa dihapus.</span>}
          {t && p.hapus && !p.bawaan?.(t) && (p.bisaHapus ? p.bisaHapus(t) : true) && (
            <button type="button" className="btn btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700" disabled={p.busy}
              onClick={async () => { if (await p.hapus!(t)) tutup(); }}>Hapus</button>
          )}
        </span>
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={tutup} disabled={p.busy}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={p.busy || !sah(draf)}
            onClick={async () => { if (draf && (await p.simpan(draf, t)) !== false) tutup(); }}>{p.busy ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </div>
    </div>
  ) : null);

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        {p.items.length === 0 && p.kosong}
        <ul className="divide-y divide-slate-100">
          {p.items.map((t) => {
            const k = p.kunci(t); const terbuka = buka === k;
            const bisa = p.isAdmin && (p.bisaUbah ? p.bisaUbah(t) : true);
            return (
              <li key={k} className={terbuka ? 'bg-slate-50' : ''}>
                <div className="flex min-h-[60px] items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">{p.nama(t)}{p.bawaan?.(t) && <Bawaan />}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">{p.label(t)}</div>
                  </div>
                  {bisa && !terbuka && <button type="button" className="btn btn-secondary btn-sm" disabled={p.busy} onClick={() => bukaForm(t)}>Ubah</button>}
                </div>
                {terbuka && form(t)}
              </li>
            );
          })}
        </ul>
        {p.isAdmin && p.tambahLabel && (buka === '__baru' ? form(null) : (
          <div className="border-t border-slate-200 px-4 py-3">
            <button type="button" className="btn btn-secondary btn-sm" disabled={p.busy} onClick={() => bukaForm(null)}><Plus size={16} />{p.tambahLabel}</button>
          </div>
        ))}
      </div>
      {p.catatan}
    </div>
  );
}

const Petunjuk: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-xs text-slate-500">{children}</p>;

// ───────────────────────── Jenis setoran ─────────────────────────
export const ReferensiJenisSetoran: React.FC = () => {
  const r = useReferensi();
  return (
    <>
      <Petunjuk>Hanya jenis bertanda “Menambah hafalan” yang menambah total hafalan santri. “Tanpa ayat” untuk setoran bukan Al-Qur'an (mis. Iqro'): musammi' cukup mengisi catatan. Jenis tambahan bisa dihapus selama belum dipakai.</Petunjuk>
      <DaftarEdit<Baris, Baris>
        items={r.recitationKinds}
        kunci={(k) => k.id || k.code}
        nama={(k) => k.name}
        bawaan={(k) => Boolean(k.is_system)}
        label={(k) => <>
          {k.adds_memorization && <Label t="Menambah hafalan" nada="biru" />}
          {k.counts_as_murojaah && <Label t="Dihitung murojaah" nada="biru" />}
          {k.tanpa_rentang && <Label t="Tanpa ayat" />}
          <LabelAktif aktif={k.is_active} />
        </>}
        awal={(k) => ({ name: k?.name || '', adds_memorization: k ? Boolean(k.adds_memorization) : false, counts_as_murojaah: k ? Boolean(k.counts_as_murojaah) : true, tanpa_rentang: Boolean(k?.tanpa_rentang), is_active: k ? Boolean(k.is_active) : true })}
        sahkan={(d) => Boolean(slug(d.name))}
        form={(d, ubah, k) => <>
          <Isian label="Nama jenis"><input className="field" value={d.name} placeholder="Mis. Tasmi'" onChange={(e) => ubah({ name: e.target.value })} /></Isian>
          <DaftarSakelar>
            <Sakelar label="Menambah hafalan" bantuan="Halaman yang disetor menambah total hafalan santri." nilai={d.adds_memorization}
              onUbah={(v) => ubah({ adds_memorization: v, ...(v ? { tanpa_rentang: false } : {}) })} />
            <Sakelar label="Dihitung murojaah" bantuan="Masuk hitungan target murojaah." nilai={d.counts_as_murojaah}
              onUbah={(v) => ubah({ counts_as_murojaah: v, ...(v ? { tanpa_rentang: false } : {}) })} />
            <Sakelar label="Tanpa ayat" bantuan="Untuk santri yang belum sampai Al-Qur'an: cukup catatan." nilai={d.tanpa_rentang} mati={Boolean(k?.is_system)}
              onUbah={(v) => ubah(v ? { tanpa_rentang: true, adds_memorization: false, counts_as_murojaah: false } : { tanpa_rentang: false })} />
            {k && <Sakelar label="Aktif" nilai={d.is_active} onUbah={(v) => ubah({ is_active: v })} />}
          </DaftarSakelar>
        </>}
        simpan={(d, k) => k
          ? r.update('recitation_kinds', k.id, beda({ name: k.name, adds_memorization: k.adds_memorization, counts_as_murojaah: k.counts_as_murojaah, tanpa_rentang: Boolean(k.tanpa_rentang), is_active: k.is_active }, { ...d, name: d.name.trim() }))
          : r.insert('recitation_kinds', {
            code: slug(d.name), name: d.name.trim(),
            adds_memorization: d.adds_memorization, counts_as_murojaah: d.counts_as_murojaah, tanpa_rentang: d.tanpa_rentang, sort_order: r.nextSort(r.recitationKinds),
          }, `Jenis setoran "${d.name.trim()}" ditambahkan.`)}
        hapus={(k) => r.remove('recitation_kinds', k.id, k.name)}
        tambahLabel="Tambah jenis"
        isAdmin={r.isAdmin} busy={r.busy}
      />
    </>
  );
};

// ───────────────────────── Waktu halaqah ─────────────────────────
export const ReferensiWaktuHalaqah: React.FC = () => {
  const r = useReferensi();
  const jenisAktif = r.recitationKinds.filter((k) => k.is_active);
  const namaJenis = (kode?: string | null) => r.recitationKinds.find((k) => k.code === kode)?.name;
  return (
    <>
      <Petunjuk>Jenis setoran bawaan dipilih otomatis saat mencatat setoran pada waktu tersebut.</Petunjuk>
      <DaftarEdit<Baris, Baris>
        items={r.sessionSlots}
        kunci={(sl) => sl.id || sl.code}
        nama={(sl) => sl.name}
        label={(sl) => <>
          {namaJenis(sl.default_kind_code) ? <Label t={namaJenis(sl.default_kind_code)!} nada="biru" /> : <Label t="Tanpa jenis bawaan" />}
          {sl.start_time && <Label t={`Mulai ${String(sl.start_time).slice(0, 5).replace(':', '.')}`} />}
          <LabelAktif aktif={sl.is_active} />
        </>}
        awal={(sl) => ({ name: sl?.name || '', default_kind_code: sl ? (sl.default_kind_code || '') : 'murojaah', start_time: sl?.start_time?.slice(0, 5) || '', is_active: sl ? Boolean(sl.is_active) : true })}
        sahkan={(d) => Boolean(d.name.trim())}
        form={(d, ubah, sl) => <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Isian label="Nama waktu" bantuan={sl ? `Kode: ${sl.code} (tidak bisa diganti)` : undefined}>
              <input className="field" value={d.name} placeholder="Mis. Dhuha" onChange={(e) => ubah({ name: e.target.value })} />
            </Isian>
            <Isian label="Jam mulai (opsional)"><input type="time" className="field" value={d.start_time} onChange={(e) => ubah({ start_time: e.target.value })} /></Isian>
            <div className="sm:col-span-2">
              <Isian label="Jenis setoran bawaan" bantuan="Terpilih otomatis saat mencatat setoran di waktu ini.">
                <select className="field" value={d.default_kind_code} onChange={(e) => ubah({ default_kind_code: e.target.value })}>
                  <option value="">— Tidak ada —</option>
                  {jenisAktif.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
                </select>
              </Isian>
            </div>
          </div>
          {sl && <DaftarSakelar><Sakelar label="Aktif" bantuan="Waktu nonaktif tidak muncul saat membuat sesi." nilai={d.is_active} onUbah={(v) => ubah({ is_active: v })} /></DaftarSakelar>}
        </>}
        simpan={(d, sl) => {
          const kini = { name: d.name.trim(), default_kind_code: d.default_kind_code || null, start_time: d.start_time || null, is_active: d.is_active };
          return sl
            ? r.update('session_slots', sl.id, beda({ name: sl.name, default_kind_code: sl.default_kind_code || null, start_time: sl.start_time?.slice(0, 5) || null, is_active: sl.is_active }, kini))
            : r.insert('session_slots', { code: kini.name, name: kini.name, default_kind_code: kini.default_kind_code, start_time: kini.start_time, sort_order: r.nextSort(r.sessionSlots) }, `Waktu "${kini.name}" ditambahkan.`);
        }}
        hapus={(sl) => r.remove('session_slots', sl.id, sl.name)}
        tambahLabel="Tambah waktu"
        isAdmin={r.isAdmin} busy={r.busy}
      />
    </>
  );
};

// ───────────────────────── Status kehadiran ─────────────────────────
export const ReferensiStatusKehadiran: React.FC = () => {
  const r = useReferensi();
  return (
    <>
      <Petunjuk>“Dihitung hadir” dipakai persentase kehadiran. “Boleh setor” menentukan santri yang bisa dicatat setorannya pada sesi. Status tambahan bisa dihapus selama belum dipakai.</Petunjuk>
      <DaftarEdit<Baris, Baris>
        items={r.attendanceStatuses}
        kunci={(st) => st.id || st.code}
        nama={(st) => st.name}
        bawaan={(st) => Boolean(st.is_system)}
        label={(st) => <>
          {st.counts_as_present && <Label t="Dihitung hadir" nada="biru" />}
          {st.allows_recitation && <Label t="Boleh setor" nada="biru" />}
          <LabelAktif aktif={st.is_active} />
        </>}
        awal={(st) => ({ name: st?.name || '', counts_as_present: Boolean(st?.counts_as_present), allows_recitation: Boolean(st?.allows_recitation), is_active: st ? Boolean(st.is_active) : true })}
        sahkan={(d) => Boolean(slug(d.name))}
        form={(d, ubah, st) => <>
          <Isian label="Nama status"><input className="field" value={d.name} placeholder="Mis. Pulang" onChange={(e) => ubah({ name: e.target.value })} /></Isian>
          <DaftarSakelar>
            <Sakelar label="Dihitung hadir" bantuan="Masuk ke persentase kehadiran." nilai={d.counts_as_present} onUbah={(v) => ubah({ counts_as_present: v })} />
            <Sakelar label="Boleh setor" bantuan="Santri dengan status ini bisa dicatat setorannya pada sesi itu." nilai={d.allows_recitation} onUbah={(v) => ubah({ allows_recitation: v })} />
            {st && <Sakelar label="Aktif" nilai={d.is_active} onUbah={(v) => ubah({ is_active: v })} />}
          </DaftarSakelar>
        </>}
        simpan={(d, st) => st
          ? r.update('attendance_statuses', st.id, beda({ name: st.name, counts_as_present: st.counts_as_present, allows_recitation: st.allows_recitation, is_active: st.is_active }, { ...d, name: d.name.trim() }))
          : r.insert('attendance_statuses', {
            code: slug(d.name), name: d.name.trim(),
            counts_as_present: d.counts_as_present, allows_recitation: d.allows_recitation, sort_order: r.nextSort(r.attendanceStatuses),
          }, `Status "${d.name.trim()}" ditambahkan.`)}
        hapus={(st) => r.remove('attendance_statuses', st.id, st.name)}
        tambahLabel="Tambah status"
        isAdmin={r.isAdmin} busy={r.busy}
      />
    </>
  );
};

// ───────────────────────── Kelancaran ─────────────────────────
export const ReferensiKelancaran: React.FC = () => {
  const r = useReferensi();
  const [uji, setUji] = useState({ kabir: 0, shoghir: 0, halaman: 1 });
  // Baris fluency_rules yang belum tersimpan di database (fallback bawaan) tidak punya id.
  const aturanTersimpan = r.fluencyRules.some((x) => x.id);
  const numOrNull = (v: string) => (String(v).trim() === '' ? null : Math.max(0, Math.floor(Number(v)) || 0));
  const urut = [...r.fluencyRules].sort((a, b) => a.sort_order - b.sort_order);
  const h = hitungPredikat(r.fluencyRules, uji.kabir, uji.shoghir, uji.halaman);
  return (
    <>
      <Petunjuk>Predikat dipilih otomatis: baris pertama (urut nomor) yang batas khoto kabir & shoghirnya terpenuhi. Batas berlaku per halaman: makin banyak halaman yang disetor, makin besar toleransinya. Selebihnya masuk baris “Ulang” (Rasib): setoran diulang dan tidak menambah hafalan. Predikat setoran lama tidak berubah saat tabel diubah.</Petunjuk>
      {!aturanTersimpan && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Tabel kelancaran lembaga belum tersimpan di database (migrasi 2026_11_28_01 belum dijalankan). Yang tampil adalah nilai bawaan.
        </p>
      )}
      <DaftarEdit<Baris, Baris>
        items={urut}
        kunci={(x) => x.id || x.predicate}
        nama={(x) => x.predicate}
        bawaan={(x) => Boolean(x.is_repeat)}
        bisaUbah={(x) => Boolean(x.id)}
        label={(x) => x.is_repeat
          ? <><Label t="Selebihnya, setoran diulang" /><LabelAktif aktif={x.is_active} /></>
          : <><Label t={`Urutan ${x.sort_order}`} /><Label t={`Kabir ≤ ${x.max_major ?? 0}`} /><Label t={`Shoghir ≤ ${x.max_minor ?? 0}`} /><LabelAktif aktif={x.is_active} /></>}
        awal={(x) => ({ predicate: x?.predicate || '', sort_order: String(x?.sort_order ?? ''), max_major: String(x?.max_major ?? 0), max_minor: String(x?.max_minor ?? 0), is_active: x ? Boolean(x.is_active) : true })}
        sahkan={(d) => Boolean(d.predicate.trim())}
        form={(d, ubah, x) => <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Isian label="Predikat"><input className="field" value={d.predicate} placeholder="Mis. Jayyid" onChange={(e) => ubah({ predicate: e.target.value })} /></Isian>
            {x && <Isian label="Urutan" bantuan="Diperiksa dari nomor terkecil."><input type="number" min={1} className="field" value={d.sort_order} onChange={(e) => ubah({ sort_order: e.target.value })} /></Isian>}
            {!x?.is_repeat && <>
              <Isian label="Maks. khoto kabir per halaman"><input type="number" min={0} className="field" value={d.max_major} onChange={(e) => ubah({ max_major: e.target.value })} /></Isian>
              <Isian label="Maks. khoto shoghir per halaman"><input type="number" min={0} className="field" value={d.max_minor} onChange={(e) => ubah({ max_minor: e.target.value })} /></Isian>
            </>}
          </div>
          {x && <DaftarSakelar><Sakelar label="Aktif" nilai={d.is_active} onUbah={(v) => ubah({ is_active: v })} /></DaftarSakelar>}
        </>}
        simpan={(d, x) => {
          if (x) {
            const kini: Baris = { predicate: d.predicate.trim(), is_active: d.is_active };
            if (Number(d.sort_order) > 0) kini.sort_order = Math.floor(Number(d.sort_order));
            if (!x.is_repeat) { kini.max_major = numOrNull(d.max_major); kini.max_minor = numOrNull(d.max_minor); }
            return r.update('fluency_rules', x.id, beda({ predicate: x.predicate, is_active: x.is_active, sort_order: x.sort_order, max_major: x.max_major, max_minor: x.max_minor }, kini));
          }
          const nonUlang = r.fluencyRules.filter((y) => !y.is_repeat);
          return r.insert('fluency_rules', {
            predicate: d.predicate.trim(),
            max_major: numOrNull(d.max_major) ?? 0,
            max_minor: numOrNull(d.max_minor) ?? 0,
            sort_order: r.nextSort(nonUlang),
            is_repeat: false,
          }, `Predikat "${d.predicate.trim()}" ditambahkan.`);
        }}
        hapus={(x) => r.remove('fluency_rules', x.id, x.predicate)}
        tambahLabel={aturanTersimpan ? 'Tambah predikat' : undefined}
        isAdmin={r.isAdmin} busy={r.busy}
        catatan={(
          <div className="card card-body space-y-3">
            <p className="text-sm font-medium text-slate-900">Coba hitung</p>
            <div className="grid grid-cols-3 gap-3">
              <Isian label="Kabir"><input type="number" min={0} className="field" value={uji.kabir} onChange={(e) => setUji({ ...uji, kabir: Number(e.target.value) || 0 })} /></Isian>
              <Isian label="Shoghir"><input type="number" min={0} className="field" value={uji.shoghir} onChange={(e) => setUji({ ...uji, shoghir: Number(e.target.value) || 0 })} /></Isian>
              <Isian label="Halaman"><input type="number" min={1} step="any" className="field" value={uji.halaman} onChange={(e) => setUji({ ...uji, halaman: Number(e.target.value) || 1 })} /></Isian>
            </div>
            <p className="text-sm text-slate-600">Predikat: <span className={`badge ${h.isRepeat ? 'badge-merah' : 'badge-hijau'}`}>{h.predicate}{h.isRepeat ? ' · diulang' : ''}</span></p>
          </div>
        )}
      />
    </>
  );
};

// ───────────────────────── Jenis halaqah ─────────────────────────
export const ReferensiJenisHalaqah: React.FC = () => {
  const r = useReferensi();
  const { halaqahTypes, halaqah, selectedAcademicYear } = r;
  const pakaiJenis = (id?: string) => (id ? halaqah.filter((x) => x.jenis_id === id).length : 0);
  return (
    <>
      <Petunjuk>
        Berlaku untuk tahun ajaran {selectedAcademicYear?.name || 'terpilih'} saja. Ganti nama berlaku ke semua halaqahnya; jenis yang masih dipakai tidak bisa dihapus.
        Utama: bila santri ada di dua halaqah (mis. utama & ujian), halaqah jenis utama yang dipakai untuk rekap periode, raport, dan laporan wali.
        Ujian bulanan / Ujian semester: musammi' halaqah jenis ini menjadi penguji untuk seluruh anggotanya.
      </Petunjuk>
      <DaftarEdit<Baris, Baris>
        items={halaqahTypes}
        kunci={(t) => t.id || t.name}
        nama={(t) => t.name}
        label={(t) => <>
          <Label t={`${pakaiJenis(t.id)} halaqah`} />
          {t.is_utama !== false && <Label t="Utama" nada="biru" />}
          {t.ujian_bulanan === true && <Label t="Ujian bulanan" nada="biru" />}
          {t.ujian_semester === true && <Label t="Ujian semester" nada="biru" />}
          <LabelAktif aktif={t.is_active} />
        </>}
        awal={(t) => ({ name: t?.name || '', is_utama: t ? t.is_utama !== false : true, ujian_bulanan: t?.ujian_bulanan === true, ujian_semester: t?.ujian_semester === true, is_active: t ? Boolean(t.is_active) : true })}
        sahkan={(d) => Boolean(d.name.trim())}
        form={(d, ubah, t) => <>
          <Isian label="Nama jenis halaqah" bantuan={t ? 'Ganti nama ikut ke semua halaqah tahun ajaran ini.' : undefined}>
            <input className="field" value={d.name} placeholder="Mis. Halaqah Pagi" onChange={(e) => ubah({ name: e.target.value })} />
          </Isian>
          <DaftarSakelar>
            <Sakelar label="Halaqah utama" bantuan="Dipakai untuk rekap periode, raport, dan laporan wali." nilai={d.is_utama} onUbah={(v) => ubah({ is_utama: v })} />
            <Sakelar label="Ujian bulanan" bantuan="Musammi' halaqah jenis ini menguji ujian bulanan anggotanya." nilai={d.ujian_bulanan} onUbah={(v) => ubah({ ujian_bulanan: v })} />
            <Sakelar label="Ujian semester" bantuan="Musammi' halaqah jenis ini menguji ujian semester anggotanya." nilai={d.ujian_semester} onUbah={(v) => ubah({ ujian_semester: v })} />
            {t && <Sakelar label="Aktif" nilai={d.is_active} onUbah={(v) => ubah({ is_active: v })} />}
          </DaftarSakelar>
        </>}
        simpan={(d, t) => t
          ? r.update('halaqah_types', t.id, beda({ name: t.name, is_utama: t.is_utama !== false, ujian_bulanan: t.ujian_bulanan === true, ujian_semester: t.ujian_semester === true, is_active: t.is_active }, { ...d, name: d.name.trim() }))
          : r.insert('halaqah_types', { name: d.name.trim(), sort_order: r.nextSort(halaqahTypes), academic_year_id: selectedAcademicYear?.id ?? null,
            is_utama: d.is_utama, ujian_bulanan: d.ujian_bulanan, ujian_semester: d.ujian_semester }, `Jenis halaqah "${d.name.trim()}" ditambahkan.`)}
        hapus={(t) => r.remove('halaqah_types', t.id, t.name)}
        tambahLabel="Tambah jenis halaqah"
        isAdmin={r.isAdmin} busy={r.busy}
        kosong={(
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-slate-500">Belum ada jenis halaqah untuk tahun ajaran ini.</p>
            {r.isAdmin && selectedAcademicYear?.id && (
              <button type="button" disabled={r.busy} className="btn btn-secondary btn-sm"
                onClick={() => r.run(async () => {
                  const { data, error } = await (supabase as any).rpc('rpc_salin_jenis_halaqah', { p_tahun: selectedAcademicYear.id });
                  if (error) throw error;
                  if (!data) throw new Error('Tidak ada daftar jenis di tahun ajaran sebelumnya.');
                  return null;
                }, 'Daftar jenis halaqah disalin dari tahun ajaran sebelumnya.')}>
                <Copy size={14} /> Salin dari tahun ajaran sebelumnya
              </button>
            )}
          </div>
        )}
      />
    </>
  );
};

/** Semua referensi berurutan (dipakai bila perlu satu halaman penuh). */
const ReferensiLembagaPanel: React.FC = () => (
  <div className="space-y-6">
    <ReferensiJenisSetoran />
    <ReferensiWaktuHalaqah />
    <ReferensiStatusKehadiran />
    <ReferensiKelancaran />
    <ReferensiJenisHalaqah />
  </div>
);

export default ReferensiLembagaPanel;

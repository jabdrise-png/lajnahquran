/**
 * Fase 2 · Pengaturan referensi lembaga (menggantikan daftar JSON di app_settings):
 *   - Jenis setoran (recitation_kinds) + penanda "menambah hafalan" / "dihitung murojaah"
 *   - Waktu halaqah (session_slots) + jenis setoran bawaan per waktu
 *   - Status kehadiran (attendance_statuses) + penanda "dihitung hadir" / "boleh setor"
 *   - Jenis halaqah (halaqah_types) — Tahap 1: per tahun ajaran; halaqah menunjuk ID jenis; ganti nama ikut
 *     ke semua halaqah; daftar bisa disalin dari tahun ajaran sebelumnya (rpc_salin_jenis_halaqah)
 *   - Fase 3: Tabel Kelancaran (fluency_rules) — predikat otomatis dari khoto kabir/shoghir
 * Hanya Admin yang bisa mengubah (dijaga RLS). Data yang sudah dipakai tidak bisa
 * dihapus, hanya dinonaktifkan (dijaga trigger database).
 */
import React, { useState } from 'react';
import { Plus, Trash2, Loader2, Copy } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { NotificationStore } from '../lib/NotificationStore';
import { slug } from '../lib/v2Adapter';
import { hitungPredikat } from '../lib/kelancaran';
import { konfirmasiHapus } from './ui/Konfirmasi';

type TableName = 'recitation_kinds' | 'session_slots' | 'attendance_statuses' | 'halaqah_types' | 'fluency_rules';

const inputCls = 'field';

/** Kotak centang di sel tabel (label disembunyikan, dibacakan pembaca layar). */
const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }> = ({
  checked, onChange, label, disabled,
}) => (
  <span className="flex justify-center">
    <input type="checkbox" className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed" aria-label={label} title={label}
      checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
  </span>
);

/** UI v2 · satu referensi = satu kartu; setiap item satu baris tabel dengan kolom tetap. */
const Section: React.FC<{ title: string; hint: string; kolom: string; kepala: React.ReactNode[]; children: React.ReactNode }> = ({ title, hint, kolom, kepala, children }) => (
  <div className="card overflow-hidden">
    <div className="card-header">
      <div>
        <h3 className="judul-bagian">{title}</h3>
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      </div>
    </div>
    <div className="overflow-x-auto">
      <div className="min-w-[640px]">
        <div className="grid items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-600" style={{ gridTemplateColumns: kolom }}>
          {kepala.map((k, i) => <span key={i}>{k}</span>)}
        </div>
        {children}
      </div>
    </div>
  </div>
);

const Baris: React.FC<{ kolom: string; tambah?: boolean; children: React.ReactNode }> = ({ kolom, tambah, children }) => (
  <div className={`grid items-center gap-3 px-4 py-2.5 ${tambah ? 'border-t border-slate-200 bg-slate-50/60' : 'border-b border-slate-100 last:border-b-0'}`} style={{ gridTemplateColumns: kolom }}>
    {children}
  </div>
);

/** Paket 29: penanda data bawaan sistem (tidak bisa dihapus) di tempat tombol hapus */
const Bawaan: React.FC = () => (
  <span className="inline-flex h-10 items-center rounded-full px-2 text-xs font-medium text-slate-500"
    title="Bawaan sistem: tidak bisa dihapus, bisa dinonaktifkan atau diganti namanya.">
    <span className="rounded-full bg-slate-100 px-2 py-0.5">Bawaan</span>
  </span>
);

const Hapus: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
  <button type="button" className="btn-icon btn-icon-bahaya" aria-label={`Hapus ${label}`} title="Hapus" onClick={onClick}><Trash2 size={16} /></button>
);

const Tambah: React.FC<{ onClick: () => void; disabled?: boolean }> = ({ onClick, disabled }) => (
  <button type="button" className="btn btn-secondary btn-sm px-2" aria-label="Tambah" title="Tambah" disabled={disabled} onClick={onClick}><Plus size={16} /></button>
);

const Tengah: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-center">{children}</span>;

const K_JENIS = 'minmax(0,1fr) 150px 150px 120px 72px 44px';
const K_WAKTU = '96px minmax(0,1fr) minmax(0,1fr) 140px 72px 44px';
const K_STATUS = 'minmax(0,1fr) 150px 150px 72px 44px';
const K_LANCAR = '72px minmax(0,1fr) 130px 130px 72px 44px';
const K_TIPE = 'minmax(0,1fr) 160px 64px 96px 104px 64px 44px';

const ReferensiLembagaPanel: React.FC = () => {
  const { recitationKinds, sessionSlots, attendanceStatuses, halaqahTypes, fluencyRules, getOrgId, fetchData, userProfile, halaqah, selectedAcademicYear } = useSupabaseData();
  const isAdmin = ['admin', 'superadmin', 'super_admin'].includes(String(userProfile?.role || '').toLowerCase());
  const [busy, setBusy] = useState(false);
  const [newKind, setNewKind] = useState({ name: '', adds: false, murojaah: true, tanpa: false });
  const [newSlot, setNewSlot] = useState({ name: '', kind: 'murojaah' });
  const [newStatus, setNewStatus] = useState({ name: '', present: false, recite: false });
  const [newType, setNewType] = useState('');
  const [newUjian, setNewUjian] = useState({ bulanan: false, semester: false });
  const pakaiJenis = (id?: string) => (id ? halaqah.filter((h) => h.jenis_id === id).length : 0);
  const [newRule, setNewRule] = useState({ predicate: '', major: '0', minor: '0' });
  const [uji, setUji] = useState({ kabir: 0, shoghir: 0, halaman: 1 });
  // Baris fluency_rules yang belum tersimpan di database (fallback bawaan) tidak punya id.
  const aturanTersimpan = fluencyRules.some((r) => r.id);
  const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v)) || 0));

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.error) throw res.error;
      await fetchData();
      NotificationStore.addNotification(ok, 'success');
    } catch (e: any) {
      NotificationStore.addNotification(`Gagal: ${e?.message || e}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const update = (table: TableName, id: string | undefined, patch: Record<string, any>) =>
    run(() => (supabase as any).from(table).update(patch).eq('id', id), 'Perubahan referensi disimpan.');

  const remove = async (table: TableName, id: string | undefined, name: string) => {
    // Paket 29: jenis setoran yang masih jadi "jenis bawaan" suatu waktu halaqah → pesan jelas, tanpa galat teknis
    if (table === 'recitation_kinds') {
      const kode = recitationKinds.find((k) => k.id === id)?.code;
      const pakai = sessionSlots.filter((sl) => kode && sl.default_kind_code === kode).map((sl) => sl.name);
      if (pakai.length) {
        NotificationStore.addNotification(`"${name}" masih dipakai sebagai jenis setoran bawaan waktu ${pakai.join(', ')}. Ganti dulu jenis bawaannya di Waktu Halaqah.`, 'error');
        return;
      }
    }
    if (!(await konfirmasiHapus(`"${name}"`, 'Referensi yang masih dipakai tidak bisa dihapus; nonaktifkan saja bila tidak dipakai lagi.'))) return;
    return run(() => (supabase as any).from(table).delete().eq('id', id), `"${name}" dihapus.`);
  };

  const insert = async (table: TableName, row: Record<string, any>, ok: string) => {
    const orgId = await getOrgId();
    return run(() => (supabase as any).from(table).insert({ ...row, organization_id: orgId }), ok);
  };

  const nextSort = (list: { sort_order?: number }[]) => Math.max(0, ...list.map((x) => Number(x.sort_order) || 0)) + 1;

  return (
    <div className="space-y-4">
      {busy && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Menyimpan…
        </div>
      )}

      {/* Jenis setoran */}
      <Section
        title="Jenis Setoran"
        hint="Hanya jenis bertanda “Menambah hafalan” yang menambah total hafalan santri. Jenis bawaan tidak bisa dihapus; jenis tambahan bisa dihapus selama belum dipakai. Matikan “Aktif” bila tidak digunakan. “Tanpa ayat” untuk setoran bukan Al-Qur'an (mis. Iqro'): musammi' cukup mengisi catatan."
        kolom={K_JENIS}
        kepala={['Nama', <Tengah key="a">Menambah hafalan</Tengah>, <Tengah key="b">Dihitung murojaah</Tengah>, <Tengah key="t">Tanpa ayat</Tengah>, <Tengah key="c">Aktif</Tengah>, '']}
      >
        {recitationKinds.map((k) => (
          <Baris key={k.id || k.code} kolom={K_JENIS}>
            <input className={inputCls} defaultValue={k.name} disabled={!isAdmin || busy} aria-label="Nama jenis setoran"
              onBlur={(e) => e.target.value.trim() && e.target.value !== k.name && update('recitation_kinds', k.id, { name: e.target.value.trim() })} />
            <Toggle label="Menambah hafalan" checked={k.adds_memorization} disabled={!isAdmin || busy}
              onChange={(v) => update('recitation_kinds', k.id, { adds_memorization: v, ...(v ? { tanpa_rentang: false } : {}) })} />
            <Toggle label="Dihitung murojaah" checked={k.counts_as_murojaah} disabled={!isAdmin || busy}
              onChange={(v) => update('recitation_kinds', k.id, { counts_as_murojaah: v, ...(v ? { tanpa_rentang: false } : {}) })} />
            <Toggle label="Tanpa ayat" checked={Boolean(k.tanpa_rentang)} disabled={!isAdmin || busy || k.is_system}
              onChange={(v) => update('recitation_kinds', k.id, v ? { tanpa_rentang: true, adds_memorization: false, counts_as_murojaah: false } : { tanpa_rentang: false })} />
            <Toggle label="Aktif" checked={k.is_active} disabled={!isAdmin || busy}
              onChange={(v) => update('recitation_kinds', k.id, { is_active: v })} />
            <span>{k.is_system ? <Bawaan /> : isAdmin && <Hapus label={k.name} onClick={() => remove('recitation_kinds', k.id, k.name)} />}</span>
          </Baris>
        ))}
        {isAdmin && (
          <Baris kolom={K_JENIS} tambah>
            <input className={inputCls} placeholder="Jenis baru, mis. Tasmi'"
              value={newKind.name} onChange={(e) => setNewKind({ ...newKind, name: e.target.value })} />
            <Toggle label="Menambah hafalan" checked={newKind.adds} onChange={(v) => setNewKind({ ...newKind, adds: v, tanpa: v ? false : newKind.tanpa })} />
            <Toggle label="Dihitung murojaah" checked={newKind.murojaah} onChange={(v) => setNewKind({ ...newKind, murojaah: v, tanpa: v ? false : newKind.tanpa })} />
            <Toggle label="Tanpa ayat" checked={newKind.tanpa} onChange={(v) => setNewKind(v ? { ...newKind, tanpa: true, adds: false, murojaah: false } : { ...newKind, tanpa: false })} />
            <span />
            <Tambah disabled={!slug(newKind.name) || busy}
              onClick={async () => {
                await insert('recitation_kinds', {
                  code: slug(newKind.name), name: newKind.name.trim(),
                  adds_memorization: newKind.adds, counts_as_murojaah: newKind.murojaah, tanpa_rentang: newKind.tanpa, sort_order: nextSort(recitationKinds),
                }, `Jenis setoran "${newKind.name.trim()}" ditambahkan.`);
                setNewKind({ name: '', adds: false, murojaah: true, tanpa: false });
              }} />
          </Baris>
        )}
      </Section>

      {/* Waktu halaqah */}
      <Section
        title="Waktu Halaqah"
        hint="Jenis setoran bawaan dipilih otomatis saat mencatat setoran di waktu tersebut. Kode waktu tidak bisa diganti; ubah labelnya saja."
        kolom={K_WAKTU}
        kepala={['Kode', 'Label', 'Jenis setoran bawaan', 'Jam mulai', <Tengah key="a">Aktif</Tengah>, '']}
      >
        {sessionSlots.map((sl) => (
          <Baris key={sl.id || sl.code} kolom={K_WAKTU}>
            <span className="truncate font-mono text-xs text-slate-500" title="Kode">{sl.code}</span>
            <input className={inputCls} defaultValue={sl.name} disabled={!isAdmin || busy} aria-label="Label waktu"
              onBlur={(e) => e.target.value.trim() && e.target.value !== sl.name && update('session_slots', sl.id, { name: e.target.value.trim() })} />
            <select className={inputCls} value={sl.default_kind_code || ''} disabled={!isAdmin || busy} aria-label="Jenis setoran bawaan"
              onChange={(e) => update('session_slots', sl.id, { default_kind_code: e.target.value || null })}>
              <option value="">— Tidak ada —</option>
              {recitationKinds.filter((k) => k.is_active).map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
            </select>
            <input type="time" className={inputCls} defaultValue={sl.start_time?.slice(0, 5) || ''} disabled={!isAdmin || busy} aria-label="Jam mulai"
              onBlur={(e) => (e.target.value || null) !== (sl.start_time?.slice(0, 5) || null) && update('session_slots', sl.id, { start_time: e.target.value || null })} />
            <Toggle label="Aktif" checked={sl.is_active} disabled={!isAdmin || busy}
              onChange={(v) => update('session_slots', sl.id, { is_active: v })} />
            <span>{isAdmin && <Hapus label={sl.name} onClick={() => remove('session_slots', sl.id, sl.name)} />}</span>
          </Baris>
        ))}
        {isAdmin && (
          <Baris kolom={K_WAKTU} tambah>
            <span className="text-xs text-slate-400">baru</span>
            <input className={inputCls} placeholder="Waktu baru, mis. Dhuha"
              value={newSlot.name} onChange={(e) => setNewSlot({ ...newSlot, name: e.target.value })} />
            <select className={inputCls} value={newSlot.kind} onChange={(e) => setNewSlot({ ...newSlot, kind: e.target.value })} aria-label="Jenis setoran bawaan">
              {recitationKinds.filter((k) => k.is_active).map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
            </select>
            <span /><span />
            <Tambah disabled={!newSlot.name.trim() || busy}
              onClick={async () => {
                const name = newSlot.name.trim();
                await insert('session_slots', { code: name, name, default_kind_code: newSlot.kind, sort_order: nextSort(sessionSlots) },
                  `Waktu "${name}" ditambahkan.`);
                setNewSlot({ name: '', kind: 'murojaah' });
              }} />
          </Baris>
        )}
      </Section>

      {/* Status kehadiran */}
      <Section
        title="Status Kehadiran"
        hint="“Dihitung hadir” dipakai persentase kehadiran. “Boleh setor” menentukan santri yang bisa dicatat setorannya pada sesi. Status bawaan tidak bisa dihapus; status tambahan bisa dihapus selama belum dipakai."
        kolom={K_STATUS}
        kepala={['Nama', <Tengah key="a">Dihitung hadir</Tengah>, <Tengah key="b">Boleh setor</Tengah>, <Tengah key="c">Aktif</Tengah>, '']}
      >
        {attendanceStatuses.map((st) => (
          <Baris key={st.id || st.code} kolom={K_STATUS}>
            <input className={inputCls} defaultValue={st.name} disabled={!isAdmin || busy} aria-label="Nama status"
              onBlur={(e) => e.target.value.trim() && e.target.value !== st.name && update('attendance_statuses', st.id, { name: e.target.value.trim() })} />
            <Toggle label="Dihitung hadir" checked={st.counts_as_present} disabled={!isAdmin || busy}
              onChange={(v) => update('attendance_statuses', st.id, { counts_as_present: v })} />
            <Toggle label="Boleh setor" checked={st.allows_recitation} disabled={!isAdmin || busy}
              onChange={(v) => update('attendance_statuses', st.id, { allows_recitation: v })} />
            <Toggle label="Aktif" checked={st.is_active} disabled={!isAdmin || busy}
              onChange={(v) => update('attendance_statuses', st.id, { is_active: v })} />
            <span>{st.is_system ? <Bawaan /> : isAdmin && <Hapus label={st.name} onClick={() => remove('attendance_statuses', st.id, st.name)} />}</span>
          </Baris>
        ))}
        {isAdmin && (
          <Baris kolom={K_STATUS} tambah>
            <input className={inputCls} placeholder="Status baru"
              value={newStatus.name} onChange={(e) => setNewStatus({ ...newStatus, name: e.target.value })} />
            <Toggle label="Dihitung hadir" checked={newStatus.present} onChange={(v) => setNewStatus({ ...newStatus, present: v })} />
            <Toggle label="Boleh setor" checked={newStatus.recite} onChange={(v) => setNewStatus({ ...newStatus, recite: v })} />
            <span />
            <Tambah disabled={!slug(newStatus.name) || busy}
              onClick={async () => {
                await insert('attendance_statuses', {
                  code: slug(newStatus.name), name: newStatus.name.trim(),
                  counts_as_present: newStatus.present, allows_recitation: newStatus.recite, sort_order: nextSort(attendanceStatuses),
                }, `Status "${newStatus.name.trim()}" ditambahkan.`);
                setNewStatus({ name: '', present: false, recite: false });
              }} />
          </Baris>
        )}
      </Section>

      {/* Tabel Kelancaran (Fase 3) */}
      <Section
        title="Tabel Kelancaran"
        hint="Predikat dipilih otomatis: baris pertama (urut nomor) yang batas khoto kabir & shoghirnya terpenuhi. Batas berlaku per halaman: makin banyak halaman yang disetor, makin besar toleransinya (batas × jumlah halaman). Selebihnya masuk baris “Ulang” (Rasib): setoran diulang dan tidak menambah hafalan. Predikat setoran lama tidak berubah saat tabel diubah."
        kolom={K_LANCAR}
        kepala={['Urut', 'Predikat', 'Maks kabir / hal', 'Maks shoghir / hal', <Tengah key="a">Aktif</Tengah>, '']}
      >
        {!aturanTersimpan && (
          <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
            Tabel kelancaran lembaga belum tersimpan di database (migrasi 2026_11_28_01 belum dijalankan). Yang tampil adalah nilai bawaan.
          </p>
        )}
        {[...fluencyRules].sort((a, b) => a.sort_order - b.sort_order).map((r) => {
          const edit = isAdmin && !busy && Boolean(r.id);
          return (
            <Baris key={r.id || r.predicate} kolom={K_LANCAR}>
              <input type="number" min={1} className={inputCls} defaultValue={r.sort_order} disabled={!edit} aria-label="Urutan"
                onBlur={(e) => Number(e.target.value) !== r.sort_order && Number(e.target.value) > 0 && update('fluency_rules', r.id, { sort_order: Math.floor(Number(e.target.value)) })} />
              <input className={inputCls} defaultValue={r.predicate} disabled={!edit} aria-label="Predikat"
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.predicate && update('fluency_rules', r.id, { predicate: e.target.value.trim() })} />
              {r.is_repeat ? (
                <span className="col-span-2 text-sm text-slate-500">Selebihnya → diulang</span>
              ) : (
                <>
                  <input type="number" min={0} className={inputCls} defaultValue={r.max_major ?? ''} disabled={!edit} aria-label="Maks kabir"
                    onBlur={(e) => numOrNull(e.target.value) !== null && numOrNull(e.target.value) !== r.max_major && update('fluency_rules', r.id, { max_major: numOrNull(e.target.value) })} />
                  <input type="number" min={0} className={inputCls} defaultValue={r.max_minor ?? ''} disabled={!edit} aria-label="Maks shoghir"
                    onBlur={(e) => numOrNull(e.target.value) !== null && numOrNull(e.target.value) !== r.max_minor && update('fluency_rules', r.id, { max_minor: numOrNull(e.target.value) })} />
                </>
              )}
              <Toggle label="Aktif" checked={r.is_active} disabled={!edit}
                onChange={(v) => update('fluency_rules', r.id, { is_active: v })} />
              <span>{edit && !r.is_repeat && <Hapus label={r.predicate} onClick={() => remove('fluency_rules', r.id, r.predicate)} />}</span>
            </Baris>
          );
        })}
        {isAdmin && aturanTersimpan && (
          <Baris kolom={K_LANCAR} tambah>
            <span className="text-xs text-slate-400">baru</span>
            <input className={inputCls} placeholder="Predikat baru" value={newRule.predicate}
              onChange={(e) => setNewRule({ ...newRule, predicate: e.target.value })} />
            <input type="number" min={0} className={inputCls} value={newRule.major} onChange={(e) => setNewRule({ ...newRule, major: e.target.value })} aria-label="Maks kabir" />
            <input type="number" min={0} className={inputCls} value={newRule.minor} onChange={(e) => setNewRule({ ...newRule, minor: e.target.value })} aria-label="Maks shoghir" />
            <span />
            <Tambah disabled={!newRule.predicate.trim() || busy}
              onClick={async () => {
                const nonUlang = fluencyRules.filter((r) => !r.is_repeat);
                await insert('fluency_rules', {
                  predicate: newRule.predicate.trim(),
                  max_major: numOrNull(newRule.major) ?? 0,
                  max_minor: numOrNull(newRule.minor) ?? 0,
                  sort_order: nextSort(nonUlang),
                  is_repeat: false,
                }, `Predikat "${newRule.predicate.trim()}" ditambahkan.`);
                setNewRule({ predicate: '', major: '0', minor: '0' });
              }} />
          </Baris>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
          <span className="font-medium text-slate-900">Coba</span>
          <label className="kontrol-label w-40"><span>Halaman</span>
            <input type="number" min={1} step="any" className="kontrol-dalam" value={uji.halaman} onChange={(e) => setUji({ ...uji, halaman: Number(e.target.value) || 1 })} />
          </label>
          <label className="kontrol-label w-40"><span>Kabir</span>
            <input type="number" min={0} className="kontrol-dalam" value={uji.kabir} onChange={(e) => setUji({ ...uji, kabir: Number(e.target.value) || 0 })} />
          </label>
          <label className="kontrol-label w-40"><span>Shoghir</span>
            <input type="number" min={0} className="kontrol-dalam" value={uji.shoghir} onChange={(e) => setUji({ ...uji, shoghir: Number(e.target.value) || 0 })} />
          </label>
          {(() => {
            const h = hitungPredikat(fluencyRules, uji.kabir, uji.shoghir, uji.halaman);
            return <span className={`badge ${h.isRepeat ? 'badge-merah' : 'badge-hijau'}`}>{h.predicate}{h.isRepeat ? ' · diulang' : ''}</span>;
          })()}
        </div>
      </Section>

      {/* Jenis halaqah */}
      <Section
        title={`Jenis Halaqah${selectedAcademicYear?.name ? ` · ${selectedAcademicYear.name}` : ''}`}
        hint="Berlaku untuk tahun ajaran terpilih saja. Ganti nama berlaku ke semua halaqahnya. Jenis yang masih dipakai tidak bisa dihapus. Utama: bila santri ada di dua halaqah (mis. utama & ujian), halaqah jenis utama yang dipakai untuk rekap periode, raport, dan laporan wali. Ujian bulanan / Ujian semester: musammi' halaqah jenis ini menjadi penguji untuk seluruh anggotanya. Bisa diubah kapan saja."
        kolom={K_TIPE}
        kepala={['Nama', 'Dipakai', <Tengah key="u">Utama</Tengah>, <Tengah key="ub">Ujian bulanan</Tengah>, <Tengah key="us">Ujian semester</Tengah>, <Tengah key="a">Aktif</Tengah>, '']}
      >
        {halaqahTypes.map((t) => (
          <Baris key={t.id || t.name} kolom={K_TIPE}>
            <input className={inputCls} defaultValue={t.name} disabled={!isAdmin || busy} aria-label="Nama jenis halaqah"
              onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && update('halaqah_types', t.id, { name: e.target.value.trim() })} />
            <span className="text-sm text-slate-500 tabular-nums">{pakaiJenis(t.id)} halaqah tahun ini</span>
            <Toggle label="Utama" checked={t.is_utama !== false} disabled={!isAdmin || busy}
              onChange={(v) => update('halaqah_types', t.id, { is_utama: v })} />
            <Toggle label="Ujian bulanan" checked={t.ujian_bulanan === true} disabled={!isAdmin || busy}
              onChange={(v) => update('halaqah_types', t.id, { ujian_bulanan: v })} />
            <Toggle label="Ujian semester" checked={t.ujian_semester === true} disabled={!isAdmin || busy}
              onChange={(v) => update('halaqah_types', t.id, { ujian_semester: v })} />
            <Toggle label="Aktif" checked={t.is_active} disabled={!isAdmin || busy}
              onChange={(v) => update('halaqah_types', t.id, { is_active: v })} />
            <span>{isAdmin && <Hapus label={t.name} onClick={() => remove('halaqah_types', t.id, t.name)} />}</span>
          </Baris>
        ))}
        {halaqahTypes.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-slate-500">Belum ada jenis halaqah untuk tahun ajaran ini.</p>
            {isAdmin && selectedAcademicYear?.id && (
              <button type="button" disabled={busy} className="btn btn-secondary btn-sm"
                onClick={() => run(async () => {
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
        {isAdmin && (
          <Baris kolom={K_TIPE} tambah>
            <input className={inputCls} placeholder="Jenis halaqah baru" value={newType} onChange={(e) => setNewType(e.target.value)} />
            <span /><span />
            <Toggle label="Ujian bulanan (jenis baru)" checked={newUjian.bulanan} disabled={busy} onChange={(v) => setNewUjian({ ...newUjian, bulanan: v })} />
            <Toggle label="Ujian semester (jenis baru)" checked={newUjian.semester} disabled={busy} onChange={(v) => setNewUjian({ ...newUjian, semester: v })} />
            <span />
            <Tambah disabled={!newType.trim() || busy}
              onClick={async () => {
                await insert('halaqah_types', { name: newType.trim(), sort_order: nextSort(halaqahTypes), academic_year_id: selectedAcademicYear?.id ?? null,
                  is_utama: !(newUjian.bulanan || newUjian.semester), ujian_bulanan: newUjian.bulanan, ujian_semester: newUjian.semester }, `Jenis halaqah "${newType.trim()}" ditambahkan.`);
                setNewType(''); setNewUjian({ bulanan: false, semester: false });
              }} />
          </Baris>
        )}
      </Section>
    </div>
  );
};

export default ReferensiLembagaPanel;

/**
 * Paket 7 · Konsol Platform (Superadmin) — tampilan baru dengan komponen & kelas resmi:
 * Ringkasan, Daftar lembaga, Detail lembaga, Akun & hak akses, dan jendela Ubah paket.
 * Logika tetap di PlatformConsolePage.logika*.tsx.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, Archive, ArrowLeft, CheckCircle2, Circle, KeyRound, MoreHorizontal, PauseCircle,
  PlayCircle, Plus, Repeat, Search, Trash2, UserX, XCircle,
} from 'lucide-react';
import { EmptyState, StatusBadge, type BadgeTone } from '../../components/ui/SaaSPrimitives';
import Modal from '../../components/Modal';
import MerekLembaga from '../../components/platform/MerekLembaga';
import type { PlatformConsolePageLogika } from './PlatformConsolePage.logika';
import {
  belumDisiapkan, jumlahSiap, labelAksiAudit, labelPeranAkun, labelStatusLembaga, labelStatusMentah, lembagaKosong,
  type PlatformAccountItem, type TenantItem,
} from './PlatformConsolePage.tipe';
import TabelUrut from '../../components/ui/TabelUrut';

type S = { s: PlatformConsolePageLogika };

// ---------------------------------------------------------------------------
// Unsur bersama
// ---------------------------------------------------------------------------
export interface ItemMenu {
  label: string;
  ikon: React.ReactNode;
  onClick: () => void;
  bahaya?: boolean;
  pemisahSebelum?: boolean;
  tersembunyi?: boolean;
}

/** Tombol ⋯ dengan menu tindakan (tindakan berbahaya dikumpulkan di sini, bukan sebagai tombol di baris). */
export const MenuTitik: React.FC<{ items: ItemMenu[]; label?: string }> = ({ items, label = 'Tindakan lain' }) => {
  const [buka, setBuka] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!buka) return undefined;
    const tutup = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setBuka(false);
    };
    document.addEventListener('mousedown', tutup);
    return () => document.removeEventListener('mousedown', tutup);
  }, [buka]);
  const tampil = items.filter((i) => !i.tersembunyi);
  if (tampil.length === 0) return null;
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" className="btn-icon" aria-label={label} title={label} aria-expanded={buka} onClick={() => setBuka((v) => !v)}>
        <MoreHorizontal size={17} />
      </button>
      {buka && (
        <div className="absolute right-0 top-full z-30 mt-1 w-60 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
          {tampil.map((i) => (
            <React.Fragment key={i.label}>
              {i.pemisahSebelum && <div className="my-1 border-t border-slate-100" />}
              <button
                type="button"
                className={`menu-item ${i.bahaya ? 'text-red-600 hover:bg-red-50' : ''}`}
                onClick={() => {
                  setBuka(false);
                  i.onClick();
                }}
              >
                {i.ikon}
                <span>{i.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

const nadaStatusLembaga = (t: TenantItem): BadgeTone => {
  if (belumDisiapkan(t)) return 'neutral';
  const st = String(t.status || 'active');
  if (st === 'active' || st === 'trial') return 'success';
  if (st === 'suspended' || st === 'provisioning_failed') return 'danger';
  if (st === 'provisioning') return 'warning';
  return 'neutral';
};

const BilahPersen: React.FC<{ persen: number; nada?: 'otomatis' | 'siap' }> = ({ persen, nada = 'otomatis' }) => {
  const warna =
    nada === 'siap'
      ? persen >= 100 ? 'bg-emerald-500' : 'bg-amber-500'
      : persen >= 100 ? 'bg-red-500' : persen >= 85 ? 'bg-amber-500' : 'bg-blue-600';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${warna}`} style={{ width: `${Math.max(2, Math.min(100, persen))}%` }} />
    </div>
  );
};

const waktuRingkas = (iso: string) => {
  const d = new Date(iso);
  const kini = new Date();
  const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === kini.toDateString()) return jam;
  const kemarin = new Date(kini.getTime() - 86400000);
  if (d.toDateString() === kemarin.toDateString()) return `Kemarin ${jam}`;
  return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${jam}`;
};

const bukaBantuan = (s: PlatformConsolePageLogika, t: TenantItem) => {
  s.setSelectedTenantForSupport(t);
  s.setSupportError(null);
  s.setSupportAcknowledge(false);
  s.setSupportForm({
    organizationId: t.id,
    reason: '',
    durationMinutes: s.platformConfig.defaultSupportDurationMinutes,
    mode: s.platformConfig.defaultSupportMode,
  });
  s.setSupportModalOpen(true);
};

const menuLembaga = (s: PlatformConsolePageLogika, t: TenantItem): ItemMenu[] => {
  const ditangguhkan = t.status === 'suspended' || t.status === 'archived';
  return [
    { label: 'Buka sesi bantuan', ikon: <KeyRound size={16} className="text-slate-400" />, onClick: () => bukaBantuan(s, t), tersembunyi: belumDisiapkan(t) },
    { label: 'Ubah paket', ikon: <Repeat size={16} className="text-slate-400" />, onClick: () => s.handleUpdateTenantPlan(t, t.plan_id) },
    { label: 'Pulihkan lembaga', ikon: <PlayCircle size={16} className="text-slate-400" />, onClick: () => s.handleUpdateTenantLifecycle(t, 'active'), tersembunyi: !ditangguhkan },
    { label: 'Tangguhkan lembaga…', ikon: <PauseCircle size={16} />, onClick: () => s.handleUpdateTenantLifecycle(t, 'suspended'), bahaya: true, pemisahSebelum: true, tersembunyi: ditangguhkan },
    { label: 'Arsipkan…', ikon: <Archive size={16} />, onClick: () => s.handleUpdateTenantLifecycle(t, 'archived'), bahaya: true, tersembunyi: t.status === 'archived' },
    { label: 'Hapus lembaga kosong…', ikon: <Trash2 size={16} />, onClick: () => s.handleHapusLembaga(t), bahaya: true, tersembunyi: !lembagaKosong(t) },
  ];
};

const SelKuota: React.FC<{ s: PlatformConsolePageLogika; t: TenantItem }> = ({ s, t }) => {
  const k = s.kuotaSantri(t);
  if (k.tanpaBatas) return <span className="text-xs text-slate-500">{t.santriCount} santri · tanpa batas</span>;
  return (
    <div className="min-w-[160px]">
      <div className="mb-1 flex justify-between gap-2 text-xs">
        <span className="tabular-nums text-slate-700">{t.santriCount} / {k.batas}</span>
        <span className={k.melebihi ? 'font-medium text-red-700' : 'text-slate-500'}>
          {k.persen}%{k.melebihi ? ' · melebihi' : ''}
        </span>
      </div>
      <BilahPersen persen={k.persen} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// 1. Ringkasan platform
// ---------------------------------------------------------------------------
export const RingkasanPlatform: React.FC<S> = ({ s }) => {
  if (s.selectedTenant || s.tab !== 'dashboard') return null;
  const ikon = (nada: BadgeTone) =>
    nada === 'danger' ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
      : nada === 'warning' ? <Circle size={18} className="mt-0.5 shrink-0 text-amber-500" />
      : <Circle size={18} className="mt-0.5 shrink-0 text-slate-400" />;
  const siapTampil = s.tenants.filter((t) => !belumDisiapkan(t)).slice(0, 10);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section className="card overflow-hidden lg:col-span-7">
          <div className="card-header">
            <h2 className="judul-bagian">Perlu perhatian</h2>
            {s.focusTodayItems.length > 0 && <span className="badge badge-kuning">{s.focusTodayItems.length} hal</span>}
          </div>
          {s.loading ? (
            <div className="px-5 py-6 text-sm text-slate-500">Memuat…</div>
          ) : s.focusTodayItems.length === 0 ? (
            <div className="flex items-center gap-2.5 px-5 py-6 text-sm text-slate-600">
              <CheckCircle2 size={18} className="text-emerald-600" /> Tidak ada yang perlu ditindaklanjuti.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {s.focusTodayItems.map((i) => (
                <div key={i.id} className="flex items-start justify-between gap-4 px-5 py-4">
                  <div className="flex min-w-0 gap-3">
                    {ikon(i.tone)}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">{i.title}</div>
                      <div className="mt-0.5 text-sm text-slate-600">{i.detail}</div>
                      {typeof i.persen === 'number' && <div className="mt-2 w-64 max-w-full"><BilahPersen persen={i.persen} /></div>}
                    </div>
                  </div>
                  {i.onAction && (
                    <button type="button" onClick={i.onAction} className="btn btn-secondary btn-sm shrink-0">{i.actionLabel || 'Buka'}</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card overflow-hidden lg:col-span-5">
          <div className="card-header">
            <h2 className="judul-bagian">Aktivitas terbaru</h2>
            <button type="button" onClick={() => s.navigateToSection('audit', '/platform/audit')} className="text-sm font-medium text-blue-700 hover:text-blue-800">Semua</button>
          </div>
          {s.auditLogs.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">Belum ada aktivitas tercatat.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {s.auditLogs.slice(0, 6).map((log) => (
                <button key={log.id} type="button" onClick={() => s.setSelectedAuditLog(log)} className="flex w-full items-start justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-sm text-slate-900">{labelAksiAudit(log.action)}</div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">
                      {[labelPeranAkun(String(log.actor_role || 'superadmin').toLowerCase()), log.organization_id ? log.organization_name : 'Platform'].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{waktuRingkas(log.created_at)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="wadah-tabel">
        <div className="card-header">
          <h2 className="judul-bagian">Kesiapan lembaga</h2>
          <button type="button" onClick={() => s.navigateToSection('tenants', '/platform/tenants')} className="text-sm font-medium text-blue-700 hover:text-blue-800">Kelola semua lembaga</button>
        </div>
        {siapTampil.length === 0 ? (
          <EmptyState title="Belum ada lembaga" description="Buat lembaga pertama dari menu Lembaga." />
        ) : (
          <TabelUrut className="tabel tabel-kartu">
            <thead>
              <tr>
                <th className="pl-5">Lembaga</th>
                <th>Status</th>
                <th className="text-right">Admin</th>
                <th className="text-right">Musammi'</th>
                <th className="text-right">Santri</th>
                <th className="w-56">Kesiapan</th>
                <th className="pr-5" />
              </tr>
            </thead>
            <tbody>
              {siapTampil.map((t) => {
                const n = jumlahSiap(t);
                return (
                  <tr key={t.id}>
                    <td className="pl-5 font-medium text-slate-900" data-label="Lembaga">{t.name}</td>
                    <td data-label="Status"><StatusBadge label={labelStatusLembaga(t)} tone={nadaStatusLembaga(t)} /></td>
                    <td className="text-right tabular-nums" data-label="Admin">{t.adminCount}</td>
                    <td className="text-right tabular-nums" data-label="Musammi">{t.musammiCount}</td>
                    <td className="text-right tabular-nums" data-label="Santri">{t.santriCount}</td>
                    <td data-label="Kesiapan">
                      <div className="flex items-center gap-2"><BilahPersen persen={n * 25} nada="siap" /><span className="w-8 shrink-0 text-xs tabular-nums text-slate-500">{n}/4</span></div>
                    </td>
                    <td className="pr-5 text-right"><button type="button" onClick={() => s.openTenantDetail(t.id)} className="btn btn-secondary btn-sm">Detail</button></td>
                  </tr>
                );
              })}
            </tbody>
          </TabelUrut>
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Daftar lembaga
// ---------------------------------------------------------------------------
export const DaftarLembaga: React.FC<S> = ({ s }) => {
  if (s.selectedTenant || s.tab !== 'tenants') return null;
  const aktif = s.filteredTenants.filter((t) => !belumDisiapkan(t));
  const belum = s.filteredTenants.filter((t) => belumDisiapkan(t));
  const daftar = s.tabLembaga === 'belum' ? belum : aktif;
  const kosongSemua = belum.filter(lembagaKosong);
  return (
    <div className="space-y-4">
      <div className="panel-filter">
        <div className="grid-filter sm:grid-cols-2 lg:grid-cols-4">
          <label className="kontrol-label">
            <Search size={15} className="shrink-0 text-slate-400" />
            <input value={s.searchTenant} onChange={(e) => s.setSearchTenant(e.target.value)} placeholder="Cari nama lembaga…" className="kontrol-dalam" />
          </label>
          <label className="kontrol-label"><span>Status</span>
            <select className="kontrol-dalam" value={s.filterStatus} onChange={(e) => s.setFilterStatus(e.target.value)}>
              <option value="all">Semua</option>
              <option value="active">Aktif</option>
              <option value="suspended">Ditangguhkan</option>
              <option value="archived">Diarsipkan</option>
            </select>
          </label>
          <label className="kontrol-label"><span>Paket</span>
            <select className="kontrol-dalam" value={s.filterPlan} onChange={(e) => s.setFilterPlan(e.target.value)}>
              <option value="all">Semua</option>
              {s.paketDb.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
          </label>
          <div className="tabs w-full" role="tablist">
            <button type="button" role="tab" aria-selected={s.tabLembaga === 'aktif'} onClick={() => s.setTabLembaga('aktif')} className={`tab flex-1 justify-center ${s.tabLembaga === 'aktif' ? 'tab-aktif' : ''}`}>Aktif ({aktif.length})</button>
            <button type="button" role="tab" aria-selected={s.tabLembaga === 'belum'} onClick={() => s.setTabLembaga('belum')} className={`tab flex-1 justify-center ${s.tabLembaga === 'belum' ? 'tab-aktif' : ''}`}>Belum disiapkan ({belum.length})</button>
          </div>
        </div>
      </div>

      {s.tabLembaga === 'belum' && belum.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm text-slate-600">
          <span>Lembaga tanpa admin & tahun ajaran. {kosongSemua.length} di antaranya benar-benar kosong dan boleh dihapus permanen.</span>
        </div>
      )}

      <section className="wadah-tabel">
        {s.loading ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">Memuat lembaga…</div>
        ) : daftar.length === 0 ? (
          <EmptyState title={s.tabLembaga === 'belum' ? 'Tidak ada lembaga yang belum disiapkan' : 'Tidak ada lembaga'} description="Ubah pencarian atau filter." />
        ) : (
          <TabelUrut className="tabel tabel-kartu">
            <thead>
              <tr>
                <th className="pl-5">Lembaga</th>
                <th>Paket</th>
                <th>Tim</th>
                <th className="w-64">Pemakaian santri</th>
                <th>Status</th>
                <th className="pr-5" />
              </tr>
            </thead>
            <tbody>
              {daftar.map((t) => {
                const plan = s.getPlanEntitlement(t.plan_id);
                return (
                  <tr key={t.id}>
                    <td className="pl-5" data-label="Lembaga">
                      <button type="button" onClick={() => s.openTenantDetail(t.id)} className="text-left font-medium text-slate-900 hover:text-blue-700">{t.name}</button>
                      <div className="text-xs text-slate-400">{t.slug}</div>
                    </td>
                    <td data-label="Paket">
                      <div>{plan.name}</div>
                      <div className="text-xs text-slate-500">{plan.maxStudents > 0 ? `maks. ${plan.maxStudents} santri` : 'tanpa batas'}</div>
                    </td>
                    <td className="text-slate-600" data-label="Tim">{t.adminCount} admin · {t.musammiCount} musammi</td>
                    <td data-label="Pemakaian"><SelKuota s={s} t={t} /></td>
                    <td data-label="Status"><StatusBadge label={labelStatusLembaga(t)} tone={nadaStatusLembaga(t)} /></td>
                    <td className="pr-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => s.openTenantDetail(t.id)} className="btn btn-secondary btn-sm">Detail</button>
                        <MenuTitik items={menuLembaga(s, t)} label={`Tindakan untuk ${t.name}`} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TabelUrut>
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Detail lembaga
// ---------------------------------------------------------------------------
export const DetailLembaga: React.FC<S> = ({ s }) => {
  const t = s.selectedTenant;
  const [paketPilihan, setPaketPilihan] = useState<string>(t?.plan_id || '');
  useEffect(() => setPaketPilihan(t?.plan_id || ''), [t?.id, t?.plan_id]);
  if (!t) return null;
  const plan = s.getPlanEntitlement(t.plan_id);
  const k = s.kuotaSantri(t);
  const akun = s.accounts.filter((a) => a.organizationId === t.id);
  const log = s.auditLogs.filter((l) => l.organization_id === t.id).slice(0, 6);
  const langkah: [string, boolean, string][] = [
    ['Tahun ajaran aktif', t.setupState.hasActiveAcademicYear, t.activeAcademicYearName || 'belum ada'],
    ['Admin lembaga', t.setupState.hasAdminAssigned, `${t.adminCount} akun`],
    ['Musammi', t.setupState.hasMusammiRegistered, `${t.musammiCount} orang`],
    ['Halaqah', t.setupState.hasHalaqahCreated, `${t.halaqahCount} halaqah`],
  ];
  const tanpaAkunMusammi = Math.max(0, t.musammiCount - akun.filter((a) => a.role === 'musammi').length);

  return (
    <div className="space-y-5">
      <button type="button" onClick={s.closeTenantDetail} className="btn-tautan gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Daftar lembaga
      </button>

      <div className="card flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge label={labelStatusLembaga(t)} tone={nadaStatusLembaga(t)} />
            <span className="badge badge-biru">{plan.name}</span>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            {[t.slug, t.timezone, t.activeAcademicYearName ? `Tahun ajaran ${t.activeAcademicYearName}` : 'Belum ada tahun ajaran aktif',
              t.created_at ? `terdaftar ${new Date(t.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}` : '']
              .filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!belumDisiapkan(t) && (
            <button type="button" onClick={() => bukaBantuan(s, t)} className="btn btn-secondary"><KeyRound size={15} /> Buka sesi bantuan</button>
          )}
          <MenuTitik items={menuLembaga(s, t).filter((i) => i.label !== 'Buka sesi bantuan')} label="Tindakan lembaga" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="card overflow-hidden">
          <div className="card-header"><h2 className="judul-bagian">Kesiapan</h2><span className={`text-sm ${jumlahSiap(t) === 4 ? 'text-emerald-700' : 'text-amber-700'}`}>{jumlahSiap(t)} dari 4</span></div>
          <div className="divide-y divide-slate-100">
            {langkah.map(([l, ok, ket]) => (
              <div key={l} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex items-center gap-2.5">{ok ? <CheckCircle2 size={16} className="text-emerald-600" /> : <XCircle size={16} className="text-amber-500" />}{l}</span>
                <span className="text-slate-500">{ket}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card overflow-hidden">
          <div className="card-header"><h2 className="judul-bagian">Pemakaian paket</h2><span className="text-sm text-slate-500">{plan.name}</span></div>
          <div className="space-y-4 p-5">
            <div>
              <div className="mb-1.5 flex justify-between gap-2 text-sm">
                <span>Santri</span>
                <span className={`font-medium tabular-nums ${k.melebihi ? 'text-red-700' : 'text-slate-700'}`}>
                  {k.tanpaBatas ? `${t.santriCount} · tanpa batas` : `${t.santriCount} / ${k.batas} · ${k.persen}%`}
                </span>
              </div>
              {!k.tanpaBatas && <BilahPersen persen={k.persen} />}
              {k.melebihi && (
                <p className="mt-1.5 text-xs text-red-700">Melebihi {t.santriCount - k.batas} santri. Sesuaikan paket atau hubungi lembaga.</p>
              )}
            </div>
            <div className="flex justify-between text-sm"><span>Musammi'</span><span className="tabular-nums text-slate-600">{t.musammiCount} · tanpa batas</span></div>
            <div className="flex justify-between text-sm"><span>Halaqah</span><span className="tabular-nums text-slate-600">{t.halaqahCount} · tanpa batas</span></div>
          </div>
        </section>

        <section className="card overflow-hidden">
          <div className="card-header"><h2 className="judul-bagian">Paket</h2></div>
          <div className="space-y-3 p-5">
            <label className="kontrol-label"><span>Paket</span>
              <select className="kontrol-dalam" value={paketPilihan} onChange={(e) => setPaketPilihan(e.target.value)}>
                {!s.paketDb.some((p) => p.id === t.plan_id) && <option value={t.plan_id}>{plan.name}</option>}
                {s.paketDb.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.aktif && p.id !== t.plan_id}>
                    {p.nama} · {p.batas_santri ? `maks. ${p.batas_santri} santri` : 'tanpa batas'}{p.aktif ? '' : ' (nonaktif)'}
                  </option>
                ))}
              </select>
            </label>
            <p className="keterangan">Pilihan diambil dari menu Pendaftaran & langganan › Paket.</p>
            <button type="button" disabled={paketPilihan === t.plan_id} onClick={() => s.handleUpdateTenantPlan(t, paketPilihan)} className="btn btn-primary w-full justify-center">
              Ubah paket…
            </button>
          </div>
        </section>

        <MerekLembaga orgId={t.id} catatAudit={s.recordPlatformAuditLog as never} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="wadah-tabel lg:col-span-8">
          <div className="card-header">
            <h2 className="judul-bagian">Akun lembaga</h2>
            <button
              type="button"
              onClick={() => {
                s.setInviteError(null);
                s.setInviteAccountForm({ fullName: '', email: '', password: '', role: 'admin', targetOrganizationId: t.id });
                s.setInviteAccountModalOpen(true);
              }}
              className="btn btn-secondary btn-sm"
            >
              <Plus size={14} /> Undang akun
            </button>
          </div>
          {akun.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">Belum ada akun di lembaga ini.</div>
          ) : (
            <TabelAkun s={s} daftar={akun} tanpaLembaga />
          )}
          {tanpaAkunMusammi > 0 && (
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{tanpaAkunMusammi} musammi belum punya akun masuk.</div>
          )}
        </section>

        <section className="card overflow-hidden lg:col-span-4">
          <div className="card-header"><h2 className="judul-bagian">Riwayat lembaga</h2></div>
          {log.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">Belum ada riwayat.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {log.map((l) => (
                <button key={l.id} type="button" onClick={() => s.setSelectedAuditLog(l)} className="w-full px-5 py-3 text-left hover:bg-slate-50">
                  <div className="text-sm text-slate-900">{labelAksiAudit(l.action)}{l.reason ? ` · "${l.reason}"` : ''}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{labelPeranAkun(String(l.actor_role || 'superadmin').toLowerCase())} · {waktuRingkas(l.created_at)}</div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. Akun & hak akses
// ---------------------------------------------------------------------------
const nadaAkun = (st: string): BadgeTone => (st === 'active' ? 'success' : st === 'invited' ? 'warning' : st === 'suspended' || st === 'revoked' ? 'danger' : 'neutral');

const TabelAkun: React.FC<{ s: PlatformConsolePageLogika; daftar: PlatformAccountItem[]; tanpaLembaga?: boolean }> = ({ s, daftar, tanpaLembaga }) => (
  <TabelUrut className="tabel tabel-kartu">
    <thead>
      <tr>
        <th className="pl-5">Akun</th>
        {!tanpaLembaga && <th>Lembaga</th>}
        <th>Peran</th>
        <th>Status</th>
        {!tanpaLembaga && <th>Terdaftar</th>}
        <th className="pr-5" />
      </tr>
    </thead>
    <tbody>
      {daftar.map((a) => {
        const sendiri = s.isOwnAccount(a);
        const nonaktif = a.status === 'suspended' || a.status === 'revoked';
        return (
          <tr key={a.id}>
            <td className="pl-5" data-label="Akun">
              <div className="font-medium text-slate-900">{a.fullName || '(tanpa nama)'}</div>
              <div className="text-xs text-slate-500">{a.email || `ID ${a.userId.slice(0, 8)}`}</div>
            </td>
            {!tanpaLembaga && <td className="text-slate-600" data-label="Lembaga">{a.role === 'superadmin' ? '— Platform' : a.organizationName || '—'}</td>}
            <td data-label="Peran"><span className={`badge ${a.role === 'superadmin' ? 'badge-biru' : 'badge-netral'}`}>{labelPeranAkun(a.role)}</span></td>
            <td data-label="Status"><StatusBadge label={labelStatusMentah(a.status)} tone={nadaAkun(a.status)} /></td>
            {!tanpaLembaga && (
              <td className="text-slate-500" data-label="Terdaftar">
                {a.createdAt ? new Date(a.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
              </td>
            )}
            <td className="pr-5">
              <div className="flex items-center justify-end gap-1.5">
                <button type="button" onClick={() => s.setSelectedAccountDetail(a)} className="btn btn-secondary btn-sm">Detail</button>
                {sendiri ? <span className="inline-block w-9" aria-hidden="true" /> : (
                  <MenuTitik
                    label={`Tindakan untuk ${a.fullName}`}
                    items={[
                      { label: nonaktif ? 'Pulihkan akun' : 'Tangguhkan akun…', ikon: nonaktif ? <PlayCircle size={16} className="text-slate-400" /> : <PauseCircle size={16} />, onClick: () => s.handleToggleAccountStatus(a), bahaya: !nonaktif },
                      { label: a.status === 'invited' ? 'Batalkan undangan…' : 'Cabut akses dari lembaga…', ikon: <UserX size={16} />, onClick: () => s.handleRevokeAccountAccess(a), bahaya: true, tersembunyi: a.status === 'revoked' },
                    ]}
                  />
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </tbody>
  </TabelUrut>
);

export const AkunHakAkses: React.FC<S> = ({ s }) => {
  if (s.selectedTenant || s.tab !== 'accounts') return null;
  return (
    <div className="space-y-4">
      <div className="panel-filter">
        <div className="grid-filter sm:grid-cols-2 lg:grid-cols-4">
          <label className="kontrol-label">
            <Search size={15} className="shrink-0 text-slate-400" />
            <input value={s.searchAccount} onChange={(e) => s.setSearchAccount(e.target.value)} placeholder="Cari nama atau email…" className="kontrol-dalam" />
          </label>
          <label className="kontrol-label"><span>Lembaga</span>
            <select className="kontrol-dalam" value={s.filterAccountOrg} onChange={(e) => s.setFilterAccountOrg(e.target.value)}>
              <option value="all">Semua</option>
              <option value="platform_global">— Platform</option>
              {s.tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="kontrol-label"><span>Peran</span>
            <select className="kontrol-dalam" value={s.filterAccountRole} onChange={(e) => s.setFilterAccountRole(e.target.value)}>
              <option value="all">Semua</option>
              <option value="superadmin">Superadmin</option>
              <option value="admin">Admin lembaga</option>
              <option value="musammi">Musammi'</option>
            </select>
          </label>
          <label className="kontrol-label"><span>Status</span>
            <select className="kontrol-dalam" value={s.filterAccountStatus} onChange={(e) => s.setFilterAccountStatus(e.target.value)}>
              <option value="all">Semua</option>
              <option value="active">Aktif</option>
              <option value="invited">Diundang</option>
              <option value="suspended">Ditangguhkan</option>
              <option value="revoked">Dicabut</option>
            </select>
          </label>
        </div>
      </div>
      <section className="wadah-tabel">
        <div className="border-b border-slate-200 px-5 py-3 text-sm text-slate-500">
          {s.filteredAccounts.length === s.accounts.length ? `${s.accounts.length} akun` : `${s.filteredAccounts.length} dari ${s.accounts.length} akun`}
        </div>
        {s.loading ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">Memuat akun…</div>
        ) : s.filteredAccounts.length === 0 ? (
          <EmptyState title="Tidak ada akun" description="Ubah pencarian atau filter." />
        ) : (
          <TabelAkun s={s} daftar={s.filteredAccounts} />
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. Jendela ubah paket
// ---------------------------------------------------------------------------
export const ModalUbahPaket: React.FC<S> = ({ s }) => {
  const m = s.planChangeModal;
  const kini = m ? s.getPlanEntitlement(m.tenant.plan_id) : null;
  const baru = m ? s.getPlanEntitlement(m.nextPlan) : null;
  const melebihi = Boolean(m && baru && baru.maxStudents > 0 && m.tenant.santriCount > baru.maxStudents);
  return (
    <Modal isOpen={Boolean(m)} onClose={() => s.setPlanChangeModal(null)} title={m ? `Ubah paket ${m.tenant.name}` : 'Ubah paket'} maxWidth="md">
      {m && kini && baru && (
        <form onSubmit={s.handleConfirmPlanChange} className="space-y-4">
          {m.error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{m.error}</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="keterangan">Paket sekarang</div>
              <div className="mt-1 text-sm font-semibold text-slate-900">{kini.name}</div>
              <div className="text-xs text-slate-500">{kini.maxStudents > 0 ? `maks. ${kini.maxStudents} santri` : 'tanpa batas'}</div>
            </div>
            <label className="block">
              <span className="field-label">Paket baru</span>
              <select className="field" value={m.nextPlan} onChange={(e) => s.setPlanChangeModal({ ...m, nextPlan: e.target.value as typeof m.nextPlan, error: null })}>
                {s.paketDb.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.aktif && p.id !== m.tenant.plan_id}>
                    {p.nama} · {p.batas_santri ? `maks. ${p.batas_santri} santri` : 'tanpa batas'}{p.aktif ? '' : ' (nonaktif)'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={`rounded-lg border px-3.5 py-2.5 text-sm ${melebihi ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            {melebihi
              ? `Lembaga ini sudah punya ${m.tenant.santriCount} santri, melebihi batas ${baru.name} (${baru.maxStudents}). Data tidak dihapus, tetapi penambahan santri baru akan dibatasi.`
              : `Pemakaian sekarang (${m.tenant.santriCount} santri) masih dalam batas ${baru.name}.`}
          </div>
          <label className="block">
            <span className="field-label">Alasan perubahan (dicatat di riwayat)</span>
            <textarea rows={2} required className="field" value={m.reason} placeholder="Contoh: santri bertambah, yayasan setuju naik paket"
              onChange={(e) => s.setPlanChangeModal({ ...m, reason: e.target.value, error: null })} />
          </label>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => s.setPlanChangeModal(null)} className="btn btn-secondary">Batal</button>
            <button type="submit" disabled={s.isSubmitting || m.tenant.plan_id === m.nextPlan} className="btn btn-primary">
              {s.isSubmitting ? 'Menyimpan…' : `Ubah ke ${baru.name}`}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

/** Tombol ringkas untuk header halaman (dipakai PlatformConsolePage). */
export const TombolBuatLembaga: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button type="button" onClick={onClick} className="btn btn-primary"><Plus size={16} /> Buat lembaga</button>
);


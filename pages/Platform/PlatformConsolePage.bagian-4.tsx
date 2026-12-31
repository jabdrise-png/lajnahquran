// Dipisah dari PlatformConsolePage.bagian.tsx (Fase 8 bagian 2).
import { labelStatus } from './PlatformConsolePage.tipe';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { cekAlasan } from '../../lib/pesanError';
import { ringkasStatusDb } from '../../lib/aksesPengguna';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import {
  PageShell,
  PageHeader,
  StatCard,
  StatusBadge,
  EmptyState,
  FilterBar,
  useUrlFilterParam,
  FormField,
  ConfirmDialog,
  BadgeTone,
  QuotaBar,
  ProgressBar,
  Drawer,
} from '../../components/ui/SaaSPrimitives';
import {
  SupportSessionStore,
  normalizeRole,
  formatCanonicalRoleLabel,
  getEffectiveGrantStatus,
} from '../../lib/permissions';
import Modal from '../../components/Modal';
import { NotificationStore } from '../../lib/NotificationStore';
import type { Page } from '../../types';
import BisnisPanel from './BisnisPanel';
import { MenuTitik } from './PlatformConsolePage.v2';
import { PlayCircle, PauseCircle, UserX, Plus, Trash2 } from 'lucide-react';
import { usePlatformConsolePageLogika, type PlatformConsolePageLogika, SAAS_PLANS, SensitiveKeyPattern, sanitizeAuditPayload, type PlatformSection, type TenantSetupState, type TenantItem, type AccountGrantSummary, type AccountInvitationSummary, type PlatformAccountItem, type SupportSessionItem, type AuditLogItem, type HealthCheckResult, type SaaSPlanDefinition, type PlatformConsolePageProps } from './PlatformConsolePage.logika';
import { Bagian5, Bagian6 } from './PlatformConsolePage.bagian-3';


export const Bagian7: React.FC<{ s: PlatformConsolePageLogika }> = ({ s }) => {
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription } = s;
  return (
    <>
      {!selectedTenant && tab === 'settings' && (
        <div className="max-w-3xl space-y-4">
          <form
            onSubmit={handleSavePlatformSettings}
            className="card space-y-6 p-5 sm:p-6"
          >
            <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Nilai bawaan platform
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Berlaku untuk tindakan berikutnya. Setiap perubahan dicatat di riwayat audit.
                </p>
              </div>
              <StatusBadge
                label={isSettingsDirty ? 'Belum disimpan' : 'Tersimpan'}
                tone={isSettingsDirty ? 'warning' : 'success'}
                dot
              />
            </div>

            {settingsFeedback && (
              <div
                role="alert"
                className={`rounded-xl border p-3.5 text-xs font-medium leading-relaxed ${
                  settingsFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {settingsFeedback.message}
              </div>
            )}

            {/* Kelompok 1: Support Defaults */}
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Sesi bantuan</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dipakai saat Superadmin memulai sesi bantuan.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label="Durasi bawaan sesi bantuan"
                  hint="Sesi berakhir otomatis setelah waktu ini."
                >
                  <select
                    value={platformConfig.defaultSupportDurationMinutes}
                    onChange={(e) => {
                      setSettingsFeedback(null);
                      setPlatformConfig({
                        ...platformConfig,
                        defaultSupportDurationMinutes: Number(e.target.value),
                      });
                    }}
                    className="kontrol"
                  >
                    <option value={15}>15 menit</option>
                    <option value={30}>30 menit</option>
                    <option value={60}>60 menit</option>
                  </select>
                </FormField>

                <FormField
                  label="Mode bawaan sesi bantuan"
                  hint="Disarankan Hanya lihat."
                >
                  <select
                    value={platformConfig.defaultSupportMode}
                    onChange={(e) => {
                      setSettingsFeedback(null);
                      setPlatformConfig({
                        ...platformConfig,
                        defaultSupportMode: e.target.value as 'read_only' | 'read_write',
                      });
                    }}
                    className="kontrol"
                  >
                    <option value="read_only">Hanya lihat (disarankan)</option>
                    <option value="read_write">Boleh ubah terbatas (untuk perbaikan)</option>
                  </select>
                </FormField>
              </div>
            </div>

            {/* Kelompok 2: Tenant Provisioning */}
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Lembaga baru</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dipakai saat membuat lembaga atau menyetujui pendaftaran.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label="Paket awal lembaga baru"
                  hint="Diambil dari daftar paket aktif."
                >
                  <select
                    value={platformConfig.defaultTenantPlan}
                    onChange={(e) => {
                      setSettingsFeedback(null);
                      setPlatformConfig({
                        ...platformConfig,
                        defaultTenantPlan: e.target.value,
                      });
                    }}
                    className="kontrol"
                  >
                    {!paketDb.some((p) => p.id === platformConfig.defaultTenantPlan) && (
                      <option value={platformConfig.defaultTenantPlan}>{getPlanEntitlement(platformConfig.defaultTenantPlan).name}</option>
                    )}
                    {paketDb.filter((p) => p.aktif).map((p) => (
                      <option key={p.id} value={p.id}>{p.nama} · {p.batas_santri ? `maks. ${p.batas_santri} santri` : 'tanpa batas'}</option>
                    ))}
                  </select>
                </FormField>

                <FormField
                  label="Zona waktu bawaan"
                  hint="Zona waktu awal lembaga baru."
                >
                  <select
                    value={platformConfig.defaultTimezone}
                    onChange={(e) => {
                      setSettingsFeedback(null);
                      setPlatformConfig({ ...platformConfig, defaultTimezone: e.target.value });
                    }}
                    className="kontrol"
                  >
                    <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                    <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                    <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
                  </select>
                </FormField>
              </div>
            </div>

            {/* Kelompok 3: Rekening & kontak pembayaran (Paket 35) */}
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Rekening & kontak pembayaran</h3>
                <p className="text-xs text-slate-500 mt-0.5">Ditampilkan ke Admin lembaga di Pengaturan › Langganan.</p>
              </div>
              {platformConfig.pembayaran.rekening.map((r, i) => {
                const ubahRek = (kolom: 'bank' | 'no_rekening' | 'atas_nama', nilai: string) => {
                  setSettingsFeedback(null);
                  const rekening = platformConfig.pembayaran.rekening.map((x, j) => (j === i ? { ...x, [kolom]: nilai } : x));
                  setPlatformConfig({ ...platformConfig, pembayaran: { ...platformConfig.pembayaran, rekening } });
                };
                return (
                  <div key={i} className="rounded-lg border border-slate-200 p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-700">Rekening {i + 1}</span>
                      <button type="button" className="btn btn-ghost btn-sm text-red-700" aria-label={`Hapus rekening ${i + 1}`}
                        onClick={() => {
                          setSettingsFeedback(null);
                          setPlatformConfig({ ...platformConfig, pembayaran: { ...platformConfig.pembayaran, rekening: platformConfig.pembayaran.rekening.filter((_, j) => j !== i) } });
                        }}>
                        <Trash2 size={14} /> Hapus
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FormField label="Nama bank">
                        <input className="kontrol" placeholder="mis. Bank Syariah Indonesia (BSI)" value={r.bank} onChange={(e) => ubahRek('bank', e.target.value)} />
                      </FormField>
                      <FormField label="Nomor rekening">
                        <input className="kontrol tabular-nums" inputMode="numeric" placeholder="mis. 7123456789" value={r.no_rekening} onChange={(e) => ubahRek('no_rekening', e.target.value)} />
                      </FormField>
                      <FormField label="Atas nama">
                        <input className="kontrol" placeholder="Nama pemilik rekening" value={r.atas_nama} onChange={(e) => ubahRek('atas_nama', e.target.value)} />
                      </FormField>
                    </div>
                  </div>
                );
              })}
              {platformConfig.pembayaran.rekening.length < 5 && (
                <button type="button" className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSettingsFeedback(null);
                    setPlatformConfig({ ...platformConfig, pembayaran: { ...platformConfig.pembayaran, rekening: [...platformConfig.pembayaran.rekening, { bank: '', no_rekening: '', atas_nama: '' }] } });
                  }}>
                  <Plus size={14} /> Tambah rekening
                </button>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="WhatsApp konfirmasi" hint="Admin lembaga bisa langsung menghubungi nomor ini.">
                  <input className="kontrol" inputMode="tel" placeholder="mis. 0812xxxxxxxx" value={platformConfig.pembayaran.whatsapp}
                    onChange={(e) => { setSettingsFeedback(null); setPlatformConfig({ ...platformConfig, pembayaran: { ...platformConfig.pembayaran, whatsapp: e.target.value } }); }} />
                </FormField>
                <FormField label="Email (opsional)">
                  <input className="kontrol" type="email" inputMode="email" placeholder="mis. admin@lajnahquran.web.id" value={platformConfig.pembayaran.email}
                    onChange={(e) => { setSettingsFeedback(null); setPlatformConfig({ ...platformConfig, pembayaran: { ...platformConfig.pembayaran, email: e.target.value } }); }} />
                </FormField>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={!isSettingsDirty || isSavingSettings}
                onClick={() => {
                  setPlatformConfig(savedPlatformConfig);
                  setSettingsFeedback(null);
                }}
                className="btn btn-secondary"
              >
                Batalkan perubahan
              </button>
              <button
                type="submit"
                disabled={!isSettingsDirty || isSavingSettings}
                className="btn btn-primary"
              >
                {isSavingSettings ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </form>

          <p className="keterangan px-1">Halaman ini hanya bisa dibuka Superadmin. Token bot Telegram dan kunci layanan tidak pernah dikirim ke browser.</p>
        </div>
      )}
    </>
  );
};

export const Bagian8: React.FC<{ s: PlatformConsolePageLogika }> = ({ s }) => {
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription } = s;
  return (
    <>
      <Drawer
        isOpen={Boolean(selectedAccountDetail)}
        onClose={() => setSelectedAccountDetail(null)}
        title={selectedAccountDetail ? `Detail Akun: ${selectedAccountDetail.fullName}` : 'Detail Akun'}
        subtitle="Inspeksi identitas, cakupan tenant, access grants, dan riwayat keamanan akun."
      >
        {selectedAccountDetail && (
          <div className="space-y-6 text-xs">
            {/* 1. Identity & Scope */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {selectedAccountDetail.fullName}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {selectedAccountDetail.email || 'Email belum tersinkronisasi'}
                  </div>
                </div>
                <StatusBadge
                  label={labelStatus(selectedAccountDetail.status)}
                  tone={statusTone(selectedAccountDetail.status)}
                  dot
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <div className="text-slate-500">User ID</div>
                  <div className="font-semibold text-slate-900 break-all mt-0.5">
                    {selectedAccountDetail.userId}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Peran</div>
                  <div className="mt-1">
                    <StatusBadge
                      label={formatCanonicalRoleLabel(selectedAccountDetail.role)}
                      tone={
                        selectedAccountDetail.role === 'superadmin'
                          ? 'warning'
                          : selectedAccountDetail.role === 'admin'
                          ? 'primary'
                          : 'success'
                      }
                    />
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Scope Lembaga</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAccountDetail.organizationName}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Daftar Access Grants */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900">
                Hak Akses Terdaftar
              </h4>
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                {(selectedAccountDetail.allGrants || []).map((g) => (
                  <div key={g.id} className="p-3.5 flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900">{g.organizationName}</div>
                      <div className="text-xs text-slate-500">
                        Hak Akses ID: {String(g.id).slice(0, 12)}...
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={formatCanonicalRoleLabel(g.role)}
                        tone={
                          g.role === 'superadmin'
                            ? 'warning'
                            : g.role === 'admin'
                            ? 'primary'
                            : 'success'
                        }
                      />
                      <StatusBadge
                        label={labelStatus(g.status)}
                        tone={statusTone(g.status)}
                      />
                      {/* Paket 35: setiap peran dikelola sendiri-sendiri */}
                      {!isOwnAccount(selectedAccountDetail) && (() => {
                        const akun = { ...selectedAccountDetail, grantId: g.id, role: g.role, status: g.status, organizationId: g.organizationId, organizationName: g.organizationName, belumDiterima: g.belumDiterima };
                        const undangan = g.status === 'invited' || g.status === 'expired' || ((g.status === 'suspended' || g.status === 'revoked') && g.belumDiterima);
                        return (
                          <MenuTitik
                            label={`Tindakan peran ${formatCanonicalRoleLabel(g.role)}`}
                            items={[
                              { label: 'Kirim ulang undangan', ikon: <PlayCircle size={16} className="text-slate-400" />, onClick: () => handleToggleAccountStatus(akun), tersembunyi: !undangan },
                              { label: g.status === 'active' ? 'Tangguhkan peran ini…' : 'Pulihkan peran ini', ikon: g.status === 'active' ? <PauseCircle size={16} /> : <PlayCircle size={16} className="text-slate-400" />, onClick: () => handleToggleAccountStatus(akun), bahaya: g.status === 'active', tersembunyi: undangan },
                              { label: g.status === 'invited' || g.status === 'expired' ? 'Batalkan undangan…' : 'Cabut peran ini…', ikon: <UserX size={16} />, onClick: () => handleRevokeAccountAccess(akun), bahaya: true, tersembunyi: g.status === 'revoked' },
                            ]}
                          />
                        );
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Informasi Undangan Bila Tersedia */}
            {selectedAccountDetail.invitationInfo && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-blue-600">Informasi Undangan Server-Side</span>
                  <StatusBadge
                    label={labelStatus(selectedAccountDetail.invitationInfo.status)}
                    tone={statusTone(selectedAccountDetail.invitationInfo.status)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600">
                  <div>
                    Email Tujuan:{' '}
                    <span className="font-semibold text-slate-900">
                      {selectedAccountDetail.invitationInfo.email}
                    </span>
                  </div>
                  {selectedAccountDetail.invitationInfo.expiresAt && (
                    <div>
                      Kedaluwarsa:{' '}
                      <span className="font-semibold text-slate-900">
                        {new Date(
                          selectedAccountDetail.invitationInfo.expiresAt
                        ).toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. Riwayat Aktivitas Keamanan Akun */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900">
                Riwayat Aktivitas Keamanan
              </h4>
              {(() => {
                const accountLogs = auditLogs.filter(
                  (l) =>
                    l.actor_id === selectedAccountDetail.userId ||
                    l.resource_id === selectedAccountDetail.grantId ||
                    l.resource_id === selectedAccountDetail.userId
                );
                if (accountLogs.length === 0) {
                  return (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-center">
                      Belum ada rekaman aktivitas keamanan spesifik untuk akun ini di audit_logs.
                    </div>
                  );
                }
                return (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                    {accountLogs.slice(0, 6).map((l) => (
                      <div key={l.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{l.action}</span>
                          <span className="text-xs text-slate-500">
                            {new Date(l.created_at).toLocaleString('id-ID')}
                          </span>
                        </div>
                        {l.reason && <div className="text-slate-500">Alasan: {l.reason}</div>}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 5. Kontrol Tindakan Akun */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleToggleAccountStatus(selectedAccountDetail)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold ${
                  selectedAccountDetail.status === 'suspended' ||
                  selectedAccountDetail.status === 'revoked'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-white text-red-700'
                }`}
              >
                {selectedAccountDetail.status === 'invited' || selectedAccountDetail.status === 'expired' ||
                ((selectedAccountDetail.status === 'suspended' || selectedAccountDetail.status === 'revoked') && selectedAccountDetail.belumDiterima)
                  ? 'Kirim ulang undangan'
                  : selectedAccountDetail.status === 'suspended' || selectedAccountDetail.status === 'revoked'
                  ? 'Pulihkan akses'
                  : 'Tangguhkan akses'}
              </button>
              {selectedAccountDetail.status !== 'revoked' && (
                <button
                  type="button"
                  onClick={() => handleRevokeAccountAccess(selectedAccountDetail)}
                  className="btn btn-danger"
                >
                  {selectedAccountDetail.status === 'invited' || selectedAccountDetail.status === 'expired'
                    ? 'Batalkan undangan'
                    : 'Cabut akses'}
                </button>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
};

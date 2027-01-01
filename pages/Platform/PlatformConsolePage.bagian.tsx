// Dipecah otomatis dari PlatformConsolePage.tsx (Fase 8 bagian 2): bagian tampilan besar komponen PlatformConsolePage.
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
import { usePlatformConsolePageLogika, type PlatformConsolePageLogika, SAAS_PLANS, SensitiveKeyPattern, sanitizeAuditPayload, type PlatformSection, type TenantSetupState, type TenantItem, type AccountGrantSummary, type AccountInvitationSummary, type PlatformAccountItem, type SupportSessionItem, type AuditLogItem, type HealthCheckResult, type SaaSPlanDefinition, type PlatformConsolePageProps } from './PlatformConsolePage.logika';
import { Bagian5, Bagian6 } from './PlatformConsolePage.bagian-3';
import { Bagian7, Bagian8 } from './PlatformConsolePage.bagian-4';
export * from './PlatformConsolePage.bagian-4';
export * from './PlatformConsolePage.bagian-3';

export const Bagian10: React.FC<{ s: PlatformConsolePageLogika }> = ({ s }) => {
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription } = s;
  return (
    <>
      <Modal
        isOpen={isProvisionModalOpen}
        onClose={() => {
          setProvisionError(null);
          setProvisionModalOpen(false);
        }}
        title="Buat lembaga"
        subtitle="Siapkan lembaga baru beserta undangan Admin Lembaga pertama."
      >
        <form onSubmit={handleProvisionTenant} className="space-y-4">
          {provisionError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-800 leading-relaxed"
            >
              {provisionError}
            </div>
          )}

          <div>
            <label className="field-label">
              Nama lembaga <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={provisionForm.name}
              onChange={(e) => {
                setProvisionError(null);
                setProvisionForm({ ...provisionForm, name: e.target.value });
              }}
              placeholder="Contoh: Ma'had Al-Ikhlas Putri"
              className="field"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="field-label">
                Alamat singkat
              </label>
              <input
                type="text"
                value={provisionForm.slug}
                onChange={(e) => {
                  setProvisionError(null);
                  setProvisionForm({ ...provisionForm, slug: e.target.value.toLowerCase() });
                }}
                placeholder={
                  provisionForm.name.trim()
                    ? provisionForm.name
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                    : 'otomatis-dari-nama'
                }
                className="field"
              />
              <p className="mt-1 text-xs text-slate-500">
                Huruf kecil, angka, tanda hubung (-).
              </p>
            </div>
            <div>
              <label className="field-label">
                Paket
              </label>
              <select
                value={provisionForm.planId}
                onChange={(e) =>
                  setProvisionForm({
                    ...provisionForm,
                    planId: e.target.value as typeof provisionForm.planId,
                  })
                }
                className="field"
              >
                {!paketDb.some((p) => p.id === provisionForm.planId) && (
                  <option value={provisionForm.planId}>{getPlanEntitlement(provisionForm.planId).name}</option>
                )}
                {paketDb.filter((p) => p.aktif).map((p) => (
                  <option key={p.id} value={p.id}>{p.nama} · {p.batas_santri ? `maks. ${p.batas_santri} santri` : 'tanpa batas'}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Zona waktu</label>
              <select
                value={provisionForm.timezone}
                onChange={(e) => setProvisionForm({ ...provisionForm, timezone: e.target.value })}
                className="field"
              >
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
              </select>
            </div>
          </div>

          <div className="pt-3.5 border-t border-slate-200 space-y-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Admin pertama
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">Menerima tautan undangan sekali pakai.</p>
            </div>
            <div>
              <label className="field-label">
                Nama lengkap <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={provisionForm.adminFullName}
                onChange={(e) => {
                  setProvisionError(null);
                  setProvisionForm({ ...provisionForm, adminFullName: e.target.value });
                }}
                placeholder="Contoh: Ustadz Ahmad Fauzi"
                className="field"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label">
                  Email <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={provisionForm.adminEmail}
                  onChange={(e) => {
                    setProvisionError(null);
                    setProvisionForm({ ...provisionForm, adminEmail: e.target.value });
                  }}
                  placeholder="admin@mahad.id"
                  className="field"
                />
              </div>
            </div>
          </div>

          <div className="kaki-dialog !-mx-5 !-mb-5 !px-5">
            <button
              type="button"
              onClick={() => {
                setProvisionError(null);
                setProvisionModalOpen(false);
              }}
              className="btn btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary"
            >
              {isSubmitting ? 'Membuat lembaga…' : 'Buat lembaga'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};

export const Bagian11: React.FC<{ s: PlatformConsolePageLogika }> = ({ s }) => {
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription } = s;
  return (
    <>
      <Modal
        isOpen={isInviteAccountModalOpen}
        onClose={() => {
          setInviteError(null);
          setInviteAccountModalOpen(false);
        }}
        title="Undang akun"
        subtitle="Undangan dikirim melalui tautan aktivasi sekali pakai."
      >
        <form onSubmit={handleInvitePlatformOrTenantAccount} className="space-y-4">
          {inviteError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {inviteError}
            </div>
          )}

          <div>
            <label className="field-label">
              Nama lengkap <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={inviteAccountForm.fullName}
              onChange={(e) => {
                setInviteError(null);
                setInviteAccountForm({ ...inviteAccountForm, fullName: e.target.value });
              }}
              placeholder="Contoh: Ustadz Ibrahim"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">
              Email <span className="text-red-600">*</span>
            </label>
            <input
              type="email"
              required
              value={inviteAccountForm.email}
              onChange={(e) => {
                setInviteError(null);
                setInviteAccountForm({ ...inviteAccountForm, email: e.target.value });
              }}
              placeholder="nama@lembaga.id"
              className="field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">
                Peran <span className="text-red-600">*</span>
              </label>
              <select
                value={inviteAccountForm.role}
                onChange={(e) => {
                  setInviteError(null);
                  setInviteAccountForm({
                    ...inviteAccountForm,
                    role: e.target.value as 'superadmin' | 'admin' | 'musammi',
                  });
                }}
                className="field"
              >
                <option value="admin">Admin</option>
                <option value="musammi">Musammi'</option>
                <option value="superadmin">Superadmin</option>
              </select>
            </div>

            {inviteAccountForm.role !== 'superadmin' ? (
              <div>
                <label className="field-label">
                  Lembaga <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={inviteAccountForm.targetOrganizationId}
                  onChange={(e) => {
                    setInviteError(null);
                    setInviteAccountForm({
                      ...inviteAccountForm,
                      targetOrganizationId: e.target.value,
                    });
                  }}
                  className="field"
                >
                  <option value="">Pilih lembaga</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="field-label">
                  Cakupan akses
                </label>
                <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center text-xs font-semibold text-slate-600">
                  Platform (semua lembaga)
                </div>
              </div>
            )}
          </div>

          <p className="field-bantuan">Penerima membuat kata sandinya sendiri lewat tautan undangan.</p>

          <div className="kaki-dialog !-mx-5 !-mb-5 !px-5">
            <button
              type="button"
              onClick={() => {
                setInviteError(null);
                setInviteAccountModalOpen(false);
              }}
              className="btn btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary"
            >
              {isSubmitting ? 'Mengirim undangan…' : 'Kirim undangan'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};

export const Bagian12: React.FC<{ s: PlatformConsolePageLogika }> = ({ s }) => {
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription } = s;
  return (
    <>
      <Modal
        isOpen={isSupportModalOpen}
        onClose={() => {
          setSupportError(null);
          setSupportAcknowledge(false);
          setSupportModalOpen(false);
        }}
        title={`Mulai sesi bantuan${
          selectedTenantForSupport ? `: ${selectedTenantForSupport.name}` : ''
        }`}
        subtitle="Akses bantuan terkontrol berbatas waktu dengan pencatatan audit penuh."
      >
        <form onSubmit={handleStartSupportSession} className="space-y-4">
          {supportError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 leading-relaxed"
            >
              {supportError}
            </div>
          )}

          {!selectedTenantForSupport ? (
            <div>
              <label className="field-label">
                Lembaga <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={supportForm.organizationId}
                onChange={(e) => {
                  setSupportError(null);
                  setSupportForm({ ...supportForm, organizationId: e.target.value });
                }}
                className="field"
              >
                <option value="">Pilih lembaga</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Target Lembaga:</span>
              <span className="font-semibold text-slate-900">{selectedTenantForSupport.name}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">
                Mode <span className="text-red-600">*</span>
              </label>
              <select
                value={supportForm.mode}
                onChange={(e) => {
                  setSupportError(null);
                  setSupportForm({
                    ...supportForm,
                    mode: e.target.value as 'read_only' | 'read_write',
                  });
                }}
                className="field"
              >
                <option value="read_only">Hanya lihat (aman untuk memeriksa)</option>
                <option value="read_write">Boleh ubah terbatas (untuk perbaikan)</option>
              </select>
            </div>
            <div>
              <label className="field-label">
                Durasi <span className="text-red-600">*</span>
              </label>
              <select
                value={supportForm.durationMinutes}
                onChange={(e) => {
                  setSupportError(null);
                  setSupportForm({ ...supportForm, durationMinutes: Number(e.target.value) });
                }}
                className="field"
              >
                <option value={15}>15 Menit</option>
                <option value={30}>30 Menit (Standar)</option>
                <option value={60}>60 Menit</option>
              </select>
            </div>
          </div>

          {/* Peringatan Konsekuensi Berdasarkan Mode */}
          {supportForm.mode === 'read_write' ? (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1 leading-relaxed">
              <div className="font-semibold">
                Perhatian: mode Boleh ubah terbatas
              </div>
              <p>
                Anda bisa mengubah data lembaga selama sesi. Setiap perubahan dicatat. Pilih Hanya lihat bila cukup memeriksa.
              </p>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
              Data lembaga hanya bisa dilihat, tidak bisa diubah.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="field-label mb-0">
                Alasan <span className="text-red-600">*</span>
              </label>
              <span className="text-xs text-slate-500">
                Min. {Math.max(5, platformConfig.minSupportReasonChars || 10)} karakter (
                {supportForm.reason.trim().length} diisi)
              </span>
            </div>
            <textarea
              required
              rows={3}
              value={supportForm.reason}
              onChange={(e) => {
                setSupportError(null);
                setSupportForm({ ...supportForm, reason: e.target.value });
              }}
              placeholder="Contoh: admin minta bantuan impor data santri"
              className="field"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={supportAcknowledge}
              onChange={(e) => {
                setSupportError(null);
                setSupportAcknowledge(e.target.checked);
              }}
              className="mt-0.5 rounded border-slate-300 text-blue-600"
            />
            <span className="leading-relaxed">
              Saya berwenang membuka data lembaga ini. Semua tindakan selama sesi dicatat.
            </span>
          </label>

          <div className="kaki-dialog !-mx-5 !-mb-5 !px-5">
            <button
              type="button"
              onClick={() => {
                setSupportError(null);
                setSupportAcknowledge(false);
                setSupportModalOpen(false);
              }}
              className="btn btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary"
            >
              {isSubmitting ? 'Membuka…' : 'Mulai sesi'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};

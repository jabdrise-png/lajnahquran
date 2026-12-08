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
import { labelAksiAudit, labelDataAudit, labelModeBantuan, labelPeranAkun } from './PlatformConsolePage.tipe';
import { usePlatformConsolePageLogika, type PlatformConsolePageLogika, SAAS_PLANS, SensitiveKeyPattern, sanitizeAuditPayload, type PlatformSection, type TenantSetupState, type TenantItem, type AccountGrantSummary, type AccountInvitationSummary, type PlatformAccountItem, type SupportSessionItem, type AuditLogItem, type HealthCheckResult, type SaaSPlanDefinition, type PlatformConsolePageProps } from './PlatformConsolePage.logika';
import { Bagian5, Bagian6, Bagian7, Bagian8, Bagian10, Bagian11, Bagian12 } from './PlatformConsolePage.bagian';
import { AkunHakAkses, DaftarLembaga, DetailLembaga, ModalUbahPaket, RingkasanPlatform } from './PlatformConsolePage.v2';

export * from './PlatformConsolePage.logika';

const PlatformConsolePage: React.FC<PlatformConsolePageProps> = (props) => {
  const s = usePlatformConsolePageLogika(props);
  const { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription , belumDisiapkanCount } = s;

  return (<PageShell>
      <PageHeader
        title={dynamicPageTitle}
        description={dynamicPageDescription}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {tab === 'audit' && !selectedTenant && (
              <button
                type="button"
                disabled={isCheckingHealth}
                onClick={() => runHealthDiagnostics()}
                className="btn btn-primary"
              >
                {isCheckingHealth ? 'Memeriksa…' : 'Periksa ulang'}
              </button>
            )}
            {tab === 'support' && !selectedTenant && (
              <button
                type="button"
                onClick={() => {
                  setSupportError(null);
                  setSupportAcknowledge(false);
                  setSelectedTenantForSupport(null);
                  setSupportForm({
                    organizationId: tenants[0]?.id || '',
                    reason: '',
                    durationMinutes: platformConfig.defaultSupportDurationMinutes,
                    mode: platformConfig.defaultSupportMode,
                  });
                  setSupportModalOpen(true);
                }}
                className="btn btn-primary"
              >
                Mulai sesi bantuan
              </button>
            )}
            {tab === 'accounts' && !selectedTenant && (
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setInviteAccountForm({
                    fullName: '',
                    email: '',
                    password: '',
                    role: 'admin',
                    targetOrganizationId: selectedTenant?.id || tenants[0]?.id || '',
                  });
                  setInviteAccountModalOpen(true);
                }}
                className="btn btn-primary"
              >
                Undang akun
              </button>
            )}
            {tab === 'tenants' && !selectedTenant && (
              <button
                type="button"
                onClick={() => {
                  setProvisionError(null);
                  setProvisionForm((prev) => ({
                    ...prev,
                    planId: platformConfig.defaultTenantPlan,
                    timezone: platformConfig.defaultTimezone,
                  }));
                  setProvisionModalOpen(true);
                }}
                className="btn btn-primary"
              >
                Buat lembaga
              </button>
            )}
          </div>
        }
      />

      {lastIssuedInviteInfo && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-semibold text-slate-900">
              Tautan undangan sekali pakai dibuat ({lastIssuedInviteInfo.email} ·{' '}
              {labelPeranAkun(lastIssuedInviteInfo.role)})
            </div>
            <div className="font-mono text-xs text-blue-600 break-all">
              {window.location.origin}
              {lastIssuedInviteInfo.invitePath}
            </div>
            {lastIssuedInviteInfo.temporaryPassword && (
              <div className="text-slate-600">
                Kode verifikasi undangan:{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {lastIssuedInviteInfo.temporaryPassword}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(
                  `${window.location.origin}${lastIssuedInviteInfo.invitePath}`
                );
                NotificationStore.addNotification('Tautan undangan disalin ke clipboard.', 'info');
              }}
              className="btn btn-primary"
            >
              Salin Tautan /invite
            </button>
            <button
              type="button"
              onClick={() => setLastIssuedInviteInfo(null)}
              className="btn btn-soft btn-sm"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan angka (Ringkasan platform) */}
      {!selectedTenant && tab === 'dashboard' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Lembaga aktif"
            value={loading ? '…' : activeTenantsCount}
            meta={loading ? 'Memuat data lembaga…' : `dari ${tenants.length} lembaga${belumDisiapkanCount ? ` · ${belumDisiapkanCount} belum disiapkan` : ''}`}
            tone="primary"
          />
          <StatCard
            label="Santri terkelola"
            value={loading ? '…' : totalSantriGlobal.toLocaleString('id-ID')}
            meta={loading ? 'Menghitung…' : `${totalMusammi} musammi · ${totalAdmins} admin`}
            tone="neutral"
          />
          <StatCard
            label="Sesi bantuan berjalan"
            value={loading ? '…' : effectiveActiveSupportCount}
            meta={
              activeSupportSession
                ? `${activeSupportSession.organizationName} · ${labelModeBantuan(activeSupportSession.mode)}`
                : 'Tidak ada akses bantuan aktif'
            }
            tone={effectiveActiveSupportCount > 0 ? 'warning' : 'neutral'}
          />
          <StatCard
            label="Kesehatan sistem"
            value={
              isCheckingHealth && healthChecks.length === 0
                ? 'Memeriksa…'
                : healthChecks.length === 0
                ? 'Belum diperiksa'
                : healthyProbesCount === healthChecks.length
                ? 'Normal'
                : 'Perlu dicek'
            }
            meta={
              healthChecks.length > 0
                ? `${healthyProbesCount} dari ${healthChecks.length} pemeriksaan lolos${lastHealthCheckAt ? ` · ${new Date(lastHealthCheckAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                : 'Menunggu pemeriksaan'
            }
            tone={healthChecks.length === 0 ? 'neutral' : healthyProbesCount === healthChecks.length ? 'success' : 'warning'}
          />
        </div>
      )}

      {/* =====================================================================
          VIEW A: DETAIL TENANT (/platform/tenants/:tenantId)
         ===================================================================== */}
      <DetailLembaga s={s} />

      {/* =====================================================================
          SECTION 1: DASHBOARD PLATFORM (IKHTISAR, KESIAPAN TENANT, FOKUS HARI INI & AKTIVITAS TERBARU)
         ===================================================================== */}
      <RingkasanPlatform s={s} />

      {/* =====================================================================
          SECTION 2: DIREKTORI ORGANISASI & TENANT (/platform/tenants)
         ===================================================================== */}
      <DaftarLembaga s={s} />

      {/* =====================================================================
          SECTION 3: AKUN PLATFORM & ACCESS GRANTS GLOBAL (/platform/accounts)
         ===================================================================== */}
      <AkunHakAkses s={s} />

      {/* SECTION 4 (Fase 8): Pendaftaran lembaga, langganan & pembayaran, paket — pages/Platform/BisnisPanel.tsx */}
      {!selectedTenant && tab === 'plans' && <BisnisPanel />}

      {/* =====================================================================
          SECTION 5: SUPPORT ACCESS SESSIONS (/platform/support-sessions)
         ===================================================================== */}
      <Bagian5 s={s} />

      {/* =====================================================================
          SECTION 6: AUDIT PLATFORM & HEALTH MONITOR (/platform/audit)
         ===================================================================== */}
      <Bagian6 s={s} />

      {/* =====================================================================
          SECTION 7: PENGATURAN PLATFORM GLOBAL (/platform/settings)
         ===================================================================== */}
      <Bagian7 s={s} />

      {/* =====================================================================
          DRAWER DETAIL AKUN & ACCESS GRANTS (FASE 3A)
         ===================================================================== */}
      <Bagian8 s={s} />

      {/* =====================================================================
          MODAL UBAH PAKET TENANT (FASE 3B)
         ===================================================================== */}
      <ModalUbahPaket s={s} />

      {/* =====================================================================
          MODAL 1: PROVISION TENANT BARU
         ===================================================================== */}
      <Bagian10 s={s} />

      {/* =====================================================================
          MODAL 2: UNDANG AKUN BARU (SUPERADMIN / ADMIN TENANT / MUSAMMI)
         ===================================================================== */}
      <Bagian11 s={s} />

      {/* =====================================================================
          MODAL 3: BUKA SUPPORT ACCESS SESSION (FASE 4)
         ===================================================================== */}
      <Bagian12 s={s} />

      {/* =====================================================================
          MODAL 4: INSPEKSI PAYLOAD JSON AUDIT LOG (FASE 5A — SANITIZED)
         ===================================================================== */}
      <Modal
        isOpen={Boolean(selectedAuditLog)}
        onClose={() => setSelectedAuditLog(null)}
        title={selectedAuditLog ? labelAksiAudit(selectedAuditLog.action) : 'Rincian aktivitas'}
        subtitle="Rincian perubahan. Data rahasia disensor otomatis."
      >
        {selectedAuditLog &&
          (() => {
            const safeBefore = sanitizeAuditPayload(selectedAuditLog.before_state || null);
            const safeAfter = sanitizeAuditPayload(selectedAuditLog.after_state || null);
            const fullSafePayload = {
              id: selectedAuditLog.id,
              created_at: selectedAuditLog.created_at,
              organization_id: selectedAuditLog.organization_id || null,
              organization_name: selectedAuditLog.organization_name || 'Tingkat platform',
              actor_id: selectedAuditLog.actor_id || null,
              actor_role: selectedAuditLog.actor_role || 'system',
              action: selectedAuditLog.action,
              resource_type: selectedAuditLog.resource_type,
              resource_id: selectedAuditLog.resource_id || null,
              reason: selectedAuditLog.reason || null,
              before_state: safeBefore,
              after_state: safeAfter,
            };

            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-500">Waktu:</span>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {new Date(selectedAuditLog.created_at).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Cakupan lembaga:</span>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {selectedAuditLog.organization_name || 'Tingkat platform'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Oleh:</span>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {labelPeranAkun(String(selectedAuditLog.actor_role || 'sistem').toLowerCase())}{' '}
                      {selectedAuditLog.actor_id
                        ? `(${String(selectedAuditLog.actor_id).slice(0, 8)}...)`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Data:</span>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {labelDataAudit(selectedAuditLog.resource_type)}{' '}
                      {selectedAuditLog.resource_id
                        ? `(${String(selectedAuditLog.resource_id).slice(0, 8)})`
                        : ''}
                    </div>
                  </div>
                  <div className="col-span-2 pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Alasan:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {selectedAuditLog.reason || '-'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    Data sebelum & sesudah
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(JSON.stringify(fullSafePayload, null, 2));
                      NotificationStore.addNotification(
                        'Rincian disalin.',
                        'info'
                      );
                    }}
                    className="btn btn-soft btn-sm"
                  >
                    Salin JSON
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="font-semibold text-slate-600 mb-1">Sebelum:</div>
                    <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-auto max-h-60 font-mono text-xs leading-relaxed">
                      {JSON.stringify(safeBefore, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-600 mb-1">Sesudah:</div>
                    <pre className="p-3 bg-slate-900 text-emerald-300 rounded-lg overflow-auto max-h-60 font-mono text-xs leading-relaxed">
                      {JSON.stringify(safeAfter, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* =====================================================================
          CONFIRM DIALOG TERAUDIT (WAJIB ALASAN)
         ===================================================================== */}
      <ConfirmDialog
        isOpen={Boolean(confirmAction?.isOpen)}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Konfirmasi'}
        tone={confirmAction?.tone || 'primary'}
        requireReason={true}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmAction(null)}
        onConfirm={(reason) => {
          if (confirmAction && reason) {
            confirmAction.onExecute(reason);
          }
        }}
      />
    </PageShell>);
};

export default PlatformConsolePage;

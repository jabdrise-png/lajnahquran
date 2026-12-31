// Dipecah otomatis dari PlatformConsolePage.tsx (Fase 8 bagian 2): logika (state, efek, handler) komponen PlatformConsolePage.
// Ubah perilaku di sini; tampilan ada di PlatformConsolePage.tsx dan PlatformConsolePage.bagian.tsx.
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
import { pesanErrorRamah } from '../../lib/ramahkanError';
import type { Page } from '../../types';
import BisnisPanel from './BisnisPanel';
import { usePlatformConsolePageLogikaBagian2 } from './PlatformConsolePage.logika-2';
import { SAAS_PLANS, SensitiveKeyPattern, sanitizeAuditPayload, type PlatformSection, type TenantSetupState, type TenantItem, type AccountGrantSummary, type AccountInvitationSummary, type PlatformAccountItem, type SupportSessionItem, type AuditLogItem, type HealthCheckResult, type SaaSPlanDefinition, type PlatformConsolePageProps, belumDisiapkan, jumlahSiap, langkahKurang, labelStatusMentah, labelModeBantuan } from './PlatformConsolePage.tipe';
export * from './PlatformConsolePage.tipe';

export function usePlatformConsolePageLogika(__props: PlatformConsolePageProps) {
  const {
  activeTab,
  activeSection,
  onNavigate,
  onNavigatePath,
} = __props;
  const __bagian2 = usePlatformConsolePageLogikaBagian2(__props);
  const [tabLembaga, setTabLembaga] = useState<'aktif' | 'belum'>('aktif');
  const { params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant , auditBatas, setAuditBatas } = __bagian2;

  // ---------- Paket 7: status turunan, kuota, hapus lembaga kosong ----------
  const handleHapusLembaga = (tenant: TenantItem) => {
    setConfirmAction({
      isOpen: true,
      title: `Hapus lembaga ${tenant.name}?`,
      description:
        'Lembaga ini kosong (tanpa santri, halaqah, musammi\', dan akun aktif). Lembaga dan pengaturan bawaannya dihapus permanen dan tidak bisa dikembalikan.',
      tone: 'danger',
      confirmLabel: 'Hapus permanen',
      onExecute: async (reason: string) => {
        setIsSubmitting(true);
        try {
          const { error } = await (supabase as any).rpc('rpc_hapus_lembaga_kosong', { p_org: tenant.id, p_alasan: reason || null });
          if (error) {
            if (/rpc_hapus_lembaga_kosong|PGRST202|42883/.test(`${error.code} ${error.message}`)) {
              throw new Error('Fitur hapus lembaga belum aktif. Jalankan migrasi 2026_12_08_01_hapus_lembaga_kosong.sql.');
            }
            throw error;
          }
          setTenants((prev) => prev.filter((t) => t.id !== tenant.id));
          if (selectedTenantId === tenant.id) closeTenantDetail();
          NotificationStore.addNotification(`Lembaga "${tenant.name}" dihapus.`, 'success');
        } catch (err: any) {
          NotificationStore.addNotification(err?.message || 'Gagal menghapus lembaga.', 'error');
        } finally {
          setIsSubmitting(false);
          setConfirmAction(null);
        }
      },
    });
  };

  const handleUpdateTenantLifecycle = (
    tenant: TenantItem,
    nextStatus: 'provisioning' | 'provisioning_failed' | 'trial' | 'active' | 'suspended' | 'archived'
  ) => {
    const isSuspending = nextStatus === 'suspended';
    const isRestoring =
      nextStatus === 'active' &&
      (tenant.status === 'suspended' || tenant.status === 'archived');
    const consequenceDetail = isSuspending
      ? `Semua pengguna "${tenant.name}" tidak bisa masuk sementara. Data santri, setoran, raport, dan riwayat tetap tersimpan utuh.`
      : isRestoring
      ? `Akses "${tenant.name}" dipulihkan sehingga Admin dan Musammi bisa kembali bekerja.`
      : `Status "${tenant.name}" diubah dari ${labelStatusMentah(tenant.status)} menjadi ${labelStatusMentah(nextStatus)}. Perubahan ini dicatat di riwayat audit.`;

    setConfirmAction({
      isOpen: true,
      title: isSuspending
        ? `Tangguhkan lembaga ${tenant.name}?`
        : isRestoring
        ? `Pulihkan lembaga ${tenant.name}?`
        : `Ubah status lembaga ${tenant.name}?`,
      description: consequenceDetail,
      tone: nextStatus === 'suspended' || nextStatus === 'archived' ? 'danger' : 'primary',
      confirmLabel: isSuspending
        ? 'Tangguhkan'
        : isRestoring
        ? 'Pulihkan'
        : `Ubah ke ${labelStatusMentah(nextStatus)}`,
      onExecute: async (reason: string) => {
        setIsSubmitting(true);
        try {
          // Paket 35: lewat fungsi database (aturan perpindahan status + catatan audit dari server)
          const { error: galat } = await (supabase as any).rpc('rpc_ubah_status_lembaga', {
            p_org: tenant.id,
            p_status: nextStatus,
            p_alasan: reason || null,
          });
          if (galat) throw galat;

          setTenants((prev) =>
            prev.map((t) => (t.id === tenant.id ? { ...t, status: nextStatus } : t))
          );
          NotificationStore.addNotification(
            `Status lembaga "${tenant.name}" sekarang ${labelStatusMentah(nextStatus)}.`,
            'success'
          );
        } catch (err: any) {
          NotificationStore.addNotification(
            err.message || 'Gagal memperbarui status lembaga.',
            'error'
          );
        } finally {
          setIsSubmitting(false);
          setConfirmAction(null);
        }
      },
    });
  };

  const handleUpdateTenantPlan = (
    tenant: TenantItem,
    nextPlan?: string
  ) => {
    // Paket dari database; bila tidak dipilih, tawarkan paket aktif lain pertama.
    const resolvedNext: string =
      nextPlan && nextPlan !== tenant.plan_id
        ? nextPlan
        : paketDb.find((p) => p.aktif && p.id !== tenant.plan_id)?.id || tenant.plan_id;

    setPlanChangeModal({
      tenant,
      nextPlan: resolvedNext,
      reason: '',
      error: null,
    });
  };

  const handleConfirmPlanChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planChangeModal) return;
    const { tenant, nextPlan, reason } = planChangeModal;

    if (tenant.plan_id === nextPlan) {
      setPlanChangeModal({
        ...planChangeModal,
        error: 'Pilih paket baru yang berbeda dari paket saat ini.',
      });
      return;
    }

    if (reason.trim().length < 5) {
      setPlanChangeModal({
        ...planChangeModal,
        error: 'Alasan perubahan paket wajib diisi minimal 5 karakter untuk jejak audit.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error: updErr } = await (supabase as any).rpc('rpc_ubah_paket_lembaga', {
        p_org: tenant.id,
        p_plan: nextPlan,
        p_alasan: reason.trim(),
      });
      if (updErr) {
        throw updErr;
      }

      setTenants((prev) =>
        prev.map((t) => (t.id === tenant.id ? { ...t, plan_id: nextPlan } : t))
      );
      NotificationStore.addNotification(
        `Paket "${tenant.name}" diubah ke ${getPlanEntitlement(nextPlan).name}.`,
        'success'
      );
      setPlanChangeModal(null);
      await fetchPlatformData();
    } catch (err: any) {
      const msg = err?.message ? pesanErrorRamah(err) : 'Gagal mengubah paket lembaga.';
      setPlanChangeModal((prev) => (prev ? { ...prev, error: msg } : null));
      NotificationStore.addNotification(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInvitePlatformOrTenantAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);

    const cleanName = inviteAccountForm.fullName.trim();
    const cleanEmail = inviteAccountForm.email.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      const msg = 'Nama lengkap dan alamat email wajib diisi.';
      setInviteError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      const msg = 'Format alamat email tidak valid.';
      setInviteError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    if (!['superadmin', 'admin', 'musammi'].includes(inviteAccountForm.role)) {
      const msg = 'Role tidak sah. Sistem hanya mengizinkan Superadmin, Admin, atau Musammi\'.';
      setInviteError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    if (
      inviteAccountForm.role !== 'superadmin' &&
      !inviteAccountForm.targetOrganizationId
    ) {
      const msg = 'Pilih organisasi/lembaga target untuk akun Admin atau Musammi\'.';
      setInviteError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const targetOrg = tenants.find((t) => t.id === inviteAccountForm.targetOrganizationId);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const resp = await fetch('/api/invitations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          email: cleanEmail,
          fullName: cleanName,
          role: inviteAccountForm.role,
          targetOrganizationId:
            inviteAccountForm.role === 'superadmin'
              ? null
              : inviteAccountForm.targetOrganizationId,
          mahadName: targetOrg?.name || 'Platform Global',
          activateImmediately: false,
        }),
      });

      const resJson = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(resJson.error || 'Gagal membuat undangan akun di server.');
      }

      // Catatan audit undangan ditulis server (/api/invitations), tidak dicatat dua kali.
      setLastIssuedInviteInfo({
        email: cleanEmail,
        role: inviteAccountForm.role,
        invitePath:
          resJson.inviteAcceptPath ||
          `/invite?email=${encodeURIComponent(cleanEmail)}`,
        temporaryPassword: resJson.temporaryPassword || null,
      });
      NotificationStore.addNotification(
        `Undangan akun ${cleanName} (${formatCanonicalRoleLabel(inviteAccountForm.role)}) berhasil diterbitkan melalui mekanisme server-side.`,
        'success'
      );
      setInviteError(null);
      setInviteAccountModalOpen(false);
      setInviteAccountForm({
        fullName: '',
        email: '',
        password: '',
        role: 'admin',
        targetOrganizationId: '',
      });
      await fetchPlatformData();
    } catch (err: any) {
      const msg = err.message || 'Gagal mengundang akun';
      setInviteError(msg);
      NotificationStore.addNotification(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // BUG-05: akun sendiri tidak boleh di-suspend / di-revoke dari konsol.
  const isOwnAccount = (account: PlatformAccountItem) =>
    Boolean(myUserId) && account.userId === myUserId;

  // Paket 35: undangan yang belum diterima dikirim ulang (tautan baru), bukan "dipulihkan" menjadi aktif.
  const kirimUlangUndangan = async (account: PlatformAccountItem) => {
    if (!account.email) {
      NotificationStore.addNotification('Email akun tidak diketahui; undang ulang lewat tombol Undang akun.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const resp = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          email: account.email,
          fullName: account.fullName,
          role: account.role,
          targetOrganizationId: account.role === 'superadmin' ? null : account.organizationId,
        }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.error || 'Gagal mengirim ulang undangan.');
      setLastIssuedInviteInfo({ email: account.email, role: account.role, invitePath: j.inviteAcceptPath || '/invite', temporaryPassword: null });
      NotificationStore.addNotification(`Undangan baru untuk ${account.fullName} dibuat. Salin tautannya di bagian atas halaman.`, 'success');
      await fetchPlatformData();
    } catch (err: any) {
      NotificationStore.addNotification(err?.message || 'Gagal mengirim ulang undangan.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleAccountStatus = (account: PlatformAccountItem) => {
    if (isOwnAccount(account)) {
      NotificationStore.addNotification('Anda tidak dapat menangguhkan akses akun sendiri.', 'error');
      return;
    }
    const isRestoring = account.status === 'suspended' || account.status === 'revoked' || account.status === 'expired';
    if ((isRestoring && account.belumDiterima) || account.status === 'invited' || account.status === 'expired') {
      setConfirmAction({
        isOpen: true,
        title: `Kirim ulang undangan ${account.fullName}?`,
        description: 'Undangan ini belum pernah diterima. Tautan undangan baru dibuat; tautan lama tidak berlaku lagi.',
        tone: 'primary',
        confirmLabel: 'Kirim ulang',
        onExecute: async () => {
          setConfirmAction(null);
          await kirimUlangUndangan(account);
        },
      });
      return;
    }
    const nextStatus = isRestoring ? 'active' : 'suspended';
    setConfirmAction({
      isOpen: true,
      title: `${nextStatus === 'suspended' ? 'Tangguhkan' : 'Pulihkan'} akun ${account.fullName}?`,
      description:
        nextStatus === 'suspended'
          ? `Akses "${account.fullName}" (${formatCanonicalRoleLabel(
              account.role
            )}) pada "${account.organizationName}" ditangguhkan sementara. Pengguna tidak bisa masuk sampai dipulihkan; semua data tetap utuh.`
          : `Akses "${account.fullName}" (${formatCanonicalRoleLabel(
              account.role
            )}) pada "${account.organizationName}" dipulihkan dan bisa masuk kembali.`,
      tone: nextStatus === 'suspended' ? 'danger' : 'primary',
      confirmLabel: nextStatus === 'suspended' ? 'Tangguhkan' : 'Pulihkan',
      onExecute: async (reason: string) => {
        setIsSubmitting(true);
        try {
          const targetRole =
            account.role === 'superadmin' || account.role === 'admin' || account.role === 'musammi'
              ? account.role
              : 'musammi';

          const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
            p_grant_id: account.grantId,
            p_target_user_id: account.userId,
            p_organization_id: account.organizationId,
            p_role: targetRole,
            p_status: nextStatus,
            p_reason: reason,
          });

          if (rpcErr) {
            throw rpcErr;
          }


          setAccounts((prev) =>
            prev.map((a) =>
              a.userId === account.userId && a.organizationId === account.organizationId
                ? { ...a, status: nextStatus }
                : a
            )
          );
          setSelectedAccountDetail((prev) =>
            prev && prev.userId === account.userId && prev.organizationId === account.organizationId
              ? { ...prev, status: nextStatus }
              : prev
          );
          NotificationStore.addNotification(
            `Status akses ${account.fullName} berhasil diubah ke ${nextStatus.toUpperCase()}.`,
            'success'
          );
          await fetchPlatformData();
        } catch (err: any) {
          NotificationStore.addNotification(err.message || 'Gagal mengubah status akun', 'error');
        } finally {
          setIsSubmitting(false);
          setConfirmAction(null);
        }
      },
    });
  };

  const handleRevokeAccountAccess = (account: PlatformAccountItem) => {
    if (isOwnAccount(account)) {
      NotificationStore.addNotification('Anda tidak dapat mencabut akses akun sendiri.', 'error');
      return;
    }
    const isInvited = account.status === 'invited' || account.status === 'expired';
    setConfirmAction({
      isOpen: true,
      title: `${isInvited ? 'Batalkan undangan' : 'Cabut akses'}: ${account.fullName}`,
      description: isInvited
        ? `Tautan undangan "${account.fullName}" di "${account.organizationName}" dibatalkan dan tidak bisa dipakai lagi.`
        : `Akses "${account.fullName}" di "${account.organizationName}" dicabut. Profil, setoran, dan riwayat tidak dihapus.`,
      tone: 'danger',
      confirmLabel: isInvited ? 'Batalkan undangan' : 'Cabut akses',
      onExecute: async (reason: string) => {
        setIsSubmitting(true);
        try {
          if (isInvited) {
            const { error: revErr } = await (supabase as any).rpc('rpc_revoke_invitation', {
              p_invitation_id: account.invitationInfo?.id || null,
              p_grant_id: account.grantId,
              p_reason: reason,
            });
            if (revErr) throw revErr;
          } else {
            const targetRole =
              account.role === 'superadmin' || account.role === 'admin' || account.role === 'musammi'
                ? account.role
                : 'musammi';
            const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
              p_grant_id: account.grantId,
              p_target_user_id: account.userId,
              p_organization_id: account.organizationId,
              p_role: targetRole,
              p_status: 'revoked',
              p_reason: reason,
            });
            if (rpcErr) throw rpcErr;
          }


          setAccounts((prev) =>
            prev.map((a) =>
              a.userId === account.userId && a.organizationId === account.organizationId
                ? { ...a, status: 'revoked' }
                : a
            )
          );
          setSelectedAccountDetail((prev) =>
            prev && prev.userId === account.userId && prev.organizationId === account.organizationId
              ? { ...prev, status: 'revoked' }
              : prev
          );
          NotificationStore.addNotification(
            `Akses / undangan ${account.fullName} dicabut.`,
            'success'
          );
          await fetchPlatformData();
        } catch (err: any) {
          NotificationStore.addNotification(err.message || 'Gagal mencabut akses akun', 'error');
        } finally {
          setIsSubmitting(false);
          setConfirmAction(null);
        }
      },
    });
  };

  const handleStartSupportSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupportError(null);

    const targetTenant =
      selectedTenantForSupport ||
      tenants.find((t) => t.id === supportForm.organizationId) ||
      null;

    if (!targetTenant) {
      const msg = 'Pilih lembaga tujuan dulu.';
      setSupportError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    // BUG-08: aturan yang sama ditegakkan server (fn_validate_support_session_reason)
    const minChars = Math.max(10, platformConfig.minSupportReasonChars || 10);
    const alasanError = cekAlasan(supportForm.reason, minChars, 2);
    if (alasanError) {
      const msg = `${alasanError} Jelaskan keperluan bantuan, contoh: "Bantu admin cek absensi".`;
      setSupportError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    if (!supportAcknowledge) {
      const msg =
        'Anda wajib mencentang pernyataan pengakuan tanggung jawab audit (Break-Glass Acknowledgement) sebelum membuka sesi.';
      setSupportError(msg);
      NotificationStore.addNotification(msg, 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const { data: rpcRes, error: rpcErr } = await (supabase as any).rpc(
        'rpc_start_support_session',
        {
          p_organization_id: targetTenant.id,
          p_reason: supportForm.reason.trim(),
          p_duration_minutes: supportForm.durationMinutes,
          p_mode: supportForm.mode,
        }
      );

      if (rpcErr || !rpcRes?.id) {
        throw new Error(
          rpcErr?.message ||
            'Gagal membuka sesi bantuan. Pastikan Anda Superadmin dan migrasi V2 telah aktif.'
        );
      }

      const sessionId = rpcRes.id;
      const startedAt = rpcRes.started_at || new Date().toISOString();
      const expiresAt =
        rpcRes.expires_at ||
        new Date(Date.now() + supportForm.durationMinutes * 60 * 1000).toISOString();

      SupportSessionStore.startSession({
        id: sessionId,
        organizationId: targetTenant.id,
        organizationName: targetTenant.name,
        reason: supportForm.reason.trim(),
        mode: supportForm.mode,
        startedAt,
        expiresAt,
      });

      // Catatan audit "start_support_session" sudah ditulis oleh rpc_start_support_session (tidak dicatat dua kali).

      NotificationStore.addNotification(
        `Sesi Bantuan (${
          labelModeBantuan(supportForm.mode)
        }) berhasil diotorisasi untuk ${targetTenant.name} (${supportForm.durationMinutes} menit).`,
        'success'
      );
      setSupportError(null);
      setSupportAcknowledge(false);
      setSupportModalOpen(false);
      await fetchPlatformData();
    } catch (err: any) {
      const msg = err.message || 'Gagal membuka sesi bantuan';
      setSupportError(msg);
      NotificationStore.addNotification(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeSupportSession = (sessionItem: SupportSessionItem) => {
    setConfirmAction({
      isOpen: true,
      title: `Akhiri sesi bantuan ${sessionItem.organization_name || ''}?`,
      description: `Akses bantuan sementara Superadmin (${
        labelModeBantuan(sessionItem.mode)
      }) ke "${
        sessionItem.organization_name || sessionItem.organization_id
      }" langsung diputus dan dicatat di riwayat audit.`,
      tone: 'danger',
      confirmLabel: 'Akhiri sekarang',
      onExecute: async (reason: string) => {
        setIsSubmitting(true);
        try {
          const { data: endedOk, error: endErr } = await (supabase as any).rpc(
            'rpc_end_support_session',
            {
              p_session_id: sessionItem.id,
            }
          );

          if (endErr || endedOk === false) {
            throw new Error(
              endErr?.message || 'Sesi tidak ditemukan atau gagal dihentikan di database.'
            );
          }


          const activeClientSession = SupportSessionStore.getSession();
          if (activeClientSession && activeClientSession.id === sessionItem.id) {
            SupportSessionStore.endSession();
          }
          setSupportSessions((prev) =>
            prev.map((s) =>
              s.id === sessionItem.id ? { ...s, ended_at: new Date().toISOString() } : s
            )
          );
          NotificationStore.addNotification(
            'Sesi bantuan diakhiri.',
            'success'
          );
          await fetchPlatformData();
        } catch (err: any) {
          NotificationStore.addNotification(
            err.message || 'Gagal mengakhiri sesi bantuan.',
            'error'
          );
        } finally {
          setIsSubmitting(false);
          setConfirmAction(null);
        }
      },
    });
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSettingsDirty) return;
    setIsSavingSettings(true);
    setSettingsFeedback(null);
    try {
      // Paket 35: disimpan di platform_konfigurasi (dulu hanya di log audit sehingga bisa hilang sendiri)
      const { data: tersimpan, error: galat } = await (supabase as any).rpc('rpc_simpan_pengaturan_platform', { p_nilai: platformConfig });
      if (galat) throw galat;
      // Nilai yang dirapikan server (mis. nomor rekening tanpa spasi/titik) menjadi acuan
      const rapi = { ...platformConfig, pembayaran: tersimpan?.pembayaran || platformConfig.pembayaran };
      setPlatformConfig(rapi);
      setSavedPlatformConfig(rapi);
      setSettingsFeedback({
        type: 'success',
        message:
          'Pengaturan platform disimpan.',
      });
      NotificationStore.addNotification(
        'Pengaturan platform disimpan.',
        'success'
      );
      await fetchPlatformData();
    } catch (err: any) {
      const msg = err?.message ? pesanErrorRamah(err) : 'Gagal menyimpan kebijakan platform.';
      setSettingsFeedback({
        type: 'error',
        message: msg,
      });
      NotificationStore.addNotification(msg, 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // KPI Metrics & Real-Time Operational Focus (Dihitung murni dari data produksi)
  const totalAdmins = tenants.reduce((acc, t) => acc + t.adminCount, 0);
  const totalMusammi = tenants.reduce((acc, t) => acc + t.musammiCount, 0);
  const totalSantriGlobal = tenants.reduce((acc, t) => acc + t.santriCount, 0);
  const activeTenantsCount = tenants.filter((t) => (t.status || 'active') === 'active' && !belumDisiapkan(t)).length;
  const belumDisiapkanCount = tenants.filter((t) => belumDisiapkan(t)).length;
  const trialTenantsCount = tenants.filter((t) => t.status === 'trial').length;
  const provisioningTenantsCount = tenants.filter(
    (t) => t.status === 'provisioning' || t.status === 'provisioning_failed'
  ).length;
  const activeSupportSession = SupportSessionStore.getSession();
  const activeDbSupportSessions = useMemo(
    () =>
      supportSessions.filter(
        (s) => !s.ended_at && new Date(s.expires_at).getTime() > nowTick
      ),
    [supportSessions, nowTick]
  );
  const activeDbSupportCount = activeDbSupportSessions.length;
  const effectiveActiveSupportCount = Math.max(
    activeSupportSession ? 1 : 0,
    activeDbSupportCount
  );
  const healthyProbesCount = healthChecks.filter((h) => h.status === 'healthy').length;
  const attentionProbesCount = healthChecks.filter((h) => h.status !== 'healthy').length;

  const getPlanEntitlement = (planId?: string): SaaSPlanDefinition => {
    const clean = (planId || 'standard').toLowerCase();
    const db = paketDb.find((p) => p.id === clean);
    // Paket 35: satu-satunya acuan adalah daftar paket di database (menu Paket); 0 = tanpa batas.
    // Musammi' & halaqah tidak dibatasi paket.
    return {
      id: clean, name: db?.nama || clean, tagline: '', maxStudents: db?.batas_santri ?? 0,
      maxMusammi: 0, maxHalaqah: 0, auditRetentionDays: 0, features: [],
    };
  };

  const kuotaSantri = (t: TenantItem) => {
    const plan = getPlanEntitlement(t.plan_id);
    const batas = plan.maxStudents || 0;
    const persen = batas > 0 ? Math.round((t.santriCount / batas) * 100) : 0;
    return { batas, persen, tanpaBatas: batas <= 0, melebihi: batas > 0 && t.santriCount > batas, namaPaket: plan.name };
  };

  const formatRemainingTime = (expiresAtIso: string): string => {
    const diffMs = new Date(expiresAtIso).getTime() - nowTick;
    if (diffMs <= 0) return 'Waktu habis';
    const totalSec = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins} menit ${String(secs).padStart(2, '0')} detik lagi`;
  };

  // "Perlu perhatian" — kondisi nyata: sesi bantuan aktif, pemeriksaan sistem, kuota, kesiapan lembaga.
  const focusTodayItems = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      tone: BadgeTone;
      badgeLabel: string;
      persen?: number;
      actionLabel?: string;
      onAction?: () => void;
    }> = [];

    if (activeSupportSession) {
      items.push({
        id: `support-${activeSupportSession.id}`,
        title: `Sesi bantuan berjalan: ${activeSupportSession.organizationName}`,
        detail: `${labelModeBantuan(activeSupportSession.mode)} · Alasan: ${activeSupportSession.reason}`,
        tone: 'warning',
        badgeLabel: 'Berjalan',
        actionLabel: 'Kelola',
        onAction: () => navigateToSection('support', '/platform/support-sessions'),
      });
    }

    for (const h of healthChecks) {
      if (h.status !== 'healthy') {
        items.push({
          id: `health-${h.key}`,
          title: `Pemeriksaan sistem: ${h.label.trim()}`,
          detail: h.detail,
          tone: h.status === 'missing' ? 'danger' : 'warning',
          badgeLabel: h.status === 'missing' ? 'Gagal' : 'Lambat',
          actionLabel: 'Buka',
          onAction: () => navigateToSection('audit', '/platform/audit'),
        });
      }
    }

    const setupKurang: TenantItem[] = [];
    for (const t of tenants) {
      if (t.status === 'archived') continue;
      if (t.status === 'provisioning_failed') {
        items.push({
          id: `prov-fail-${t.id}`,
          title: `Pembuatan lembaga gagal: ${t.name}`,
          detail: 'Undangan Admin awal belum terkirim. Undang ulang Admin dari detail lembaga.',
          tone: 'danger',
          badgeLabel: 'Gagal',
          actionLabel: 'Detail',
          onAction: () => openTenantDetail(t.id),
        });
      }

      const k = kuotaSantri(t);
      if (!k.tanpaBatas && k.persen >= 85) {
        items.push({
          id: `quota-${t.id}`,
          title: k.melebihi ? 'Melebihi batas paket' : 'Mendekati batas paket',
          detail: `${t.name} · ${t.santriCount} dari ${k.batas} santri (${k.persen}%) · paket ${k.namaPaket}`,
          tone: k.melebihi ? 'danger' : 'warning',
          badgeLabel: `${k.persen}%`,
          persen: k.persen,
          actionLabel: 'Sesuaikan paket',
          onAction: () => openTenantDetail(t.id),
        });
      }

      if (!belumDisiapkan(t) && jumlahSiap(t) < 4) setupKurang.push(t);
    }

    if (setupKurang.length > 0) {
      const contoh = setupKurang[0];
      items.push({
        id: 'setup-kurang',
        title: `${setupKurang.length} lembaga setup belum lengkap`,
        detail: `${setupKurang.slice(0, 3).map((t) => t.name).join(', ')}${setupKurang.length > 3 ? ', …' : ''} · belum ada ${langkahKurang(contoh).join(', ').toLowerCase()}`,
        tone: 'warning',
        badgeLabel: `${setupKurang.length}`,
        actionLabel: 'Lihat',
        onAction: () => (setupKurang.length === 1 ? openTenantDetail(contoh.id) : navigateToSection('tenants', '/platform/tenants')),
      });
    }

    const kosong = tenants.filter((t) => belumDisiapkan(t));
    if (kosong.length > 0) {
      items.push({
        id: 'belum-disiapkan',
        title: `${kosong.length} lembaga belum disiapkan`,
        detail: 'Belum punya admin & tahun ajaran. Tidak dihitung sebagai lembaga aktif; lembaga yang kosong bisa dihapus.',
        tone: 'neutral',
        badgeLabel: `${kosong.length}`,
        actionLabel: 'Tinjau',
        onAction: () => {
          setTabLembaga('belum');
          navigateToSection('tenants', '/platform/tenants');
        },
      });
    }

    return items.slice(0, 8);
  }, [activeSupportSession, healthChecks, tenants, paketDb, navigateToSection, openTenantDetail]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusTone = (status?: string): BadgeTone => {
    const s = (status || 'active').toLowerCase();
    if (s === 'active') return 'success';
    if (s === 'trial' || s === 'invited' || s === 'provisioning') return 'warning';
    if (s === 'suspended' || s === 'revoked' || s === 'provisioning_failed' || s === 'expired')
      return 'danger';
    return 'neutral';
  };

  const dynamicPageTitle = selectedTenant
    ? selectedTenant.name
    : tab === 'dashboard'
    ? 'Ringkasan platform'
    : tab === 'tenants'
    ? 'Lembaga'
    : tab === 'accounts'
    ? 'Akun & hak akses'
    : tab === 'plans'
    ? 'Pendaftaran & langganan'
    : tab === 'support'
    ? 'Sesi bantuan'
    : tab === 'audit'
    ? 'Audit & kesehatan sistem'
    : 'Pengaturan platform';

  const dynamicPageDescription = selectedTenant
    ? 'Kesiapan, pemakaian paket, akun, dan riwayat lembaga ini.'
    : tab === 'dashboard'
    ? 'Kondisi semua lembaga, hal yang perlu ditindaklanjuti, dan kesehatan sistem.'
    : tab === 'tenants'
    ? 'Semua lembaga pengguna, paket, pemakaian kuota, dan statusnya.'
    : tab === 'accounts'
    ? 'Semua akun di setiap lembaga beserta perannya.'
    : tab === 'plans'
    ? 'Setujui pendaftaran lembaga baru, catat pembayaran transfer, dan atur paket (batas santri & harga).'
    : tab === 'support'
    ? 'Akses sementara ke data lembaga untuk membantu admin. Setiap sesi wajib alasan, berbatas waktu, dan tercatat.'
    : tab === 'audit'
    ? 'Pemeriksaan kesehatan sistem dan riwayat tindakan di semua lembaga.'
    : 'Nilai bawaan untuk sesi bantuan, lembaga baru, dan undangan akun. Setiap perubahan tercatat di riwayat audit.';
  return { activeTab, activeSection, onNavigate, onNavigatePath, params, navigate, resolvedInitialTab, tab, setTab, selectedTenantId, setSelectedTenantId, myUserId, setMyUserId, searchTenant, setSearchTenant, filterStatus, setFilterStatus, filterPlan, setFilterPlan, searchAccount, setSearchAccount, filterAccountOrg, setFilterAccountOrg, filterAccountRole, setFilterAccountRole, filterAccountStatus, setFilterAccountStatus, selectedAccountDetail, setSelectedAccountDetail, filterSupportTenant, setFilterSupportTenant, filterSupportMode, setFilterSupportMode, filterSupportStatus, setFilterSupportStatus, filterSupportDate, setFilterSupportDate, nowTick, setNowTick, searchAudit, setSearchAudit, filterAuditTenant, setFilterAuditTenant, filterAuditRole, setFilterAuditRole, filterAuditAction, setFilterAuditAction, filterAuditDate, setFilterAuditDate, tenants, setTenants, paketDb, setPaketDb, accounts, setAccounts, supportSessions, setSupportSessions, auditLogs, setAuditLogs, healthChecks, setHealthChecks, lastHealthCheckAt, setLastHealthCheckAt, healthCheckError, setHealthCheckError, isCheckingHealth, setIsCheckingHealth, loading, setLoading, platformConfig, setPlatformConfig, savedPlatformConfig, setSavedPlatformConfig, isSavingSettings, setIsSavingSettings, settingsFeedback, setSettingsFeedback, isSettingsDirty, isProvisionModalOpen, setProvisionModalOpen, provisionError, setProvisionError, provisionForm, setProvisionForm, lastIssuedInviteInfo, setLastIssuedInviteInfo, isSubmitting, setIsSubmitting, isInviteAccountModalOpen, setInviteAccountModalOpen, inviteError, setInviteError, inviteAccountForm, setInviteAccountForm, planChangeModal, setPlanChangeModal, isSupportModalOpen, setSupportModalOpen, supportError, setSupportError, supportAcknowledge, setSupportAcknowledge, selectedTenantForSupport, setSelectedTenantForSupport, supportForm, setSupportForm, selectedAuditLog, setSelectedAuditLog, confirmAction, setConfirmAction, performNavigation, navigateToSection, openTenantDetail, closeTenantDetail, recordPlatformAuditLog, fetchPlatformData, runHealthDiagnostics, selectedTenant, filteredTenants, filteredAccounts, filteredSupportSessions, availableAuditActions, filteredAuditLogs, handleProvisionTenant, handleUpdateTenantLifecycle, handleUpdateTenantPlan, handleConfirmPlanChange, handleInvitePlatformOrTenantAccount, isOwnAccount, handleToggleAccountStatus, handleRevokeAccountAccess, handleStartSupportSession, handleRevokeSupportSession, handleSavePlatformSettings, totalAdmins, totalMusammi, totalSantriGlobal, activeTenantsCount, trialTenantsCount, provisioningTenantsCount, activeSupportSession, activeDbSupportSessions, activeDbSupportCount, effectiveActiveSupportCount, healthyProbesCount, attentionProbesCount, getPlanEntitlement, formatRemainingTime, focusTodayItems, statusTone, dynamicPageTitle, dynamicPageDescription, handleHapusLembaga, belumDisiapkanCount, kuotaSantri, tabLembaga, setTabLembaga, auditBatas, setAuditBatas };
}

export type PlatformConsolePageLogika = ReturnType<typeof usePlatformConsolePageLogika>;

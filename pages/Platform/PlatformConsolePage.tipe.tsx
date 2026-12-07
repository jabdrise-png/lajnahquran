// Dipisah dari PlatformConsolePage.logika.tsx (Fase 8 bagian 2).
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
import { usePlatformConsolePageLogikaBagian2 } from './PlatformConsolePage.logika-2';



export type PlatformSection =
  | 'dashboard'
  | 'tenants'
  | 'accounts'
  | 'plans'
  | 'support'
  | 'audit'
  | 'settings';

export interface TenantSetupState {
  hasActiveAcademicYear: boolean;
  hasAdminAssigned: boolean;
  hasMusammiRegistered: boolean;
  hasHalaqahCreated: boolean;
}

export interface TenantItem {
  id: string;
  name: string;
  slug: string;
  status:
    | 'provisioning'
    | 'provisioning_failed'
    | 'trial'
    | 'active'
    | 'suspended'
    | 'archived'
    | string;
  timezone: string;
  locale: string;
  plan_id: 'trial' | 'standard' | 'enterprise' | string;
  created_at?: string;
  adminCount: number;
  musammiCount: number;
  santriCount: number;
  halaqahCount: number;
  academicYearCount: number;
  activeAcademicYearName?: string;
  setupState: TenantSetupState;
}

export interface AccountGrantSummary {
  id: string;
  role: 'superadmin' | 'admin' | 'musammi' | 'pending' | 'unknown';
  rawRole: string;
  status: 'active' | 'invited' | 'suspended' | 'revoked' | 'expired';
  organizationId: string | null;
  organizationName: string;
  createdAt?: string;
  expiresAt?: string | null;
}

export interface AccountInvitationSummary {
  id: string;
  email: string;
  role: string;
  status: string;
  organizationId: string | null;
  expiresAt?: string | null;
  createdAt?: string;
  acceptedAt?: string | null;
}

export interface PlatformAccountItem {
  id: string;
  grantId: string | null;
  userId: string;
  fullName: string;
  email?: string;
  role: 'superadmin' | 'admin' | 'musammi' | 'pending' | 'unknown';
  rawRole: string;
  status: 'active' | 'invited' | 'suspended' | 'revoked' | 'expired';
  organizationId: string | null;
  organizationName: string;
  createdAt?: string;
  allGrants?: AccountGrantSummary[];
  invitationInfo?: AccountInvitationSummary | null;
}

export interface SupportSessionItem {
  id: string;
  organization_id: string;
  organization_name?: string;
  actor_id?: string | null;
  reason: string;
  mode: 'read_only' | 'read_write';
  started_at: string;
  expires_at: string;
  ended_at?: string | null;
}

export interface AuditLogItem {
  id: string;
  organization_id?: string | null;
  organization_name?: string;
  actor_id?: string | null;
  actor_role?: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  reason?: string;
  before_state?: any;
  after_state?: any;
  created_at: string;
}

export interface HealthCheckResult {
  key: string;
  label: string;
  category: 'Database' | 'Schema V2' | 'Serverless API' | 'Security';
  status: 'healthy' | 'degraded' | 'missing';
  latencyMs?: number;
  detail: string;
  checkedAt?: string;
}

export interface SaaSPlanDefinition {
  id: 'trial' | 'standard' | 'enterprise';
  name: string;
  tagline: string;
  maxStudents: number;
  maxMusammi: number;
  maxHalaqah: number;
  auditRetentionDays: number;
  features: string[];
}

export const SAAS_PLANS: SaaSPlanDefinition[] = [
  {
    id: 'trial',
    name: 'Trial / Evaluasi Lembaga',
    tagline: 'Untuk uji coba kurikulum dan evaluasi kesiapan sistem ma\'had baru.',
    maxStudents: 50,
    maxMusammi: 5,
    maxHalaqah: 5,
    auditRetentionDays: 30,
    features: [
      'Isolasi Multi-Tenant (organization_id)',
      'Sesi Halaqah, Absensi Batch & Ledger Setoran',
      '1 Tahun Ajaran Aktif',
      'Audit Log Standar (30 Hari)',
    ],
  },
  {
    id: 'standard',
    name: 'Standard Ma\'had',
    tagline: 'Paket operasional lengkap untuk pondok pesantren dan ma\'had tahfidz.',
    maxStudents: 500,
    maxMusammi: 50,
    maxHalaqah: 50,
    auditRetentionDays: 365,
    features: [
      'Semua fitur Trial + Multi Tahun Ajaran',
      'Rubrik Penilaian Berversi & Ujian Remedial',
      'Penerbitan Snapshot Raport Immutable & Amendment',
      'Integrasi Server-Side Telegram & WhatsApp Gateway',
      'Retensi Audit Log 1 Tahun',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise Yayasan / Multi-Kampus',
    tagline: 'Kapasitas penuh dengan dukungan SLA prioritas dan retensi audit jangka panjang.',
    maxStudents: 5000,
    maxMusammi: 500,
    maxHalaqah: 500,
    auditRetentionDays: 1825,
    features: [
      'Kapasitas hingga 5.000 Santri & 500 Musammi per Tenant',
      'Semua fitur Standard Ma\'had',
      'Support Access Session (Break-Glass) Teraudit Penuh',
      'Retensi Audit Log & Arsip Snapshot Raport 5 Tahun',
      'Prioritas Webhook & Ekspor Data Analitik',
    ],
  },
];

export const SensitiveKeyPattern = /password|secret|token|api_key|apikey|authorization|hash/i;

export function sanitizeAuditPayload(value: any): any {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitizeAuditPayload);
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SensitiveKeyPattern.test(k)) {
        out[k] = '[REDACTED_SECRET]';
      } else {
        out[k] = sanitizeAuditPayload(v);
      }
    }
    return out;
  }
  return value;
}

export interface PlatformConsolePageProps {
  activeTab?: PlatformSection;
  activeSection?: PlatformSection;
  onNavigate?: (page: Page) => void;
  onNavigatePath?: (path: string) => void;
}

/** Fase 8b: label status untuk tampilan (bahasa Indonesia). Nilai di database tetap kode Inggris. */
export const labelStatus = (status?: string | null): string => {
  const k = String(status || '').toLowerCase();
  const peta: Record<string, string> = {
    active: 'AKTIF', suspended: 'DITANGGUHKAN', invited: 'DIUNDANG', revoked: 'DICABUT', expired: 'KEDALUWARSA',
    provisioning: 'DISIAPKAN', provisioning_failed: 'GAGAL DIBUAT', archived: 'DIARSIPKAN', trial: 'UJI COBA',
    pending: 'MENUNGGU', accepted: 'DITERIMA', ended: 'SELESAI', superadmin: 'SUPERADMIN', admin: 'ADMIN', musammi: "MUSAMMI'", system: 'SISTEM',
  };
  return peta[k] || k.toUpperCase();
};

// ============================================================================
// Paket 7 · label & status turunan Konsol Platform (bahasa Indonesia)
// ============================================================================

/** Jumlah langkah kesiapan yang sudah terpenuhi (0–4). */
export const jumlahSiap = (t: TenantItem): number =>
  [t.setupState.hasActiveAcademicYear, t.setupState.hasAdminAssigned, t.setupState.hasMusammiRegistered, t.setupState.hasHalaqahCreated].filter(Boolean).length;

/** Langkah kesiapan yang belum terpenuhi. */
export const langkahKurang = (t: TenantItem): string[] => {
  const kurang: string[] = [];
  if (!t.setupState.hasAdminAssigned) kurang.push('Admin');
  if (!t.setupState.hasActiveAcademicYear) kurang.push('Tahun ajaran');
  if (!t.setupState.hasMusammiRegistered) kurang.push('Musammi');
  if (!t.setupState.hasHalaqahCreated) kurang.push('Halaqah');
  return kurang;
};

/** "Belum disiapkan": tanpa admin dan tanpa tahun ajaran aktif (status di database tidak diubah). */
export const belumDisiapkan = (t: TenantItem): boolean =>
  !t.setupState.hasAdminAssigned && !t.setupState.hasActiveAcademicYear && !['suspended', 'archived'].includes(String(t.status));

/** Lembaga yang benar-benar kosong boleh dihapus permanen (diperiksa ulang di server). */
export const lembagaKosong = (t: TenantItem): boolean =>
  t.santriCount === 0 && t.musammiCount === 0 && t.halaqahCount === 0 && t.adminCount === 0;

const STATUS_MENTAH: Record<string, string> = {
  active: 'Aktif', suspended: 'Ditangguhkan', archived: 'Diarsipkan', trial: 'Aktif',
  provisioning: 'Sedang dibuat', provisioning_failed: 'Gagal dibuat',
  invited: 'Diundang', revoked: 'Dicabut', expired: 'Kedaluwarsa', pending: 'Menunggu',
};
export const labelStatusMentah = (s?: string | null): string => STATUS_MENTAH[String(s || 'active').toLowerCase()] || String(s || '-');

/** Label status lembaga untuk layar (memakai status turunan "Belum disiapkan"). */
export const labelStatusLembaga = (t: TenantItem): string => (belumDisiapkan(t) ? 'Belum disiapkan' : labelStatusMentah(t.status));

export const labelModeBantuan = (mode?: string | null): string =>
  mode === 'read_write' || mode === 'controlled_write' ? 'Boleh ubah terbatas' : 'Hanya lihat';

export const labelPeranAkun = (role?: string | null): string =>
  ({ superadmin: 'Superadmin', admin: 'Admin lembaga', musammi: "Musammi'", pending: 'Menunggu persetujuan' } as Record<string, string>)[String(role || '')] || String(role || '-');

/** Kode aktivitas audit → kalimat yang mudah dibaca. */
const AKSI_AUDIT: [RegExp, string][] = [
  [/^UPDATE_INTEGRATION_SECRETS$/i, 'Mengubah pengaturan Telegram'],
  [/^record_attendance$/i, 'Menyimpan absensi'],
  [/^cms\.landing_page\.published$/i, 'Menerbitkan halaman depan'],
  [/^cms\.landing_page\.draft_saved$/i, 'Menyimpan draf halaman depan'],
  [/^(start_support_session|support_session\.started)$/i, 'Membuka sesi bantuan'],
  [/^(end_support_session|support_session\.(ended|revoked))$/i, 'Mengakhiri sesi bantuan'],
  [/^tenant\.status_changed\.(\w+)$/i, 'Mengubah status lembaga'],
  [/^tenant\.plan_changed/i, 'Mengubah paket lembaga'],
  [/^tenant\.(provisioned|created)/i, 'Membuat lembaga'],
  [/^tenant\.deleted$/i, 'Menghapus lembaga kosong'],
  [/^platform\.settings/i, 'Mengubah pengaturan platform'],
  [/invit/i, 'Mengundang akun'],
  [/revoke/i, 'Mencabut akses akun'],
  [/suspend/i, 'Menangguhkan akun'],
  [/setoran|recitation/i, 'Mencatat setoran'],
  [/attendance|absensi/i, 'Mengubah absensi'],
];
export const labelAksiAudit = (action?: string | null): string => {
  const a = String(action || '');
  const hit = AKSI_AUDIT.find(([re]) => re.test(a));
  if (hit) return hit[1];
  return a.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\w/, (c) => c.toUpperCase()) || '-';
};

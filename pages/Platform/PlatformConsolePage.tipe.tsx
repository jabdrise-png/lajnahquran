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
  role: 'superadmin' | 'admin' | 'musammi' | 'wali_kelas' | 'pending' | 'unknown';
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
  role: 'superadmin' | 'admin' | 'musammi' | 'wali_kelas' | 'pending' | 'unknown';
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
      'Kapasitas hingga 5.000 Santri & 500 Musammi\' per Tenant',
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
    active: 'Aktif', suspended: 'Ditangguhkan', invited: 'Diundang', revoked: 'Dicabut', expired: 'Kedaluwarsa',
    provisioning: 'Sedang dibuat', provisioning_failed: 'Gagal dibuat', archived: 'Diarsipkan', trial: 'Uji coba',
    pending: 'Menunggu', accepted: 'Diterima', ended: 'Selesai', superadmin: 'Superadmin', admin: 'Admin', musammi: "Musammi'", system: 'Sistem',
  };
  return peta[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ') : '-');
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
  [/^TELEGRAM_LINKED$/i, 'Wali menautkan Telegram'],
  [/^TELEGRAM_UNLINKED$/i, 'Memutus tautan Telegram wali'],
  [/^TELEGRAM_CODE_REGENERATED$/i, 'Membuat ulang kode Telegram'],
  [/^TELEGRAM_LINK_INVALID_FORMAT$/i, 'Kode Telegram tidak valid'],
  [/^CREATE_ANNOUNCEMENT$/i, 'Membuat pengumuman'],
  [/^UPDATE_ANNOUNCEMENT$/i, 'Mengubah pengumuman'],
  [/^DELETE_ANNOUNCEMENT$/i, 'Menghapus pengumuman'],
  [/^UPDATE_ORGANIZATION_PROFILE$/i, 'Mengubah profil lembaga'],
  [/^PUBLISH_TARGET_PLAN_VERSION$/i, 'Menerbitkan rencana target'],
  [/^PUBLISH_RUBRIC_VERSION$/i, 'Menerbitkan rubrik ujian'],
  [/^record_exam_attempt$/i, 'Mencatat nilai ujian'],
  [/^record_remedial_exam$/i, 'Mencatat nilai remedial'],
  [/^correct_exam_attempt$/i, 'Mengoreksi nilai ujian'],
  [/^void_exam_attempt$/i, 'Membatalkan nilai ujian'],
  [/^publish_report_card$/i, 'Menerbitkan raport'],
  [/^amend_report_card$/i, 'Menerbitkan amandemen raport'],
  [/^submit_period_form$/i, 'Mengirim formulir evaluasi'],
  [/^correct_period_form$/i, 'Mengoreksi formulir evaluasi'],
  [/^reopen_period_form$/i, 'Membuka kembali formulir evaluasi'],
  [/^delete_evaluation_period$/i, 'Menghapus periode evaluasi'],
  [/^close_academic_year$/i, 'Menutup tahun ajaran'],
  [/^close_semester$/i, 'Menutup semester'],
  [/^set_recording_mode$/i, 'Mengubah mode pencatatan halaqah'],
  [/^open_session$/i, 'Membuka sesi halaqah'],
  [/^(save_attendance_batch|record_attendance|update_attendance)$/i, 'Menyimpan absensi'],
  [/^correct_attendance$/i, 'Mengoreksi absensi'],
  [/^delete_attendance$/i, 'Menghapus absensi'],
  [/^create_recitation$/i, 'Mencatat setoran'],
  [/^correct_recitation$/i, 'Mengoreksi setoran'],
  [/^void_recitation$/i, 'Membatalkan setoran'],
  [/^mutasi$/i, 'Memindahkan santri (mutasi)'],
  [/^pendaftaran\.setujui$/i, 'Menyetujui pendaftaran lembaga'],
  [/^pendaftaran\.tolak$/i, 'Menolak pendaftaran lembaga'],
  [/^pembayaran\.catat$/i, 'Mencatat pembayaran'],
  [/^pembayaran\.batal$/i, 'Membatalkan pembayaran'],
  [/^paket\.simpan$/i, 'Mengubah paket langganan'],
  [/^invitation\.accepted$/i, 'Menerima undangan akun'],
  [/^tenant\.provisioning_retried$/i, 'Mengulang pembuatan lembaga'],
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
  return a.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) || '-';
};

/** Jenis data pada catatan audit → nama yang mudah dibaca. */
const DATA_AUDIT: Record<string, string> = {
  attendance_records: 'Absensi santri', musammi_attendance_records: "Absensi musammi'", attendance: 'Absensi',
  recitation_entries: 'Setoran', setoran_harian: 'Setoran', halaqah_sessions: 'Sesi halaqah', halaqah: 'Halaqah',
  santri: 'Santri', musammi: "Musammi'", organizations: 'Lembaga', organization: 'Lembaga', tenant: 'Lembaga',
  access_grants: 'Hak akses', profiles: 'Akun', invitations: 'Undangan', support_access_sessions: 'Sesi bantuan',
  support_session: 'Sesi bantuan', informasi: 'Pengumuman', announcement: 'Pengumuman', exam_attempts: 'Nilai ujian',
  report_cards: 'Raport', period_forms: 'Formulir evaluasi', evaluation_periods: 'Periode evaluasi',
  target_plans: 'Rencana target', target_plan_versions: 'Rencana target', exam_rubrics: 'Rubrik ujian',
  telegram_settings: 'Pengaturan Telegram', integration_secrets: 'Integrasi', platform_settings: 'Pengaturan platform',
  landing_page: 'Halaman depan', cms: 'Halaman depan', academic_years: 'Tahun ajaran', paket: 'Paket langganan',
  pendaftaran: 'Pendaftaran', pembayaran: 'Pembayaran', student_enrollments: 'Kelas santri',
};
export const labelDataAudit = (resource?: string | null): string => {
  const r = String(resource || '').trim();
  if (!r) return '-';
  const k = r.toLowerCase();
  if (DATA_AUDIT[k]) return DATA_AUDIT[k];
  const awal = Object.keys(DATA_AUDIT).find((x) => k.startsWith(`${x}.`) || k.startsWith(`${x}_`));
  return awal ? DATA_AUDIT[awal] : r.replace(/[._]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

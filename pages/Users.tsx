import React, { useState, useEffect } from 'react';
import Modal from '../components/Modal';
import { supabase } from '../lib/supabaseClient';
import { Trash2, Search, Building, Plus, Edit, User, Mail, KeyRound, CheckCircle, Copy, Hash } from 'lucide-react';
import { NotificationStore } from '../lib/NotificationStore';
import { ConfirmDialog, PageHeader } from '../components/ui/SaaSPrimitives';
import { resolveTenantContext } from '../lib/permissions';
import { bolehKelolaAkses } from '../lib/aksesPengguna';
import { useAcademicYear } from '../lib/AcademicYearContext';
import { muatDataTaut, sinkronWali, perlunyaTaut, type DataTaut } from '../lib/tautAkun';
import PilihTautAkun from '../components/PilihTautAkun';

/** Paket 17: label peran yang benar (dulu peran selain Musammi' tampil sebagai "Admin Lembaga"). */
const LABEL_PERAN: Record<string, string> = { admin: 'Admin Lembaga', musammi: "Musammi'", wali_kelas: 'Wali Kelas', superadmin: 'Superadmin platform', super_admin: 'Superadmin platform' };

interface UserProfile {
    id: string;
    full_name: string;
    email: string | null;
    role: string;
    grant_id?: string | null;
    grant_status?: 'active' | 'invited' | 'suspended' | 'revoked' | 'expired';
    /** Fase 2: semua grant pengguna di lembaganya (satu akun bisa Admin + Musammi') */
    grants?: { id: string; role: string; status: string }[];
    organization_id: string;
    organizations: {
        name: string;
        id: string;
    } | null;
}

interface Organization {
    id: string;
    name: string;
}

const Users: React.FC = () => {
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [organizations, setOrganizations] = useState<Organization[]>([]);
    const [currentUser, setCurrentUser] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    // Paket 17: data untuk menautkan akun (Musammi' & Wali Kelas tahun ajaran terpilih)
    const { selectedAcademicYear } = useAcademicYear();
    const [dataMusammi, setDataMusammi] = useState<DataTaut[]>([]);
    const [dataWali, setDataWali] = useState<DataTaut[]>([]);
    const [tautId, setTautId] = useState<string>('');
    
    // Modal & Form State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null); // For editing
    const [confirmApproveTarget, setConfirmApproveTarget] = useState<{ id: string; name: string } | null>(null);
    const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{ id: string; name: string; status?: string; grantId?: string | null } | null>(null);
    const [lastIssuedInvite, setLastIssuedInvite] = useState<{ email: string; invitePath: string; temporaryPassword?: string | null } | null>(null);
    
    // Form Data
    const [creationType, setCreationType] = useState<'new_org' | 'existing_org'>('new_org');
    // Fase 2: peran yang dicentang di modal edit (satu akun boleh Admin + Musammi')
    const [formRoles, setFormRoles] = useState<string[]>([]);
    const [formData, setFormData] = useState({
        email: '',
        password: '',
        fullName: '',
        mahadName: '',
        targetOrgId: '', // For existing org
        role: 'admin' // default
    });

    const fetchData = async () => {
        setLoading(true);
        try {
            const ctx = await resolveTenantContext(supabase);
            let currentProfile: any = null;
            if (ctx.userId && ctx.isAuthorized) {
                currentProfile = {
                    id: ctx.userId,
                    role: ctx.isSuperAdmin ? 'super_admin' : ctx.effectiveRole,
                    organization_id: ctx.organizationId,
                };
                setCurrentUser(currentProfile);
            } else {
                setCurrentUser(null);
                setUsers([]);
                setLoading(false);
                return;
            }
            // Fetch Users
            let query = supabase
                .from('profiles')
                .select(`
                    id,
                    organization_id,
                    full_name,
                    email,
                    role,
                    organizations ( id, name )
                `)
                .order('role', { ascending: false });
            if (currentProfile && currentProfile.role !== 'super_admin' && currentProfile.role !== 'superadmin') {
                query = query.eq('organization_id', currentProfile.organization_id);
            }
            const { data: userData, error: userError } = await query;
            if (userError) throw userError;
            // Ambil status access_grants otoritatif
            let grantsMap = new Map<string, { id: string; role: string; status: string; expires_at?: string | null }>();
            const grantsByUserOrg = new Map<string, { id: string; role: string; status: string }[]>();
            try {
                let gQuery = (supabase as any)
                    .from('access_grants')
                    .select('id, user_id, organization_id, role, status, expires_at');
                if (currentProfile && currentProfile.role !== 'super_admin' && currentProfile.role !== 'superadmin' && currentProfile.organization_id) {
                    gQuery = gQuery.eq('organization_id', currentProfile.organization_id);
                }
                const { data: gRows } = await gQuery;
                if (Array.isArray(gRows)) {
                    for (const g of gRows as any[]) {
                        const key = `${g.user_id}:${g.organization_id || 'global'}`;
                        grantsByUserOrg.set(key, [...(grantsByUserOrg.get(key) || []), g]);
                        // Grant utama baris = peran aktif tertinggi (admin sebelum musammi)
                        const prev = grantsMap.get(key) as any;
                        const rank = (x: any) => (x?.status === 'active' ? 0 : 10) + (x?.role === 'superadmin' ? 0 : x?.role === 'admin' ? 1 : 2);
                        if (!prev || rank(g) < rank(prev)) grantsMap.set(key, g);
                        if (!grantsMap.has(g.user_id)) {
                            grantsMap.set(g.user_id, g);
                        }
                    }
                }
            } catch {
                // fallback jika tabel access_grants belum ada
            }
            const enrichedUsers = ((userData as unknown as UserProfile[]) || []).map((u) => {
                const g = grantsMap.get(`${u.id}:${u.organization_id || 'global'}`) || grantsMap.get(u.id);
                let grantStatus: UserProfile['grant_status'] =
                    u.role === 'pending' ? 'invited' : 'active';
                if (g) {
                    const isExp = g.expires_at && new Date(g.expires_at).getTime() <= Date.now();
                    grantStatus = isExp && g.status === 'invited' ? 'expired' : (g.status as any);
                }
                return {
                    ...u,
                    role: g?.role === 'superadmin' ? 'super_admin' : g?.role || u.role,
                    grant_id: g?.id || null,
                    grant_status: grantStatus,
                    grants: grantsByUserOrg.get(`${u.id}:${u.organization_id || 'global'}`) || [],
                };
            });
            // Manual sort to put 'pending' / 'invited' at top
            const sortedData = enrichedUsers.sort((a, b) => {
                const aPending = a.role === 'pending' || a.grant_status === 'invited';
                const bPending = b.role === 'pending' || b.grant_status === 'invited';
                if (aPending && !bPending) return -1;
                if (!aPending && bPending) return 1;
                return 0;
            });
            setUsers(sortedData);
            // Fetch Organizations (For Dropdown)
            const { data: orgData, error: orgError } = await supabase
                .from('organizations')
                .select('id, name')
                .order('name');
            if (!orgError && orgData) {
                setOrganizations(orgData);
            }
            // Paket 17: baris Musammi' & Wali Kelas (untuk tautan akun dan tanda "belum tertaut")
            const orgTaut = currentProfile?.organization_id;
            if (orgTaut && selectedAcademicYear?.id) {
                const t = await muatDataTaut(orgTaut, selectedAcademicYear.id);
                setDataMusammi(t.musammi);
                setDataWali(t.wali);
            }
        } catch (error: any) {
            console.error("Error fetching data:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [selectedAcademicYear?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    /** Akun berperan Musammi'/Wali Kelas yang belum tertaut ke datanya → belum bisa melihat santri. */
    const belumTertaut = (u: UserProfile) => perlunyaTaut(u.id, u.grants || [], dataMusammi, dataWali);
    // BUG-04/05: siapa boleh mengubah grant baris ini? (aturan di lib/aksesPengguna.ts)
    const canManageGrant = (user: UserProfile): boolean => bolehKelolaAkses(currentUser, user);
    const handleApproveUser = (id: string, name: string) => {
        setConfirmApproveTarget({ id, name });
    };

    const executeApproveUser = async () => {
        if (!confirmApproveTarget) return;
        const { id, name } = confirmApproveTarget;
        setConfirmApproveTarget(null);
        try {
            const targetUser = users.find((u) => u.id === id);
            const isSuperCaller = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
            const approvedRole = isSuperCaller ? 'admin' : 'musammi';
            const targetOrgId = isSuperCaller
                ? targetUser?.organization_id
                : currentUser?.organization_id;
            if (!targetOrgId) {
                throw new Error('Organisasi pengguna tidak valid.');
            }
            // Gunakan fungsi server-side khusus rpc_manage_access_grant yang memverifikasi aktor
            const { error: rpcError } = await (supabase as any).rpc('rpc_manage_access_grant', {
                p_grant_id: null,
                p_target_user_id: id,
                p_organization_id: targetOrgId,
                p_role: approvedRole,
                p_status: 'active',
                p_reason: `Aktivasi akun oleh ${isSuperCaller ? 'Superadmin' : 'Admin Lembaga'}`,
            });
            if (rpcError) {
                throw rpcError;
            }
            NotificationStore.addNotification(
                `Pengguna ${name} telah diaktifkan sebagai ${approvedRole === 'admin' ? 'Admin Lembaga' : 'Musammi'}.`,
                'success'
            );
            fetchData();
        } catch (e: any) {
            NotificationStore.addNotification(`Gagal: ${e.message}`, 'error');
        }
    };

    const handleDeleteUser = (user: UserProfile) => {
        setConfirmDeleteTarget({
            id: user.id,
            name: user.full_name,
            status: user.grant_status,
            grantId: user.grant_id || null,
        });
    };

    const executeDeleteUser = async () => {
        if (!confirmDeleteTarget) return;
        const { id, name, status, grantId } = confirmDeleteTarget;
        setConfirmDeleteTarget(null);
        try {
            const targetUser = users.find((u) => u.id === id);
            const isSuperCaller = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
            const targetOrgId = isSuperCaller ? targetUser?.organization_id : currentUser?.organization_id;
            // FASE 2 INVARIANT: Jangan pernah melakukan DELETE pada tabel profiles agar histori akademik & audit log tetap utuh.
            // Gunakan rpc_revoke_invitation (untuk status invited) atau rpc_manage_access_grant (status = 'revoked').
            if (status === 'invited') {
                const { error: revErr } = await (supabase as any).rpc('rpc_revoke_invitation', {
                    p_invitation_id: null,
                    p_grant_id: grantId || null,
                    p_reason: `Undangan ${name} dibatalkan melalui Manajemen Users`,
                });
                if (revErr) throw revErr;
            } else {
                const targetRole =
                    targetUser?.role === 'super_admin' || targetUser?.role === 'superadmin'
                        ? 'superadmin'
                        : targetUser?.role === 'admin'
                        ? 'admin'
                        : 'musammi';
                const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
                    p_grant_id: grantId || null,
                    p_target_user_id: id,
                    p_organization_id: targetRole === 'superadmin' ? null : targetOrgId,
                    p_role: targetRole,
                    p_status: 'revoked',
                    p_reason: `Pencabutan hak akses pengguna (${name}) tanpa menghapus histori`,
                });
                if (rpcErr) throw rpcErr;
            }
            NotificationStore.addNotification(
                `Hak akses ${name} berhasil dicabut (REVOKED). Data historis tetap terjaga.`,
                'success'
            );
            fetchData();
        } catch (e: any) {
            NotificationStore.addNotification(`Gagal mencabut akses: ${e.message}`, 'error');
        }
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        NotificationStore.addNotification('ID Organisasi disalin: ' + text, 'info');
    };

    const openAddModal = () => {
        setModalMode('add');
        if (currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin') {
            setCreationType('new_org');
            setFormData({ email: '', password: '', fullName: '', mahadName: '', targetOrgId: '', role: 'admin' });
        } else {
            setCreationType('existing_org');
            setFormData({ email: '', password: '', fullName: '', mahadName: '', targetOrgId: currentUser?.organization_id || '', role: 'musammi' });
        }
        setTautId('');
        setIsModalOpen(true);
    };

    const openEditModal = (user: UserProfile) => {
        setModalMode('edit');
        setCurrentUserId(user.id);
        setFormRoles((user.grants || []).filter(g => g.status === 'active' && g.role !== 'superadmin').map(g => g.role));
        setFormData({
            email: user.email || '',
            password: '', // Password unused in edit
            fullName: user.full_name || '',
            mahadName: user.organizations?.name || '',
            targetOrgId: user.organization_id || '',
            role: user.role || 'musammi'
        });
        setTautId(String(dataWali.find((w) => w.user_id === user.id)?.id || ''));
        setIsModalOpen(true);
    };

    const handleSubmit = async () => {
        // Validation
        if (!formData.fullName) {
            NotificationStore.addNotification("Nama Lengkap wajib diisi.", "error");
            return;
        }
        if (modalMode === 'add') {
            if (!formData.email) {
                NotificationStore.addNotification("Email wajib diisi untuk user baru.", "error");
                return;
            }
            if (formData.password && formData.password.trim().length > 0 && formData.password.trim().length < 8) {
                NotificationStore.addNotification("Password minimal 8 karakter (atau kosongkan untuk sandi sementara otomatis).", "error");
                return;
            }
            if (creationType === 'new_org' && !formData.mahadName) {
                NotificationStore.addNotification("Nama Ma'had wajib diisi untuk pembuatan Ma'had baru.", "error");
                return;
            }
            if (creationType === 'existing_org' && !formData.targetOrgId) {
                NotificationStore.addNotification("Silakan pilih Ma'had yang sudah ada.", "error");
                return;
            }
        } else {
            // Edit Mode Validation
            if (!formData.mahadName && modalMode === 'edit') {
                 NotificationStore.addNotification("Nama Ma'had tidak boleh kosong.", "error");
                 return;
            }
        }
        setIsSubmitting(true);
        try {
            if (modalMode === 'add') {
                // --- ADD NEW USER FLOW (Murni Serverless /api/invitations tanpa signUp anonim + setTimeout di browser) ---
                const { data: { session } } = await supabase.auth.getSession();
                const token = session?.access_token;
                if (!token) {
                    throw new Error('Sesi autentikasi tidak ditemukan. Silakan muat ulang halaman dan login kembali.');
                }
                let targetOrganizationId = formData.targetOrgId || currentUser?.organization_id || '';
                const isSuperCaller = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
                const isNewTenantProvisioning = creationType === 'new_org' && isSuperCaller;
                if (isNewTenantProvisioning) {
                    const slug = formData.mahadName
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/(^-|-$)/g, '');
                    const { data: rpcOrg, error: rpcOrgErr } = await (supabase as any).rpc(
                        'rpc_create_tenant_with_admin',
                        {
                            p_name: formData.mahadName.trim(),
                            p_slug: slug,
                            p_timezone: 'Asia/Jakarta',
                            p_plan_id: 'standard',
                            p_status: 'provisioning',
                        }
                    );
                    if (rpcOrgErr || !rpcOrg?.id) {
                        throw rpcOrgErr || new Error('Gagal menyiapkan tenant organisasi baru.');
                    }
                    targetOrganizationId = rpcOrg.id;
                }
                if (!targetOrganizationId) {
                    throw new Error("Organisasi tujuan wajib dipilih.");
                }
                const effectiveRequestedRole = !isSuperCaller
                    ? (formData.role === 'wali_kelas' ? 'wali_kelas' : 'musammi')
                    : formData.role === 'super_admin'
                    ? 'superadmin'
                    : formData.role;
                if (effectiveRequestedRole === 'wali_kelas' && !tautId) {
                    throw new Error('Pilih data wali kelas yang akan memakai akun ini.');
                }
                const resp = await fetch('/api/invitations', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        email: formData.email.trim(),
                        password: formData.password.trim() || undefined,
                        fullName: formData.fullName.trim(),
                        role: effectiveRequestedRole,
                        organizationId: targetOrganizationId,
                        mahadName: formData.mahadName.trim() || undefined,
                        isTenantProvisioning: isNewTenantProvisioning,
                        waliKelasId: effectiveRequestedRole === 'wali_kelas' ? Number(tautId) : undefined,
                        musammiId: effectiveRequestedRole === 'musammi' && tautId ? Number(tautId) : undefined,
                    })
                });
                const result = await resp.json().catch(() => ({}));
                if (!resp.ok) {
                    if (isNewTenantProvisioning && targetOrganizationId) {
                        try {
                            await (supabase as any).rpc('rpc_mark_tenant_provisioning_status', {
                                p_organization_id: targetOrganizationId,
                                p_status: 'provisioning_failed',
                                p_reason: result?.error || 'Undangan Admin gagal',
                            });
                        } catch {
                            // ignore fallback
                        }
                    }
                    throw new Error(result?.error || `Gagal membuat undangan melalui endpoint serverless (/api/invitations status ${resp.status}).`);
                }

                setLastIssuedInvite({
                    email: formData.email.trim().toLowerCase(),
                    invitePath: result?.inviteAcceptPath || `/invite?email=${encodeURIComponent(formData.email.trim().toLowerCase())}&org=${targetOrganizationId}`,
                    temporaryPassword: result?.temporaryPassword || null,
                });
                NotificationStore.addNotification(
                    `Undangan untuk ${formData.fullName} berhasil diterbitkan. Pengguna wajib mengonfirmasi tautan /invite agar akun aktif.`,
                    'success'
                );

            } else {
                // --- EDIT USER FLOW ---
                if (!currentUserId) return;
                const userToEdit = users.find(u => u.id === currentUserId);
                if (!userToEdit) return;

                const isSuperCaller = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
                const targetRole = !isSuperCaller
                    ? 'musammi'
                    : formData.role === 'super_admin'
                    ? 'superadmin'
                    : formData.role;

                // 1. Update identitas profil (non-otorisasi) pada profiles
                let profileUpdateQuery = supabase
                    .from('profiles')
                    .update({ 
                        full_name: formData.fullName
                    })
                    .eq('id', currentUserId);
                if (currentUser && !isSuperCaller && currentUser.organization_id) {
                    profileUpdateQuery = profileUpdateQuery.eq('organization_id', currentUser.organization_id);
                }
                const { error: profileError } = await profileUpdateQuery;
                if (profileError) throw profileError;

                // 2. Peran (Fase 2: multi-peran). Setiap perubahan lewat rpc_manage_access_grant;
                //    server menolak perubahan yang tidak sah (akun sendiri, Admin mengubah Admin/Superadmin).
                const isEditingSelf = currentUserId === currentUser?.id;
                const targetOrgId = isSuperCaller ? userToEdit.organization_id : currentUser?.organization_id;
                if (targetRole === 'superadmin' && isSuperCaller && !isEditingSelf) {
                    const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
                        p_grant_id: null, p_target_user_id: currentUserId, p_organization_id: null,
                        p_role: 'superadmin', p_status: 'active', p_reason: `Penetapan Superadmin (${formData.fullName})`,
                    });
                    if (rpcErr) throw rpcErr;
                } else if (targetOrgId) {
                    const activeNow = (userToEdit.grants || []).filter(g => g.status === 'active' && g.role !== 'superadmin');
                    const manageable = (role: string) => isSuperCaller ? true : role === 'musammi' || role === 'wali_kelas';
                    if (formRoles.includes('wali_kelas') && !tautId) {
                        throw new Error('Pilih kelas yang diwalikan akun ini.');
                    }
                    const toAdd = formRoles.filter(r => !activeNow.some(g => g.role === r) && manageable(r));
                    const toRemove = isEditingSelf ? [] : activeNow.filter(g => !formRoles.includes(g.role) && manageable(g.role));
                    if (!isEditingSelf && formRoles.length === 0) {
                        throw new Error('Pilih minimal satu peran. Untuk menonaktifkan akun, gunakan tombol Cabut Akses.');
                    }
                    for (const role of toAdd) {
                        // Admin hanya boleh menambah peran Musammi' untuk dirinya sendiri
                        if (isEditingSelf && role !== 'musammi') continue;
                        const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
                            p_grant_id: null, p_target_user_id: currentUserId, p_organization_id: targetOrgId,
                            p_role: role, p_status: 'active', p_reason: `Penambahan peran ${role} (${formData.fullName})`,
                        });
                        if (rpcErr) throw rpcErr;
                    }
                    for (const g of toRemove) {
                        const { error: rpcErr } = await (supabase as any).rpc('rpc_manage_access_grant', {
                            p_grant_id: g.id, p_target_user_id: currentUserId, p_organization_id: targetOrgId,
                            p_role: g.role, p_status: 'revoked', p_reason: `Pencabutan peran ${g.role} (${formData.fullName})`,
                        });
                        if (rpcErr) throw rpcErr;
                    }
                }

                // 2b. Paket 17: tautkan akun ke data wali kelas (lepas dari kelas lama bila diganti / perannya dicabut)
                if (targetOrgId && !isEditingSelf) await sinkronWali(dataWali, currentUserId!, targetOrgId, formRoles.includes('wali_kelas') ? tautId : null,
                    (userToEdit.grants || []).some((g) => g.role === 'wali_kelas' && g.status === 'active'));

                // 3. Update Org Name (Only if super_admin and org name actually changed)
                if (isSuperCaller && userToEdit.organization_id && formData.mahadName && formData.mahadName !== userToEdit.organizations?.name) {
                    const { error: orgError } = await supabase
                        .from('organizations')
                        .update({ name: formData.mahadName })
                        .eq('id', userToEdit.organization_id);
                    if (orgError) throw orgError;
                }
                
                NotificationStore.addNotification(`Profil dan hak akses ${formData.fullName} berhasil diperbarui.`, 'success');
            }

            setIsModalOpen(false);
            await fetchData(); // Force Refresh

        } catch (e: any) {
            console.error(e);
            NotificationStore.addNotification(`Gagal: ${e.message}`, 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    // UI v2: kolom lembaga hanya berguna bagi Superadmin (akun lembaga isinya sama di setiap baris).
    const lihatLembaga = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
    const filteredUsers = users.filter(u => 
        (u.full_name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
        (u.email?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
        (u.organizations?.name?.toLowerCase() || '').includes(searchTerm.toLowerCase())
    );

    return (
        <div className="space-y-5 pb-12">
            <PageHeader
                title="Akses & Undangan"
                description="Siapa saja yang bisa masuk ke aplikasi lembaga ini, perannya, dan undangan yang masih berjalan."
                actions={
                    ['super_admin', 'admin', 'admin_mahad'].includes(currentUser?.role) ? (
                        <button
                            type="button"
                            onClick={openAddModal}
                            className="btn btn-primary"
                        >
                            <Plus size={16} /> Undang Pengguna Baru
                        </button>
                    ) : undefined
                }
            />
            {lastIssuedInvite && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                        <div className="font-semibold text-blue-950">
                            Tautan Aktivasi Undangan Sekali Pakai ({lastIssuedInvite.email})
                        </div>
                        <div className="font-mono text-xs text-blue-900 break-all">
                            {window.location.origin}{lastIssuedInvite.invitePath}
                        </div>
                        {lastIssuedInvite.temporaryPassword && (
                            <div className="text-slate-700">
                                Kode Verifikasi Undangan: <span className="font-mono font-semibold text-slate-900">{lastIssuedInvite.temporaryPassword}</span>
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                navigator.clipboard.writeText(`${window.location.origin}${lastIssuedInvite.invitePath}`);
                                NotificationStore.addNotification('Tautan undangan disalin.', 'info');
                            }}
                            className="btn btn-primary btn-sm"
                        >
                            Salin Tautan /invite
                        </button>
                        <button
                            type="button"
                            onClick={() => setLastIssuedInvite(null)}
                            className="btn btn-secondary btn-sm"
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            )}

            <div className="panel-filter">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-sm text-slate-500 font-medium tabular-nums">
                        Total <span className="font-semibold text-slate-800">{filteredUsers.length}</span> dari {users.length} pengguna terdaftar.
                    </p>
                    <div className="relative w-full sm:w-80">
                        <input 
                            type="text" 
                            placeholder="Cari nama, email, atau ma'had..." 
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="kontrol kontrol-cari"
                        />
                    </div>
                </div>
            </div>

            <div className="wadah-tabel overflow-x-auto">
                <table className="tabel tabel-kartu">
                    <thead>
                        <tr>
                            <th>Pengguna</th>
                            <th>Peran</th>
                            <th>Status</th>
                            {lihatLembaga && <th>Lembaga</th>}
                            <th className="text-right">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan={lihatLembaga ? 5 : 4} className="py-10 text-center text-sm text-slate-500">Memuat data pengguna…</td></tr>
                        ) : filteredUsers.length === 0 ? (
                            <tr><td colSpan={lihatLembaga ? 5 : 4} className="py-10 text-center text-sm text-slate-500">Tidak ada pengguna yang cocok.</td></tr>
                        ) : (
                            filteredUsers.map((user) => (
                                <tr key={user.id} className={user.role === 'pending' || user.grant_status === 'invited' ? 'bg-amber-50/40' : ''}>
                                    <td data-label="Pengguna">
                                        <div>
                                            <div className="font-medium text-slate-900">{user.full_name || 'Tanpa nama'}</div>
                                            <div className="text-xs text-slate-500">{user.email || '—'}</div>
                                        </div>
                                    </td>
                                    <td data-label="Peran">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {user.role === 'super_admin' || user.role === 'superadmin' ? (
                                                <span className="badge badge-biru">
                                                    Superadmin platform
                                                </span>
                                            ) : user.role === 'pending' ? (
                                                <span className="badge badge-kuning">
                                                    Menunggu Aktivasi
                                                </span>
                                            ) : (
                                                <span className={`badge ${user.role === 'admin' ? 'badge-biru' : 'badge-hijau'}`}>
                                                    {LABEL_PERAN[user.role] || user.role}
                                                </span>
                                            )}
                                            {(user.grants || [])
                                                .filter(g => g.status === 'active' && g.role !== 'superadmin' && g.role !== user.role)
                                                .map(g => (
                                                    <span key={g.id} className="badge badge-hijau">
                                                        + {LABEL_PERAN[g.role] || g.role}
                                                    </span>
                                                ))}
                                            {belumTertaut(user).map((r) => (
                                                <span key={r} className="badge badge-kuning" title={r === 'Wali Kelas' ? 'Tautkan di Data Wali Kelas atau lewat Ubah' : "Tautkan di Data Musammi'"}>Belum tertaut ke data {r} · belum bisa melihat santri</span>
                                            ))}
                                        </div>
                                    </td>
                                    <td data-label="Status">
                                            {user.grant_status ? (
                                                <span className={`badge ${
                                                    user.grant_status === 'active'
                                                        ? 'badge-hijau'
                                                        : user.grant_status === 'invited'
                                                        ? 'badge-kuning'
                                                        : 'badge-merah'
                                                }`}>
                                                    {user.grant_status === 'active'
                                                        ? 'Aktif'
                                                        : user.grant_status === 'invited'
                                                        ? 'Diundang'
                                                        : user.grant_status === 'suspended'
                                                        ? 'Ditangguhkan'
                                                        : user.grant_status === 'expired'
                                                        ? 'Kedaluwarsa'
                                                        : 'Dicabut'}
                                                </span>
                                            ) : <span className="text-slate-400">—</span>}
                                    </td>
                                    {lihatLembaga && (
                                    <td data-label="Lembaga">
                                        {user.organizations ? (
                                            <div>
                                                <div className="flex items-center mb-1">
                                                    <Building size={14} className="mr-2 text-slate-400"/>
                                                    <span className="font-semibold text-slate-800">{user.organizations.name}</span>
                                                </div>
                                                <button 
                                                    onClick={() => copyToClipboard(user.organizations?.id || '')}
                                                    className="btn btn-secondary btn-sm"
                                                    title="Salin ID Organisasi"
                                                >
                                                    <Hash size={10} className="mr-1"/>
                                                    <span className="font-mono">{user.organizations.id.slice(0, 8)}...</span>
                                                    <Copy size={10} className="ml-2"/>
                                                </button>
                                            </div>
                                        ) : (
                                            <span className="text-red-400 italic">Tidak ada lembaga</span>
                                        )}
                                    </td>
                                    )}
                                    <td data-label="Aksi" className="text-right">
                                        <div className="flex justify-end items-center gap-1.5">
                                            {canManageGrant(user) && (user.role === 'pending' || user.grant_status === 'invited' || user.grant_status === 'suspended' || user.grant_status === 'revoked') && (
                                                <button 
                                                    onClick={() => handleApproveUser(user.id, user.full_name)}
                                                    className="btn btn-primary btn-sm"
                                                    title="Aktifkan akses pengguna ini"
                                                >
                                                    <CheckCircle size={14} /> Aktifkan
                                                </button>
                                            )}
                                            
                                            {(canManageGrant(user) || user.id === currentUser?.id) && (
                                                <button 
                                                    onClick={() => openEditModal(user)}
                                                    className="btn-icon hover:!text-blue-600"
                                                    title={user.id === currentUser?.id ? 'Edit Nama Saya' : 'Edit Pengguna'}
                                                >
                                                    <Edit size={15} />
                                                </button>
                                            )}
                                            
                                            {canManageGrant(user) && user.role !== 'super_admin' && user.role !== 'superadmin' && user.grant_status !== 'revoked' && (
                                                <button 
                                                    onClick={() => handleDeleteUser(user)}
                                                    className="btn-icon hover:!text-red-600 hover:!bg-red-50"
                                                    title="Cabut Akses / Batalkan Undangan (Non-Destruktif)"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <Modal 
                isOpen={isModalOpen} 
                onClose={() => setIsModalOpen(false)} 
                title={modalMode === 'add' ? "Tambah User Baru" : "Edit Data User"}
            >
                <div className="space-y-4">
                    {/* --- ADD MODE ONLY FIELDS --- */}
                    {modalMode === 'add' && (
                        <>
                            <div className="grid grid-cols-1 gap-4">
                                <div>
                                    <label className="field-label">Email</label>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><Mail size={16} className="text-slate-400"/></div>
                                        <input 
                                            type="email" 
                                            className="pl-10 block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                            value={formData.email}
                                            onChange={e => setFormData({...formData, email: e.target.value})}
                                            placeholder="email@contoh.com"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="field-label">Password</label>
                                    <div className="relative">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><KeyRound size={16} className="text-slate-400"/></div>
                                        <input 
                                            type="password" 
                                            className="pl-10 block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                            value={formData.password}
                                            onChange={e => setFormData({...formData, password: e.target.value})}
                                            placeholder="Minimal 6 karakter"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* --- PILIHAN TIPE ORGANISASI --- */}
                            {currentUser?.role === 'super_admin' ? (
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <label className="field-label">Tujuan Organisasi</label>
                                    <div className="flex gap-4">
                                        <label className="flex items-center cursor-pointer">
                                            <input 
                                                type="radio" 
                                                name="creationType" 
                                                checked={creationType === 'new_org'} 
                                                onChange={() => setCreationType('new_org')} 
                                                className="h-4 w-4 text-secondary focus:ring-secondary border-slate-300"
                                            />
                                            <span className="ml-2 text-sm text-slate-700">Buat Ma'had Baru</span>
                                        </label>
                                        <label className="flex items-center cursor-pointer">
                                            <input 
                                                type="radio" 
                                                name="creationType" 
                                                checked={creationType === 'existing_org'} 
                                                onChange={() => setCreationType('existing_org')} 
                                                className="h-4 w-4 text-secondary focus:ring-secondary border-slate-300"
                                            />
                                            <span className="ml-2 text-sm text-slate-700">Pilih Ma'had Ada</span>
                                        </label>
                                    </div>

                                    {creationType === 'new_org' ? (
                                        <div className="mt-2">
                                            <label className="field-label">Nama Ma'had Baru</label>
                                            <div className="relative">
                                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><Building size={16} className="text-slate-400"/></div>
                                                <input 
                                                    type="text" 
                                                    className="pl-10 block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                                    value={formData.mahadName}
                                                    onChange={e => setFormData({...formData, mahadName: e.target.value})}
                                                    placeholder="Contoh: Ma'had Al Faruq Cabang X"
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="mt-2">
                                            <label className="field-label">Pilih Ma'had</label>
                                            <select
                                                className="block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                                value={formData.targetOrgId}
                                                onChange={e => setFormData({...formData, targetOrgId: e.target.value})}
                                            >
                                                <option value="">-- Pilih Organisasi --</option>
                                                {organizations.map(org => (
                                                    <option key={org.id} value={org.id}>{org.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                    <label className="field-label">Tujuan Organisasi</label>
                                    <div className="text-sm text-slate-600 font-medium">
                                        <Building size={14} className="inline mr-2 text-slate-400" />
                                        {currentUser?.organizations?.name || 'Ma\'had Anda'}
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* --- EDIT MODE DISPLAY --- */}
                    {modalMode === 'edit' && (
                        <>
                            <div className="mb-2">
                                <label className="block text-xs font-semibold text-slate-400 mb-1">Email Akun</label>
                                <div className="p-2 bg-slate-100 rounded text-slate-600 text-sm">{formData.email}</div>
                            </div>
                            
                            {/* Org Name Editing is only allowed here, not switching orgs */}
                            <div>
                                <label className="field-label">Nama Ma'had</label>
                                <div className="relative">
                                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><Building size={16} className="text-slate-400"/></div>
                                    <input 
                                        type="text" 
                                        className="pl-10 block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                        value={formData.mahadName}
                                        onChange={e => setFormData({...formData, mahadName: e.target.value})}
                                        disabled={currentUser?.role !== 'super_admin'}
                                    />
                                </div>
                            </div>
                        </>
                    )}

                    {/* --- COMMON FIELDS --- */}
                    <div>
                        <label className="field-label">Nama Lengkap Pengguna</label>
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><User size={16} className="text-slate-400"/></div>
                            <input 
                                type="text" 
                                className="pl-10 block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                                value={formData.fullName}
                                onChange={e => setFormData({...formData, fullName: e.target.value})}
                                placeholder="Contoh: Ustadz Abdullah"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="field-label">{modalMode === 'edit' ? 'Peran' : 'Role Kanonik (3-Role SaaS)'}</label>
                        {modalMode === 'edit' && formData.role !== 'super_admin' && formData.role !== 'superadmin' ? (
                            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                                {[
                                    { role: 'admin', label: 'Admin Lembaga' },
                                    { role: 'musammi', label: "Musammi' (Pengampu Halaqah)" },
                                    { role: 'wali_kelas', label: 'Wali Kelas (melihat capaian santri kelasnya)' },
                                ].map(opt => {
                                    const isSelf = currentUserId === currentUser?.id;
                                    const callerIsSuper = currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin';
                                    const alreadyActive = formRoles.includes(opt.role);
                                    // Super: semua; Admin: hanya Musammi'; akun sendiri: hanya menambah Musammi'
                                    const editable = isSelf
                                        ? opt.role === 'musammi' && !users.find(u => u.id === currentUserId)?.grants?.some(g => g.role === 'musammi' && g.status === 'active')
                                        : callerIsSuper || opt.role === 'musammi' || opt.role === 'wali_kelas';
                                    return (
                                        <label key={opt.role} className={`flex items-center gap-2 text-sm ${editable ? 'text-slate-800' : 'text-slate-400'}`}>
                                            <input
                                                type="checkbox"
                                                className="rounded border-slate-300"
                                                checked={alreadyActive}
                                                disabled={!editable}
                                                onChange={e => setFormRoles(prev => e.target.checked ? [...prev, opt.role] : prev.filter(r => r !== opt.role))}
                                            />
                                            {opt.label}
                                        </label>
                                    );
                                })}
                                {formRoles.includes('wali_kelas') && <PilihTautAkun jenis="wali_kelas" data={dataWali} userId={currentUserId} nilai={tautId} onUbah={(id) => setTautId(id)} />}
                                <p className="text-xs text-slate-500">Satu akun boleh memegang lebih dari satu peran. Setelah login, pengguna memilih peran yang dipakai.</p>
                            </div>
                        ) : (
                        <select 
                            className="block w-full border-slate-300 rounded-lg focus:ring-secondary focus:border-secondary sm:text-sm"
                            value={formData.role}
                            onChange={e => { setFormData({...formData, role: e.target.value}); setTautId(''); }}
                            disabled={modalMode === 'edit' && currentUserId === currentUser?.id}
                        >
                            {(currentUser?.role === 'super_admin' ||
                              currentUser?.role === 'superadmin' ||
                              (modalMode === 'edit' && currentUserId === currentUser?.id && formData.role === 'admin')) && (
                                <option value="admin">Admin Lembaga</option>
                            )}
                            <option value="musammi">Musammi' (Pengampu Halaqah)</option>
                            {!(currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin') && modalMode === 'add' && (
                                <option value="wali_kelas">Wali Kelas (melihat capaian santri kelasnya)</option>
                            )}
                            {(currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin') && (
                                <option value="super_admin">Superadmin Platform</option>
                            )}
                        </select>
                        )}
                        {modalMode === 'add' && !(currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin') && (
                            <PilihTautAkun jenis={formData.role === 'wali_kelas' ? 'wali_kelas' : 'musammi'} data={formData.role === 'wali_kelas' ? dataWali : dataMusammi} nilai={tautId}
                                onUbah={(id, nama) => { setTautId(id); if (nama && !formData.fullName) setFormData({ ...formData, fullName: nama }); }} />
                        )}
                        <p className="text-xs text-slate-400 mt-1">
                            Admin Lembaga dapat membuat akun Musammi' dan Wali Kelas. Penunjukan Admin Lembaga hanya dilakukan oleh Superadmin Platform.
                        </p>
                    </div>

                    <div className="pt-4 flex justify-end gap-2">
                        <button 
                            onClick={() => setIsModalOpen(false)}
                            className="btn btn-secondary"
                        >
                            Batal
                        </button>
                        <button 
                            onClick={handleSubmit}
                            disabled={isSubmitting}
                            className="btn btn-primary"
                        >
                            {isSubmitting ? 'Menyimpan...' : (modalMode === 'add' ? 'Buat User' : 'Simpan Perubahan')}
                        </button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                isOpen={confirmApproveTarget !== null}
                title="Setujui Pendaftaran Pengguna"
                description={`Setujui pendaftaran "${confirmApproveTarget?.name || ''}"? Pengguna ini akan mendapatkan akses sebagai ${
                    currentUser?.role === 'super_admin' || currentUser?.role === 'superadmin'
                        ? 'Admin Lembaga'
                        : 'Musammi'
                }.`}
                confirmLabel="Setujui Akses"
                tone="primary"
                onConfirm={executeApproveUser}
                onCancel={() => setConfirmApproveTarget(null)}
            />

            <ConfirmDialog
                isOpen={confirmDeleteTarget !== null}
                title="Cabut Hak Akses / Batalkan Undangan"
                description={`Anda yakin ingin mencabut hak akses untuk "${confirmDeleteTarget?.name || ''}"? Akses pengguna akan diubah menjadi REVOKED sehingga tidak dapat masuk, namun seluruh histori akademik dan audit log tetap tersimpan utuh.`}
                confirmLabel="Cabut Akses (Revoke)"
                tone="danger"
                onConfirm={executeDeleteUser}
                onCancel={() => setConfirmDeleteTarget(null)}
            />
        </div>
    );
};

export default Users;

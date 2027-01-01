import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { NotificationStore } from '../lib/NotificationStore';
import { formatCanonicalRoleLabel, bersihkanCacheKonteks } from '../lib/permissions';

type InvitationTokenState = 'loading' | 'pending' | 'accepted' | 'expired' | 'revoked' | 'invalid' | 'legacy_no_token';

interface InspectedInvitation {
  valid: boolean;
  invitation_id?: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked' | 'invalid';
  email?: string;
  full_name?: string;
  role?: 'superadmin' | 'admin' | 'musammi' | string;
  organization_id?: string | null;
  organization_name?: string;
  expires_at?: string;
  accepted_at?: string;
  revoked_at?: string;
  message?: string;
}

export const AcceptInvitePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const tokenParam = (searchParams.get('token') || '').trim();
  const emailParam = (searchParams.get('email') || '').trim().toLowerCase();
  const orgParam = (searchParams.get('org') || '').trim();

  const [tokenState, setTokenState] = useState<InvitationTokenState>(
    tokenParam ? 'loading' : 'legacy_no_token'
  );
  const [inspectedInvite, setInspectedInvite] = useState<InspectedInvitation | null>(null);

  const [email, setEmail] = useState(emailParam);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  // Paket 35: akun baru membuat kata sandinya sendiri; akun lama masuk dengan kata sandinya sendiri.
  const [akunBaru, setAkunBaru] = useState<boolean | null>(null);
  const bukanLegacy = Boolean(tokenParam);

  const inspectToken = useCallback(async () => {
    if (!tokenParam) {
      setTokenState('legacy_no_token');
      return;
    }

    setTokenState('loading');
    try {
      const { data, error } = await (supabase as any).rpc('rpc_inspect_invitation_token', {
        p_token: tokenParam,
      });

      if (error || !data) {
        setInspectedInvite({
          valid: false,
          status: 'invalid',
          message: error?.message || 'Token undangan tidak dapat diverifikasi.',
        });
        setTokenState('invalid');
        return;
      }

      const info = data as InspectedInvitation;
      setInspectedInvite(info);
      if (info.email) {
        setEmail(info.email.trim().toLowerCase());
      }
      setTokenState(info.status || 'invalid');
    } catch (err: any) {
      setInspectedInvite({
        valid: false,
        status: 'invalid',
        message: err?.message || 'Gagal memeriksa status token undangan.',
      });
      setTokenState('invalid');
    }
  }, [tokenParam]);

  useEffect(() => {
    inspectToken();
  }, [inspectToken]);

  useEffect(() => {
    if (tokenState !== 'pending' || !tokenParam) return;
    fetch('/api/invitations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'periksa_undangan', token: tokenParam }),
    })
      .then((r) => r.json().catch(() => ({})))
      .then((j) => setAkunBaru(Boolean(j?.akunBaru)))
      .catch(() => setAkunBaru(false));
  }, [tokenState, tokenParam]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setHasActiveSession(true);
        const activeUserEmail = (session.user.email || '').trim().toLowerCase();
        setSessionEmail(activeUserEmail || null);
        if (!emailParam && !inspectedInvite?.email && activeUserEmail) {
          setEmail(activeUserEmail);
        }
      } else {
        setHasActiveSession(false);
        setSessionEmail(null);
      }
    });
  }, [emailParam, inspectedInvite?.email]);

  const targetInvitedEmail = (inspectedInvite?.email || emailParam || email).trim().toLowerCase();
  const isSessionEmailMismatch =
    hasActiveSession &&
    Boolean(sessionEmail) &&
    Boolean(targetInvitedEmail) &&
    sessionEmail !== targetInvitedEmail;

  const handleSignOutCurrentSession = async () => {
    setLoading(true);
    try {
      await supabase.auth.signOut();
      setHasActiveSession(false);
      setSessionEmail(null);
      if (inspectedInvite?.email || emailParam) {
        setEmail((inspectedInvite?.email || emailParam).trim().toLowerCase());
      }
      NotificationStore.addNotification(
        'Sesi akun sebelumnya telah dikeluarkan. Silakan lanjutkan aktivasi undangan.',
        'info'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();

    if (tokenParam && tokenState !== 'pending') {
      NotificationStore.addNotification(
        inspectedInvite?.message || 'Undangan ini sudah tidak berlaku dan tidak dapat diaktifkan.',
        'error'
      );
      return;
    }

    if (isSessionEmailMismatch) {
      NotificationStore.addNotification(
        `Sesi aktif saat ini (${sessionEmail}) tidak cocok dengan email tujuan undangan (${targetInvitedEmail}). Silakan keluar terlebih dahulu.`,
        'error'
      );
      return;
    }

    const perluSandiBaru = !bukanLegacy || akunBaru === true;
    if (perluSandiBaru && newPassword.length < 8) {
      NotificationStore.addNotification('Kata sandi baru minimal 8 karakter.', 'error');
      return;
    }
    if (perluSandiBaru && newPassword.trim().toLowerCase() === 'mahad123!') {
      NotificationStore.addNotification(
        'Demi keamanan, dilarang menggunakan kata sandi default Mahad123!.',
        'error'
      );
      return;
    }
    if (perluSandiBaru && newPassword !== confirmPassword) {
      NotificationStore.addNotification('Konfirmasi kata sandi baru tidak cocok.', 'error');
      return;
    }

    const effectiveEmail = (inspectedInvite?.email || email).trim().toLowerCase();
    if (!effectiveEmail) {
      NotificationStore.addNotification('Alamat email tujuan undangan wajib diisi.', 'error');
      return;
    }

    if (inspectedInvite?.email && effectiveEmail !== inspectedInvite.email.trim().toLowerCase()) {
      NotificationStore.addNotification(
        'Email tidak boleh diubah dari email tujuan undangan.',
        'error'
      );
      return;
    }

    setLoading(true);
    try {
      let userId: string | undefined;

      if (bukanLegacy && akunBaru) {
        // Akun baru: kata sandi dibuat di server dengan bukti token, lalu masuk dengan sandi itu.
        const resp = await fetch('/api/invitations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'terima_sandi', token: tokenParam, password: newPassword }),
        });
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(j?.error || 'Gagal menyimpan kata sandi.');
        if (hasActiveSession) await supabase.auth.signOut();
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({ email: effectiveEmail, password: newPassword });
        if (signInErr) throw signInErr;
        userId = signInData.user?.id;
      } else if (!hasActiveSession) {
        if (!currentPassword) {
          throw new Error(bukanLegacy ? 'Masukkan kata sandi akun Anda.' : 'Masukkan kode/sandi verifikasi undangan yang Anda terima.');
        }
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: effectiveEmail,
          password: currentPassword,
        });
        if (signInErr) throw signInErr;
        userId = signInData.user?.id;
      } else {
        const { data: userData } = await supabase.auth.getUser();
        const loggedInEmail = (userData.user?.email || '').trim().toLowerCase();
        if (loggedInEmail && loggedInEmail !== effectiveEmail) {
          throw new Error(
            `Email sesi aktif (${loggedInEmail}) berbeda dengan email tujuan undangan (${effectiveEmail}).`
          );
        }
        userId = userData.user?.id;
      }

      if (!userId) {
        throw new Error('Sesi pengguna tidak ditemukan.');
      }

      // 1. Undangan lama tanpa token: kata sandi sementara diganti kata sandi baru.
      if (!bukanLegacy) {
        const { error: updatePassErr } = await supabase.auth.updateUser({ password: newPassword });
        if (updatePassErr) throw updatePassErr;
      }

      // 2. Aktifkan status undangan di access_grants, tenant_invitations & organizations secara atomik via RPC
      const resolvedOrgId =
        inspectedInvite?.organization_id ||
        (orgParam && orgParam.length === 36 ? orgParam : null);

      const { data: rpcResult, error: rpcErr } = await (supabase as any).rpc('rpc_accept_invitation', {
        p_organization_id: resolvedOrgId,
        p_token: tokenParam || null,
      });

      if (rpcErr || !rpcResult || rpcResult.status !== 'active') {
        throw new Error(
          rpcErr?.message ||
            'Gagal mengaktifkan status keanggotaan (access_grants). Silakan hubungi Admin Lembaga.'
        );
      }

      NotificationStore.addNotification(
        'Undangan diterima. Akun Anda kini aktif.',
        'success'
      );

      const activatedRole = String(rpcResult.role || '').toLowerCase();
      const tujuan = activatedRole === 'superadmin' ? '/platform/dashboard'
        : activatedRole === 'wali_kelas' ? '/app/kelas-saya'
        : activatedRole === 'musammi' ? '/app/sessions'
        : '/app/dashboard';
      // Paket 19: status akun di aplikasi terbaca SEBELUM aktivasi (saat login & simpan sandi) → masih "diundang".
      // Kosongkan dan muat ulang agar langsung masuk, bukan layar "Menunggu Aktivasi".
      bersihkanCacheKonteks();
      if (typeof window !== 'undefined' && window.location) window.location.replace(tujuan);
      else navigate(tujuan, { replace: true });
    } catch (err: any) {
      NotificationStore.addNotification(err.message || 'Gagal mengaktifkan undangan.', 'error');
      if (tokenParam) {
        await inspectToken();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="card px-5 py-6 sm:px-8 sm:py-8">
          <div className="mb-6">
            <img src="/icons/icon-192.png" alt="" className="mb-4 h-9 w-9" />
            <h1 className="text-xl font-semibold text-slate-900">
              Terima undangan
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {akunBaru === false
                ? 'Masuk dengan kata sandi akun Anda untuk menerima undangan ini.'
                : 'Buat kata sandi untuk akun Anda, lalu undangan langsung aktif.'}
            </p>
          </div>

          {tokenState === 'loading' && (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <p>Memeriksa undangan…</p>
            </div>
          )}

          {(tokenState === 'expired' ||
            tokenState === 'revoked' ||
            tokenState === 'accepted' ||
            tokenState === 'invalid') && (
            <div
              data-testid={`invitation-state-${tokenState}`}
              className="mb-2"
            >
              <div className="flex items-start gap-3">
                <i
                  className={`fas ${
                    tokenState === 'accepted'
                      ? 'fa-check-circle text-emerald-600'
                      : tokenState === 'expired'
                      ? 'fa-clock text-amber-600'
                      : 'fa-ban text-red-600'
                  } text-base mt-0.5`}
                ></i>
                <div className="space-y-1 text-sm text-slate-600">
                  <p className="font-medium text-slate-900">
                    {tokenState === 'accepted' && 'Undangan sudah dipakai'}
                    {tokenState === 'expired' && 'Undangan kedaluwarsa'}
                    {tokenState === 'revoked' && 'Undangan dibatalkan'}
                    {tokenState === 'invalid' && 'Undangan tidak ditemukan'}
                  </p>
                  <p className="leading-relaxed">
                    {inspectedInvite?.message ||
                      'Minta admin lembaga mengirim tautan undangan yang baru.'}
                  </p>
                  {inspectedInvite?.email && (
                    <p className="text-xs opacity-80">
                      Untuk <span className="font-semibold">{inspectedInvite.email}</span>
                      {inspectedInvite.organization_name
                        ? ` • ${inspectedInvite.organization_name}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-4">
                <Link
                  to="/login"
                  className="btn btn-primary w-full"
                >
                  Ke halaman masuk
                </Link>
              </div>
            </div>
          )}

          {(tokenState === 'pending' || tokenState === 'legacy_no_token') && (
            <>
              {inspectedInvite && tokenState === 'pending' && (
                <div className="mb-5 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-600">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900">Undangan untuk Anda</span>
                    <span className="badge badge-biru">
                      {formatCanonicalRoleLabel(inspectedInvite.role)}
                    </span>
                  </div>
                  {inspectedInvite.organization_name && (
                    <p>
                      Lembaga:{' '}
                      <span className="font-semibold text-slate-900">
                        {inspectedInvite.organization_name}
                      </span>
                    </p>
                  )}
                  {inspectedInvite.full_name && (
                    <p>
                      Penerima:{' '}
                      <span className="font-semibold text-slate-900">
                        {inspectedInvite.full_name}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {isSessionEmailMismatch && (
                <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
                  <p className="font-semibold">
                    Anda sedang masuk dengan akun lain
                  </p>
                  <p className="leading-relaxed">
                    Anda sedang login sebagai{' '}
                    <span className="font-semibold">{sessionEmail}</span>, sedangkan undangan
                    ini ditujukan khusus untuk{' '}
                    <span className="font-semibold">{targetInvitedEmail}</span>. Anda tidak
                    dapat mengaktifkan undangan ini menggunakan akun lain.
                  </p>
                  <button
                    type="button"
                    onClick={handleSignOutCurrentSession}
                    disabled={loading}
                    className="btn btn-secondary w-full"
                  >
                    Keluar dari {sessionEmail} &amp; Lanjutkan Aktivasi
                  </button>
                </div>
              )}

              <form onSubmit={handleActivate} className="space-y-4">
                <div>
                  <label className="field-label">
                    Email
                  </label>
                  <input
                    type="email"
                    value={inspectedInvite?.email || email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={hasActiveSession || Boolean(inspectedInvite?.email) || Boolean(emailParam)}
                    required
                    placeholder="nama@lembaga.id"
                    className="field"
                  />
                </div>

                {!hasActiveSession && !(bukanLegacy && akunBaru) && (
                  <div>
                    <label className="field-label">
                      {bukanLegacy ? 'Kata sandi akun Anda' : 'Kode Verifikasi / Sandi Sementara Undangan'}
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      placeholder={bukanLegacy ? 'Kata sandi yang biasa Anda pakai untuk masuk' : 'Masukkan sandi verifikasi dari Admin'}
                      className="field"
                    />
                    {bukanLegacy && (
                      <p className="keterangan mt-1">Email ini sudah punya akun. <Link to="/login?lupa=1" className="text-blue-700 hover:underline">Lupa kata sandi?</Link></p>
                    )}
                  </div>
                )}

                {(!bukanLegacy || akunBaru) && (<>
                <div className="pt-0">
                  <label className="field-label">
                    Kata sandi baru (minimal 8 karakter)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Buat kata sandi baru yang kuat"
                    className="field"
                  />
                </div>

                <div>
                  <label className="field-label">
                    Ulangi kata sandi baru
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Ulangi kata sandi baru"
                    className="field"
                  />
                </div>
                </>)}

                <button
                  type="submit"
                  disabled={loading || isSessionEmailMismatch || (bukanLegacy && akunBaru === null)}
                  className="btn btn-primary w-full"
                >
                  {loading ? (
                    <span>
                      Mengaktifkan…
                    </span>
                  ) : (
                    akunBaru ? 'Simpan kata sandi & aktifkan akun' : 'Terima undangan'
                  )}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <Link to="/login" className="font-medium text-blue-700 hover:underline">
              Halaman masuk
            </Link>
            <Link to="/verify" className="text-slate-500 hover:text-slate-700">
              Cek raport
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AcceptInvitePage;

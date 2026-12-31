import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { resolveServerTenantContext } from "./_tenantContext.js";

const getEnv = (key: string) =>
  (typeof process !== "undefined" && process.env ? process.env[key] : undefined) || "";

const generateSecureTempPassword = () => {
  return `${crypto.randomBytes(12).toString("base64url")}A1!`;
};

export const generateInvitationTokenPair = () => {
  const rawToken = `inv_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
};

/**
 * Paket 35: undangan tidak pernah mengubah kata sandi, profil, atau lembaga utama akun yang SUDAH ADA.
 *  - Akun dicari persis berdasarkan email login (fn_cari_user_email), bukan pola/ilike.
 *  - Akun baru dibuat dengan sandi acak yang tidak diberikan ke siapa pun; penerima membuat sandinya
 *    sendiri di halaman undangan (action "terima_sandi").
 *  - Akun lama menerima undangan dengan masuk memakai sandinya sendiri.
 */
export async function processInvitationPayload(
  authHeader: string | undefined,
  body: any,
  injectedClient?: any
) {
  const supabaseUrl = getEnv("SUPABASE_URL") || getEnv("VITE_SUPABASE_URL");
  const supabaseAnonKey = getEnv("SUPABASE_ANON_KEY") || getEnv("VITE_SUPABASE_ANON_KEY");
  const serviceRoleKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");

  // Paket 35: halaman undangan (tanpa sesi masuk) — periksa jenis akun & buat kata sandi akun baru.
  if (body?.action === "periksa_undangan" || body?.action === "terima_sandi") {
    return prosesHalamanUndangan(body, { supabaseUrl, serviceRoleKey, injectedClient });
  }

  if ((!supabaseUrl || !supabaseAnonKey) && !injectedClient) {
    return { status: 500, data: { error: "Konfigurasi Supabase URL/Key belum diatur di server." } };
  }

  const requestedTargetOrg = body?.targetOrganizationId || body?.organizationId || null;

  const ctx = await resolveServerTenantContext({
    authHeader,
    requestedOrganizationId: requestedTargetOrg,
    requireWrite: true,
    requireOrganization: false,
    injectedClient,
  });

  if (!ctx.ok || !ctx.userId || !ctx.userClient) {
    return {
      status: ctx.status,
      data: { error: ctx.error || "Akses ditolak." },
    };
  }

  const callerClient = ctx.userClient;
  const callerId = ctx.userId;
  const canonicalRole = ctx.effectiveRole;
  const callerOrgId = ctx.organizationId;

  if (canonicalRole !== "superadmin" && canonicalRole !== "admin") {
    return {
      status: 403,
      data: { error: "Akses ditolak: Hanya Superadmin atau Admin Lembaga yang dapat mengundang pengguna." },
    };
  }

  // Dukungan pembatalan undangan (revoke) melalui endpoint yang sama
  if (body?.action === "revoke") {
    const { invitationId, grantId, reason } = body;
    if (!invitationId && !grantId) {
      return { status: 400, data: { error: "invitationId atau grantId wajib disertakan untuk membatalkan undangan." } };
    }
    const { data: revokeRes, error: revokeErr } = await callerClient.rpc("rpc_revoke_invitation", {
      p_invitation_id: invitationId || null,
      p_grant_id: grantId || null,
      p_reason: reason || "Undangan dibatalkan melalui API Invitations",
    });
    if (revokeErr) {
      return { status: 400, data: { error: revokeErr.message } };
    }
    return { status: 200, data: { success: true, ...revokeRes } };
  }

  const {
    email,
    password,
    fullName,
    role: requestedRoleInput,
    mahadName,
    musammiId,
    waliKelasId,
    expiresInHours,
  } = body || {};

  if (!email || !fullName || !String(email).includes("@") || String(fullName).trim().length < 2) {
    return { status: 400, data: { error: "Email yang sah dan Nama Lengkap (minimal 2 karakter) wajib diisi." } };
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanFullName = String(fullName).trim();

  const requestedRole =
    requestedRoleInput === "superadmin" || requestedRoleInput === "super_admin"
      ? "superadmin"
      : requestedRoleInput === "admin" || requestedRoleInput === "admin_mahad"
      ? "admin"
      : requestedRoleInput === "wali_kelas"
      ? "wali_kelas"
      : "musammi";

  // KEPUTUSAN PRODUK & KEAMANAN (Bagian 1 & 2.A):
  // Admin Lembaga HANYA boleh mengundang/membuat akun dengan role 'musammi' pada organisasinya sendiri.
  // Hanya Superadmin yang dapat menetapkan role 'admin' atau 'superadmin'.
  if (canonicalRole === "admin" && requestedRole !== "musammi" && requestedRole !== "wali_kelas") {
    return {
      status: 403,
      data: {
        error:
          "Akses ditolak: Admin Lembaga hanya berwenang mengundang Musammi' atau Wali Kelas. Pembuatan akun Admin atau Superadmin hanya dapat dilakukan oleh Superadmin Platform.",
      },
    };
  }

  // Admin Lembaga tidak boleh mengundang pengguna untuk organisasi lain
  if (canonicalRole === "admin" && requestedTargetOrg && callerOrgId && requestedTargetOrg !== callerOrgId) {
    return {
      status: 403,
      data: { error: "Admin Lembaga hanya dapat mengundang pengguna ke dalam lembaganya sendiri." },
    };
  }

  const resolvedOrgId =
    canonicalRole === "superadmin"
      ? requestedTargetOrg || callerOrgId || null
      : callerOrgId || null;

  if (requestedRole !== "superadmin" && !resolvedOrgId && !mahadName) {
    return { status: 400, data: { error: "Organisasi/Tenant tujuan wajib ditentukan." } };
  }

  // Paket 35: kata sandi tidak lagi diatur oleh pengundang; akun baru memakai sandi acak yang tidak dibagikan.
  void password;
  const effectivePassword = generateSecureTempPassword();
  // FASE 2 INVARIANT: Akun undangan selalu dibuat dalam status 'invited' sampai penerima mengonfirmasi token undangan di /invite
  const initialGrantStatus = "invited";

  const privilegedClient =
    injectedClient ||
    createClient(supabaseUrl, serviceRoleKey || supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  const mutationClient = serviceRoleKey ? privilegedClient : callerClient;

  let finalOrgId: string | null = resolvedOrgId;
  let provisionedNewTenant = false;

  const markProvisioningFailedIfApplicable = async (reason: string) => {
    if (finalOrgId && (provisionedNewTenant || body?.isTenantProvisioning)) {
      try {
        await callerClient.rpc("rpc_mark_tenant_provisioning_status", {
          p_organization_id: finalOrgId,
          p_status: "provisioning_failed",
          p_reason: reason,
        });
      } catch {
        try {
          await mutationClient
            .from("organizations")
            .update({ status: "provisioning_failed" })
            .eq("id", finalOrgId);
        } catch {
          // ignore best-effort status update
        }
      }
    }
  };

  // 1. Apabila Superadmin melakukan provisioning tenant baru sekaligus mengundang Admin
  if (!finalOrgId && mahadName && canonicalRole === "superadmin") {
    const { data: rpcOrg, error: rpcOrgErr } = await callerClient.rpc("rpc_create_tenant_with_admin", {
      p_name: String(mahadName).trim(),
      p_slug: body?.slug || null,
      p_timezone: body?.timezone || "Asia/Jakarta",
      p_plan_id: body?.planId || "standard",
      p_status: "provisioning",
    });
    if (rpcOrgErr || !rpcOrg?.id) {
      return {
        status: 500,
        data: { error: `Gagal menyiapkan tenant organisasi baru: ${rpcOrgErr?.message || "Unknown error"}` },
      };
    }
    finalOrgId = rpcOrg.id;
    provisionedNewTenant = true;
  }

  // 2. Validasi status organisasi tujuan sebelum membuat user
  if (finalOrgId) {
    const { data: orgRow, error: orgCheckErr } = await mutationClient
      .from("organizations")
      .select("id, name, status")
      .eq("id", finalOrgId)
      .maybeSingle();

    if (orgCheckErr || !orgRow) {
      return {
        status: 404,
        data: { error: "Organisasi/Tenant tujuan tidak ditemukan." },
      };
    }

    if (orgRow.status === "suspended" || orgRow.status === "archived") {
      return {
        status: 409,
        data: {
          error: `Tidak dapat mengirim undangan karena organisasi "${orgRow.name}" sedang berstatus ${orgRow.status.toUpperCase()}.`,
        },
      };
    }
  }

  // Paket 35: akun lama (mis. kirim ulang undangan Wali Kelas dari konsol) dicari persis lewat email login.
  const idAkunEmail: string | null = serviceRoleKey
    ? ((await privilegedClient.rpc("fn_cari_user_email", { p_email: cleanEmail })).data as string | null) || null
    : null;

  // 3. Validasi hubungan Musammi dengan Master Musammi SEBELUM membuat akun Auth (cegah partial account creation)
  const parsedMusammiId =
    musammiId !== undefined && musammiId !== null && String(musammiId).trim() !== ""
      ? Number(musammiId)
      : null;

  if (parsedMusammiId !== null) {
    if (Number.isNaN(parsedMusammiId) || parsedMusammiId <= 0) {
      await markProvisioningFailedIfApplicable("ID profil Musammi' tidak valid.");
      return { status: 400, data: { error: "ID profil Musammi' tidak valid." } };
    }
    if (requestedRole !== "musammi" || !finalOrgId) {
      await markProvisioningFailedIfApplicable("Penautan Musammi' hanya berlaku untuk role musammi' di dalam tenant.");
      return {
        status: 400,
        data: { error: "Penautan profil Musammi' hanya berlaku untuk undangan role Musammi' pada organisasi yang valid." },
      };
    }

    const { data: musammiRow, error: musammiLookupErr } = await mutationClient
      .from("musammi")
      .select("id, nama, organization_id, user_id")
      .eq("id", parsedMusammiId)
      .eq("organization_id", finalOrgId)
      .maybeSingle();

    if (musammiLookupErr || !musammiRow) {
      return {
        status: 400,
        data: {
          error:
            "Profil Master Musammi' tidak ditemukan di lembaga ini. Pastikan data Musammi' terdaftar pada organisasi yang sama sebelum mengirim undangan.",
        },
      };
    }

    if (musammiRow.user_id && musammiRow.user_id !== idAkunEmail) {
      return {
        status: 409,
        data: {
          error: `Profil Musammi "${musammiRow.nama}" sudah tertaut ke akun pengguna lain (${musammiRow.user_id.slice(0, 8)}...).`,
        },
      };
    }
  }

  // 3b. Paket 16: undangan Wali Kelas wajib menautkan baris wali_kelas di lembaga yang sama
  let parsedWaliKelasId =
    waliKelasId !== undefined && waliKelasId !== null && String(waliKelasId).trim() !== "" ? Number(waliKelasId) : null;
  if (requestedRole === "wali_kelas" && parsedWaliKelasId === null && idAkunEmail && finalOrgId) {
    const { data: waliLama } = await mutationClient
      .from("wali_kelas")
      .select("id")
      .eq("organization_id", finalOrgId)
      .eq("user_id", idAkunEmail)
      .limit(1)
      .maybeSingle();
    if (waliLama?.id) parsedWaliKelasId = Number(waliLama.id);
  }
  if (requestedRole === "wali_kelas") {
    if (parsedWaliKelasId === null || Number.isNaN(parsedWaliKelasId) || parsedWaliKelasId <= 0 || !finalOrgId) {
      await markProvisioningFailedIfApplicable("Undangan wali kelas wajib memilih data wali kelas.");
      return { status: 400, data: { error: "Undangan wali kelas wajib dibuat dari data wali kelas di lembaga ini." } };
    }
    const { data: waliRow, error: waliErr } = await mutationClient
      .from("wali_kelas")
      .select("id, nama, organization_id, user_id")
      .eq("id", parsedWaliKelasId)
      .eq("organization_id", finalOrgId)
      .maybeSingle();
    if (waliErr || !waliRow) {
      return { status: 400, data: { error: "Data wali kelas tidak ditemukan di lembaga ini." } };
    }
    if (waliRow.user_id && waliRow.user_id !== idAkunEmail) {
      return { status: 409, data: { error: `Wali kelas "${waliRow.nama}" sudah tertaut ke akun lain. Lepaskan tautannya dulu.` } };
    }
  }

  // 4. Cek duplikasi email & status akun lama (mendukung retry/resend idempoten untuk status 'invited')
  let existingUserId: string | null = null;
  let existingGrant: any = null;

  if (serviceRoleKey) {
    existingUserId = idAkunEmail;
  } else {
    // Tanpa kunci layanan: hanya pencocokan persis (bukan pola) pada email profil.
    const { data: existingProfile } = await mutationClient.from("profiles").select("id").eq("email", cleanEmail).maybeSingle();
    existingUserId = existingProfile?.id || null;
  }
  if (existingUserId) {
    let grantQuery = mutationClient
      .from("access_grants")
      .select("id, user_id, organization_id, role, status, accepted_at, invited_email")
      .eq("user_id", existingUserId)
      .eq("role", requestedRole);
    grantQuery = requestedRole === "superadmin" || !finalOrgId ? grantQuery.is("organization_id", null) : grantQuery.eq("organization_id", finalOrgId);
    const { data: grantRows } = await grantQuery;
    existingGrant = Array.isArray(grantRows) ? grantRows[0] || null : grantRows || null;

    if (existingGrant) {
      const belumPernahDiterima = !existingGrant.accepted_at && Boolean(existingGrant.invited_email);
      if (existingGrant.status === "active") {
        return {
          status: 409,
          data: { error: `Email ${cleanEmail} sudah aktif dengan peran ini di lembaga tersebut.` },
        };
      }
      if ((existingGrant.status === "suspended" || existingGrant.status === "revoked") && !belumPernahDiterima) {
        return {
          status: 409,
          data: {
            error: `Akses ${cleanEmail} dengan peran ini sedang ${existingGrant.status === "suspended" ? "ditangguhkan" : "dicabut"}. Gunakan "Pulihkan akses" pada akun tersebut.`,
          },
        };
      }
    }
  }

  // 5. Buat atau rekonsiliasi akun di Supabase Auth
  let targetUserId: string | null = existingUserId;
  let newlyCreatedAuthUser = false;

  if (!targetUserId) {
    if (serviceRoleKey) {
      const { data: adminCreated, error: adminErr } = await privilegedClient.auth.admin.createUser({
        email: cleanEmail,
        password: effectivePassword,
        email_confirm: true,
        user_metadata: {
          full_name: cleanFullName,
          role: requestedRole,
          target_organization_id: finalOrgId || "",
          mahad_name: mahadName || "",
          invitation_status: initialGrantStatus,
          dibuat_undangan: true,
        },
      });
      if (adminErr) {
        await markProvisioningFailedIfApplicable(`Gagal membuat user Auth: ${adminErr.message}`);
        return { status: 400, data: { error: adminErr.message } };
      }
      targetUserId = adminCreated.user?.id || null;
      newlyCreatedAuthUser = Boolean(targetUserId);
    } else {
      const { data: signUpData, error: signUpErr } = await privilegedClient.auth.signUp({
        email: cleanEmail,
        password: effectivePassword,
        options: {
          data: {
            full_name: cleanFullName,
            role: requestedRole,
            target_organization_id: finalOrgId || "",
            mahad_name: mahadName || "",
            invitation_status: initialGrantStatus,
          },
        },
      });
      if (signUpErr) {
        await markProvisioningFailedIfApplicable(`Gagal mendaftarkan user Auth: ${signUpErr.message}`);
        return { status: 400, data: { error: signUpErr.message } };
      }
      targetUserId = signUpData.user?.id || null;
      newlyCreatedAuthUser = Boolean(targetUserId);
    }
  }

  if (!targetUserId) {
    await markProvisioningFailedIfApplicable("Gagal mendapatkan ID user dari layanan Auth.");
    return { status: 500, data: { error: "Gagal mendapatkan ID user baru dari layanan Auth." } };
  }

  if (newlyCreatedAuthUser) {
    await new Promise((r) => setTimeout(r, 400));
  }

  const rollbackPartialCreation = async (reason: string) => {
    if (newlyCreatedAuthUser && serviceRoleKey && targetUserId) {
      try {
        await privilegedClient.auth.admin.deleteUser(targetUserId);
      } catch {
        // best-effort rollback
      }
    }
    await markProvisioningFailedIfApplicable(reason);
  };

  // 6. Profil: akun BARU disiapkan berstatus 'pending'. Profil akun lama TIDAK diubah (nama, email,
  //    lembaga utama, peran) — undangan ke lembaga lain tidak boleh mengunci akses lamanya.
  const { data: profilAda } = await mutationClient.from("profiles").select("id").eq("id", targetUserId).maybeSingle();
  if (newlyCreatedAuthUser || !profilAda) {
    const { error: profileUpdateErr } = await mutationClient
      .from("profiles")
      .upsert(
        {
          id: targetUserId,
          full_name: cleanFullName,
          email: cleanEmail,
          role: "pending",
          ...(finalOrgId ? { organization_id: finalOrgId } : {}),
        },
        { onConflict: "id" }
      );
    if (profileUpdateErr && profileUpdateErr.code !== "42P01") {
      await rollbackPartialCreation(`Gagal memperbarui profiles: ${profileUpdateErr.message}`);
      return {
        status: 500,
        data: { error: `Gagal menyiapkan profil pengguna (transaksi dibatalkan): ${profileUpdateErr.message}` },
      };
    }
  }

  const { error: userProfileErr } = await mutationClient.from("user_profiles").upsert(
    { user_id: targetUserId, id: targetUserId, full_name: cleanFullName, email: cleanEmail },
    { onConflict: "user_id", ignoreDuplicates: true }
  );
  if (userProfileErr && userProfileErr.code !== "42P01") {
    await rollbackPartialCreation(`Gagal menyinkronkan user_profiles: ${userProfileErr.message}`);
    return {
      status: 500,
      data: { error: `Gagal menyinkronkan user_profiles (transaksi dibatalkan): ${userProfileErr.message}` },
    };
  }

  // 7. Buat token undangan kriptografis sekali pakai (One-Time Invitation Token)
  const { rawToken, tokenHash } = generateInvitationTokenPair();
  const ttlHours =
    typeof expiresInHours === "number" && !Number.isNaN(expiresInHours)
      ? expiresInHours
      : 7 * 24;
  const expiresAtIso = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();

  // Upsert access_grants dengan status 'invited'
  const isiGrant = {
    user_id: targetUserId,
    organization_id: requestedRole === "superadmin" ? null : finalOrgId,
    role: requestedRole,
    status: initialGrantStatus,
    invited_by: callerId,
    invited_email: cleanEmail,
    invitation_token_hash: tokenHash,
    musammi_id: parsedMusammiId,
    expires_at: expiresAtIso,
    revoked_at: null,
  };
  // Paket 35: undangan ulang memperbarui grant yang sama (juga untuk Superadmin yang organization_id-nya kosong)
  const { data: upsertedGrant, error: grantErr } = existingGrant?.id
    ? await mutationClient.from("access_grants").update(isiGrant).eq("id", existingGrant.id).select("id").maybeSingle()
    : await mutationClient
        .from("access_grants")
        .upsert(isiGrant, { onConflict: "user_id,organization_id,role" }) // Fase 2: unik per peran (multi-peran)
        .select("id")
        .maybeSingle();

  if (grantErr && grantErr.code !== "42P01") {
    await rollbackPartialCreation(`Gagal menetapkan access_grants: ${grantErr.message}`);
    return {
      status: 500,
      data: { error: `Gagal menetapkan hak akses access_grants (transaksi dibatalkan): ${grantErr.message}` },
    };
  }

  // Jika ada undangan pending sebelumnya untuk user + organisasi ini, tandai revoked agar hanya token terbaru yang berlaku
  try {
    let revokeOldQuery = mutationClient
      .from("tenant_invitations")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_by: callerId,
        updated_at: new Date().toISOString(),
      })
      .eq("email", cleanEmail)
      .eq("status", "pending");

    if (finalOrgId) {
      revokeOldQuery = revokeOldQuery.eq("organization_id", finalOrgId);
    } else {
      revokeOldQuery = revokeOldQuery.is("organization_id", null);
    }
    await revokeOldQuery;
  } catch {
    // Abaikan jika tabel tenant_invitations belum dimigrasikan pada environment lama
  }

  let invitationId: string | null = null;
  try {
    const { data: invRow, error: invErr } = await mutationClient
      .from("tenant_invitations")
      .insert({
        token_hash: tokenHash,
        email: cleanEmail,
        full_name: cleanFullName,
        role: requestedRole,
        organization_id: requestedRole === "superadmin" ? null : finalOrgId,
        user_id: targetUserId,
        musammi_id: parsedMusammiId,
        // Paket 18: ikat token ke grant yang tepat (akun Musammi' aktif + undangan Wali Kelas = dua grant)
        access_grant_id: upsertedGrant?.id || null,
        invited_by: callerId,
        status: "pending",
        expires_at: expiresAtIso,
        akun_baru: newlyCreatedAuthUser,
      })
      .select("id")
      .single();

    if (invErr && invErr.code !== "42P01") {
      await rollbackPartialCreation(`Gagal mencatat token undangan: ${invErr.message}`);
      return {
        status: 500,
        data: { error: `Gagal menyimpan token undangan: ${invErr.message}` },
      };
    }
    invitationId = invRow?.id || null;
  } catch {
    // Fallback jika tabel tenant_invitations belum ada
  }

  // 8. Tautkan Musammi bila ditentukan
  if (parsedMusammiId !== null && finalOrgId) {
    const { error: musammiErr } = await mutationClient
      .from("musammi")
      .update({ user_id: targetUserId })
      .eq("id", parsedMusammiId)
      .eq("organization_id", finalOrgId);

    if (musammiErr && musammiErr.code !== "42P01") {
      await rollbackPartialCreation(`Gagal menautkan akun ke profil Musammi: ${musammiErr.message}`);
      return {
        status: 500,
        data: { error: `Gagal menautkan akun ke profil Musammi (transaksi dibatalkan): ${musammiErr.message}` },
      };
    }

    try {
      await mutationClient
        .from("musammi_staff")
        .update({ user_id: targetUserId, updated_at: new Date().toISOString() })
        .eq("legacy_musammi_id", parsedMusammiId)
        .eq("organization_id", finalOrgId);
    } catch {
      // ignore if musammi_staff not migrated yet
    }
  }

  // 8b. Paket 16: tautkan wali kelas
  if (requestedRole === "wali_kelas" && parsedWaliKelasId !== null && finalOrgId) {
    const { error: waliLinkErr } = await mutationClient
      .from("wali_kelas")
      .update({ user_id: targetUserId })
      .eq("id", parsedWaliKelasId)
      .eq("organization_id", finalOrgId);
    if (waliLinkErr) {
      await rollbackPartialCreation(`Gagal menautkan akun ke data wali kelas: ${waliLinkErr.message}`);
      return { status: 500, data: { error: `Gagal menautkan akun ke data wali kelas (transaksi dibatalkan): ${waliLinkErr.message}` } };
    }
  }

  // 9. Catat Audit Log
  try {
    await mutationClient.from("audit_logs").insert({
      organization_id: finalOrgId,
      actor_id: callerId,
      actor_role: canonicalRole,
      action: existingGrant ? "invitation.resent" : "invitation.created",
      resource_type: "tenant_invitations",
      resource_id: invitationId || upsertedGrant?.id || targetUserId,
      after_state: {
        email: cleanEmail,
        full_name: cleanFullName,
        role: requestedRole,
        status: initialGrantStatus,
        organization_id: finalOrgId,
        musammi_id: parsedMusammiId,
        wali_kelas_id: parsedWaliKelasId,
        expires_at: expiresAtIso,
        retried: Boolean(existingGrant),
      },
    });
  } catch {
    // Abaikan jika tabel audit_logs belum tersedia
  }

  const inviteAcceptPath = `/invite?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(cleanEmail)}${
    finalOrgId ? `&org=${encodeURIComponent(finalOrgId)}` : ""
  }`;

  return {
    status: 200,
    data: {
      success: true,
      userId: targetUserId,
      grantId: upsertedGrant?.id || existingGrant?.id || null,
      invitationId,
      invitationToken: rawToken,
      expiresAt: expiresAtIso,
      role: requestedRole,
      status: initialGrantStatus,
      organizationId: finalOrgId,
      retried: Boolean(existingGrant),
      temporaryPassword: null,
      akunBaru: newlyCreatedAuthUser,
      inviteAcceptPath,
    },
  };
}

const PESAN_UNDANGAN: Record<string, string> = {
  revoked: "Undangan ini telah dibatalkan oleh pengelola.",
  accepted: "Undangan ini sudah diterima. Silakan masuk seperti biasa.",
  expired: "Tautan undangan sudah kedaluwarsa. Minta pengelola mengirim ulang undangan.",
};

/** Paket 35 · dipanggil halaman /invite tanpa sesi masuk. Token undangan = bukti. */
export async function prosesHalamanUndangan(
  body: any,
  cfg: { supabaseUrl: string; serviceRoleKey: string; injectedClient?: any }
): Promise<{ status: number; data: any }> {
  if (!cfg.injectedClient && (!cfg.supabaseUrl || !cfg.serviceRoleKey)) {
    return { status: 503, data: { error: "Layanan undangan belum dikonfigurasi di server (SUPABASE_SERVICE_ROLE_KEY)." } };
  }
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (token.length < 12 || token.length > 200) {
    return { status: 400, data: { error: "Tautan undangan tidak valid." } };
  }
  const admin: any =
    cfg.injectedClient ||
    createClient(cfg.supabaseUrl, cfg.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const { data: inv } = await admin
    .from("tenant_invitations")
    .select("id, email, user_id, status, expires_at, accepted_at, revoked_at, akun_baru")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!inv?.id) return { status: 404, data: { error: "Tautan undangan tidak ditemukan." } };
  const state = inv.revoked_at || inv.status === "revoked" ? "revoked"
    : inv.accepted_at || inv.status === "accepted" ? "accepted"
    : inv.status === "expired" || new Date(inv.expires_at).getTime() <= Date.now() ? "expired"
    : "pending";
  if (state !== "pending") return { status: 409, data: { error: PESAN_UNDANGAN[state], state } };

  let akunBaru = false;
  if (inv.akun_baru && inv.user_id) {
    const { data: u } = await admin.auth.admin.getUserById(inv.user_id);
    akunBaru = Boolean(u?.user) && !u.user.last_sign_in_at;
  }
  if (body.action === "periksa_undangan") {
    return { status: 200, data: { akunBaru, email: inv.email } };
  }

  // terima_sandi: hanya untuk akun yang dibuat oleh undangan ini dan belum pernah dipakai masuk.
  if (!akunBaru) {
    return { status: 409, data: { error: "Akun ini sudah punya kata sandi. Masuk dengan kata sandi akun Anda." } };
  }
  const sandi = typeof body?.password === "string" ? body.password : "";
  if (sandi.length < 8 || sandi.length > 72) {
    return { status: 400, data: { error: "Kata sandi minimal 8 karakter." } };
  }
  if (sandi.trim().toLowerCase() === "mahad123!") {
    return { status: 400, data: { error: "Demi keamanan, kata sandi bawaan Mahad123! tidak boleh dipakai." } };
  }
  const { error: galat } = await admin.auth.admin.updateUserById(inv.user_id, { password: sandi });
  if (galat) return { status: 400, data: { error: galat.message || "Gagal menyimpan kata sandi." } };
  return { status: 200, data: { ok: true, email: inv.email } };
}

export default async function handler(req: any, res?: any) {
  if (res && typeof res.status === "function") {
    if (req.method !== "POST" && req.method !== "DELETE") {
      return res.status(405).json({ error: "Method Not Allowed" });
    }
    const payload = req.method === "DELETE" ? { ...req.body, action: "revoke" } : req.body;
    const result = await processInvitationPayload(req.headers?.authorization, payload);
    return res.status(result.status).json(result.data);
  }

  if (req.method !== "POST" && req.method !== "DELETE") {
    return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }
  const authHeader = req.headers?.get ? req.headers.get("authorization") : undefined;
  const rawBody = await req.json().catch(() => ({}));
  const payload = req.method === "DELETE" ? { ...rawBody, action: "revoke" } : rawBody;
  const result = await processInvitationPayload(authHeader || undefined, payload);
  return new Response(JSON.stringify(result.data), {
    status: result.status,
    headers: { "Content-Type": "application/json" },
  });
}

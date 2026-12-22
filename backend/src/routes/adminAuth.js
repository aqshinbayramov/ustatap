const express = require('express');
const pool = require('../db');
const {
  hashPasswordArgon2,
  verifyPasswordArgon2,
  generateSecureToken,
  hashToken,
  hashOtpCode,
  verifyOtpHash,
  validateStrongPassword,
  extractClientIp,
  parseDeviceInfo,
} = require('../utils/adminSecurity');
const {
  getSecuritySettings,
  logAdminAudit,
  createSecurityNotification,
} = require('../utils/adminAudit');
const {
  requireAdminIpWhitelist,
  isIpAllowedForAdmin,
  isLocalDevBypassAllowed,
} = require('../middleware/adminIpWhitelist');
const { authenticateAdmin } = require('../middleware/adminAuth');
const { generateOtpCode, sendEmailOtp, sendSmsOtp } = require('../utils/otpService');

const router = express.Router();

// ============================================================================
// 1. DAİMİ ADMİN GİRİŞİ, SESSİYA VƏ IP QAPISI (HAMISI IP WHITELIST İLƏ QORUNUR)
// ============================================================================

// Frontend Admin Login səhifəsini göstərməzdən əvvəl IP Whitelist yoxlaması
router.get('/access-check', requireAdminIpWhitelist, (req, res) => {
  res.json({ allowed: true });
});

// Daimi Admin Login (E-poçt və ya Telefon + Argon2id Şifrə)
function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '';
  const rawIp = Array.isArray(xff)
    ? xff[0]
    : typeof xff === 'string' && xff.trim()
      ? xff.split(',')[0].trim()
      : req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || '127.0.0.1';
  return String(rawIp).replace(/^::ffff:/i, '').trim() || '127.0.0.1';
}

async function autoWhitelistAdminIp(db, req, adminId, fullName) {
  try {
    const ipAddress = getClientIp(req);
    if (!adminId) return;
    const desc = `Qeydiyyat zamanı avtomatik əlavə edildi (${fullName || 'Admin'})`;
    const existing = await db.query(
      'SELECT id FROM admin_ip_whitelist WHERE ip_address = $1 AND COALESCE(admin_id, 0) = COALESCE($2::int, 0) LIMIT 1',
      [ipAddress, adminId]
    );
    if (existing.rows.length > 0) {
      await db.query(
        `UPDATE admin_ip_whitelist
         SET is_active = TRUE, description = $1, updated_by = $2, updated_at = NOW()
         WHERE id = $3`,
        [desc, adminId, existing.rows[0].id]
      );
    } else {
      await db.query(
        `INSERT INTO admin_ip_whitelist (ip_address, admin_id, description, is_active, created_by, updated_by, created_at, updated_at)
         VALUES ($1, $2, $3, TRUE, $2, $2, NOW(), NOW())`,
        [ipAddress, adminId, desc]
      );
    }
    console.log('[ADMIN_IP_AUTO_WHITELIST] Added IP:', ipAddress, 'for admin_id:', adminId);
  } catch (err) {
    console.error('[ADMIN_IP_AUTO_WHITELIST_ERR]:', err.message);
  }
}

router.post('/login', requireAdminIpWhitelist, async (req, res) => {
  const clientIp = req.clientIp;
  const userAgent = req.headers['user-agent'] || '';
  const deviceInfo = parseDeviceInfo(userAgent);

  try {
    const { identifier, email, password } = req.body;
    const rawIdentifier = String(identifier || email || '').trim();

    if (!rawIdentifier || !password) {
      return res.status(400).json({ message: 'E-poçt (və ya telefon nömrəsi) və şifrə tələb olunur.' });
    }

    const settings = await getSecuritySettings();
    const maxAttempts = Number(settings.max_login_attempts) || 5;
    const lockoutMinutes = Number(settings.lockout_minutes) || 15;
    const sessionTtlHours = Number(settings.session_ttl_hours) || 8;

    // IP əsaslı brute-force yoxlaması
    const recentFailures = await pool.query(
      `SELECT COUNT(*)::int AS cnt
       FROM admin_login_attempts
       WHERE ip_address = $1
         AND succeeded = FALSE
         AND created_at > NOW() - ($2::text || ' minutes')::interval`,
      [clientIp, String(lockoutMinutes)]
    );

    if (recentFailures.rows[0].cnt >= maxAttempts) {
      await logAdminAudit({
        action: 'ADMIN_LOGIN_RATE_LIMITED',
        targetType: 'IP_ADDRESS',
        targetId: clientIp,
        result: 'BLOCKED',
        req,
        details: { identifier: rawIdentifier, recent_failures: recentFailures.rows[0].cnt },
      });
      await createSecurityNotification({
        eventType: 'BRUTE_FORCE_ALERT',
        severity: 'CRITICAL',
        title: 'Çoxsaylı uğursuz Admin giriş cəhdləri',
        message: `${clientIp} ünvanından son ${lockoutMinutes} dəqiqədə ${recentFailures.rows[0].cnt} uğursuz giriş cəhdi qeydə alındı və giriş müvəqqəti bloklandı.`,
        ipAddress: clientIp,
        sendEmail: true,
        dedupeMinutes: 10,
      });
      return res.status(429).json({
        message: `Çoxsaylı uğursuz cəhd. ${lockoutMinutes} dəqiqə sonra yenidən cəhd edin.`,
      });
    }

    // E-poçt və ya telefonla admini tap
    let admin = null;
    if (rawIdentifier.includes('@')) {
      const { rows } = await pool.query('SELECT * FROM admin_accounts WHERE email = $1 LIMIT 1', [
        rawIdentifier.toLowerCase(),
      ]);
      admin = rows[0] || null;
    } else {
      const digits = rawIdentifier.replace(/\D/g, '');
      if (digits.length >= 7) {
        const { rows } = await pool.query(
          `SELECT * FROM admin_accounts
           WHERE phone = $1
              OR regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') = $2
              OR (LENGTH($2) >= 9 AND RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 9) = RIGHT($2, 9))
           LIMIT 1`,
          [rawIdentifier, digits]
        );
        admin = rows[0] || null;
      }
    }

    if (!admin) {
      await pool.query(
        'INSERT INTO admin_login_attempts (identifier, ip_address, succeeded) VALUES ($1, $2, FALSE)',
        [rawIdentifier, clientIp]
      );
      await logAdminAudit({
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'ADMIN_ACCOUNT',
        targetId: rawIdentifier,
        result: 'FAILURE',
        req,
        details: { reason: 'ACCOUNT_NOT_FOUND' },
      });
      return res.status(401).json({ message: 'Giriş məlumatları yanlışdır.' });
    }

    // Hesab kilidi (lockout) yoxlaması
    if (admin.locked_until && new Date(admin.locked_until) > new Date()) {
      await logAdminAudit({
        actorAdminId: admin.id,
        actorName: admin.full_name,
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN_LOCKED',
        targetType: 'ADMIN_ACCOUNT',
        targetId: admin.id,
        result: 'BLOCKED',
        req,
      });
      return res.status(429).json({
        message: 'Hesabınız çoxsaylı uğursuz cəhdə görə müvəqqəti kilidlənib. Bir qədər sonra yenidən cəhd edin.',
      });
    }

    const passwordValid = await verifyPasswordArgon2(admin.password_hash, password);
    if (!passwordValid) {
      const nextFailed = (admin.failed_login_attempts || 0) + 1;
      const shouldLock = nextFailed >= maxAttempts;

      await pool.query(
        'INSERT INTO admin_login_attempts (identifier, ip_address, succeeded) VALUES ($1, $2, FALSE)',
        [rawIdentifier, clientIp]
      );
      await pool.query(
        `UPDATE admin_accounts
         SET failed_login_attempts = $1,
             locked_until = CASE WHEN $2 THEN NOW() + ($3::text || ' minutes')::interval ELSE locked_until END
         WHERE id = $4`,
        [nextFailed, shouldLock, String(lockoutMinutes), admin.id]
      );

      await logAdminAudit({
        actorAdminId: admin.id,
        actorName: admin.full_name,
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'ADMIN_ACCOUNT',
        targetId: admin.id,
        result: 'FAILURE',
        req,
        details: { reason: 'INVALID_PASSWORD', failed_attempts: nextFailed },
      });

      if (shouldLock) {
        await createSecurityNotification({
          eventType: 'BRUTE_FORCE_ALERT',
          severity: 'CRITICAL',
          title: 'Admin hesabı uğursuz cəhdlərə görə kilidləndi',
          message: `${admin.full_name} (${admin.email}) hesabına ${clientIp} ünvanından ${nextFailed} uğursuz giriş cəhdi oldu və hesab ${lockoutMinutes} dəqiqəlik kilidləndi.`,
          ipAddress: clientIp,
          relatedAdminId: admin.id,
          sendEmail: true,
        });
      }

      return res.status(401).json({ message: 'Giriş məlumatları yanlışdır.' });
    }

    // Hesab statusu yoxlamaları
    if (admin.status === 'PENDING_APPROVAL') {
      await logAdminAudit({
        actorAdminId: admin.id,
        actorName: admin.full_name,
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN_BLOCKED_PENDING',
        targetType: 'ADMIN_ACCOUNT',
        targetId: admin.id,
        result: 'BLOCKED',
        req,
      });
      return res.status(403).json({
        message: 'Hesabınız hələ Baş Admin tərəfindən təsdiqlənməyib (Pending Approval).',
      });
    }

    if (admin.status !== 'ACTIVE') {
      await logAdminAudit({
        actorAdminId: admin.id,
        actorName: admin.full_name,
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN_BLOCKED_INACTIVE',
        targetType: 'ADMIN_ACCOUNT',
        targetId: admin.id,
        result: 'BLOCKED',
        req,
        details: { status: admin.status },
      });
      return res.status(403).json({
        message: 'Hesabınız deaktiv edilib və ya rədd olunub.',
      });
    }

    // Konkret bu admin üçün IP Whitelist yoxlaması
    const ipAllowed = await isIpAllowedForAdmin(clientIp, admin.id);
    if (!ipAllowed) {
      await logAdminAudit({
        actorAdminId: admin.id,
        actorName: admin.full_name,
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN_BLOCKED_IP',
        targetType: 'ADMIN_ACCOUNT',
        targetId: admin.id,
        result: 'BLOCKED',
        req,
        details: { ip: clientIp },
      });
      await createSecurityNotification({
        eventType: 'UNAUTHORIZED_IP_ACCESS',
        severity: 'CRITICAL',
        title: 'Admin hesabına icazəsiz IP-dən giriş cəhdi',
        message: `${admin.full_name} (${admin.email}) hesabına bu admin üçün icazəli olmayan IP-dən (${clientIp}) giriş cəhdi bloklandı.`,
        ipAddress: clientIp,
        relatedAdminId: admin.id,
        sendEmail: true,
      });
      return res.status(403).json({
        message: 'Bu IP ünvanı sizin admin hesabınız üçün icazəli deyil.',
      });
    }

    // Yeni cihaz / IP aşkarlanması
    const isNewDevice =
      (admin.last_login_device && admin.last_login_device !== deviceInfo) ||
      (admin.last_login_ip && admin.last_login_ip !== clientIp);

    // Yeni kriptoqrafik sessiya yarat (2FA gələcəkdə buraya asanlıqla əlavə oluna bilər)
    const rawSessionToken = generateSecureToken(48);
    const sessionTokenHash = hashToken(rawSessionToken);
    const expiresAt = new Date(Date.now() + sessionTtlHours * 60 * 60 * 1000);

    await pool.query(
      `INSERT INTO admin_sessions (admin_id, token_hash, ip_address, user_agent, device_info, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [admin.id, sessionTokenHash, clientIp, userAgent, deviceInfo, expiresAt]
    );

    await pool.query(
      'INSERT INTO admin_login_attempts (identifier, ip_address, succeeded) VALUES ($1, $2, TRUE)',
      [rawIdentifier, clientIp]
    );

    await pool.query(
      `UPDATE admin_accounts
       SET failed_login_attempts = 0,
           locked_until = NULL,
           last_login_at = NOW(),
           last_login_ip = $1,
           last_login_user_agent = $2,
           last_login_device = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [clientIp, userAgent, deviceInfo, admin.id]
    );

    await logAdminAudit({
      actorAdminId: admin.id,
      actorName: admin.full_name,
      actorEmail: admin.email,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetType: 'ADMIN_ACCOUNT',
      targetId: admin.id,
      result: 'SUCCESS',
      req,
      details: { device: deviceInfo, new_device: Boolean(isNewDevice) },
    });

    if (isNewDevice) {
      await createSecurityNotification({
        eventType: 'NEW_DEVICE_LOGIN',
        severity: 'WARNING',
        title: 'Admin hesabına yeni cihaz/IP-dən giriş',
        message: `${admin.full_name} (${admin.email}) hesabına yeni cihazdan (${deviceInfo}) / IP-dən (${clientIp}) uğurlu giriş edildi.`,
        ipAddress: clientIp,
        relatedAdminId: admin.id,
        metadata: { previous_ip: admin.last_login_ip, previous_device: admin.last_login_device, new_device: deviceInfo },
        sendEmail: true,
      });
    }

    res.json({
      token: rawSessionToken,
      expiresAt,
      admin: {
        id: admin.id,
        first_name: admin.first_name,
        last_name: admin.last_name,
        full_name: admin.full_name,
        email: admin.email,
        phone: admin.phone,
        role: admin.role,
        status: admin.status,
        permissions: Array.isArray(admin.permissions) ? admin.permissions : [],
        must_change_password: admin.must_change_password,
        two_factor_enabled: admin.two_factor_enabled,
      },
    });
  } catch (err) {
    console.error('[AdminLogin] Xəta:', err);
    res.status(500).json({ message: 'Giriş zamanı server xətası baş verdi.' });
  }
});

// Cari Admin məlumatı
router.get('/me', requireAdminIpWhitelist, authenticateAdmin({ allowPasswordChangeOnly: true }), (req, res) => {
  res.json({ admin: req.admin });
});

// Admin Çıxış (Cari sessiyanı dərhal etibarsızlaşdırır)
router.post('/logout', requireAdminIpWhitelist, authenticateAdmin({ allowPasswordChangeOnly: true }), async (req, res) => {
  try {
    await pool.query(
      `UPDATE admin_sessions
       SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'USER_LOGOUT'
       WHERE id = $1`,
      [req.adminSession.id]
    );

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_LOGOUT',
      targetType: 'ADMIN_SESSION',
      targetId: req.adminSession.id,
      result: 'SUCCESS',
      req,
    });

    res.json({ message: 'Sessiya uğurla bağlandı.' });
  } catch (err) {
    res.status(500).json({ message: 'Çıxış zamanı xəta baş verdi.' });
  }
});

// Admin Şifrə Yeniləmə (Digər bütün aktiv sessiyalar dərhal bağlanır)
router.post(
  '/change-password',
  requireAdminIpWhitelist,
  authenticateAdmin({ allowPasswordChangeOnly: true }),
  async (req, res) => {
    try {
      const { current_password, new_password, confirm_password } = req.body;

      if (!current_password || !new_password || !confirm_password) {
        return res.status(400).json({ message: 'Bütün şifrə sahələri doldurulmalıdır.' });
      }
      if (new_password !== confirm_password) {
        return res.status(400).json({ message: 'Yeni şifrə və təkrarı eyni deyil.' });
      }

      const passErr = validateStrongPassword(new_password);
      if (passErr) {
        return res.status(400).json({ message: passErr });
      }

      const { rows } = await pool.query('SELECT password_hash FROM admin_accounts WHERE id = $1', [req.admin.id]);
      const ok = await verifyPasswordArgon2(rows[0].password_hash, current_password);
      if (!ok) {
        return res.status(400).json({ message: 'Cari şifrə yanlışdır.' });
      }

      const newHash = await hashPasswordArgon2(new_password);
      await pool.query(
        `UPDATE admin_accounts
         SET password_hash = $1, must_change_password = FALSE, updated_at = NOW()
         WHERE id = $2`,
        [newHash, req.admin.id]
      );

      // Cari sessiya istisna olmaqla bütün digər sessiyaları dərhal ləğv et
      await pool.query(
        `UPDATE admin_sessions
         SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'PASSWORD_CHANGED'
         WHERE admin_id = $1 AND id != $2 AND is_revoked = FALSE`,
        [req.admin.id, req.adminSession.id]
      );

      await logAdminAudit({
        actorAdminId: req.admin.id,
        actorName: req.admin.full_name,
        actorEmail: req.admin.email,
        action: 'ADMIN_PASSWORD_CHANGED',
        targetType: 'ADMIN_ACCOUNT',
        targetId: req.admin.id,
        result: 'SUCCESS',
        req,
      });

      res.json({ message: 'Şifrəniz yeniləndi və digər bütün sessiyalar bağlandı.' });
    } catch (err) {
      console.error('[AdminChangePassword] Xəta:', err);
      res.status(500).json({ message: 'Şifrə yenilənərkən xəta baş verdi.' });
    }
  }
);

// ============================================================================
// 2. BİRDƏFƏLİK DƏVƏT LİNKİ VƏ İKİLİ (SMS + E-POÇT) OTP QEYDİYYAT AXINI
// ============================================================================

async function checkIfClientIpIsWhitelisted(clientIp) {
  if (!clientIp) return false;
  if (isLocalDevBypassAllowed(clientIp)) return true;
  try {
    const { rows } = await pool.query(
      'SELECT id FROM admin_ip_whitelist WHERE ip_address = $1 AND is_active = TRUE LIMIT 1',
      [clientIp]
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function issueAdminOtp(regSessionId, channel, target, firstName, settings) {
  const otpTtlMinutes = Number(settings.otp_ttl_minutes) || 2;
  const otpMaxAttempts = Number(settings.otp_max_attempts) || 5;
  const resendCooldownSec = Number(settings.otp_resend_cooldown_seconds) || 60;

  const rawCode = generateOtpCode();
  const saltContext = `admin_reg:${regSessionId}:${channel}`;
  const codeHash = hashOtpCode(rawCode, saltContext);
  const expiresAt = new Date(Date.now() + otpTtlMinutes * 60 * 1000);
  const resendAvailableAt = new Date(Date.now() + resendCooldownSec * 1000);

  // Əvvəlki istifadə olunmamış OTP-ləri etibarsızlaşdır
  await pool.query(
    `UPDATE admin_otp_challenges
     SET is_used = TRUE, used_at = NOW()
     WHERE registration_session_id = $1 AND channel = $2 AND is_used = FALSE`,
    [regSessionId, channel]
  );

  await pool.query(
    `INSERT INTO admin_otp_challenges
      (registration_session_id, channel, target, code_hash, max_attempts, expires_at, resend_available_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [regSessionId, channel, target, codeHash, otpMaxAttempts, expiresAt, resendAvailableAt]
  );

  let deliveryResult;
  if (channel === 'EMAIL') {
    deliveryResult = await sendEmailOtp(target, rawCode, firstName);
  } else {
    deliveryResult = await sendSmsOtp(target, rawCode);
  }

  return {
    channel,
    target,
    expiresAt,
    resendAvailableAt,
    delivered: deliveryResult.delivered,
    devCode: deliveryResult.devCode || null,
  };
}

// Dəvət kodunun ilk istifadədə sessiyaya bağlanması (başqa brauzer/şəxs təkrar aça bilməz)
router.post('/invite/claim', async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { token, claimToken } = req.body;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ message: 'Dəvət tokeni təqdim edilməyib.' });
    }

    const tokenHash = hashToken(token.trim());
    const { rows } = await pool.query('SELECT * FROM admin_invitations WHERE token_hash = $1 LIMIT 1', [
      tokenHash,
    ]);

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Dəvət kodu etibarsızdır və ya tapılmadı.' });
    }

    const invite = rows[0];

    if (invite.status === 'REVOKED') {
      return res.status(410).json({ message: 'Bu dəvət kodu Super Admin tərəfindən ləğv edilib.' });
    }
    if (invite.status === 'COMPLETED') {
      return res.status(410).json({ message: 'Bu dəvət kodu artıq istifadə olunub.' });
    }
    if (invite.status === 'INVALIDATED') {
      return res.status(410).json({
        message: 'Bu dəvət kodu etibarsızlaşdırılıb. Yeni dəvət kodu üçün Super Admin-ə müraciət edin.',
      });
    }

    if (new Date(invite.expires_at) <= new Date() || invite.status === 'EXPIRED') {
      if (invite.status !== 'EXPIRED') {
        await pool.query("UPDATE admin_invitations SET status = 'EXPIRED' WHERE id = $1", [invite.id]);
      }
      return res.status(410).json({
        message: 'Bu dəvət kodunun etibarlılıq müddəti bitib. Yeni kod üçün Super Admin-ə müraciət edin.',
      });
    }

    const canShowLoginOption = await checkIfClientIpIsWhitelisted(clientIp);

    // Əgər link artıq CLAIMED olunubsa, yalnız eyni brauzer sessiyası (claimToken) davam edə bilər
    if (invite.status === 'CLAIMED') {
      if (claimToken && hashToken(claimToken) === invite.claimed_session_hash) {
        return res.json({
          valid: true,
          claimToken,
          expiresAt: invite.expires_at,
          canShowLoginOption,
        });
      }

      await logAdminAudit({
        action: 'INVITATION_REUSE_BLOCKED',
        targetType: 'ADMIN_INVITATION',
        targetId: invite.id,
        result: 'BLOCKED',
        req,
        ipAddress: clientIp,
      });

      return res.status(410).json({
        message:
          'Bu dəvət kodu artıq başqa sessiyada açılıb və ya yarımçıq qalıb. Yeni dəvət kodu üçün Super Admin-ə müraciət edin.',
      });
    }

    // İlk açılış: linki bu sessiyaya birdəfəlik kilidlə
    const newClaimToken = generateSecureToken(32);
    const claimHash = hashToken(newClaimToken);

    await pool.query(
      `UPDATE admin_invitations
       SET status = 'CLAIMED',
           claimed_session_hash = $1,
           claimed_ip = $2,
           claimed_at = NOW()
       WHERE id = $3 AND status = 'ACTIVE'`,
      [claimHash, clientIp, invite.id]
    );

    await logAdminAudit({
      action: 'INVITATION_CLAIMED',
      targetType: 'ADMIN_INVITATION',
      targetId: invite.id,
      result: 'SUCCESS',
      req,
      ipAddress: clientIp,
    });

    await createSecurityNotification({
      eventType: 'INVITATION_USED',
      severity: 'INFO',
      title: 'Admin dəvət kodu açıldı',
      message: `ID #${invite.id} dəvət kodu ${clientIp} ünvanından qeydiyyat üçün açıldı.`,
      ipAddress: clientIp,
      metadata: { invitation_id: invite.id },
      sendEmail: false,
    });

    return res.json({
      valid: true,
      claimToken: newClaimToken,
      expiresAt: invite.expires_at,
      canShowLoginOption,
    });
  } catch (err) {
    console.error('[InviteClaim] Xəta:', err);
    res.status(500).json({ message: 'Dəvət kodu yoxlanılarkən xəta baş verdi.' });
  }
});

// Yeni Admin Qeydiyyat Formasını Təsdiqlə və Həm SMS, Həm E-poçt OTP Göndər
router.post('/invite/register', async (req, res) => {
  const clientIp = extractClientIp(req);
  const userAgent = req.headers['user-agent'] || '';

  try {
    const {
      token,
      claimToken,
      first_name,
      last_name,
      phone,
      email,
      password,
      confirm_password,
    } = req.body;

    if (!token || !claimToken) {
      return res.status(400).json({ message: 'Dəvət sessiyası etibarsızdır. Yeni dəvət kodu tələb olunur.' });
    }

    const tokenHash = hashToken(token.trim());
    const claimHash = hashToken(claimToken.trim());

    const invRes = await pool.query('SELECT * FROM admin_invitations WHERE token_hash = $1 LIMIT 1', [
      tokenHash,
    ]);
    if (invRes.rows.length === 0) {
      return res.status(404).json({ message: 'Dəvət kodu tapılmadı.' });
    }

    const invite = invRes.rows[0];
    if (invite.status !== 'CLAIMED' || invite.claimed_session_hash !== claimHash) {
      return res.status(410).json({
        message: 'Bu dəvət kodu etibarsızdır və ya başqa sessiyaya bağlıdır.',
      });
    }
    if (new Date(invite.expires_at) <= new Date()) {
      await pool.query("UPDATE admin_invitations SET status = 'EXPIRED' WHERE id = $1", [invite.id]);
      return res.status(410).json({ message: 'Dəvət kodunun müddəti bitib.' });
    }

    // Məcburi sahələrin yoxlanması
    const cleanFirst = String(first_name || '').trim();
    const cleanLast = String(last_name || '').trim();
    const cleanPhone = String(phone || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanFirst || !cleanLast || !cleanPhone || !cleanEmail || !password || !confirm_password) {
      return res.status(400).json({ message: 'Bütün sahələrin doldurulması məcburidir.' });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Düzgün e-poçt ünvanı daxil edin.' });
    }

    const phoneDigits = cleanPhone.replace(/\D/g, '');
    if (phoneDigits.length < 9) {
      return res.status(400).json({ message: 'Düzgün mobil telefon nömrəsi daxil edin.' });
    }

    const passErr = validateStrongPassword(password);
    if (passErr) {
      return res.status(400).json({ message: passErr });
    }

    if (password !== confirm_password) {
      return res.status(400).json({ message: 'Şifrə və təkrar şifrə tam uyğun olmalıdır.' });
    }

    // E-poçt və mobil nömrənin unikallıq yoxlaması
    const dupCheck = await pool.query(
      `SELECT email, phone FROM admin_accounts
       WHERE email = $1
          OR phone = $2
          OR regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') = $3
       LIMIT 1`,
      [cleanEmail, cleanPhone, phoneDigits]
    );

    if (dupCheck.rows.length > 0) {
      if (dupCheck.rows[0].email === cleanEmail) {
        return res.status(409).json({ message: 'Bu e-poçt ünvanı ilə artıq admin hesabı mövcuddur.' });
      }
      return res.status(409).json({ message: 'Bu mobil nömrə ilə artıq admin hesabı mövcuddur.' });
    }

    // Argon2id hash
    const passwordHash = await hashPasswordArgon2(password);
    const regSessionToken = generateSecureToken(32);
    const regSessionHash = hashToken(regSessionToken);
    const regExpiresAt = new Date(Date.now() + 20 * 60 * 1000);

    // Əgər bu dəvət üçün yarımçıq qeydiyyat sessiyası varsa, yenilənməsin — yeni dəvət tələb olunsun
    const existingReg = await pool.query(
      'SELECT id FROM admin_registration_sessions WHERE invitation_id = $1 LIMIT 1',
      [invite.id]
    );
    if (existingReg.rows.length > 0) {
      return res.status(409).json({
        message: 'Bu dəvət kodu ilə qeydiyyat artıq başladılıb. Yeni dəvət kodu tələb edin.',
      });
    }

    const regRes = await pool.query(
      `INSERT INTO admin_registration_sessions
        (invitation_id, session_token_hash, first_name, last_name, email, phone, password_hash, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        invite.id,
        regSessionHash,
        cleanFirst,
        cleanLast,
        cleanEmail,
        cleanPhone,
        passwordHash,
        clientIp,
        userAgent,
        regExpiresAt,
      ]
    );

    const regSessionId = regRes.rows[0].id;
    const settings = await getSecuritySettings();

    // Həm SMS, həm də E-poçt OTP göndər
    let smsOtp, emailOtp;
    try {
      smsOtp = await issueAdminOtp(regSessionId, 'SMS', cleanPhone, cleanFirst, settings);
    } catch (smsErr) {
      return res.status(502).json({
        message: `SMS təsdiq kodu göndərilə bilmədi: ${smsErr.message}`,
      });
    }

    try {
      emailOtp = await issueAdminOtp(regSessionId, 'EMAIL', cleanEmail, cleanFirst, settings);
    } catch (emailErr) {
      return res.status(502).json({
        message: `E-poçt təsdiq kodu göndərilə bilmədi: ${emailErr.message}`,
      });
    }

    res.status(201).json({
      regSessionToken,
      phone: cleanPhone,
      email: cleanEmail,
      phoneVerified: false,
      emailVerified: false,
      sms: {
        expiresAt: smsOtp.expiresAt,
        resendAvailableAt: smsOtp.resendAvailableAt,
        delivered: smsOtp.delivered,
        devCode: smsOtp.devCode,
      },
      emailOtp: {
        expiresAt: emailOtp.expiresAt,
        resendAvailableAt: emailOtp.resendAvailableAt,
        delivered: emailOtp.delivered,
        devCode: emailOtp.devCode,
      },
      message: 'Həm mobil nömrənizə, həm də e-poçt ünvanınıza 6 rəqəmli təsdiq kodu göndərildi.',
    });
  } catch (err) {
    console.error('[AdminInviteRegister] Xəta:', err);
    res.status(500).json({ message: 'Qeydiyyat zamanı server xətası baş verdi.' });
  }
});

// Təkrar OTP göndərmə (Gözləmə müddəti / Cooldown ilə)
router.post('/invite/resend-otp', async (req, res) => {
  try {
    const { regSessionToken, channel } = req.body;
    if (!regSessionToken || !['SMS', 'EMAIL'].includes(channel)) {
      return res.status(400).json({ message: 'Sessiya və kanal düzgün təqdim edilməyib.' });
    }

    const regHash = hashToken(regSessionToken.trim());
    const regRes = await pool.query(
      'SELECT * FROM admin_registration_sessions WHERE session_token_hash = $1 LIMIT 1',
      [regHash]
    );
    if (regRes.rows.length === 0) {
      return res.status(404).json({ message: 'Qeydiyyat sessiyası tapılmadı.' });
    }

    const reg = regRes.rows[0];
    if (reg.completed_at || new Date(reg.expires_at) <= new Date()) {
      return res.status(410).json({ message: 'Qeydiyyat sessiyası bitib.' });
    }
    if ((channel === 'SMS' && reg.phone_verified) || (channel === 'EMAIL' && reg.email_verified)) {
      return res.status(400).json({ message: 'Bu kanal artıq təsdiqlənib.' });
    }

    const lastOtp = await pool.query(
      `SELECT resend_available_at FROM admin_otp_challenges
       WHERE registration_session_id = $1 AND channel = $2
       ORDER BY created_at DESC LIMIT 1`,
      [reg.id, channel]
    );

    if (lastOtp.rows.length > 0 && new Date(lastOtp.rows[0].resend_available_at) > new Date()) {
      const waitSec = Math.ceil((new Date(lastOtp.rows[0].resend_available_at) - Date.now()) / 1000);
      return res.status(429).json({
        message: `Yeni kod göndərmək üçün ${waitSec} saniyə gözləyin.`,
      });
    }

    const settings = await getSecuritySettings();
    const target = channel === 'EMAIL' ? reg.email : reg.phone;

    try {
      const otp = await issueAdminOtp(reg.id, channel, target, reg.first_name, settings);
      res.json({
        channel,
        expiresAt: otp.expiresAt,
        resendAvailableAt: otp.resendAvailableAt,
        delivered: otp.delivered,
        devCode: otp.devCode,
        message: `${channel === 'EMAIL' ? 'E-poçt ünvanınıza' : 'Mobil nömrənizə'} yeni 6 rəqəmli kod göndərildi.`,
      });
    } catch (sendErr) {
      return res.status(502).json({ message: `OTP göndərilmədi: ${sendErr.message}` });
    }
  } catch (err) {
    console.error('[AdminResendOtp] Xəta:', err);
    res.status(500).json({ message: 'OTP yenidən göndərilərkən xəta baş verdi.' });
  }
});

// SMS və ya E-poçt OTP kodunu təsdiqlə — Hər ikisi təsdiqləndikdə PENDING_APPROVAL hesabı yaradılır
router.post('/invite/verify-otp', async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { regSessionToken, channel, code } = req.body;
    const cleanCode = String(code || '').trim();

    if (!regSessionToken || !['SMS', 'EMAIL'].includes(channel) || cleanCode.length !== 6) {
      return res.status(400).json({ message: '6 rəqəmli təsdiq kodu və düzgün məlumatlar tələb olunur.' });
    }

    const regHash = hashToken(regSessionToken.trim());
    const regRes = await pool.query(
      'SELECT * FROM admin_registration_sessions WHERE session_token_hash = $1 LIMIT 1',
      [regHash]
    );
    if (regRes.rows.length === 0) {
      return res.status(404).json({ message: 'Qeydiyyat sessiyası tapılmadı.' });
    }

    const reg = regRes.rows[0];
    if (reg.completed_at || new Date(reg.expires_at) <= new Date()) {
      return res.status(410).json({ message: 'Qeydiyyat sessiyasının müddəti bitib.' });
    }

    if ((channel === 'SMS' && reg.phone_verified) || (channel === 'EMAIL' && reg.email_verified)) {
      return res.json({
        channel,
        phoneVerified: reg.phone_verified,
        emailVerified: reg.email_verified,
        completed: false,
        message: 'Bu kanal artıq təsdiqlənib.',
      });
    }

    const otpRes = await pool.query(
      `SELECT * FROM admin_otp_challenges
       WHERE registration_session_id = $1 AND channel = $2
       ORDER BY created_at DESC LIMIT 1`,
      [reg.id, channel]
    );

    if (otpRes.rows.length === 0) {
      return res.status(400).json({ message: 'Aktiv OTP kodu tapılmadı. Yeni kod göndərin.' });
    }

    const otp = otpRes.rows[0];

    if (otp.is_used) {
      return res.status(400).json({ message: 'Bu OTP kodu artıq istifadə olunub. Yeni kod göndərin.' });
    }

    if (new Date(otp.expires_at) <= new Date()) {
      return res.status(400).json({ message: 'OTP kodunun etibarlılıq müddəti (2 dəqiqə) bitib.' });
    }

    if (otp.attempts >= otp.max_attempts) {
      return res.status(429).json({
        message: 'Yanlış kod cəhd limiti dolub. Yeni OTP kodu göndərməlisiniz.',
      });
    }

    const saltContext = `admin_reg:${reg.id}:${channel}`;
    const isMatch = verifyOtpHash(cleanCode, saltContext, otp.code_hash);

    if (!isMatch) {
      const nextAttempts = otp.attempts + 1;
      await pool.query('UPDATE admin_otp_challenges SET attempts = $1 WHERE id = $2', [
        nextAttempts,
        otp.id,
      ]);
      const left = Math.max(0, otp.max_attempts - nextAttempts);
      return res.status(400).json({
        message:
          left > 0
            ? `OTP kodu yanlışdır. Qalan cəhd sayı: ${left}.`
            : 'Yanlış kod cəhd limiti dolub. Yeni OTP kodu göndərin.',
      });
    }

    // OTP düzgündür: bir dəfə istifadə olundu kimi işarələ
    await pool.query('UPDATE admin_otp_challenges SET is_used = TRUE, used_at = NOW() WHERE id = $1', [
      otp.id,
    ]);

    const col = channel === 'SMS' ? 'phone_verified' : 'email_verified';
    const updatedRegRes = await pool.query(
      `UPDATE admin_registration_sessions SET ${col} = TRUE WHERE id = $1 RETURNING *`,
      [reg.id]
    );
    const updatedReg = updatedRegRes.rows[0];

    // Hər iki kanal (SMS və E-poçt) təsdiqlənibsə -> PENDING_APPROVAL hesabı yarat
    if (updatedReg.phone_verified && updatedReg.email_verified) {
      const fullName = `${updatedReg.first_name} ${updatedReg.last_name}`;

      let newAdmin;
      try {
        const insertRes = await pool.query(
          `INSERT INTO admin_accounts
            (first_name, last_name, full_name, email, phone, password_hash, role, status, permissions, phone_verified, email_verified)
           VALUES ($1, $2, $3, $4, $5, $6, 'ADMIN', 'PENDING_APPROVAL', '[]'::jsonb, TRUE, TRUE)
           RETURNING id, full_name, email, phone, status`,
          [
            updatedReg.first_name,
            updatedReg.last_name,
            fullName,
            updatedReg.email,
            updatedReg.phone,
            updatedReg.password_hash,
          ]
        );
        newAdmin = insertRes.rows[0];
        await autoWhitelistAdminIp(pool, req, newAdmin.id, fullName);
      } catch (dbErr) {
        if (dbErr.code === '23505') {
          return res.status(409).json({ message: 'Bu e-poçt və ya telefon nömrəsi artıq qeydiyyatdan keçib.' });
        }
        throw dbErr;
      }

      await pool.query(
        `UPDATE admin_invitations
         SET status = 'COMPLETED', used_at = NOW(), registered_admin_id = $1
         WHERE id = $2`,
        [newAdmin.id, updatedReg.invitation_id]
      );

      await pool.query('UPDATE admin_registration_sessions SET completed_at = NOW() WHERE id = $1', [
        updatedReg.id,
      ]);

      await logAdminAudit({
        actorAdminId: newAdmin.id,
        actorName: newAdmin.full_name,
        actorEmail: newAdmin.email,
        action: 'ADMIN_REGISTRATION_COMPLETED',
        targetType: 'ADMIN_ACCOUNT',
        targetId: newAdmin.id,
        result: 'SUCCESS',
        req,
        ipAddress: clientIp,
        details: { invitation_id: updatedReg.invitation_id, status: 'PENDING_APPROVAL' },
      });

      await createSecurityNotification({
        eventType: 'NEW_ADMIN_PENDING',
        severity: 'INFO',
        title: 'Yeni Admin Qeydiyyatı Təsdiq Gözləyir',
        message: `${newAdmin.full_name} (${newAdmin.email} / ${newAdmin.phone}) SMS və E-poçt təsdiqini tamamladı və Baş Admin təsdiqi gözləyir.`,
        ipAddress: clientIp,
        relatedAdminId: newAdmin.id,
        sendEmail: true,
      });

      return res.json({
        channel,
        phoneVerified: true,
        emailVerified: true,
        completed: true,
        message:
          'Qeydiyyatınız uğurla tamamlandı. Hesabınız baş admin tərəfindən yoxlanıldıqdan və təsdiqləndikdən sonra admin panelinə giriş əldə edə biləcəksiniz.',
      });
    }

    return res.json({
      channel,
      phoneVerified: updatedReg.phone_verified,
      emailVerified: updatedReg.email_verified,
      completed: false,
      message:
        channel === 'SMS'
          ? 'Mobil nömrəniz təsdiqləndi. İndi e-poçt kodunu təsdiqləyin.'
          : 'E-poçt ünvanınız təsdiqləndi. İndi SMS kodunu təsdiqləyin.',
    });
  } catch (err) {
    console.error('[AdminVerifyOtp] Xəta:', err);
    res.status(500).json({ message: 'OTP təsdiqlənərkən server xətası baş verdi.' });
  }
});

module.exports = router;
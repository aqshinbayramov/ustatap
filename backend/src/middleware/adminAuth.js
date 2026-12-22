const pool = require('../db');
const { hashToken } = require('../utils/adminSecurity');
const { isIpAllowedForAdmin } = require('./adminIpWhitelist');
const { logAdminAudit, createSecurityNotification } = require('../utils/adminAudit');

/**
 * Admin Sessiya və Status Yoxlaması (Server-Side)
 * Yalnız admin_sessions cədvəlində aktiv, ləğv edilməmiş, vaxtı bitməmiş sessiyalar
 * və statusu ACTIVE olan adminlər keçə bilər. Həmçinin adminin cari IP icazəsi yoxlanır.
 */
function authenticateAdmin({ allowPasswordChangeOnly = false } = {}) {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Admin sessiyası tapılmadı. Yenidən daxil olun.' });
      }

      const rawToken = authHeader.slice(7).trim();
      if (!rawToken || rawToken.length < 32) {
        return res.status(401).json({ message: 'Etibarsız admin sessiya tokeni.' });
      }

      const tokenHash = hashToken(rawToken);

      const { rows } = await pool.query(
        `SELECT
           s.id AS session_id,
           s.is_revoked,
           s.expires_at,
           s.ip_address AS session_ip,
           a.id,
           a.first_name,
           a.last_name,
           a.full_name,
           a.email,
           a.phone,
           a.role,
           a.status,
           a.permissions,
           a.must_change_password,
           a.two_factor_enabled,
           a.last_login_at,
           a.last_login_ip,
           a.last_login_device
         FROM admin_sessions s
         JOIN admin_accounts a ON a.id = s.admin_id
         WHERE s.token_hash = $1
         LIMIT 1`,
        [tokenHash]
      );

      if (rows.length === 0) {
        return res.status(401).json({ message: 'Sessiya etibarsızdır və ya ləğv edilib.' });
      }

      const record = rows[0];

      if (record.is_revoked || new Date(record.expires_at) <= new Date()) {
        return res.status(401).json({ message: 'Sessiyanız bitib və ya ləğv edilib. Yenidən daxil olun.' });
      }

      if (record.status !== 'ACTIVE') {
        await pool.query(
          `UPDATE admin_sessions
           SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'ACCOUNT_NOT_ACTIVE'
           WHERE admin_id = $1 AND is_revoked = FALSE`,
          [record.id]
        );
        return res.status(403).json({ message: 'Admin hesabınız aktiv deyil.' });
      }

      // Adminin cari IP ünvanının konkret bu hesab üçün icazəli olub-olmadığını yoxla
      const ipAllowed = await isIpAllowedForAdmin(req.clientIp, record.id);
      if (!ipAllowed) {
        await logAdminAudit({
          actorAdminId: record.id,
          actorName: record.full_name,
          actorEmail: record.email,
          action: 'ADMIN_IP_MISMATCH_BLOCKED',
          targetType: 'ADMIN_SESSION',
          targetId: record.session_id,
          result: 'BLOCKED',
          req,
          details: { session_ip: record.session_ip, current_ip: req.clientIp },
        });
        await createSecurityNotification({
          eventType: 'UNAUTHORIZED_IP_ACCESS',
          severity: 'CRITICAL',
          title: 'Admin sessiyası icazəsiz IP-dən istifadə cəhdi',
          message: `${record.full_name} (${record.email}) hesabının sessiyası icazəsiz IP-dən (${req.clientIp}) istifadə edilməyə çalışıldı və bloklandı.`,
          ipAddress: req.clientIp,
          relatedAdminId: record.id,
          sendEmail: true,
          dedupeMinutes: 5,
        });
        return res.status(404).json({ message: 'Not Found' });
      }

      // Məcburi şifrə yeniləmə tələb olunursa, yalnız /me, /logout, /change-password icazəlidir
      if (record.must_change_password && !allowPasswordChangeOnly) {
        return res.status(403).json({
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Təhlükəsizlik tələbinə görə davam etməzdən əvvəl şifrənizi yeniləməlisiniz.',
        });
      }

      // Son aktivlik vaxtını yenilə (səssiz)
      pool.query('UPDATE admin_sessions SET last_activity_at = NOW() WHERE id = $1', [record.session_id]).catch(() => {});

      req.admin = {
        id: record.id,
        first_name: record.first_name,
        last_name: record.last_name,
        full_name: record.full_name,
        email: record.email,
        phone: record.phone,
        role: record.role,
        status: record.status,
        permissions: Array.isArray(record.permissions) ? record.permissions : [],
        must_change_password: record.must_change_password,
        two_factor_enabled: record.two_factor_enabled,
        last_login_at: record.last_login_at,
        last_login_ip: record.last_login_ip,
        last_login_device: record.last_login_device,
      };
      req.adminSession = { id: record.session_id, tokenHash };

      return next();
    } catch (err) {
      console.error('[AdminAuth] Yoxlama xətası:', err.message);
      return res.status(401).json({ message: 'Autentifikasiya xətası.' });
    }
  };
}

/**
 * Yalnız SUPER_ADMIN roluna icazə verir
 */
async function requireSuperAdmin(req, res, next) {
  if (!req.admin || req.admin.role !== 'SUPER_ADMIN') {
    await logAdminAudit({
      actorAdminId: req.admin?.id || null,
      actorName: req.admin?.full_name || null,
      actorEmail: req.admin?.email || null,
      action: 'UNAUTHORIZED_SUPER_ADMIN_ATTEMPT',
      targetType: 'ADMIN_ENDPOINT',
      targetId: req.originalUrl,
      result: 'BLOCKED',
      req,
      details: { method: req.method, path: req.originalUrl },
    });

    await createSecurityNotification({
      eventType: 'UNAUTHORIZED_ACTION',
      severity: 'WARNING',
      title: 'Super Admin bölməsinə icazəsiz cəhd',
      message: `${req.admin?.full_name || 'Naməlum'} (${req.admin?.email || '-'}) Super Admin səlahiyyəti tələb edən "${req.method} ${req.originalUrl}" əməliyyatına cəhd etdi.`,
      ipAddress: req.clientIp,
      relatedAdminId: req.admin?.id || null,
      sendEmail: true,
      dedupeMinutes: 5,
    });

    return res.status(403).json({
      message: 'Bu əməliyyat yalnız Super Admin səlahiyyətinə aiddir.',
    });
  }
  return next();
}

/**
 * Fərdi RBAC icazə yoxlaması (Super Admin həmişə keçir)
 */
function requirePermission(permissionKey) {
  return async (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ message: "Giriş tələb olunur." });
    }

    if (req.admin.role === "SUPER_ADMIN") {
      return next();
    }

    let rawPerms = req.admin.permissions;
    if (typeof rawPerms === "string") {
      try { rawPerms = JSON.parse(rawPerms); } catch { rawPerms = []; }
    }
    const perms = Array.isArray(rawPerms) ? rawPerms.map((x) => String(x).trim()) : [];
    const needed = String(permissionKey).trim();

    if (!perms.includes(needed)) {
      console.error("[403_PERM_CHECK]", {
        adminId: req.admin.id,
        role: req.admin.role,
        mustChangePassword: req.admin.must_change_password,
        needed,
        perms,
      });

      await logAdminAudit({
        actorAdminId: req.admin.id,
        actorName: req.admin.full_name,
        actorEmail: req.admin.email,
        action: "UNAUTHORIZED_PERMISSION_ATTEMPT",
        targetType: "PERMISSION",
        targetId: permissionKey,
        result: "BLOCKED",
        req,
        details: { method: req.method, path: req.originalUrl, required_permission: permissionKey },
      });

      await createSecurityNotification({
        eventType: "UNAUTHORIZED_ACTION",
        severity: "WARNING",
        title: "İcazəsiz admin əməliyyatı cəhdi",
        message: `${req.admin.full_name} (${req.admin.email}) icazəsi olmayan "${permissionKey}" əməliyyatına (${req.method} ${req.originalUrl}) cəhd etdi.`,
        ipAddress: req.clientIp,
        relatedAdminId: req.admin.id,
        sendEmail: false,
        dedupeMinutes: 5,
      });

      return res.status(403).json({
        message: `Bu əməliyyat üçün "${permissionKey}" icazəniz yoxdur.`,
      });
    }

    return next();
  };
}

module.exports = {
  authenticateAdmin,
  requireSuperAdmin,
  requirePermission,
};
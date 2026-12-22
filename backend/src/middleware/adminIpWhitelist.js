const pool = require('../db');
const { extractClientIp, isValidIp } = require('../utils/adminSecurity');
const { logAdminAudit, createSecurityNotification } = require('../utils/adminAudit');

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1']);

/**
 * Lokal test rejimi YALNIZ NODE_ENV !== 'production' olduqda və
 * ADMIN_LOCAL_DEV_BYPASS_IP=true açıq şəkildə təyin edildikdə yalnız loopback IP-lərə işləyir.
 * Production mühitində heç vaxt aktivləşmir.
 */
function isLocalDevBypassAllowed(clientIp) {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.ADMIN_LOCAL_DEV_BYPASS_IP === 'true' && LOOPBACK_IPS.has(clientIp);
}

/**
 * Konkret admin hesabı üçün IP icazəsini yoxlayır:
 * - İP aktiv qlobal qeyddə (admin_id IS NULL) varsa -> icazəlidir
 * - İP həmin adminə bağlı aktiv qeyddə (admin_id = adminId) varsa -> icazəlidir
 * - Əks halda -> bloklanır (fail closed)
 */
async function isIpAllowedForAdmin(clientIp, adminId) {
  if (!clientIp || !isValidIp(clientIp)) return false;
  if (isLocalDevBypassAllowed(clientIp)) return true;

  try {
    const { rows } = await pool.query(
      `SELECT id FROM admin_ip_whitelist
       WHERE ip_address = $1
         AND is_active = TRUE
         AND (admin_id IS NULL OR admin_id = $2)
       LIMIT 1`,
      [clientIp, adminId]
    );
    return rows.length > 0;
  } catch (err) {
    console.error('[IP Whitelist] Admin IP yoxlama xətası (fail-closed):', err.message);
    return false;
  }
}

/**
 * Ümumi Admin Giriş Qapısı (IP Whitelist Middleware — FAIL-CLOSED)
 * Bütün admin API-lərindən və login/access yoxlamalarından əvvəl işləyir.
 * Whitelist boşdursa, DB xətası olarsa və ya IP siyahıda yoxdursa -> 404 Not Found.
 */
async function requireAdminIpWhitelist(req, res, next) {
  const clientIp = extractClientIp(req);
  req.clientIp = clientIp;

  try {
    if (!clientIp || !isValidIp(clientIp)) {
      await logUnauthorizedIp(req, clientIp || 'INVALID_IP', 'IP ünvanı müəyyən edilmədi');
      return res.status(404).json({ message: 'Not Found' });
    }

    if (isLocalDevBypassAllowed(clientIp)) {
      return next();
    }

    // Fail-closed: aktiv whitelist qeydləri mövcud deyilsə, bütün girişlər bloklanır
    const { rows } = await pool.query(
      `SELECT id, admin_id
       FROM admin_ip_whitelist
       WHERE ip_address = $1 AND is_active = TRUE
       LIMIT 1`,
      [clientIp]
    );

    if (rows.length === 0) {
      await logUnauthorizedIp(req, clientIp, 'IP ünvanı whitelist siyahısında deyil');
      return res.status(404).json({ message: 'Not Found' });
    }

    req.matchedWhitelistEntry = rows[0];
    return next();
  } catch (err) {
    console.error('[IP Whitelist] Kritik xəta — fail-closed aktivdir:', err.message);
    return res.status(404).json({ message: 'Not Found' });
  }
}

async function logUnauthorizedIp(req, clientIp, reason) {
  await logAdminAudit({
    action: 'UNAUTHORIZED_IP_ACCESS',
    targetType: 'ADMIN_ENDPOINT',
    targetId: req.originalUrl,
    result: 'BLOCKED',
    req,
    ipAddress: clientIp,
    details: { method: req.method, path: req.originalUrl, reason },
  });

  await createSecurityNotification({
    eventType: 'UNAUTHORIZED_IP_ACCESS',
    severity: 'CRITICAL',
    title: 'İcazəsiz IP ünvanından Admin giriş cəhdi',
    message: `İcazəsiz IP (${clientIp}) tərəfindən "${req.method} ${req.originalUrl}" ünvanına müraciət bloklandı.`,
    ipAddress: clientIp,
    metadata: { method: req.method, path: req.originalUrl, reason },
    sendEmail: true,
    dedupeMinutes: 5,
  });
}

module.exports = {
  requireAdminIpWhitelist,
  isIpAllowedForAdmin,
  isLocalDevBypassAllowed,
};
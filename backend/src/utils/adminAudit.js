const nodemailer = require('nodemailer');
const pool = require('../db');
const { extractClientIp, parseDeviceInfo } = require('./adminSecurity');

const DEFAULT_SETTINGS = {
  default_invite_ttl_minutes: 15,
  session_ttl_hours: 8,
  max_login_attempts: 5,
  lockout_minutes: 15,
  otp_ttl_minutes: 2,
  otp_max_attempts: 5,
  otp_resend_cooldown_seconds: 60,
  email_notifications_enabled: true,
  initial_setup_completed: false,
};

async function getSecuritySettings() {
  try {
    const { rows } = await pool.query('SELECT key, value FROM admin_security_settings');
    const merged = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      merged[row.key] = row.value;
    }
    return merged;
  } catch (err) {
    console.error('[AdminSettings] Oxuma xətası:', err.message);
    return { ...DEFAULT_SETTINGS };
  }
}

async function logAdminAudit({
  actorAdminId = null,
  actorName = null,
  actorEmail = null,
  action,
  targetType = null,
  targetId = null,
  result = 'SUCCESS',
  req = null,
  ipAddress = null,
  userAgent = null,
  details = null,
}) {
  try {
    const resolvedIp = ipAddress || (req ? extractClientIp(req) : null);
    const resolvedUa = userAgent || (req ? req.headers['user-agent'] || '' : '');
    const deviceInfo = parseDeviceInfo(resolvedUa);

    await pool.query(
      `INSERT INTO admin_audit_logs
        (actor_admin_id, actor_name, actor_email, action, target_type, target_id, result, ip_address, user_agent, device_info, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        actorAdminId,
        actorName,
        actorEmail,
        action,
        targetType,
        targetId !== null && targetId !== undefined ? String(targetId) : null,
        result,
        resolvedIp,
        resolvedUa,
        deviceInfo,
        details ? JSON.stringify(details) : null,
      ]
    );
  } catch (err) {
    console.error('[AuditLog] Yazma xətası:', err.message);
  }
}

async function sendSecurityEmailToSuperAdmin(title, message, severity) {
  const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  if (!smtpUser || !smtpPass) {
    return false;
  }

  try {
    const settings = await getSecuritySettings();
    if (!settings.email_notifications_enabled) {
      return false;
    }

    const { rows } = await pool.query(
      "SELECT email, full_name FROM admin_accounts WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE' LIMIT 1"
    );
    if (rows.length === 0 || !rows[0].email) {
      return false;
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    const badgeColor =
      severity === 'CRITICAL' ? '#dc2626' : severity === 'WARNING' ? '#d97706' : '#2563eb';

    await transporter.sendMail({
      from: `"UstaTAP Security" <${smtpUser}>`,
      to: rows[0].email,
      subject: `[${severity}] UstaTAP Admin Təhlükəsizlik Bildirişi: ${title}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <div style="display: inline-block; padding: 4px 10px; border-radius: 6px; background: ${badgeColor}; color: #fff; font-size: 12px; font-weight: bold; margin-bottom: 12px;">
            ${severity}
          </div>
          <h2 style="margin: 0 0 10px 0; color: #0f172a;">${title}</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">${message}</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 18px 0;" />
          <p style="color: #64748b; font-size: 12px;">Tarix: ${new Date().toISOString()}</p>
        </div>
      `,
    });

    return true;
  } catch (err) {
    console.error('[SecurityEmail] Göndərmə xətası:', err.message);
    return false;
  }
}

async function createSecurityNotification({
  eventType,
  severity = 'INFO',
  title,
  message,
  ipAddress = null,
  relatedAdminId = null,
  metadata = null,
  sendEmail = true,
  dedupeMinutes = 0,
}) {
  try {
    // Eyni IP-dən ardıcıl spam bildirişlərinin qarşısını almaq üçün opsional deduplikasiya
    if (dedupeMinutes > 0 && ipAddress) {
      const recent = await pool.query(
        `SELECT id FROM admin_security_notifications
         WHERE event_type = $1 AND ip_address = $2
           AND created_at > NOW() - ($3::text || ' minutes')::interval
         LIMIT 1`,
        [eventType, ipAddress, String(dedupeMinutes)]
      );
      if (recent.rows.length > 0) {
        return null;
      }
    }

    let emailSent = false;
    if (sendEmail && (severity === 'WARNING' || severity === 'CRITICAL' || eventType === 'NEW_ADMIN_PENDING')) {
      emailSent = await sendSecurityEmailToSuperAdmin(title, message, severity);
    }

    const { rows } = await pool.query(
      `INSERT INTO admin_security_notifications
        (event_type, severity, title, message, ip_address, related_admin_id, metadata, email_sent)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       RETURNING *`,
      [
        eventType,
        severity,
        title,
        message,
        ipAddress,
        relatedAdminId,
        metadata ? JSON.stringify(metadata) : null,
        emailSent,
      ]
    );

    return rows[0];
  } catch (err) {
    console.error('[SecurityNotification] Yazma xətası:', err.message);
    return null;
  }
}

module.exports = {
  getSecuritySettings,
  logAdminAudit,
  createSecurityNotification,
};
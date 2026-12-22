/**
 * Super Admin Təhlükəsiz Bərpa Aləti (Yalnız Server CLI — İctimai Endpoint Deyil!)
 * Super Admin şifrəsini itirdikdə və ya öz IP-sini təsadüfən blokladıqda istifadə olunur.
 *
 * İstifadə:
 *   RECOVERY_ADD_IP="192.168.68.10" npm run admin:recover
 *   RECOVERY_NEW_PASSWORD="NewStrongPassword2026" npm run admin:recover
 *   RECOVERY_ADD_IP="192.168.68.10" RECOVERY_NEW_PASSWORD="NewStrongPassword2026" npm run admin:recover
 */
require('dotenv').config();
const pool = require('../db');
const {
  hashPasswordArgon2,
  validateStrongPassword,
  normalizeIp,
  isValidIp,
} = require('../utils/adminSecurity');
const { logAdminAudit, createSecurityNotification } = require('../utils/adminAudit');

async function recover() {
  try {
    const newIpRaw = (process.env.RECOVERY_ADD_IP || '').trim();
    const newPassword = process.env.RECOVERY_NEW_PASSWORD || '';

    if (!newIpRaw && !newPassword) {
      console.error('XƏTA: Ən azı RECOVERY_ADD_IP və ya RECOVERY_NEW_PASSWORD təyin edilməlidir.');
      process.exit(1);
    }

    const { rows } = await pool.query(
      "SELECT id, full_name, email FROM admin_accounts WHERE role = 'SUPER_ADMIN' ORDER BY id ASC LIMIT 1"
    );
    if (rows.length === 0) {
      console.error('XƏTA: Bazada Super Admin hesabı tapılmadı.');
      process.exit(1);
    }

    const superAdmin = rows[0];
    const actionsPerformed = [];

    if (newIpRaw) {
      if (!isValidIp(newIpRaw)) {
        console.error('XƏTA: RECOVERY_ADD_IP düzgün IPv4/IPv6 formatında deyil.');
        process.exit(1);
      }
      const cleanIp = normalizeIp(newIpRaw);
      await pool.query(
        `INSERT INTO admin_ip_whitelist (ip_address, admin_id, description, is_active, created_by)
         VALUES ($1, $2, 'Super Admin CLI bərpa IP ünvanı', TRUE, $2)
         ON CONFLICT (ip_address, COALESCE(admin_id, 0))
         DO UPDATE SET is_active = TRUE, updated_at = NOW(), updated_by = $2`,
        [cleanIp, superAdmin.id]
      );
      actionsPerformed.push(`IP əlavə/aktiv edildi: ${cleanIp}`);
    }

    if (newPassword) {
      const passErr = validateStrongPassword(newPassword);
      if (passErr) {
        console.error(`XƏTA: Yeni şifrə zəifdir — ${passErr}`);
        process.exit(1);
      }
      const newHash = await hashPasswordArgon2(newPassword);
      await pool.query(
        `UPDATE admin_accounts
         SET password_hash = $1, status = 'ACTIVE', failed_login_attempts = 0, locked_until = NULL, updated_at = NOW()
         WHERE id = $2`,
        [newHash, superAdmin.id]
      );
      // Şifrə bərpa edildikdə əvvəlki bütün aktiv sessiyalar dərhal ləğv edilir
      await pool.query(
        `UPDATE admin_sessions
         SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'SUPER_ADMIN_RECOVERY'
         WHERE admin_id = $1 AND is_revoked = FALSE`,
        [superAdmin.id]
      );
      actionsPerformed.push('Şifrə yeniləndi və bütün əvvəlki sessiyalar bağlandı');
    }

    await logAdminAudit({
      actorAdminId: superAdmin.id,
      actorName: superAdmin.full_name,
      actorEmail: superAdmin.email,
      action: 'SUPER_ADMIN_RECOVERY',
      targetType: 'ADMIN_ACCOUNT',
      targetId: superAdmin.id,
      result: 'SUCCESS',
      ipAddress: newIpRaw ? normalizeIp(newIpRaw) : 'SERVER_CLI',
      details: { actions: actionsPerformed },
    });

    await createSecurityNotification({
      eventType: 'SUPER_ADMIN_RECOVERY',
      severity: 'CRITICAL',
      title: 'Super Admin Hesabı Bərpa Edildi',
      message: `Server CLI üzərindən Super Admin (${superAdmin.email}) üçün bərpa əməliyyatı icra edildi: ${actionsPerformed.join('; ')}.`,
      ipAddress: newIpRaw ? normalizeIp(newIpRaw) : 'SERVER_CLI',
      relatedAdminId: superAdmin.id,
      sendEmail: true,
    });

    console.log('UĞURLU: Super Admin bərpa əməliyyatı tamamlandı.');
    actionsPerformed.forEach((a) => console.log(`  - ${a}`));
    process.exit(0);
  } catch (err) {
    console.error('Bərpa xətası:', err.message);
    process.exit(1);
  }
}

recover();
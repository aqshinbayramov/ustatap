/**
 * Birdəfəlik Təhlükəsiz İlkin Quraşdırma Skripti (Server-Side Only)
 * İlk Super Admin hesabını (Argon2id) və ilk icazəli IP ünvanını yaradır.
 * Tamamlandıqdan sonra ilkin quraşdırma avtomatik deaktiv edilir.
 *
 * İstifadə:
 *   SUPER_ADMIN_EMAIL="owner@ustatap.az" \
 *   SUPER_ADMIN_PASSWORD="StrongPassword123" \
 *   SUPER_ADMIN_PHONE="+994501112233" \
 *   SUPER_ADMIN_FIRST_NAME="Baş" \
 *   SUPER_ADMIN_LAST_NAME="Admin" \
 *   INITIAL_ADMIN_IP="192.168.68.1" \
 *   npm run admin:bootstrap
 */
require('dotenv').config();
const pool = require('../db');
const { initAdminSchema } = require('../db/adminSchema');
const {
  hashPasswordArgon2,
  validateStrongPassword,
  normalizeIp,
  isValidIp,
  ADMIN_PERMISSIONS,
} = require('../utils/adminSecurity');
const { logAdminAudit } = require('../utils/adminAudit');

async function bootstrap() {
  try {
    await initAdminSchema();

    const setupCheck = await pool.query(
      "SELECT value FROM admin_security_settings WHERE key = 'initial_setup_completed'"
    );
    const existingSuper = await pool.query(
      "SELECT id, email FROM admin_accounts WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE' LIMIT 1"
    );

    if (setupCheck.rows[0]?.value === true || existingSuper.rows.length > 0) {
      console.error(
        'XƏTA: İlkin quraşdırma artıq tamamlanıb və aktiv Super Admin mövcuddur. Bərpa üçün "npm run admin:recover" istifadə edin.'
      );
      process.exit(1);
    }

    const email = (process.env.SUPER_ADMIN_EMAIL || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.SUPER_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '';
    const phone = (process.env.SUPER_ADMIN_PHONE || '+994500000000').trim();
    const firstName = (process.env.SUPER_ADMIN_FIRST_NAME || 'Baş').trim();
    const lastName = (process.env.SUPER_ADMIN_LAST_NAME || 'Administrator').trim();
    const initialIpRaw = (process.env.INITIAL_ADMIN_IP || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error('XƏTA: Düzgün SUPER_ADMIN_EMAIL təyin edilməlidir.');
      process.exit(1);
    }

    const passErr = validateStrongPassword(password);
    if (passErr) {
      console.error(`XƏTA: Şifrə tələblərə cavab vermir — ${passErr}`);
      process.exit(1);
    }

    if (!initialIpRaw || !isValidIp(initialIpRaw)) {
      console.error('XƏTA: Düzgün INITIAL_ADMIN_IP (IPv4 və ya IPv6) təyin edilməlidir.');
      process.exit(1);
    }

    const initialIp = normalizeIp(initialIpRaw);
    const passwordHash = await hashPasswordArgon2(password);
    const allPerms = ADMIN_PERMISSIONS.map((p) => p.key);

    const { rows } = await pool.query(
      `INSERT INTO admin_accounts
        (first_name, last_name, full_name, email, phone, password_hash, role, status, permissions, phone_verified, email_verified, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'SUPER_ADMIN', 'ACTIVE', $7::jsonb, TRUE, TRUE, NOW())
       RETURNING id, full_name, email, phone, role, status`,
      [firstName, lastName, `${firstName} ${lastName}`, email, phone, passwordHash, JSON.stringify(allPerms)]
    );

    const superAdmin = rows[0];

    await pool.query(
      `INSERT INTO admin_ip_whitelist (ip_address, admin_id, description, is_active, created_by)
       VALUES ($1, $2, $3, TRUE, $2)
       ON CONFLICT DO NOTHING`,
      [initialIp, superAdmin.id, 'İlkin quraşdırma — Super Admin əsas IP ünvanı']
    );

    await pool.query(
      `INSERT INTO admin_security_settings (key, value, updated_by, updated_at)
       VALUES ('initial_setup_completed', 'true'::jsonb, $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb, updated_by = $1, updated_at = NOW()`,
      [superAdmin.id]
    );

    await logAdminAudit({
      actorAdminId: superAdmin.id,
      actorName: superAdmin.full_name,
      actorEmail: superAdmin.email,
      action: 'INITIAL_SUPER_ADMIN_BOOTSTRAP',
      targetType: 'ADMIN_ACCOUNT',
      targetId: superAdmin.id,
      result: 'SUCCESS',
      ipAddress: initialIp,
      details: { initial_ip: initialIp },
    });

    console.log('UĞURLU: İlk Super Admin hesabı və IP Whitelist qeydi yaradıldı.');
    console.log(`  ID: ${superAdmin.id}`);
    console.log(`  E-poçt: ${superAdmin.email}`);
    console.log(`  İcazəli IP: ${initialIp}`);
    console.log('  İlkin quraşdırma rejimi avtomatik deaktiv edildi.');
    process.exit(0);
  } catch (err) {
    console.error('İlkin quraşdırma xətası:', err.message);
    process.exit(1);
  }
}

bootstrap();
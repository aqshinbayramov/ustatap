const pool = require('../db');

async function initAdminSchema() {
  await pool.query(`
    -- 1. Admin Hesabları (İctimai users cədvəlindən tam ayrı)
    CREATE TABLE IF NOT EXISTS admin_accounts (
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(60) NOT NULL,
      last_name VARCHAR(60) NOT NULL,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      phone VARCHAR(40) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN')),
      status VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL'
        CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'DEACTIVATED', 'REJECTED')),
      permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
      phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      two_factor_secret TEXT,
      notes TEXT,
      approved_by INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      approved_at TIMESTAMP,
      last_login_at TIMESTAMP,
      last_login_ip VARCHAR(64),
      last_login_user_agent TEXT,
      last_login_device VARCHAR(160),
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    -- Bazada eyni vaxtda yalnız 1 aktiv SUPER_ADMIN olmasına zəmanət
    CREATE UNIQUE INDEX IF NOT EXISTS idx_single_active_super_admin
      ON admin_accounts (role)
      WHERE role = 'SUPER_ADMIN' AND status = 'ACTIVE';

    -- 2. Birdəfəlik Admin Dəvət Linkləri (Token yalnız SHA-256 hash kimi saxlanır)
    CREATE TABLE IF NOT EXISTS admin_invitations (
      id SERIAL PRIMARY KEY,
      token_hash VARCHAR(128) UNIQUE NOT NULL,
      created_by INTEGER NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
      status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'CLAIMED', 'COMPLETED', 'REVOKED', 'EXPIRED', 'INVALIDATED')),
      expires_at TIMESTAMP NOT NULL,
      claimed_session_hash VARCHAR(128),
      claimed_ip VARCHAR(64),
      claimed_at TIMESTAMP,
      used_at TIMESTAMP,
      revoked_at TIMESTAMP,
      revoked_by INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      registered_admin_id INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      note TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_invitations_status ON admin_invitations (status, expires_at);

    -- 3. Müvəqqəti Qeydiyyat Sessiyaları (Hər iki OTP təsdiqlənənə qədər hesab admin_accounts-a yazılmır)
    CREATE TABLE IF NOT EXISTS admin_registration_sessions (
      id SERIAL PRIMARY KEY,
      invitation_id INTEGER UNIQUE NOT NULL REFERENCES admin_invitations(id) ON DELETE CASCADE,
      session_token_hash VARCHAR(128) UNIQUE NOT NULL,
      first_name VARCHAR(60) NOT NULL,
      last_name VARCHAR(60) NOT NULL,
      email VARCHAR(150) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      password_hash TEXT NOT NULL,
      phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      ip_address VARCHAR(64),
      user_agent TEXT,
      expires_at TIMESTAMP NOT NULL,
      completed_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    -- 4. Admin Qeydiyyat OTP Kodları (Açıq mətn saxlanmır — HMAC-SHA256 hash)
    CREATE TABLE IF NOT EXISTS admin_otp_challenges (
      id SERIAL PRIMARY KEY,
      registration_session_id INTEGER NOT NULL REFERENCES admin_registration_sessions(id) ON DELETE CASCADE,
      channel VARCHAR(10) NOT NULL CHECK (channel IN ('SMS', 'EMAIL')),
      target VARCHAR(150) NOT NULL,
      code_hash VARCHAR(128) NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      is_used BOOLEAN NOT NULL DEFAULT FALSE,
      used_at TIMESTAMP,
      expires_at TIMESTAMP NOT NULL,
      resend_available_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_otp_session_channel
      ON admin_otp_challenges (registration_session_id, channel, created_at DESC);

    -- 5. Admin Sessiyaları (Uzaqdan ləğv, çıxışda və şifrə dəyişəndə dərhal etibarsızlaşdırma)
    CREATE TABLE IF NOT EXISTS admin_sessions (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
      token_hash VARCHAR(128) UNIQUE NOT NULL,
      ip_address VARCHAR(64),
      user_agent TEXT,
      device_info VARCHAR(160),
      is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
      revoked_at TIMESTAMP,
      revoked_reason VARCHAR(120),
      last_activity_at TIMESTAMP NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_sessions_active
      ON admin_sessions (admin_id, is_revoked, expires_at);

    -- 6. IP Whitelist Cədvəli (IPv4 və IPv6 dəstəyi, adminə bağlı və ya qlobal)
    CREATE TABLE IF NOT EXISTS admin_ip_whitelist (
      id SERIAL PRIMARY KEY,
      ip_address VARCHAR(64) NOT NULL,
      admin_id INTEGER REFERENCES admin_accounts(id) ON DELETE CASCADE,
      description TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      updated_by INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_ip_whitelist_unique
      ON admin_ip_whitelist (ip_address, COALESCE(admin_id, 0));

    CREATE INDEX IF NOT EXISTS idx_admin_ip_whitelist_lookup
      ON admin_ip_whitelist (ip_address, is_active);

    -- 7. Audit Log (Bütün kritik əməliyyatların dəyişdirilməz tarixçəsi)
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_admin_id INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      actor_name VARCHAR(150),
      actor_email VARCHAR(150),
      action VARCHAR(80) NOT NULL,
      target_type VARCHAR(60),
      target_id VARCHAR(60),
      result VARCHAR(20) NOT NULL CHECK (result IN ('SUCCESS', 'FAILURE', 'BLOCKED')),
      ip_address VARCHAR(64),
      user_agent TEXT,
      device_info VARCHAR(160),
      details JSONB,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON admin_audit_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON admin_audit_logs (action, result);

    -- 8. Təhlükəsizlik Bildirişləri
    CREATE TABLE IF NOT EXISTS admin_security_notifications (
      id SERIAL PRIMARY KEY,
      event_type VARCHAR(80) NOT NULL,
      severity VARCHAR(20) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
      title VARCHAR(200) NOT NULL,
      message TEXT NOT NULL,
      ip_address VARCHAR(64),
      related_admin_id INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      metadata JSONB,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      read_at TIMESTAMP,
      email_sent BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_notifications_unread
      ON admin_security_notifications (is_read, created_at DESC);

    -- 9. Təhlükəsizlik Parametrləri
    CREATE TABLE IF NOT EXISTS admin_security_settings (
      key VARCHAR(80) PRIMARY KEY,
      value JSONB NOT NULL,
      updated_by INTEGER REFERENCES admin_accounts(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    -- 10. Brute-Force Qorunması üçün Giriş Cəhdləri
    CREATE TABLE IF NOT EXISTS admin_login_attempts (
      id SERIAL PRIMARY KEY,
      identifier VARCHAR(150),
      ip_address VARCHAR(64) NOT NULL,
      succeeded BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_login_attempts_recent
      ON admin_login_attempts (ip_address, created_at DESC);

    -- 11. Super Admin Bərpa Tokenləri
    CREATE TABLE IF NOT EXISTS admin_recovery_tokens (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
      token_hash VARCHAR(128) UNIQUE NOT NULL,
      recovery_type VARCHAR(30) NOT NULL CHECK (recovery_type IN ('PASSWORD_RESET', 'IP_RECOVERY')),
      is_used BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  // Standart təhlükəsizlik parametrlərini yalnız mövcud deyilsə əlavə et
  const defaultSettings = [
    ['default_invite_ttl_minutes', 15],
    ['session_ttl_hours', 8],
    ['max_login_attempts', 5],
    ['lockout_minutes', 15],
    ['otp_ttl_minutes', 2],
    ['otp_max_attempts', 5],
    ['otp_resend_cooldown_seconds', 60],
    ['email_notifications_enabled', true],
    ['initial_setup_completed', false],
  ];

  for (const [key, val] of defaultSettings) {
    await pool.query(
      `INSERT INTO admin_security_settings (key, value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(val)]
    );
  }
}

module.exports = { initAdminSchema };
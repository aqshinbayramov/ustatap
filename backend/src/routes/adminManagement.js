const express = require('express');
const pool = require('../db');
const {
  ADMIN_PERMISSIONS,
  generateSecureToken,
  hashToken,
  normalizeIp,
  isValidIp,
  sanitizePermissions,
} = require('../utils/adminSecurity');
const {
  getSecuritySettings,
  logAdminAudit,
  createSecurityNotification,
} = require('../utils/adminAudit');
const { requireSuperAdmin } = require('../middleware/adminAuth');

const router = express.Router();
router.use(requireSuperAdmin);

// Bu fayldakı bütün endpoint-lər yalnız SUPER_ADMIN üçündür
// requireSuperAdmin admin.js səviyyəsində tətbiq olunur

// ============================================================================
// 1. İCAZƏLƏR KATALOQU
// ============================================================================
router.get('/permissions-catalog', (req, res) => {
  res.json(ADMIN_PERMISSIONS);
});

// ============================================================================
// 2. PENDING APPROVALS (TƏSDİQ GÖZLƏYƏN ADMİNLƏR)
// ============================================================================
router.get('/pending-approvals', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, first_name, last_name, full_name, email, phone,
             phone_verified, email_verified, status, created_at
      FROM admin_accounts
      WHERE role = 'ADMIN' AND status = 'PENDING_APPROVAL'
      ORDER BY created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Təsdiq gözləyən adminlər yüklənmədi.' });
  }
});

router.post('/pending-approvals/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    const permissions = sanitizePermissions(req.body.permissions);

    if (permissions.length === 0) {
      return res.status(400).json({
        message: 'Admini təsdiqləməzdən əvvəl ən azı bir səlahiyyət (icazə) təyin edilməlidir.',
      });
    }

    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET status = 'ACTIVE',
           permissions = $1::jsonb,
           approved_by = $2,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND role = 'ADMIN' AND status = 'PENDING_APPROVAL'
       RETURNING id, full_name, email, phone, role, status, permissions, approved_at`,
      [JSON.stringify(permissions), req.admin.id, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Təsdiq gözləyən admin müraciəti tapılmadı.' });
    }

    const approved = rows[0];

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_APPROVED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: approved.id,
      result: 'SUCCESS',
      req,
      details: { email: approved.email, permissions },
    });

    await createSecurityNotification({
      eventType: 'ADMIN_APPROVED',
      severity: 'INFO',
      title: 'Yeni Admin Təsdiqləndi',
      message: `${approved.full_name} (${approved.email}) Super Admin tərəfindən təsdiqləndi və aktivləşdirildi.`,
      ipAddress: req.clientIp,
      relatedAdminId: approved.id,
      metadata: { permissions },
      sendEmail: false,
    });

    res.json(approved);
  } catch (err) {
    console.error('[ApproveAdmin] Xəta:', err);
    res.status(500).json({ message: 'Admin təsdiqlənərkən xəta baş verdi.' });
  }
});

router.post('/pending-approvals/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const reason = String(req.body.reason || '').trim();

    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET status = 'REJECTED',
           notes = COALESCE($1, notes),
           updated_at = NOW()
       WHERE id = $2 AND role = 'ADMIN' AND status = 'PENDING_APPROVAL'
       RETURNING id, full_name, email, status`,
      [reason || null, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Təsdiq gözləyən admin müraciəti tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_REJECTED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: rows[0].id,
      result: 'SUCCESS',
      req,
      details: { email: rows[0].email, reason: reason || null },
    });

    res.json({ message: 'Admin müraciəti rədd edildi.', admin: rows[0] });
  } catch (err) {
    res.status(500).json({ message: 'Rədd etmə əməliyyatı uğursuz oldu.' });
  }
});

// ============================================================================
// 3. ADMIN MANAGEMENT (ADMİNLƏRİN İDARƏ EDİLMƏSİ)
// ============================================================================
router.get('/admins', async (req, res) => {
  try {
    // Super Admin hesabı adi adminlərin idarəetmə siyahısında dəyişdirilə bilən kimi göstərilmir
    const { rows } = await pool.query(`
      SELECT
        a.id, a.first_name, a.last_name, a.full_name, a.email, a.phone,
        a.role, a.status, a.permissions, a.phone_verified, a.email_verified,
        a.must_change_password, a.notes, a.created_at, a.approved_at,
        a.last_login_at, a.last_login_ip, a.last_login_device, a.last_login_user_agent,
        (SELECT COUNT(*)::int FROM admin_sessions s
         WHERE s.admin_id = a.id AND s.is_revoked = FALSE AND s.expires_at > NOW()) AS active_sessions_count,
        (SELECT COALESCE(json_agg(json_build_object('id', ip.id, 'ip_address', ip.ip_address, 'is_active', ip.is_active, 'description', ip.description)), '[]'::json)
         FROM admin_ip_whitelist ip WHERE ip.admin_id = a.id) AS linked_ips
      FROM admin_accounts a
      WHERE a.role = 'ADMIN'
      ORDER BY a.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('[ListAdmins] Xəta:', err);
    res.status(500).json({ message: 'Admin siyahısı yüklənmədi.' });
  }
});

router.put('/admins/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { first_name, last_name, email, phone, notes } = req.body;

    const cleanFirst = first_name !== undefined ? String(first_name).trim() : null;
    const cleanLast = last_name !== undefined ? String(last_name).trim() : null;
    const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : null;
    const cleanPhone = phone !== undefined ? String(phone).trim() : null;

    const existing = await pool.query("SELECT * FROM admin_accounts WHERE id = $1 AND role = 'ADMIN'", [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    const prev = existing.rows[0];
    const nextFirst = cleanFirst || prev.first_name;
    const nextLast = cleanLast || prev.last_name;
    const nextFull = `${nextFirst} ${nextLast}`;

    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET first_name = $1,
           last_name = $2,
           full_name = $3,
           email = COALESCE($4, email),
           phone = COALESCE($5, phone),
           notes = COALESCE($6, notes),
           updated_at = NOW()
       WHERE id = $7 AND role = 'ADMIN'
       RETURNING id, first_name, last_name, full_name, email, phone, role, status, permissions, notes`,
      [nextFirst, nextLast, nextFull, cleanEmail, cleanPhone, notes !== undefined ? notes : null, id]
    );

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_UPDATED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { before: { full_name: prev.full_name, email: prev.email, phone: prev.phone }, after: rows[0] },
    });

    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Bu e-poçt və ya telefon nömrəsi başqa admində istifadə olunur.' });
    }
    res.status(500).json({ message: 'Admin məlumatları yenilənmədi.' });
  }
});

router.put('/admins/:id/permissions', async (req, res) => {
  try {
    const { id } = req.params;
    const permissions = sanitizePermissions(req.body.permissions);

    const existing = await pool.query(
      "SELECT id, full_name, email, permissions FROM admin_accounts WHERE id = $1 AND role = 'ADMIN'",
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    const prevPerms = existing.rows[0].permissions || [];

    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET permissions = $1::jsonb, updated_at = NOW()
       WHERE id = $2 AND role = 'ADMIN'
       RETURNING id, full_name, email, permissions`,
      [JSON.stringify(permissions), id]
    );

    // Bütün icazələr ləğv edilibsə, aktiv sessiyaları dərhal etibarsızlaşdır
    if (permissions.length === 0) {
      await pool.query(
        `UPDATE admin_sessions
         SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'PERMISSIONS_REVOKED'
         WHERE admin_id = $1 AND is_revoked = FALSE`,
        [id]
      );
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_PERMISSIONS_CHANGED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { target_email: rows[0].email, before: prevPerms, after: permissions },
    });

    await createSecurityNotification({
      eventType: 'ADMIN_PERMISSIONS_CHANGED',
      severity: 'WARNING',
      title: 'Adminin səlahiyyətləri dəyişdirildi',
      message: `${rows[0].full_name} (${rows[0].email}) hesabının icazələri Super Admin tərəfindən yeniləndi (${permissions.length} icazə).`,
      ipAddress: req.clientIp,
      relatedAdminId: rows[0].id,
      metadata: { before: prevPerms, after: permissions },
      sendEmail: true,
    });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'İcazələr yenilənərkən xəta baş verdi.' });
  }
});

router.patch('/admins/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['ACTIVE', 'DEACTIVATED'].includes(status)) {
      return res.status(400).json({ message: 'Status yalnız ACTIVE və ya DEACTIVATED ola bilər.' });
    }

    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET status = $1, updated_at = NOW()
       WHERE id = $2 AND role = 'ADMIN'
       RETURNING id, full_name, email, status`,
      [status, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    if (status === 'DEACTIVATED') {
      await pool.query(
        `UPDATE admin_sessions
         SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'ADMIN_DEACTIVATED'
         WHERE admin_id = $1 AND is_revoked = FALSE`,
        [id]
      );
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: status === 'DEACTIVATED' ? 'ADMIN_DEACTIVATED' : 'ADMIN_REACTIVATED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { target_email: rows[0].email, new_status: status },
    });

    if (status === 'DEACTIVATED') {
      await createSecurityNotification({
        eventType: 'ADMIN_DEACTIVATED',
        severity: 'WARNING',
        title: 'Admin hesabı deaktiv edildi',
        message: `${rows[0].full_name} (${rows[0].email}) deaktiv edildi və bütün aktiv sessiyaları dərhal bağlandı.`,
        ipAddress: req.clientIp,
        relatedAdminId: rows[0].id,
        sendEmail: true,
      });
    }

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Status yenilənmədi.' });
  }
});

router.post('/admins/:id/revoke-sessions', async (req, res) => {
  try {
    const { id } = req.params;
    const check = await pool.query("SELECT id, full_name, email FROM admin_accounts WHERE id = $1 AND role = 'ADMIN'", [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    const { rowCount } = await pool.query(
      `UPDATE admin_sessions
       SET is_revoked = TRUE, revoked_at = NOW(), revoked_reason = 'REVOKED_BY_SUPER_ADMIN'
       WHERE admin_id = $1 AND is_revoked = FALSE`,
      [id]
    );

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_SESSIONS_REVOKED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { target_email: check.rows[0].email, revoked_count: rowCount },
    });

    res.json({ message: `${rowCount} aktiv sessiya uzaqdan ləğv edildi.`, revoked_count: rowCount });
  } catch (err) {
    res.status(500).json({ message: 'Sessiyalar ləğv edilərkən xəta baş verdi.' });
  }
});

router.post('/admins/:id/force-password-reset', async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET must_change_password = TRUE, updated_at = NOW()
       WHERE id = $1 AND role = 'ADMIN'
       RETURNING id, full_name, email, must_change_password`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_FORCE_PASSWORD_RESET',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { target_email: rows[0].email },
    });

    res.json({ message: 'Admin növbəti addımda şifrəsini yeniləməyə məcbur ediləcək.', admin: rows[0] });
  } catch (err) {
    res.status(500).json({ message: 'Əməliyyat uğursuz oldu.' });
  }
});

router.delete('/admins/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await pool.query("SELECT id, full_name, email FROM admin_accounts WHERE id = $1 AND role = 'ADMIN'", [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin hesabı tapılmadı.' });
    }

    await pool.query("DELETE FROM admin_accounts WHERE id = $1 AND role = 'ADMIN'", [id]);

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'ADMIN_DELETED',
      targetType: 'ADMIN_ACCOUNT',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { deleted_email: existing.rows[0].email, deleted_name: existing.rows[0].full_name },
    });

    await createSecurityNotification({
      eventType: 'ADMIN_DELETED',
      severity: 'WARNING',
      title: 'Admin hesabı silindi',
      message: `${existing.rows[0].full_name} (${existing.rows[0].email}) hesabı Super Admin tərəfindən birdəfəlik silindi.`,
      ipAddress: req.clientIp,
      sendEmail: true,
    });

    res.json({ message: 'Admin hesabı və bütün sessiyaları silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'Admin silinərkən xəta baş verdi.' });
  }
});

// ============================================================================
// 4. ADMIN INVITATIONS (BİRDƏFƏLİK DƏVƏT LİNKLƏRİ)
// ============================================================================
router.get('/invitations', async (req, res) => {
  try {
    // Vaxtı bitmiş aktiv/claimed dəvətləri avtomatik EXPIRED et
    await pool.query(
      `UPDATE admin_invitations
       SET status = 'EXPIRED'
       WHERE status IN ('ACTIVE', 'CLAIMED') AND expires_at <= NOW()`
    );

    const { rows } = await pool.query(`
      SELECT
        i.id, i.status, i.expires_at, i.claimed_at, i.claimed_ip, i.used_at,
        i.revoked_at, i.note, i.created_at,
        creator.full_name AS created_by_name,
        creator.email AS created_by_email,
        reg.id AS registered_admin_id,
        reg.full_name AS registered_admin_name,
        reg.email AS registered_admin_email,
        reg.status AS registered_admin_status
      FROM admin_invitations i
      LEFT JOIN admin_accounts creator ON creator.id = i.created_by
      LEFT JOIN admin_accounts reg ON reg.id = i.registered_admin_id
      ORDER BY i.created_at DESC
      LIMIT 100
    `);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Dəvət linkləri yüklənmədi.' });
  }
});

router.post('/invitations', async (req, res) => {
  try {
    const settings = await getSecuritySettings();
    const defaultTtl = Number(settings.default_invite_ttl_minutes) || 15;
    const requestedTtl = Number(req.body.ttl_minutes);
    const ttlMinutes =
      !Number.isNaN(requestedTtl) && requestedTtl >= 5 && requestedTtl <= 1440
        ? requestedTtl
        : defaultTtl;

    const note = String(req.body.note || '').trim().slice(0, 200) || null;

    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    const { rows } = await pool.query(
      `INSERT INTO admin_invitations (token_hash, created_by, status, expires_at, note)
       VALUES ($1, $2, 'ACTIVE', $3, $4)
       RETURNING id, status, expires_at, note, created_at`,
      [tokenHash, req.admin.id, expiresAt, note]
    );

    const invite = rows[0];
    const invitePath = '/ustatap-control-center/register';

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'INVITATION_CREATED',
      targetType: 'ADMIN_INVITATION',
      targetId: invite.id,
      result: 'SUCCESS',
      req,
      details: { ttl_minutes: ttlMinutes, expires_at: expiresAt, note },
    });

    await createSecurityNotification({
      eventType: 'INVITATION_CREATED',
      severity: 'INFO',
      title: 'Yeni Admin dəvət kodu yaradıldı',
      message: `${req.admin.full_name} tərəfindən ${ttlMinutes} dəqiqəlik yeni birdəfəlik dəvət linki (ID #${invite.id}) yaradıldı.`,
      ipAddress: req.clientIp,
      relatedAdminId: req.admin.id,
      sendEmail: false,
    });

    res.status(201).json({
      invitation: invite,
      token: rawToken,
      invitePath,
      ttl_minutes: ttlMinutes,
    });
  } catch (err) {
    console.error('[CreateInvite] Xəta:', err);
    res.status(500).json({ message: 'Dəvət kodu yaradıla bilmədi.' });
  }
});

router.post('/invitations/:id/revoke', async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      `UPDATE admin_invitations
       SET status = 'REVOKED', revoked_at = NOW(), revoked_by = $1
       WHERE id = $2 AND status IN ('ACTIVE', 'CLAIMED')
       RETURNING id, status, revoked_at`,
      [req.admin.id, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Aktiv dəvət kodu tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'INVITATION_REVOKED',
      targetType: 'ADMIN_INVITATION',
      targetId: id,
      result: 'SUCCESS',
      req,
    });

    res.json({ message: 'Dəvət kodu ləğv edildi.', invitation: rows[0] });
  } catch (err) {
    res.status(500).json({ message: 'Dəvət kodu ləğv edilmədi.' });
  }
});

// ============================================================================
// 5. IP ACCESS MANAGEMENT (IP WHITELIST İDARƏETMƏSİ)
// ============================================================================
router.get('/ip-whitelist', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        ip.id, ip.ip_address, ip.admin_id, ip.description, ip.is_active,
        ip.created_at, ip.updated_at,
        a.full_name AS admin_name, a.email AS admin_email, a.role AS admin_role,
        c.full_name AS created_by_name
      FROM admin_ip_whitelist ip
      LEFT JOIN admin_accounts a ON a.id = ip.admin_id
      LEFT JOIN admin_accounts c ON c.id = ip.created_by
      ORDER BY ip.created_at DESC
    `);

    res.json({ current_ip: req.clientIp, items: rows });
  } catch (err) {
    res.status(500).json({ message: 'IP Whitelist siyahısı yüklənmədi.' });
  }
});

router.post('/ip-whitelist', async (req, res) => {
  try {
    const rawIp = String(req.body.ip_address || '').trim();
    const adminId = req.body.admin_id ? Number(req.body.admin_id) : null;
    const description = String(req.body.description || '').trim().slice(0, 250) || null;

    if (!isValidIp(rawIp)) {
      return res.status(400).json({ message: 'Düzgün IPv4 və ya IPv6 ünvanı daxil edin.' });
    }

    const cleanIp = normalizeIp(rawIp);

    const { rows } = await pool.query(
      `INSERT INTO admin_ip_whitelist (ip_address, admin_id, description, is_active, created_by, updated_by)
       VALUES ($1, $2, $3, TRUE, $4, $4)
       RETURNING *`,
      [cleanIp, adminId, description, req.admin.id]
    );

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'IP_WHITELIST_ADDED',
      targetType: 'IP_WHITELIST',
      targetId: rows[0].id,
      result: 'SUCCESS',
      req,
      details: { ip_address: cleanIp, admin_id: adminId, description },
    });

    await createSecurityNotification({
      eventType: 'IP_WHITELIST_CHANGED',
      severity: 'WARNING',
      title: 'IP Whitelist-ə yeni ünvan əlavə edildi',
      message: `${req.admin.full_name} tərəfindən ${cleanIp} ünvanı IP Whitelist-ə əlavə edildi.`,
      ipAddress: req.clientIp,
      relatedAdminId: adminId || req.admin.id,
      sendEmail: true,
    });

    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Bu IP ünvanı seçilmiş admin üçün artıq siyahıdadır.' });
    }
    res.status(500).json({ message: 'IP əlavə edilərkən xəta baş verdi.' });
  }
});

// Super Adminin öz cari IP-sini təsadüfən bloklamasının qarşısını alan yoxlama
async function wouldLockOutSuperAdmin(targetEntryId, superAdminId, currentIp) {
  const { rows } = await pool.query(
    `SELECT id FROM admin_ip_whitelist
     WHERE id != $1
       AND ip_address = $2
       AND is_active = TRUE
       AND (admin_id IS NULL OR admin_id = $3)
     LIMIT 1`,
    [targetEntryId, currentIp, superAdminId]
  );
  return rows.length === 0;
}

router.put('/ip-whitelist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const existingRes = await pool.query('SELECT * FROM admin_ip_whitelist WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'IP qeydi tapılmadı.' });
    }

    const existing = existingRes.rows[0];
    const nextIp = req.body.ip_address !== undefined ? normalizeIp(req.body.ip_address) : existing.ip_address;
    const nextAdminId = req.body.admin_id !== undefined ? (req.body.admin_id ? Number(req.body.admin_id) : null) : existing.admin_id;
    const nextActive = req.body.is_active !== undefined ? Boolean(req.body.is_active) : existing.is_active;
    const nextDesc = req.body.description !== undefined ? String(req.body.description).trim() : existing.description;

    if (!isValidIp(nextIp)) {
      return res.status(400).json({ message: 'Düzgün IPv4 və ya IPv6 ünvanı daxil edin.' });
    }

    // Super Adminin öz aktiv IP-sini təsadüfən bağlamasını əngəllə
    const coversSelfNow =
      existing.ip_address === req.clientIp &&
      existing.is_active &&
      (existing.admin_id === null || existing.admin_id === req.admin.id);
    const willStillCoverSelf =
      nextIp === req.clientIp &&
      nextActive &&
      (nextAdminId === null || nextAdminId === req.admin.id);

    if (coversSelfNow && !willStillCoverSelf) {
      const lockout = await wouldLockOutSuperAdmin(existing.id, req.admin.id, req.clientIp);
      if (lockout) {
        return res.status(400).json({
          message:
            'Öz cari IP ünvanınızı deaktiv edə və ya dəyişə bilməzsiniz — bu sizin panelə girişinizi itirər.',
        });
      }
    }

    const { rows } = await pool.query(
      `UPDATE admin_ip_whitelist
       SET ip_address = $1, admin_id = $2, description = $3, is_active = $4, updated_by = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [nextIp, nextAdminId, nextDesc, nextActive, req.admin.id, id]
    );

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'IP_WHITELIST_UPDATED',
      targetType: 'IP_WHITELIST',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { before: existing, after: rows[0] },
    });

    await createSecurityNotification({
      eventType: 'IP_WHITELIST_CHANGED',
      severity: 'WARNING',
      title: 'IP Whitelist qeydi yeniləndi',
      message: `${req.admin.full_name} tərəfindən ${nextIp} IP qeydi yeniləndi (Status: ${nextActive ? 'Aktiv' : 'Deaktiv'}).`,
      ipAddress: req.clientIp,
      sendEmail: true,
    });

    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Bu IP və admin kombinasiyası artıq mövcuddur.' });
    }
    res.status(500).json({ message: 'IP qeydi yenilənmədi.' });
  }
});

router.delete('/ip-whitelist/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const existingRes = await pool.query('SELECT * FROM admin_ip_whitelist WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'IP qeydi tapılmadı.' });
    }

    const existing = existingRes.rows[0];
    const coversSelf =
      existing.ip_address === req.clientIp &&
      existing.is_active &&
      (existing.admin_id === null || existing.admin_id === req.admin.id);

    if (coversSelf) {
      const lockout = await wouldLockOutSuperAdmin(existing.id, req.admin.id, req.clientIp);
      if (lockout) {
        return res.status(400).json({
          message:
            'Öz cari IP ünvanınızı silə bilməzsiniz (girişin itirilməsinin qarşısı alındı).',
        });
      }
    }

    await pool.query('DELETE FROM admin_ip_whitelist WHERE id = $1', [id]);

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'IP_WHITELIST_DELETED',
      targetType: 'IP_WHITELIST',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { deleted_ip: existing.ip_address, admin_id: existing.admin_id },
    });

    await createSecurityNotification({
      eventType: 'IP_WHITELIST_CHANGED',
      severity: 'WARNING',
      title: 'IP Whitelist-dən ünvan silindi',
      message: `${req.admin.full_name} tərəfindən ${existing.ip_address} ünvanı IP Whitelist-dən silindi.`,
      ipAddress: req.clientIp,
      sendEmail: true,
    });

    res.json({ message: 'IP ünvanı whitelist-dən silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'IP silinərkən xəta baş verdi.' });
  }
});

// ============================================================================
// 6. AUDIT LOGS (YALNIZ SUPER ADMIN)
// ============================================================================
router.get('/audit-logs', async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 10), 500);
    const action = String(req.query.action || '').trim();
    const result = String(req.query.result || '').trim();

    const params = [];
    const conditions = [];

    if (action) {
      params.push(action);
      conditions.push(`action = $${params.length}`);
    }
    if (result && ['SUCCESS', 'FAILURE', 'BLOCKED'].includes(result)) {
      params.push(result);
      conditions.push(`result = $${params.length}`);
    }

    params.push(limit);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT * FROM admin_audit_logs ${whereClause} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Audit loglar yüklənmədi.' });
  }
});

// ============================================================================
// 7. SECURITY NOTIFICATIONS (TƏHLÜKƏSİZLİK BİLDİRİŞLƏRİ)
// ============================================================================
router.get('/notifications', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM admin_security_notifications ORDER BY created_at DESC LIMIT 100'
    );
    const unreadCount = rows.filter((n) => !n.is_read).length;
    res.json({ unread_count: unreadCount, items: rows });
  } catch (err) {
    res.status(500).json({ message: 'Bildirişlər yüklənmədi.' });
  }
});

router.patch('/notifications/:id/read', async (req, res) => {
  try {
    await pool.query(
      'UPDATE admin_security_notifications SET is_read = TRUE, read_at = NOW() WHERE id = $1',
      [req.params.id]
    );
    res.json({ message: 'Oxundu kimi işarələndi.' });
  } catch (err) {
    res.status(500).json({ message: 'Bildiriş yenilənmədi.' });
  }
});

router.post('/notifications/read-all', async (req, res) => {
  try {
    await pool.query(
      'UPDATE admin_security_notifications SET is_read = TRUE, read_at = NOW() WHERE is_read = FALSE'
    );
    res.json({ message: 'Bütün bildirişlər oxundu kimi işarələndi.' });
  } catch (err) {
    res.status(500).json({ message: 'Bildirişlər yenilənmədi.' });
  }
});

// ============================================================================
// 8. SECURITY SETTINGS (TƏHLÜKƏSİZLİK PARAMETRLƏRİ)
// ============================================================================
router.get('/security-settings', async (req, res) => {
  const settings = await getSecuritySettings();
  res.json(settings);
});

router.put('/security-settings', async (req, res) => {
  try {
    const allowedKeys = [
      'default_invite_ttl_minutes',
      'session_ttl_hours',
      'max_login_attempts',
      'lockout_minutes',
      'otp_ttl_minutes',
      'otp_max_attempts',
      'otp_resend_cooldown_seconds',
      'email_notifications_enabled',
    ];

    const updated = {};
    for (const key of allowedKeys) {
      if (req.body[key] !== undefined) {
        const val = key === 'email_notifications_enabled' ? Boolean(req.body[key]) : Number(req.body[key]);
        if (key !== 'email_notifications_enabled' && (Number.isNaN(val) || val < 1)) {
          return res.status(400).json({ message: `"${key}" üçün düzgün müsbət rəqəm daxil edin.` });
        }
        await pool.query(
          `INSERT INTO admin_security_settings (key, value, updated_by, updated_at)
           VALUES ($1, $2::jsonb, $3, NOW())
           ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_by = $3, updated_at = NOW()`,
          [key, JSON.stringify(val), req.admin.id]
        );
        updated[key] = val;
      }
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'SECURITY_SETTINGS_UPDATED',
      targetType: 'SECURITY_SETTINGS',
      targetId: 'global',
      result: 'SUCCESS',
      req,
      details: updated,
    });

    const latest = await getSecuritySettings();
    res.json(latest);
  } catch (err) {
    res.status(500).json({ message: 'Təhlükəsizlik parametrləri yenilənmədi.' });
  }
});

module.exports = router;
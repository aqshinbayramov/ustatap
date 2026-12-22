const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const { uploadsDir } = require('../middleware/upload');
const { requireAdminIpWhitelist } = require('../middleware/adminIpWhitelist');
const { authenticateAdmin, requirePermission } = require('../middleware/adminAuth');
const { logAdminAudit } = require('../utils/adminAudit');
const adminManagementRoutes = require('./adminManagement');

const router = express.Router();

// BÜTÜN admin API-ləri server-side IP Whitelist (fail-closed) + Aktiv Admin Sessiyası ilə qorunur
router.use(requireAdminIpWhitelist);
router.use(authenticateAdmin());

function removeLocalFile(mediaUrl) {
  if (!mediaUrl || !mediaUrl.startsWith('/uploads/') || mediaUrl.startsWith('/uploads/seed/')) {
    return;
  }
  const fullPath = path.join(uploadsDir, path.basename(mediaUrl));
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

// Ümumi statistika (Dashboard)
router.get('/stats', requirePermission('dashboard.view'), async (req, res) => {
  try {
    const statsRes = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role != 'ADMIN') AS total_users,
        (SELECT COUNT(*)::int FROM users WHERE role = 'MASTER') AS total_masters,
        (SELECT COUNT(*)::int FROM users WHERE role = 'CUSTOMER') AS total_customers,
        (SELECT COUNT(*)::int FROM users WHERE is_verified = FALSE AND role != 'ADMIN') AS incomplete_users,
        (SELECT COUNT(*)::int FROM users WHERE is_blocked = TRUE AND role != 'ADMIN') AS blocked_users,
        (SELECT COUNT(*)::int FROM problems WHERE status = 'OPEN') AS active_problems,
        (SELECT COUNT(*)::int FROM problems) AS total_problems,
        (SELECT COUNT(*)::int FROM portfolio_items) AS total_portfolio
    `);

    const payload = { ...statsRes.rows[0] };

    if (req.admin.role === 'SUPER_ADMIN') {
      const secRes = await pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM admin_accounts WHERE role = 'ADMIN' AND status = 'ACTIVE') AS active_admins,
          (SELECT COUNT(*)::int FROM admin_accounts WHERE role = 'ADMIN' AND status = 'PENDING_APPROVAL') AS pending_approvals,
          (SELECT COUNT(*)::int FROM admin_invitations WHERE status IN ('ACTIVE', 'CLAIMED') AND expires_at > NOW()) AS active_invitations,
          (SELECT COUNT(*)::int FROM admin_ip_whitelist WHERE is_active = TRUE) AS active_whitelist_ips,
          (SELECT COUNT(*)::int FROM admin_security_notifications WHERE is_read = FALSE) AS unread_notifications,
          (SELECT COUNT(*)::int FROM admin_sessions WHERE is_revoked = FALSE AND expires_at > NOW()) AS active_sessions
      `);
      payload.security = secRes.rows[0];
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: 'Statistika alınarkən xəta baş verdi.' });
  }
});

// Bütün müştəri və ustaları gətir
router.get('/users', requirePermission('users.view'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.full_name, u.email, u.role, u.phone, u.city,
             u.is_blocked, u.is_verified, u.verified_via, u.created_at,
             mp.specialty, mp.experience_years
      FROM users u
      LEFT JOIN master_profiles mp ON mp.user_id = u.id
      WHERE u.role != 'ADMIN'
      ORDER BY u.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'İstifadəçilər yüklənmədi.' });
  }
});

// İstifadəçini redaktə et
router.put('/users/:id', requirePermission('users.edit'), async (req, res) => {
  try {
    const { id } = req.params;
    const { full_name, phone, city } = req.body;
    const { rows } = await pool.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone),
           city = COALESCE($3, city)
       WHERE id = $4 AND role != 'ADMIN'
       RETURNING id, full_name, email, role, phone, city, is_blocked, is_verified`,
      [full_name || null, phone || null, city || null, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'İstifadəçi tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'USER_UPDATED',
      targetType: 'USER',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { full_name, phone, city },
    });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'İstifadəçi yenilənmədi.' });
  }
});

// İstifadəçini blokla / blokdan çıxar
router.patch('/users/:id/block', requirePermission('users.block'), async (req, res) => {
  try {
    const { id } = req.params;
    const { is_blocked } = req.body;

    const { rows } = await pool.query(
      `UPDATE users SET is_blocked = $1
       WHERE id = $2 AND role != 'ADMIN'
       RETURNING id, full_name, email, role, is_blocked, is_verified, verified_via`,
      [Boolean(is_blocked), id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'İstifadəçi tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: is_blocked ? 'USER_BLOCKED' : 'USER_UNBLOCKED',
      targetType: 'USER',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { user_name: rows[0].full_name, user_email: rows[0].email },
    });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Bloklama əməliyyatı uğursuz oldu.' });
  }
});

// İstifadəçini tam sil
router.delete('/users/:id', requirePermission('users.delete'), async (req, res) => {
  try {
    const { id } = req.params;

    const uInfo = await pool.query("SELECT full_name, email FROM users WHERE id = $1 AND role != 'ADMIN'", [id]);
    const pFiles = await pool.query('SELECT media_url FROM problems WHERE customer_id = $1', [id]);
    const mFiles = await pool.query('SELECT media_url FROM portfolio_items WHERE master_id = $1', [id]);

    const { rowCount } = await pool.query("DELETE FROM users WHERE id = $1 AND role != 'ADMIN'", [id]);
    if (rowCount === 0) {
      return res.status(404).json({ message: 'İstifadəçi tapılmadı.' });
    }

    [...pFiles.rows, ...mFiles.rows].forEach((r) => removeLocalFile(r.media_url));

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'USER_DELETED',
      targetType: 'USER',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: uInfo.rows[0] || null,
    });

    res.json({ message: 'İstifadəçi və bütün məlumatları silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'İstifadəçi silinərkən xəta baş verdi.' });
  }
});

// Bütün problemləri gətir
router.get('/problems', requirePermission('problems.manage'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT p.*, u.full_name AS customer_name, u.email AS customer_email
      FROM problems p
      JOIN users u ON u.id = p.customer_id
      ORDER BY p.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Elanlar yüklənmədi.' });
  }
});

// Elanı redaktə et
router.put('/problems/:id', requirePermission('problems.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { title, category, city, description, status } = req.body;

    const { rows } = await pool.query(
      `UPDATE problems
       SET title = COALESCE($1, title),
           category = COALESCE($2, category),
           city = COALESCE($3, city),
           description = COALESCE($4, description),
           status = COALESCE($5, status),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [title, category, city, description, status, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Elan tapılmadı.' });
    }

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'PROBLEM_UPDATED',
      targetType: 'PROBLEM',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { title: rows[0].title, status: rows[0].status },
    });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Elan yenilənmədi.' });
  }
});

// Elanı sil
router.delete('/problems/:id', requirePermission('problems.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      'DELETE FROM problems WHERE id = $1 RETURNING title, media_url',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Elan tapılmadı.' });
    }

    removeLocalFile(rows[0].media_url);

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'PROBLEM_DELETED',
      targetType: 'PROBLEM',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { title: rows[0].title },
    });

    res.json({ message: 'Elan və media faylı silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'Elan silinərkən xəta baş verdi.' });
  }
});

// Portfel medialarını gətir
router.get('/portfolio', requirePermission('portfolio.manage'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT pi.*, u.full_name AS master_name, u.email AS master_email
      FROM portfolio_items pi
      JOIN users u ON u.id = pi.master_id
      ORDER BY pi.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Portfel mediaları yüklənmədi.' });
  }
});

// Portfel mediasını sil
router.delete('/portfolio/:id', requirePermission('portfolio.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      'DELETE FROM portfolio_items WHERE id = $1 RETURNING title, media_url',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Portfel elementi tapılmadı.' });
    }

    removeLocalFile(rows[0].media_url);

    await logAdminAudit({
      actorAdminId: req.admin.id,
      actorName: req.admin.full_name,
      actorEmail: req.admin.email,
      action: 'PORTFOLIO_DELETED',
      targetType: 'PORTFOLIO',
      targetId: id,
      result: 'SUCCESS',
      req,
      details: { title: rows[0].title },
    });

    res.json({ message: 'Portfel faylı silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'Portfel silinərkən xəta baş verdi.' });
  }
});

// Birbaşa müraciətlərə baxış
router.get('/requests', requirePermission('requests.view'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT sr.*, c.full_name AS customer_name, m.full_name AS master_name
      FROM service_requests sr
      JOIN users c ON c.id = sr.customer_id
      JOIN users m ON m.id = sr.master_id
      ORDER BY sr.created_at DESC
      LIMIT 150
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Müraciətlər yüklənmədi.' });
  }
});

// Super Admin idarəetmə modullarını standart ADMIN marşrutlarından SONRA qoş
router.use('/', adminManagementRoutes);

module.exports = router;
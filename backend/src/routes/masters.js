const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload, uploadsDir } = require('../middleware/upload');

const router = express.Router();

function removeLocalFile(mediaUrl) {
  if (!mediaUrl || !mediaUrl.startsWith('/uploads/') || mediaUrl.startsWith('/uploads/seed/')) {
    return;
  }
  const filename = path.basename(mediaUrl);
  const fullPath = path.join(uploadsDir, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

// Bütün aktiv (bloklanmamış) ustaları filtrlə gətir
router.get('/', async (req, res) => {
  try {
    const { specialty, area, q } = req.query;
    const conditions = ["u.role = 'MASTER'", 'u.is_blocked = FALSE'];
    const params = [];

    if (specialty && specialty !== 'Hamısı') {
      params.push(specialty);
      conditions.push(`mp.specialty = $${params.length}`);
    }

    if (area && area.trim() !== '') {
      params.push(`%${area.trim()}%`);
      conditions.push(`(mp.service_areas ILIKE $${params.length} OR u.city ILIKE $${params.length})`);
    }

    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      conditions.push(
        `(u.full_name ILIKE $${params.length} OR mp.bio ILIKE $${params.length} OR mp.specialty ILIKE $${params.length})`
      );
    }

    const sql = `
      SELECT
        u.id, u.full_name, u.phone, u.city, u.created_at,
        mp.specialty, mp.service_areas, mp.whatsapp, mp.experience_years, mp.bio,
        (SELECT COUNT(*)::int FROM portfolio_items pi WHERE pi.master_id = u.id) AS portfolio_count
      FROM users u
      JOIN master_profiles mp ON mp.user_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY mp.experience_years DESC, u.id DESC
    `;

    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error('Ustalar siyahısı xətası:', err);
    res.status(500).json({ message: 'Ustalar yüklənərkən xəta baş verdi.' });
  }
});

// Tək ustanın tam profili və portfeli
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const masterRes = await pool.query(
      `SELECT u.id, u.full_name, u.phone, u.city,
              mp.specialty, mp.service_areas, mp.whatsapp, mp.experience_years, mp.bio
       FROM users u
       JOIN master_profiles mp ON mp.user_id = u.id
       WHERE u.id = $1 AND u.role = 'MASTER' AND u.is_blocked = FALSE`,
      [id]
    );

    if (masterRes.rows.length === 0) {
      return res.status(404).json({ message: 'Usta tapılmadı.' });
    }

    const portfolioRes = await pool.query(
      'SELECT * FROM portfolio_items WHERE master_id = $1 ORDER BY created_at DESC',
      [id]
    );

    res.json({
      ...masterRes.rows[0],
      portfolio: portfolioRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: 'Usta məlumatı alınarkən xəta baş verdi.' });
  }
});

// Usta öz profilini yeniləyir (UPDATE)
router.put('/profile/me', authenticate, requireRole('MASTER'), async (req, res) => {
  try {
    const { full_name, phone, city, specialty, service_areas, whatsapp, experience_years, bio } =
      req.body;

    await pool.query(
      'UPDATE users SET full_name = $1, phone = $2, city = $3 WHERE id = $4',
      [full_name || req.user.full_name, phone || '', city || '', req.user.id]
    );

    const { rows } = await pool.query(
      `INSERT INTO master_profiles (user_id, specialty, service_areas, whatsapp, experience_years, bio, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         specialty = EXCLUDED.specialty,
         service_areas = EXCLUDED.service_areas,
         whatsapp = EXCLUDED.whatsapp,
         experience_years = EXCLUDED.experience_years,
         bio = EXCLUDED.bio,
         updated_at = NOW()
       RETURNING *`,
      [
        req.user.id,
        specialty || 'Ümumi Usta',
        service_areas || 'Bakı',
        whatsapp || phone || '',
        Number(experience_years) || 1,
        bio || '',
      ]
    );

    res.json({ message: 'Profil uğurla yeniləndi.', profile: rows[0] });
  } catch (err) {
    console.error('Profil yeniləmə xətası:', err);
    res.status(500).json({ message: 'Profil yenilənərkən xəta baş verdi.' });
  }
});

// Usta portfelinə foto və ya video əlavə edir (CREATE)
router.post(
  '/portfolio',
  authenticate,
  requireRole('MASTER'),
  upload.single('media'),
  async (req, res) => {
    try {
      const { title, description } = req.body;
      if (!title || !req.file) {
        return res.status(400).json({ message: 'Başlıq və foto/video faylı mütləqdir.' });
      }

      const mediaUrl = `/uploads/${req.file.filename}`;
      const mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'image';

      const { rows } = await pool.query(
        `INSERT INTO portfolio_items (master_id, title, description, media_url, media_type)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [req.user.id, title.trim(), description || '', mediaUrl, mediaType]
      );

      res.status(201).json(rows[0]);
    } catch (err) {
      console.error('Portfel əlavə etmə xətası:', err);
      res.status(500).json({ message: 'Portfel işi yüklənərkən xəta baş verdi.' });
    }
  }
);

// Usta portfel işini redaktə edir (UPDATE)
router.put('/portfolio/:itemId', authenticate, requireRole('MASTER'), async (req, res) => {
  try {
    const { itemId } = req.params;
    const { title, description } = req.body;

    const { rows } = await pool.query(
      `UPDATE portfolio_items
       SET title = COALESCE($1, title), description = COALESCE($2, description)
       WHERE id = $3 AND master_id = $4
       RETURNING *`,
      [title, description, itemId, req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Portfel elementi tapılmadı və ya icazəniz yoxdur.' });
    }

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Portfel yenilənərkən xəta baş verdi.' });
  }
});

// Usta portfel işini silir (DELETE)
router.delete('/portfolio/:itemId', authenticate, requireRole('MASTER'), async (req, res) => {
  try {
    const { itemId } = req.params;
    const { rows } = await pool.query(
      'DELETE FROM portfolio_items WHERE id = $1 AND master_id = $2 RETURNING media_url',
      [itemId, req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Portfel elementi tapılmadı.' });
    }

    removeLocalFile(rows[0].media_url);
    res.json({ message: 'Portfel işi silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'Silinmə zamanı xəta baş verdi.' });
  }
});

module.exports = router;
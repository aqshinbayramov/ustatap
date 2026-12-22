const pool = require('./src/db');
(async () => {
  await pool.query('ALTER TABLE users ALTER COLUMN is_verified SET DEFAULT FALSE');
  const r = await pool.query(
    "UPDATE users SET is_verified = FALSE WHERE role != 'ADMIN' AND verified_via IS NULL RETURNING id, full_name, is_verified"
  );
  console.log('Yenilendi:', r.rows);
  process.exit(0);
})();

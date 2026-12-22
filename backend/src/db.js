const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'ustatap_db',
  user: process.env.DB_USER || 'ustatap_user',
  password: process.env.DB_PASSWORD || 'ustatap_pass',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Gözlənilməz PostgreSQL xətası:', err.message);
});

module.exports = pool;
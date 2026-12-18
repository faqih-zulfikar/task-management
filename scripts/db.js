'use strict';
/** Menghubungkan skrip Node ke database Supabase. */
const { Pool } = require('pg');
const store = require('../src/store');
const { loadEnv, dbConfig } = require('../src/env');

function open() { return store.connect(Pool, Object.assign({ max: 2 }, dbConfig(loadEnv()))); }

function explain(err) {
  if (err.code === '28P01') return 'kata sandi database salah. Periksa SUPABASE_DB_URL di .env.';
  if (err.code === 'ENOTFOUND') return 'host database tidak ditemukan. Periksa SUPABASE_DB_URL di .env.';
  return err.message || err.code;
}
module.exports = { open, close: () => store.close(), explain };

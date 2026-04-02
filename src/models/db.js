/**
 * db.js — SQLite wrapper using sql.js (pure JavaScript, no native compilation).
 * Exposes a synchronous-style API matching better-sqlite3 so all route code works unchanged.
 *
 * API surface:
 *   db.prepare(sql).get(...params)    → single row object or undefined
 *   db.prepare(sql).all(...params)    → array of row objects
 *   db.prepare(sql).run(...params)    → void (persists to disk)
 *   db.exec(sql)                      → run DDL / multi-statement SQL
 *   db.transaction(fn)(rows)          → wrapped in BEGIN/COMMIT
 *   await db.ready                    → wait for DB init (call in app.js before listen)
 */

const initSqlJs = require('sql.js');
const path = require('path');
const fs   = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/finance.db');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

let _db = null;

function getDb() {
  if (!_db) throw new Error('Database not initialised. Ensure app.js awaits db.ready before starting.');
  return _db;
}

// Persist in-memory DB to disk after every write
function persist() {
  const data = _db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function prepare(sql) {
  return {
    get(...params) {
      const stmt = getDb().prepare(sql);
      stmt.bind(params);
      const row = stmt.step() ? stmt.getAsObject() : undefined;
      stmt.free();
      return row;
    },
    all(...params) {
      const stmt = getDb().prepare(sql);
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    },
    run(...params) {
      // Support both positional array and named-object binding
      const bindVal = (params.length === 1 && params[0] !== null && typeof params[0] === 'object' && !Array.isArray(params[0]))
        ? toNamedBind(params[0])
        : params;
      const stmt = getDb().prepare(sql);
      stmt.run(bindVal);
      stmt.free();
      persist();
    }
  };
}

// Convert { id, name } → { '@id': ..., '@name': ... } for sql.js named params
function toNamedBind(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k.startsWith('@') || k.startsWith(':') || k.startsWith('$') ? k : `@${k}`] = v;
  }
  return out;
}

function exec(sql) {
  getDb().run(sql);
  persist();
}

function transaction(fn) {
  return function(rows) {
    getDb().run('BEGIN');
    try {
      fn(rows);
      getDb().run('COMMIT');
      persist();
    } catch (e) {
      getDb().run('ROLLBACK');
      throw e;
    }
  };
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    email      TEXT UNIQUE NOT NULL,
    password   TEXT NOT NULL,
    role       TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
    status     TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS records (
    id         TEXT PRIMARY KEY,
    amount     REAL NOT NULL CHECK(amount > 0),
    type       TEXT NOT NULL CHECK(type IN ('income', 'expense')),
    category   TEXT NOT NULL,
    date       TEXT NOT NULL,
    notes      TEXT,
    deleted    INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_records_date     ON records(date);
  CREATE INDEX IF NOT EXISTS idx_records_type     ON records(type);
  CREATE INDEX IF NOT EXISTS idx_records_category ON records(category);
  CREATE INDEX IF NOT EXISTS idx_records_deleted  ON records(deleted);
`;

const dbProxy = { prepare, exec, transaction };

dbProxy.ready = (async () => {
  const SQL = await initSqlJs();
  _db = fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();
  _db.run('PRAGMA foreign_keys = ON;');
  _db.run(SCHEMA);
  persist();
  return dbProxy;
})();

module.exports = dbProxy;

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Queries share a small SQL subset. Explicitly qualify the server-side tables
// on PostgreSQL so the public API schema never contains any card data.
function sqlFor(sql, postgres) {
  const prefix = postgres ? 'noel_private.' : '';
  let index = 0;
  return sql.replaceAll('@cards', prefix + 'cards').replaceAll('@photos', prefix + 'photos')
    .replace(/\?/g, () => postgres ? '$' + ++index : '?');
}

const tables = `
  CREATE TABLE IF NOT EXISTS @cards (
    edit_hash TEXT PRIMARY KEY,
    view_token TEXT UNIQUE,
    revision INTEGER NOT NULL DEFAULT 0,
    published_at TEXT,
    edit_until TEXT,
    expires_at TEXT,
    revoked INTEGER NOT NULL DEFAULT 0,
    config TEXT
  );
  CREATE INDEX IF NOT EXISTS cards_expiry ON @cards (expires_at);
  CREATE TABLE IF NOT EXISTS @photos (
    card_key TEXT NOT NULL REFERENCES @cards(edit_hash) ON DELETE CASCADE,
    id TEXT NOT NULL,
    content PHOTO_BYTES NOT NULL,
    PRIMARY KEY(card_key, id)
  );
`;

// DatabaseSync holds locks until COMMIT. Queue the short transactions so another
// local request cannot start a transaction while an async callback owns one.
let sqliteQueue = Promise.resolve();
function inSqliteQueue(operation) {
  const result = sqliteQueue.then(operation);
  sqliteQueue = result.catch(() => {});
  return result;
}

async function openSqlite(dataDir) {
  const { DatabaseSync } = await import('node:sqlite');
  await mkdir(dataDir, {recursive:true, mode:0o700});
  const db = new DatabaseSync(join(dataDir, 'cards.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;');
    db.exec(sqlFor(tables, false).replace('PHOTO_BYTES', 'BLOB'));
  } catch (error) {
    db.close();
    throw error;
  }
  const client = {
    lock: '',
    row: (sql, args = []) => db.prepare(sqlFor(sql, false)).get(...args),
    run: (sql, args = []) => db.prepare(sqlFor(sql, false)).run(...args).changes
  };
  return {
    read: fn => inSqliteQueue(() => fn(client)),
    transaction: fn => inSqliteQueue(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(client);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }),
    close: () => inSqliteQueue(() => db.close())
  };
}

async function openPostgres(databaseUrl) {
  const { Pool } = await import('pg');
  const pool = new Pool({connectionString:databaseUrl, max:5, connectionTimeoutMillis:10000});
  const clientFor = connection => ({
    lock: ' FOR UPDATE',
    row: async (sql, args = []) => (await connection.query(sqlFor(sql, true), args)).rows[0],
    run: async (sql, args = []) => (await connection.query(sqlFor(sql, true), args)).rowCount
  });
  async function transaction(fn) {
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      const result = await fn(clientFor(connection));
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  try {
    await transaction(async db => {
      await db.row('SELECT pg_advisory_xact_lock(1642317102)');
      await db.run('CREATE SCHEMA IF NOT EXISTS noel_private');
      await db.run('REVOKE ALL ON SCHEMA noel_private FROM PUBLIC');
      await db.run(tables.replace('PHOTO_BYTES', 'BYTEA'));
      await db.run('REVOKE ALL ON @cards, @photos FROM PUBLIC');
      // No frontend policies: these tables are read by the service owner only.
      await db.run('ALTER TABLE @cards ENABLE ROW LEVEL SECURITY');
      await db.run('ALTER TABLE @photos ENABLE ROW LEVEL SECURITY');
    });
  } catch (error) {
    await pool.end();
    throw error;
  }
  return {
    read: fn => fn(clientFor(pool)),
    transaction,
    close: () => pool.end()
  };
}

export function openStore({dataDir, databaseUrl}) {
  return databaseUrl ? openPostgres(databaseUrl) : openSqlite(dataDir);
}

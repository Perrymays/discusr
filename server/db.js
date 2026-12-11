import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";
import { config, isPostgres } from "./config.js";

const als = new AsyncLocalStorage();
let sqliteDb = null;
let pool = null;
let tail = Promise.resolve();
let warningSilenced = false;

function silenceSqliteWarning() {
  if (warningSilenced) return;
  warningSilenced = true;
  const emit = process.emitWarning;
  process.emitWarning = (warning, ...args) => {
    const message = typeof warning === "string" ? warning : warning?.message || "";
    if (String(message).includes("SQLite is an experimental")) return;
    return emit.call(process, warning, ...args);
  };
}

function enqueue(task) {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

export function getSqlite() {
  if (sqliteDb) return sqliteDb;
  silenceSqliteWarning();
  if (config.dbFile !== ":memory:") fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
  sqliteDb = new DatabaseSync(config.dbFile);
  sqliteDb.exec("PRAGMA journal_mode = WAL");
  sqliteDb.exec("PRAGMA foreign_keys = ON");
  return sqliteDb;
}

function getPool() {
  if (pool) return pool;
  pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    ssl: process.env.DATABASE_SSL === "require"
      ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "1" }
      : undefined,
  });
  return pool;
}

function runSqlite(sql, params) {
  const stmt = getSqlite().prepare(sql);
  if (/^\s*SELECT\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return stmt.all(...params);
  stmt.run(...params);
  return [];
}

export async function q(sql, params = []) {
  if (isPostgres()) {
    let index = 0;
    const text = sql.replace(/\?/g, () => `$${++index}`);
    const client = als.getStore()?.client || getPool();
    const result = await client.query(text, params);
    return result.rows;
  }
  if (als.getStore()?.tx) return runSqlite(sql, params);
  return enqueue(() => runSqlite(sql, params));
}

export async function one(sql, params = []) {
  const rows = await q(sql, params);
  return rows[0] || null;
}

export async function transaction(fn) {
  if (isPostgres()) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await als.run({ client }, fn);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The connection may already be closed.
      }
      throw error;
    } finally {
      client.release();
    }
  }
  return enqueue(async () => {
    const db = getSqlite();
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = await als.run({ tx: true }, fn);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore a rollback failure after a broken statement.
      }
      throw error;
    }
  });
}

export async function closeDb() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

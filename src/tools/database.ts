import Database from "better-sqlite3";
import { mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import type { Activity, DailySummary, SelfEvaluation } from "../types.js";

const DB_PATH = resolve(process.cwd(), "data", "wva.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS activities (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      date        TEXT NOT NULL,
      source      TEXT NOT NULL,
      type        TEXT NOT NULL,
      title       TEXT NOT NULL,
      description TEXT DEFAULT '',
      metadata    TEXT DEFAULT '{}',
      core_values TEXT DEFAULT '[]',
      score       INTEGER DEFAULT 0,
      origin      TEXT DEFAULT 'unknown',
      category    TEXT DEFAULT '',
      created_at  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(date);
    CREATE INDEX IF NOT EXISTS idx_activities_source ON activities(source);

    CREATE TABLE IF NOT EXISTS daily_summaries (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      date             TEXT UNIQUE NOT NULL,
      total_activities INTEGER DEFAULT 0,
      value_scores     TEXT DEFAULT '{}',
      highlights       TEXT DEFAULT '[]',
      ai_summary       TEXT DEFAULT '',
      collected_at     TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_summaries_date ON daily_summaries(date);

    CREATE TABLE IF NOT EXISTS self_evaluations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      period     TEXT NOT NULL,
      value_key  TEXT NOT NULL,
      score      INTEGER NOT NULL,
      comment    TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(period, value_key)
    );

    CREATE INDEX IF NOT EXISTS idx_selfeval_period ON self_evaluations(period);
  `);
}

// --- Activities ---

export function insertActivities(activities: Activity[]): number {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO activities (date, source, type, title, description, metadata, core_values, score, origin, category, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction((items: Activity[]) => {
    let count = 0;
    for (const a of items) {
      stmt.run(
        a.date,
        a.source,
        a.type,
        a.title,
        a.description,
        JSON.stringify(a.metadata),
        JSON.stringify(a.coreValues),
        a.score,
        a.origin,
        a.category,
        a.createdAt
      );
      count++;
    }
    return count;
  });

  return tx(activities);
}

export function getActivitiesByDate(date: string): Activity[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM activities WHERE date = ? ORDER BY created_at")
    .all(date) as any[];

  return rows.map(rowToActivity);
}

export function getActivitiesByRange(start: string, end: string): Activity[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM activities WHERE date >= ? AND date <= ? ORDER BY date, created_at"
    )
    .all(start, end) as any[];

  return rows.map(rowToActivity);
}

export function clearActivitiesByDate(date: string): number {
  const db = getDb();
  const result = db
    .prepare("DELETE FROM activities WHERE date = ?")
    .run(date);
  return result.changes;
}

function rowToActivity(row: any): Activity {
  return {
    id: row.id,
    date: row.date,
    source: row.source,
    type: row.type,
    title: row.title,
    description: row.description,
    metadata: JSON.parse(row.metadata || "{}"),
    coreValues: JSON.parse(row.core_values || "[]"),
    score: row.score,
    origin: row.origin,
    category: row.category,
    createdAt: row.created_at,
  };
}

// --- Daily Summaries ---

export function upsertDailySummary(summary: DailySummary): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO daily_summaries (date, total_activities, value_scores, highlights, ai_summary, collected_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET
       total_activities = excluded.total_activities,
       value_scores = excluded.value_scores,
       highlights = excluded.highlights,
       ai_summary = excluded.ai_summary,
       collected_at = excluded.collected_at`
  ).run(
    summary.date,
    summary.totalActivities,
    JSON.stringify(summary.valueScores),
    JSON.stringify(summary.highlights),
    summary.aiSummary,
    summary.collectedAt
  );
}

export function getDailySummary(date: string): DailySummary | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM daily_summaries WHERE date = ?")
    .get(date) as any;

  if (!row) return null;

  return {
    date: row.date,
    totalActivities: row.total_activities,
    valueScores: JSON.parse(row.value_scores || "{}"),
    highlights: JSON.parse(row.highlights || "[]"),
    aiSummary: row.ai_summary,
    collectedAt: row.collected_at,
  };
}

// --- Self Evaluations ---

export function upsertSelfEvaluation(eval_: SelfEvaluation): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO self_evaluations (period, value_key, score, comment, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(period, value_key) DO UPDATE SET
       score = excluded.score,
       comment = excluded.comment,
       created_at = excluded.created_at`
  ).run(eval_.period, eval_.valueKey, eval_.score, eval_.comment, eval_.createdAt);
}

export function getSelfEvaluations(period: string): SelfEvaluation[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM self_evaluations WHERE period = ?")
    .all(period) as any[];

  return rows.map((row) => ({
    period: row.period,
    valueKey: row.value_key,
    score: row.score,
    comment: row.comment,
    createdAt: row.created_at,
  }));
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

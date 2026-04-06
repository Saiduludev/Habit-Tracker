import initSqlJs from 'sql.js';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', 'data', 'habits.db');

let SQL;
let db = null;

export function today() {
  return new Date().toISOString().split('T')[0];
}

export function subDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().split('T')[0];
}

export async function getDb() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  if (!db) {
    try {
      const data = fs.readFileSync(DB_PATH);
      db = new SQL.Database(data);
    } catch {
      db = new SQL.Database();
    }
    initDB(db);
    saveDB(db);
  }
  return db;
}

function saveDB(database) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const data = database.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function initDB(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS habits (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      frequency  TEXT NOT NULL CHECK(frequency IN ('daily','weekly','monthly')),
      status     TEXT DEFAULT 'active' CHECK(status IN ('active','archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS completions (
      id          TEXT PRIMARY KEY,
      habit_id    TEXT REFERENCES habits(id),
      date        TEXT NOT NULL,
      completed   INTEGER NOT NULL DEFAULT 1
    );
  `);
  // Migration: add color+icon columns if they don't exist yet
  try { d.exec(`ALTER TABLE habits ADD COLUMN color TEXT NOT NULL DEFAULT '#6366f1'`); } catch {}
  try { d.exec(`ALTER TABLE habits ADD COLUMN icon TEXT NOT NULL DEFAULT '✓'`); } catch {}
}

function rowToObj(result) {
  if (!result || !result.columns || !result.values.length) return [];
  const cols = result.columns;
  return result.values.map(v => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = v[i]; });
    return obj;
  });
}

function rowOne(result) {
  const arr = rowToObj(result);
  return arr && arr.length ? arr[0] : null;
}

// ── Habit CRUD ──

export async function createHabit({ name, frequency, color = '#6366f1', icon = '✓' }) {
  const d = await getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  d.run(
    `INSERT INTO habits (id, name, frequency, status, created_at, updated_at, color, icon) VALUES (?, ?, ?, 'active', ?, ?, ?, ?)`,
    [id, name, frequency, now, now, color, icon]
  );
  saveDB(d);
  return getHabitById(id);
}

export async function updateHabit(id, changes = {}) {
  const d = await getDb();
  const existing = getHabitById(id);
  if (!existing) throw new Error(`Habit not found: ${id}`);
  const now = new Date().toISOString();
  const name = changes.name ?? existing.name;
  const frequency = changes.frequency ?? existing.frequency;
  const status = changes.status ?? existing.status;
  const color = changes.color ?? existing.color ?? '#6366f1';
  const icon = changes.icon ?? existing.icon ?? '✓';
  d.run(`UPDATE habits SET name=?, frequency=?, status=?, updated_at=?, color=?, icon=? WHERE id=?`,
    [name, frequency, status, now, color, icon, id]);
  saveDB(d);
  return getHabitById(id);
}

export async function deleteHabit(id) {
  const d = await getDb();
  d.run(`DELETE FROM completions WHERE habit_id=?`, [id]);
  d.run(`DELETE FROM habits WHERE id=?`, [id]);
  saveDB(d);
  return { success: true };
}

export async function listHabits({ status, frequency } = {}) {
  const d = await getDb();
  let query = 'SELECT * FROM habits';
  const conditions = [];
  const params = [];
  if (status) { conditions.push('status=?'); params.push(status); }
  if (frequency) { conditions.push('frequency=?'); params.push(frequency); }
  if (conditions.length) query += ` WHERE ${conditions.join(' AND ')}`;
  query += ' ORDER BY created_at DESC';
  const result = d.exec(query, params);
  return rowToObj(result[0]) || [];
}

export function getHabitById(id) {
  if (!db) return null;
  const result = db.exec('SELECT * FROM habits WHERE id=?', [id]);
  return rowOne(result[0]);
}

// ── Completions ──

export async function markCompletion(habitId, date = null, completed = 1) {
  const d = await getDb();
  const actualDate = date || today();
  const id = uuidv4();
  d.run('DELETE FROM completions WHERE habit_id=? AND date=?', [habitId, actualDate]);
  d.run('INSERT INTO completions (id, habit_id, date, completed) VALUES (?, ?, ?, ?)',
    [id, habitId, actualDate, completed]);
  saveDB(d);
  const streak = getStreak(habitId);
  return { habit_id: habitId, date: actualDate, completed, streak };
}

export function getCompletions(habitId, dateFrom, dateTo) {
  if (!db) return [];
  let query = 'SELECT * FROM completions WHERE habit_id=?';
  const params = [habitId];
  if (dateFrom) { query += ' AND date>=?'; params.push(dateFrom); }
  if (dateTo) { query += ' AND date<=?'; params.push(dateTo); }
  query += ' ORDER BY date ASC';
  const result = db.exec(query, params);
  return rowToObj(result[0]) || [];
}

// ── Streak ──

export function getStreak(habitId) {
  const completions = getCompletions(habitId);
  const doneDates = completions.filter(c => c.completed === 1).map(c => c.date).sort().reverse();
  if (!doneDates.length) return 0;
  let streak = 0;
  let expected = today();
  for (const d of doneDates) {
    if (d === expected || d === addDays(expected, 1)) {
      streak++;
      expected = subDays(d, 1);
    } else if (d < subDays(expected, 1)) {
      break;
    }
  }
  return streak;
}

// ── Stats ──

export async function getStats(period = 'all') {
  const d = await getDb();
  let dateFrom;
  if (period === 'week') dateFrom = subDays(today(), 7);
  else if (period === 'month') dateFrom = subDays(today(), 30);
  else dateFrom = '1970-01-01';

  const habitsRes = d.exec(`SELECT * FROM habits WHERE status='active' ORDER BY created_at DESC`);
  const habits = rowToObj(habitsRes[0]) || [];

  const tcRes = d.exec('SELECT COUNT(*) as cnt FROM completions WHERE completed=1 AND date>=?', [dateFrom]);
  const totalCompletions = tcRes.length ? tcRes[0].values[0][0] : 0;

  const todayRes = d.exec('SELECT COUNT(*) as cnt FROM completions WHERE completed=1 AND date=?', [today()]);
  const todayCompleted = todayRes.length ? todayRes[0].values[0][0] : 0;

  return {
    total_habits: habits.length,
    total_completions,
    today_completed: todayCompleted,
    date_from: dateFrom,
    per_habit: habits.map(h => {
      const cRes = d.exec('SELECT COUNT(*) as cnt FROM completions WHERE habit_id=? AND completed=1', [h.id]);
      return {
        id: h.id,
        name: h.name,
        frequency: h.frequency,
        streak: getStreak(h.id),
        completions: cRes.length ? cRes[0].values[0][0] : 0
      };
    })
  };
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().split('T')[0];
}

// ── Additional queries for UI ──

export function getHabitDetail(id) {
  const habit = getHabitById(id);
  if (!habit) return null;
  const completions = getCompletions(id);
  const streak = getStreak(id);
  const bestStreak = getBestStreak(id);
  return { ...habit, completions, streak, bestStreak };
}

export function getBestStreak(habitId) {
  const completions = getCompletions(habitId);
  const doneDates = completions.filter(c => c.completed === 1).map(c => c.date).sort();
  if (!doneDates.length) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < doneDates.length; i++) {
    const prev = new Date(doneDates[i - 1] + 'T00:00:00');
    const curr = new Date(doneDates[i] + 'T00:00:00');
    const diff = Math.round((curr - prev) / 86400000);
    if (diff === 1) { cur++; best = Math.max(best, cur); }
    else { cur = 1; }
  }
  return best;
}

// Weekly completions data: array of {date, count} for the last 7 days
export function getWeeklyCompletions() {
  if (!db) return [];
  const dates = [];
  const t = today();
  for (let i = 6; i >= 0; i--) dates.push(subDays(t, i));
  return dates.map(date => {
    const res = db.exec('SELECT COUNT(*) as cnt FROM completions WHERE completed=1 AND date=?', [date]);
    return { date, count: res.length ? res[0].values[0][0] : 0 };
  });
}

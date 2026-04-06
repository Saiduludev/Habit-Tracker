import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { tools } from './tools.js';

// ── MCP Server ──
const mcp = new McpServer({
  name: 'habit-tracker',
  version: '1.0.0'
});

// Register all MCP tools
for (const tool of tools) {
  mcp.registerTool(tool.name, {
    description: tool.description,
    inputSchema: tool.inputSchema
  }, tool.handler);
}

// ── REST API (for web app) ──
const app = express();
app.use(cors());
app.use(express.json());

// Serve the web app static files
const webDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'src');
app.use(express.static(webDir));

app.get('/api/habits', async (req, res) => {
  try {
    const { listHabits } = await import('./db.mjs');
    const habits = await listHabits(req.query);
    res.json(habits || []);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/habits/:id', async (req, res) => {
  try {
    const { getHabitById } = await import('./db.mjs');
    const habit = getHabitById(req.params.id);
    if (!habit) return res.status(404).json({ error: 'Not found' });
    res.json(habit);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/habits', async (req, res) => {
  try {
    const { createHabit } = await import('./db.mjs');
    const habit = await createHabit(req.body);
    res.json(habit);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/habits/:id', async (req, res) => {
  try {
    const { updateHabit } = await import('./db.mjs');
    const habit = await updateHabit(req.params.id, req.body);
    res.json(habit);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/habits/:id', async (req, res) => {
  try {
    const { deleteHabit } = await import('./db.mjs');
    await deleteHabit(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/habits/check', async (req, res) => {
  try {
    const { markCompletion } = await import('./db.mjs');
    const result = await markCompletion(req.body.habit_id, req.body.date);
    res.json(result);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/habits/uncheck', async (req, res) => {
  try {
    const { markCompletion } = await import('./db.mjs');
    const result = await markCompletion(req.body.habit_id, req.body.date, 0);
    res.json(result);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/stats', async (req, res) => {
  try {
    const { getStats } = await import('./db.mjs');
    const stats = await getStats(req.query.period);
    res.json(stats);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/streak/:id', async (req, res) => {
  try {
    const { getStreak } = await import('./db.mjs');
    const streak = getStreak(req.params.id);
    res.json({ streak });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/export', async (req, res) => {
  try {
    const { generateExcel } = await import('./export/excel.mjs');
    const filePath = await generateExcel();
    res.json({ path: filePath, message: 'Exported successfully' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Completions & Detail ──

app.get('/api/completions/:id', async (req, res) => {
  try {
    const { getCompletions } = await import('./db.mjs');
    const cs = getCompletions(req.params.id, req.query.date_from, req.query.date_to);
    res.json(cs);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/habits/:id/detail', async (req, res) => {
  try {
    const { getHabitDetail } = await import('./db.mjs');
    const detail = getHabitDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'Not found' });
    res.json(detail);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/weekly', async (req, res) => {
  try {
    const { getWeeklyCompletions } = await import('./db.mjs');
    res.json(getWeeklyCompletions());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Start servers ──
const PORT = process.env.PORT || 3100;

async function start() {
  // Init database
  const { getDb } = await import('./db.mjs');
  await getDb();
  console.log('[habit-tracker] Database ready');

  // Start REST API
  app.listen(PORT, () => {
    console.log(`[habit-tracker] REST API on http://localhost:${PORT}`);
  });

  console.log('[habit-tracker] MCP server tools registered');
}

start().catch(err => {
  console.error('[habit-tracker] Failed to start:', err);
  process.exit(1);
});
import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { listHabits, getCompletions, getStreak, today } from '../db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPORT_DIR = path.join(__dirname, '..', '..', 'data');

async function generateExcel() {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const habits = await listHabits({ status: 'active' }) || [];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Habit Tracker';
  workbook.created = new Date();

  // Summary
  const sum = workbook.addWorksheet('Summary', { properties: { tabColor: { argb: 'FF6366F1' } } });
  sum.columns = [{ width: 24 }, { width: 12 }, { width: 10 }, { width: 10 }];
  const hRow = sum.addRow(['Habit', 'Frequency', 'Streak', 'Total']);
  hRow.eachCell(c => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6366F1' } };
    c.font = { color: { argb: 'FFFFFFFF' }, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  sum.getRow(1).height = 30;
  for (const h of habits) {
    const streak = getStreak(h.id);
    const comps = getCompletions(h.id).filter(c => c.completed === 1);
    const row = sum.addRow([h.name, h.frequency, streak, comps.length]);
    row.eachCell(c => {
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } } };
    });
  }

  // Build grid sheets
  for (const [freq, sheetName, cols] of [
    ['daily', 'Daily', dayColsMonth()],
    ['weekly', 'Weekly', dayColsWeeks()],
    ['monthly', 'Monthly', dayColsMonth()]
  ]) {
    const freqHabits = habits.filter(h => h.frequency === freq);
    if (!freqHabits.length) continue;
    buildSheet(workbook, sheetName, freqHabits, cols);
  }

  // Save
  const fileName = `habits_${today()}.xlsm`;
  const filePath = path.join(EXPORT_DIR, fileName);
  await workbook.xlsx.writeFile(filePath);
  console.log(`[excel] Saved: ${filePath}`);
  return filePath;
}

function dayColsMonth() {
  const now = new Date();
  const n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => i + 1);
}

function dayColsWeeks() {
  const d = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const r = [];
  for (let w = 1; w <= 4; w++) for (const x of d) r.push(`W${w}-${x}`);
  return r;
}

function buildSheet(workbook, name, habits, cols) {
  const ws = workbook.addWorksheet(name);
  ws.properties.defaultRowHeight = 28;

  const headers = ['Habit', ...cols, 'Streak', 'Total'];
  const hRow = ws.addRow(headers);
  hRow.eachCell(c => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c.font = { color: { argb: 'FFFFFFFF' }, bold: true, size: 10 };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  hRow.height = 30;

  ws.getColumn(1).width = 24;
  for (let i = 2; i <= cols.length + 1; i++) ws.getColumn(i).width = 5;
  ws.getColumn(cols.length + 2).width = 10;
  ws.getColumn(cols.length + 3).width = 10;

  const dateColMap = cols.map((label, i) => {
    if (typeof label === 'number') {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(label).padStart(2,'0')}`;
    }
    return null;
  });

  for (const h of habits) {
    const comps = getCompletions(h.id).filter(c => c.completed === 1);
    const set = new Set(comps.map(c => c.date));
    const streak = getStreak(h.id);

    const cells = [h.name];
    for (const d of dateColMap) cells.push(set.has(d) ? '✓' : '');
    cells.push(streak, comps.length);

    const row = ws.addRow(cells);
    row.eachCell((c, col) => {
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } } };
      if (col === 1) { c.font = { bold: true, size: 12 }; c.alignment = { horizontal: 'left' }; }
      if (c.value === '✓') {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF22C55E' } };
        c.font = { color: { argb: 'FFFFFFFF' }, bold: true, size: 13 };
      }
      if (col === cells.length - 2) c.font = { bold: true, color: { argb: 'FFF59E0B' }, size: 12 };
    });
    row.height = 32;
  }
}

export { generateExcel };

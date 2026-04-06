import { z } from 'zod';
import {
  createHabit, updateHabit, deleteHabit, listHabits,
  markCompletion, getCompletions, getStreak, getStats,
  getHabitById
} from './db.mjs';

function result(text) {
  return { content: [{ type: 'text', text }] };
}

export const tools = [
  {
    name: 'create_habit',
    description: 'Create a new habit to track with a name and frequency',
    inputSchema: z.object({
      name: z.string().describe('Name of the habit (e.g., Exercise, Read, Meditate)'),
      frequency: z.enum(['daily', 'weekly', 'monthly']).describe('How often to track this habit')
    }),
    handler: async (args) => {
      const habit = await createHabit(args);
      return result(`Habit created: "${habit.name}" (${habit.frequency}) [${habit.id}]`);
    }
  },
  {
    name: 'update_habit',
    description: 'Update an existing habit name, frequency, or status',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit to update'),
      name: z.string().optional().describe('New name'),
      frequency: z.enum(['daily', 'weekly', 'monthly']).optional().describe('New frequency'),
      status: z.enum(['active', 'archived']).optional().describe('New status')
    }),
    handler: async (args) => {
      const { habit_id, ...changes } = args;
      const habit = await updateHabit(habit_id, changes);
      return result(`Habit updated: "${habit.name}" (${habit.frequency}, ${habit.status})`);
    }
  },
  {
    name: 'delete_habit',
    description: 'Delete a habit and all its completion history',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit to delete')
    }),
    handler: async (args) => {
      await deleteHabit(args.habit_id);
      return result('Habit deleted successfully.');
    }
  },
  {
    name: 'list_habits',
    description: 'List all habits, optionally filtered by status or frequency',
    inputSchema: z.object({
      status: z.enum(['active', 'archived']).optional().describe('Filter by status'),
      frequency: z.enum(['daily', 'weekly', 'monthly']).optional().describe('Filter by frequency')
    }),
    handler: async (args) => {
      const habits = await listHabits(args);
      if (!habits || habits.length === 0) return result('No habits found.');
      const text = habits.map(h => `- [${h.id}] ${h.name} (${h.frequency}, ${h.status})`).join('\n');
      return result(text);
    }
  },
  {
    name: 'mark_done',
    description: 'Mark a habit as completed for a given date (defaults to today)',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit'),
      date: z.string().optional().describe('Date in YYYY-MM-DD format (defaults to today)')
    }),
    handler: async (args) => {
      const res = await markCompletion(args.habit_id, args.date, 1);
      return result(`Completed! Streak: ${res.streak}.`);
    }
  },
  {
    name: 'mark_undone',
    description: 'Remove completion for a habit on a given date (defaults to today)',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit'),
      date: z.string().optional().describe('Date in YYYY-MM-DD format (defaults to today)')
    }),
    handler: async (args) => {
      const res = await markCompletion(args.habit_id, args.date, 0);
      return result(`Unmarked. Current streak: ${res.streak}.`);
    }
  },
  {
    name: 'get_streak',
    description: 'Get the current streak for a habit',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit')
    }),
    handler: async (args) => {
      const habit = getHabitById(args.habit_id);
      if (!habit) return result('Habit not found.');
      const streak = getStreak(args.habit_id);
      return result(`"${habit.name}" streak: ${streak} day(s).`);
    }
  },
  {
    name: 'get_habit_detail',
    description: 'Get detailed info for a habit including completion history',
    inputSchema: z.object({
      habit_id: z.string().describe('ID of the habit'),
      date_from: z.string().optional().describe('Start date YYYY-MM-DD'),
      date_to: z.string().optional().describe('End date YYYY-MM-DD')
    }),
    handler: async (args) => {
      const habit = getHabitById(args.habit_id);
      if (!habit) return result('Habit not found.');
      const completions = getCompletions(args.habit_id, args.date_from, args.date_to);
      const streak = getStreak(args.habit_id);
      const text = `Habit: ${habit.name} (${habit.frequency})\nStreak: ${streak}\nCompletions: ${JSON.stringify(completions, null, 2)}`;
      return result(text);
    }
  },
  {
    name: 'get_stats',
    description: 'Get overall habit statistics (completion rate, streaks, totals)',
    inputSchema: z.object({
      period: z.enum(['week', 'month', 'all']).optional().describe('Stats period (default: all)')
    }),
    handler: async (args) => {
      const stats = await getStats(args.period || 'all');
      const lines = [
        `Total habits: ${stats.total_habits}`,
        `Total completions: ${stats.total_completions}`,
        `Today completed: ${stats.today_completed}`,
        `---`,
        ...stats.per_habit.map(h => `- ${h.name}: streak=${h.streak}, completions=${h.completions}`)
      ];
      return result(lines.join('\n'));
    }
  },
  {
    name: 'export_to_excel',
    description: 'Export all habits to an Excel file (.xlsm) with Notion-style templates and macros',
    inputSchema: z.object({}),
    handler: async () => {
      const { generateExcel } = await import('./export/excel.mjs');
      const filePath = await generateExcel();
      return result(`Excel exported: ${filePath}`);
    }
  }
];

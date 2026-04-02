const express = require('express');
const db = require('../models/db');
const { authenticate, atLeast } = require('../middleware/auth');

const router = express.Router();

// Dashboard is accessible to analyst and admin
router.use(authenticate, atLeast('analyst'));

/**
 * GET /api/dashboard/summary
 * Total income, expenses, net balance
 * Optional: ?date_from=&date_to=
 */
router.get('/summary', (req, res) => {
  const { date_from, date_to } = req.query;
  const { whereClause, params } = buildDateFilter(date_from, date_to);

  const rows = db.prepare(`
    SELECT
      type,
      COUNT(*) as count,
      ROUND(SUM(amount), 2) as total
    FROM records
    WHERE deleted = 0 ${whereClause}
    GROUP BY type
  `).all(...params);

  const income  = rows.find(r => r.type === 'income')  || { count: 0, total: 0 };
  const expense = rows.find(r => r.type === 'expense') || { count: 0, total: 0 };

  res.json({
    income:       { count: income.count,  total: income.total  },
    expenses:     { count: expense.count, total: expense.total },
    net_balance:  Math.round((income.total - expense.total) * 100) / 100,
    total_records: income.count + expense.count,
    filters: { date_from: date_from || null, date_to: date_to || null }
  });
});

/**
 * GET /api/dashboard/by-category
 * Breakdown by category with income/expense split
 */
router.get('/by-category', (req, res) => {
  const { date_from, date_to } = req.query;
  const { whereClause, params } = buildDateFilter(date_from, date_to);

  const rows = db.prepare(`
    SELECT
      category,
      type,
      COUNT(*) as count,
      ROUND(SUM(amount), 2) as total
    FROM records
    WHERE deleted = 0 ${whereClause}
    GROUP BY category, type
    ORDER BY total DESC
  `).all(...params);

  // Pivot into category → { income, expense }
  const map = {};
  for (const row of rows) {
    if (!map[row.category]) map[row.category] = { category: row.category, income: 0, expense: 0, net: 0 };
    map[row.category][row.type] = row.total;
  }
  const result = Object.values(map).map(c => ({
    ...c,
    net: Math.round((c.income - c.expense) * 100) / 100
  })).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));

  res.json({ categories: result });
});

/**
 * GET /api/dashboard/monthly-trends
 * Monthly aggregated income/expense for the past N months
 * Query param: months (default 12)
 */
router.get('/monthly-trends', (req, res) => {
  const months = Math.min(36, Math.max(1, parseInt(req.query.months) || 12));

  const rows = db.prepare(`
    SELECT
      strftime('%Y-%m', date) as month,
      type,
      ROUND(SUM(amount), 2) as total,
      COUNT(*) as count
    FROM records
    WHERE deleted = 0
      AND date >= date('now', '-${months} months')
    GROUP BY month, type
    ORDER BY month ASC
  `).all();

  // Build a complete month list, filling gaps with zeros
  const monthMap = {};
  for (const row of rows) {
    if (!monthMap[row.month]) monthMap[row.month] = { month: row.month, income: 0, expense: 0, net: 0 };
    monthMap[row.month][row.type] = row.total;
  }
  const trends = Object.values(monthMap).map(m => ({
    ...m,
    net: Math.round((m.income - m.expense) * 100) / 100
  }));

  res.json({ months: trends });
});

/**
 * GET /api/dashboard/recent
 * Last N records (default 10, max 50)
 */
router.get('/recent', (req, res) => {
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 10));

  const records = db.prepare(`
    SELECT r.*, u.name as created_by_name
    FROM records r
    LEFT JOIN users u ON r.created_by = u.id
    WHERE r.deleted = 0
    ORDER BY r.date DESC, r.created_at DESC
    LIMIT ?
  `).all(limit);

  res.json({ records });
});

/**
 * GET /api/dashboard/weekly-trends
 * Past N weeks aggregated
 */
router.get('/weekly-trends', (req, res) => {
  const weeks = Math.min(52, Math.max(1, parseInt(req.query.weeks) || 8));

  const rows = db.prepare(`
    SELECT
      strftime('%Y-W%W', date) as week,
      type,
      ROUND(SUM(amount), 2) as total,
      COUNT(*) as count
    FROM records
    WHERE deleted = 0
      AND date >= date('now', '-${weeks} weeks')
    GROUP BY week, type
    ORDER BY week ASC
  `).all();

  const weekMap = {};
  for (const row of rows) {
    if (!weekMap[row.week]) weekMap[row.week] = { week: row.week, income: 0, expense: 0, net: 0 };
    weekMap[row.week][row.type] = row.total;
  }
  const trends = Object.values(weekMap).map(w => ({
    ...w,
    net: Math.round((w.income - w.expense) * 100) / 100
  }));

  res.json({ weeks: trends });
});

// --- helpers ---
function buildDateFilter(date_from, date_to) {
  const parts = [];
  const params = [];
  if (date_from) { parts.push('AND date >= ?'); params.push(date_from); }
  if (date_to)   { parts.push('AND date <= ?'); params.push(date_to); }
  return { whereClause: parts.join(' '), params };
}

module.exports = router;

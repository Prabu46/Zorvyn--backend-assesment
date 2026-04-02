const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/db');
const { authenticate, atLeast, requireRole } = require('../middleware/auth');
const { validateRecord, validate } = require('../middleware/validate');

const router = express.Router();

// All record routes require at least viewer level
router.use(authenticate);

/**
 * GET /api/records
 * Filter by: type, category, date_from, date_to
 * Paginate with: page, limit
 * Roles: all authenticated users
 */
router.get('/', (req, res) => {
  const { type, category, date_from, date_to, page = 1, limit = 20 } = req.query;

  let query = 'SELECT * FROM records WHERE deleted = 0';
  const params = [];

  if (type) { query += ' AND type = ?'; params.push(type); }
  if (category) { query += ' AND category LIKE ?'; params.push(`%${category}%`); }
  if (date_from) { query += ' AND date >= ?'; params.push(date_from); }
  if (date_to) { query += ' AND date <= ?'; params.push(date_to); }

  query += ' ORDER BY date DESC, created_at DESC';

  // Count total for pagination
  const countQuery = query.replace('SELECT *', 'SELECT COUNT(*) as total');
  const { total } = db.prepare(countQuery).get(...params);

  // Apply pagination
  const pageNum = Math.max(1, parseInt(page));
  const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
  const offset = (pageNum - 1) * limitNum;
  query += ' LIMIT ? OFFSET ?';
  params.push(limitNum, offset);

  const records = db.prepare(query).all(...params);

  res.json({
    total,
    page: pageNum,
    limit: limitNum,
    pages: Math.ceil(total / limitNum),
    records
  });
});

/**
 * GET /api/records/:id
 */
router.get('/:id', (req, res) => {
  const record = db.prepare('SELECT * FROM records WHERE id = ? AND deleted = 0').get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Record not found' });
  res.json(record);
});

/**
 * POST /api/records
 * Roles: admin only
 */
router.post('/', requireRole('admin'), validate(validateRecord), (req, res) => {
  const { amount, type, category, date, notes } = req.body;
  const id = uuidv4();

  db.prepare(`
    INSERT INTO records (id, amount, type, category, date, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, parseFloat(amount), type, category.trim(), date, notes?.trim() || null, req.user.id);

  const record = db.prepare('SELECT * FROM records WHERE id = ?').get(id);
  res.status(201).json({ message: 'Record created', record });
});

/**
 * PATCH /api/records/:id
 * Roles: admin only
 */
router.patch('/:id', requireRole('admin'), validate(validateRecord, true), (req, res) => {
  const record = db.prepare('SELECT * FROM records WHERE id = ? AND deleted = 0').get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Record not found' });

  const { amount, type, category, date, notes } = req.body;
  const updates = {};

  if (amount !== undefined) updates.amount = parseFloat(amount);
  if (type !== undefined) updates.type = type;
  if (category !== undefined) updates.category = category.trim();
  if (date !== undefined) updates.date = date;
  if (notes !== undefined) updates.notes = notes?.trim() || null;

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update' });
  }

  updates.updated_at = new Date().toISOString();
  const fields = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  db.prepare(`UPDATE records SET ${fields} WHERE id = ?`).run(...Object.values(updates), req.params.id);

  const updated = db.prepare('SELECT * FROM records WHERE id = ?').get(req.params.id);
  res.json({ message: 'Record updated', record: updated });
});

/**
 * DELETE /api/records/:id
 * Soft delete — sets deleted = 1
 * Roles: admin only
 */
router.delete('/:id', requireRole('admin'), (req, res) => {
  const record = db.prepare('SELECT * FROM records WHERE id = ? AND deleted = 0').get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Record not found' });

  db.prepare('UPDATE records SET deleted = 1, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), req.params.id);

  res.json({ message: 'Record deleted (soft)' });
});

module.exports = router;

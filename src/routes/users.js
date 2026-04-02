const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { validateUser, validate } = require('../middleware/validate');

const router = express.Router();

// All user management requires admin
router.use(authenticate, requireRole('admin'));

const SAFE_FIELDS = 'id, name, email, role, status, created_at, updated_at';

/**
 * GET /api/users
 * List all users with optional role/status filter
 */
router.get('/', (req, res) => {
  const { role, status } = req.query;
  let query = `SELECT ${SAFE_FIELDS} FROM users WHERE 1=1`;
  const params = [];

  if (role) { query += ' AND role = ?'; params.push(role); }
  if (status) { query += ' AND status = ?'; params.push(status); }
  query += ' ORDER BY created_at DESC';

  const users = db.prepare(query).all(...params);
  res.json({ count: users.length, users });
});

/**
 * GET /api/users/:id
 */
router.get('/:id', (req, res) => {
  const user = db.prepare(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`).get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

/**
 * POST /api/users
 * Admin creates a new user
 */
router.post('/', validate(validateUser), async (req, res) => {
  const { name, email, password, role } = req.body;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const hashed = await bcrypt.hash(password, 10);
  const id = uuidv4();

  db.prepare(`
    INSERT INTO users (id, name, email, password, role)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, name.trim(), email.toLowerCase().trim(), hashed, role);

  const user = db.prepare(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`).get(id);
  res.status(201).json({ message: 'User created', user });
});

/**
 * PATCH /api/users/:id
 * Update role, status, name, or password
 */
router.patch('/:id', validate(validateUser, true), async (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  // Prevent admin from deactivating themselves
  if (req.params.id === req.user.id && req.body.status === 'inactive') {
    return res.status(400).json({ error: 'Cannot deactivate your own account' });
  }

  const { name, email, password, role, status } = req.body;
  const updates = {};

  if (name) updates.name = name.trim();
  if (email) {
    const conflict = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(email.toLowerCase().trim(), req.params.id);
    if (conflict) return res.status(409).json({ error: 'Email already in use' });
    updates.email = email.toLowerCase().trim();
  }
  if (password) updates.password = await bcrypt.hash(password, 10);
  if (role) updates.role = role;
  if (status) updates.status = status;

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update' });
  }

  updates.updated_at = new Date().toISOString();
  const fields = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  db.prepare(`UPDATE users SET ${fields} WHERE id = ?`).run(...Object.values(updates), req.params.id);

  const updated = db.prepare(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`).get(req.params.id);
  res.json({ message: 'User updated', user: updated });
});

/**
 * DELETE /api/users/:id
 * Hard delete (admin cannot delete self)
 */
router.delete('/:id', (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' });
  }
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ message: 'User deleted' });
});

module.exports = router;

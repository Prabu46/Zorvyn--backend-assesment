const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/db');
const { JWT_SECRET } = require('../middleware/auth');
const { validateUser, validate } = require('../middleware/validate');

const router = express.Router();

/**
 * POST /api/auth/register
 * Create a new user account (open — useful for setup/testing)
 * In production you'd restrict this to admin only
 */
router.post('/register', validate(validateUser), async (req, res) => {
  const { name, email, password, role } = req.body;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const hashed = await bcrypt.hash(password, 10);
  const id = uuidv4();

  db.prepare(`
    INSERT INTO users (id, name, email, password, role)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, name.trim(), email.toLowerCase().trim(), hashed, role);

  const user = db.prepare('SELECT id, name, email, role, status, created_at FROM users WHERE id = ?').get(id);
  res.status(201).json({ message: 'User created', user });
});

/**
 * POST /api/auth/login
 * Returns a JWT on success
 */
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  if (user.status === 'inactive') return res.status(403).json({ error: 'Account is inactive' });

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '24h' });

  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
});

module.exports = router;

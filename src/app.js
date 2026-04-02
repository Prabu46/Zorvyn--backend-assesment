const express = require('express');
const rateLimit = require('express-rate-limit');

const authRoutes      = require('./routes/auth');
const userRoutes      = require('./routes/users');
const recordRoutes    = require('./routes/records');
const dashboardRoutes = require('./routes/dashboard');

const app = express();

// --- Global middleware ---
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Rate limiting: 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
});
app.use('/api/', limiter);

// Stricter limit for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many auth attempts, please try again later.' }
});
app.use('/api/auth/', authLimiter);

// --- Routes ---
app.use('/api/auth',      authRoutes);
app.use('/api/users',     userRoutes);
app.use('/api/records',   recordRoutes);
app.use('/api/dashboard', dashboardRoutes);

// --- Health check ---
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Root info ---
app.get('/', (req, res) => {
  res.json({
    name: 'Finance Backend API',
    version: '1.0.0',
    endpoints: {
      auth:      '/api/auth/register  POST | /api/auth/login  POST',
      users:     '/api/users          GET | POST | PATCH /:id | DELETE /:id  (admin only)',
      records:   '/api/records        GET | POST | PATCH /:id | DELETE /:id',
      dashboard: '/api/dashboard/summary | /by-category | /monthly-trends | /weekly-trends | /recent'
    },
    docs: 'See README.md for full API documentation'
  });
});

// --- 404 handler ---
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

// --- Global error handler ---
app.use((err, req, res, next) => {
  console.error('[Error]', err.message);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
const db   = require('./models/db');

if (require.main === module) {
  db.ready.then(() => {
    app.listen(PORT, () => {
      console.log('\n Finance Backend running on http://localhost:' + PORT);
      console.log('   Health: http://localhost:' + PORT + '/health\n');
    });
  }).catch(err => {
    console.error('Failed to initialise database:', err);
    process.exit(1);
  });
}

module.exports = app;

const request = require('supertest');
const path = require('path');

// Use a test-specific DB so tests don't affect real data
process.env.DB_PATH = path.join(__dirname, '../data/test.db');

const app = require('../src/app');
const db  = require('../src/models/db');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

// Helpers
async function createUser(overrides = {}) {
  const id = uuidv4();
  const hashed = await bcrypt.hash('password123', 10);
  const user = {
    id,
    name:  'Test User',
    email: `test_${id.slice(0,8)}@test.com`,
    password: hashed,
    role: 'viewer',
    ...overrides
  };
  db.prepare('INSERT INTO users (id,name,email,password,role) VALUES (?,?,?,?,?)')
    .run(user.id, user.name, user.email, user.password, user.role);
  return user;
}

async function loginAs(email, password = 'password123') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.token;
}

// --- Setup ---
let adminUser, analystUser, viewerUser;
let adminToken, analystToken, viewerToken;

beforeAll(async () => {
  // Wait for DB to init
  await db.ready;
  // Clean slate
  db.exec('DELETE FROM records; DELETE FROM users;');

  adminUser   = await createUser({ role: 'admin',   email: 'admin@test.com'   });
  analystUser = await createUser({ role: 'analyst', email: 'analyst@test.com' });
  viewerUser  = await createUser({ role: 'viewer',  email: 'viewer@test.com'  });

  adminToken   = await loginAs('admin@test.com');
  analystToken = await loginAs('analyst@test.com');
  viewerToken  = await loginAs('viewer@test.com');
});

afterAll(() => {
  db.exec('DELETE FROM records; DELETE FROM users;');
});

// ==============================
// AUTH
// ==============================
describe('POST /api/auth/login', () => {
  it('returns token on valid credentials', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.role).toBe('admin');
  });

  it('rejects invalid password', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: 'admin@test.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('rejects unknown email', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: 'nobody@test.com', password: 'password123' });
    expect(res.status).toBe(401);
  });
});

// ==============================
// RECORDS — Access Control
// ==============================
describe('Records access control', () => {
  let recordId;

  it('admin can create a record', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 1500, type: 'income', category: 'Salary', date: '2024-03-01' });
    expect(res.status).toBe(201);
    recordId = res.body.record.id;
  });

  it('viewer cannot create a record', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ amount: 500, type: 'expense', category: 'Food', date: '2024-03-02' });
    expect(res.status).toBe(403);
  });

  it('analyst cannot create a record', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ amount: 500, type: 'expense', category: 'Food', date: '2024-03-02' });
    expect(res.status).toBe(403);
  });

  it('viewer can read records', async () => {
    const res = await request(app)
      .get('/api/records')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.records)).toBe(true);
  });

  it('viewer cannot delete a record', async () => {
    const res = await request(app)
      .delete(`/api/records/${recordId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(403);
  });

  it('admin can soft-delete a record', async () => {
    const res = await request(app)
      .delete(`/api/records/${recordId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('deleted record is not returned in list', async () => {
    const res = await request(app)
      .get('/api/records')
      .set('Authorization', `Bearer ${viewerToken}`);
    const ids = res.body.records.map(r => r.id);
    expect(ids).not.toContain(recordId);
  });
});

// ==============================
// VALIDATION
// ==============================
describe('Record validation', () => {
  it('rejects negative amount', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: -100, type: 'income', category: 'Test', date: '2024-03-01' });
    expect(res.status).toBe(400);
  });

  it('rejects invalid type', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 100, type: 'donation', category: 'Test', date: '2024-03-01' });
    expect(res.status).toBe(400);
  });

  it('rejects missing required fields', async () => {
    const res = await request(app)
      .post('/api/records')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 100 }); // missing type, category, date
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(0);
  });
});

// ==============================
// DASHBOARD — Role enforcement
// ==============================
describe('Dashboard access', () => {
  it('analyst can access summary', async () => {
    const res = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(res.status).toBe(200);
    expect(res.body.net_balance).toBeDefined();
  });

  it('viewer cannot access dashboard', async () => {
    const res = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(403);
  });

  it('unauthenticated request is rejected', async () => {
    const res = await request(app).get('/api/dashboard/summary');
    expect(res.status).toBe(401);
  });
});

// ==============================
// USERS — Admin only
// ==============================
describe('User management', () => {
  it('analyst cannot list users', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(res.status).toBe(403);
  });

  it('admin can list users', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.users.length).toBeGreaterThan(0);
  });
});

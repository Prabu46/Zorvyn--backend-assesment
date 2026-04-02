/**
 * Seed script — creates default users and sample financial records.
 * Run: node src/utils/seed.js
 * Safe to re-run (skips existing emails).
 */

const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/db');

async function seed() {
  console.log('🌱 Seeding database...');

  // --- Users ---
  const users = [
    { name: 'Alice Admin',    email: 'admin@demo.com',    password: 'admin123',   role: 'admin'   },
    { name: 'Anna Analyst',   email: 'analyst@demo.com',  password: 'analyst123', role: 'analyst' },
    { name: 'Victor Viewer',  email: 'viewer@demo.com',   password: 'viewer123',  role: 'viewer'  },
  ];

  const userIds = {};
  for (const u of users) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(u.email);
    if (existing) {
      console.log(`  ⏭  User ${u.email} already exists`);
      userIds[u.role] = existing.id;
      continue;
    }
    const id = uuidv4();
    const hashed = await bcrypt.hash(u.password, 10);
    db.prepare('INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)')
      .run(id, u.name, u.email, hashed, u.role);
    userIds[u.role] = id;
    console.log(`  ✅ Created user: ${u.email} (${u.role})`);
  }

  const adminId = userIds['admin'];

  // --- Records ---
  const categories = ['Salary', 'Freelance', 'Rent', 'Utilities', 'Food', 'Travel', 'Marketing', 'Equipment'];

  const existing = db.prepare('SELECT COUNT(*) as c FROM records').get();
  if (existing.c > 0) {
    console.log(`  ⏭  Records already seeded (${existing.c} found)`);
  } else {
    const records = [];
    const now = new Date();

    for (let i = 0; i < 60; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - Math.floor(Math.random() * 180));
      const type = Math.random() > 0.45 ? 'expense' : 'income';
      const category = categories[Math.floor(Math.random() * categories.length)];
      const amount = parseFloat((Math.random() * 4900 + 100).toFixed(2));
      records.push({
        id: uuidv4(),
        amount,
        type,
        category,
        date: d.toISOString().slice(0, 10),
        notes: `Sample ${type} — ${category}`,
        created_by: adminId
      });
    }

    const insert = db.prepare(`
      INSERT INTO records (id, amount, type, category, date, notes, created_by)
      VALUES (@id, @amount, @type, @category, @date, @notes, @created_by)
    `);
    const insertMany = db.transaction(rows => rows.forEach(r => insert.run(r)));
    insertMany(records);
    console.log(`  ✅ Created ${records.length} sample records`);
  }

  console.log('\n✅ Seed complete!\n');
  console.log('Default credentials:');
  console.log('  Admin   → admin@demo.com    / admin123');
  console.log('  Analyst → analyst@demo.com  / analyst123');
  console.log('  Viewer  → viewer@demo.com   / viewer123\n');
  process.exit(0);
}

db.ready.then(() => seed()).catch(err => { console.error(err); process.exit(1); });

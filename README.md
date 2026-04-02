# Finance Data Processing & Access Control Backend

A clean, well-structured REST API backend for a finance dashboard system.  
Built with **Node.js**, **Express**, **SQLite (better-sqlite3)**, and **JWT authentication**.

---

## Tech Stack

| Layer        | Choice                          | Reason                                          |
|------------- |-------------------------------- |------------------------------------------------ |
| Runtime      | Node.js 18+                     | Wide adoption, async-friendly                   |
| Framework    | Express 4                       | Minimal, flexible, well-documented              |
| Database     | SQLite via better-sqlite3       | Zero setup, file-based, ACID compliant          |
| Auth         | JWT (jsonwebtoken)              | Stateless, standard                             |
| Passwords    | bcryptjs                        | Industry-standard hashing                       |
| Rate Limit   | express-rate-limit              | Basic DDoS protection                           |
| Testing      | Jest + Supertest                | Reliable HTTP integration tests                 |

---

## Project Structure

```
finance-backend/
├── src/
│   ├── app.js                  # Express app entry point
│   ├── models/
│   │   └── db.js               # SQLite setup & schema
│   ├── middleware/
│   │   ├── auth.js             # JWT verification, role guards
│   │   └── validate.js         # Input validation helpers
│   ├── routes/
│   │   ├── auth.js             # POST /api/auth/register|login
│   │   ├── users.js            # CRUD /api/users (admin only)
│   │   ├── records.js          # CRUD /api/records
│   │   └── dashboard.js        # GET /api/dashboard/* (analyst+)
│   └── utils/
│       └── seed.js             # Seed default users & sample data
├── tests/
│   └── app.test.js             # Integration tests
├── data/                       # SQLite DB files (auto-created)
├── package.json
├── jest.config.json
└── README.md
```

---

## Quick Start

### Prerequisites
- Node.js **18+**
- npm

### 1. Install dependencies
```bash
npm install
```

### 2. Seed the database (creates users + sample records)
```bash
npm run seed
```

### 3. Start the server
```bash
npm start          # production
npm run dev        # development (auto-reload with nodemon)
```

The API runs at **http://localhost:3000**

---

## Default Users (after seeding)

| Role     | Email                 | Password     | Access                          |
|--------- |---------------------- |------------- |-------------------------------- |
| Admin    | admin@demo.com        | admin123     | Full access                     |
| Analyst  | analyst@demo.com      | analyst123   | Read records + dashboard        |
| Viewer   | viewer@demo.com       | viewer123    | Read records only               |

---

## Running Tests

```bash
npm test
```

Tests run against a separate `data/test.db` and cover:
- Authentication (login, invalid credentials)
- Access control per role (403 checks)
- Input validation (bad data rejection)
- Dashboard role enforcement
- Soft delete behavior

---

## Environment Variables

| Variable     | Default                        | Description                |
|------------- |------------------------------- |--------------------------- |
| `PORT`       | `3000`                         | HTTP port                  |
| `JWT_SECRET` | `finance_dev_secret_...`       | Change this in production! |
| `DB_PATH`    | `./data/finance.db`            | SQLite database path       |

Create a `.env` file and use `dotenv` if desired (not included to keep deps minimal).

---

## API Reference

### Authentication

#### `POST /api/auth/register`
Create a new user (open registration for dev/testing).

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "secret123",
  "role": "analyst"
}
```

#### `POST /api/auth/login`
Returns a JWT token valid for 24 hours.

```json
{ "email": "admin@demo.com", "password": "admin123" }
```

**Response:**
```json
{
  "token": "eyJ...",
  "user": { "id": "...", "name": "Alice Admin", "role": "admin" }
}
```

> All subsequent requests require the header:  
> `Authorization: Bearer <token>`

---

### Users — `/api/users` (Admin only)

| Method   | Path          | Description                  |
|--------- |-------------- |----------------------------- |
| GET      | `/api/users`  | List all users                |
| GET      | `/api/users/:id` | Get single user           |
| POST     | `/api/users`  | Create user                   |
| PATCH    | `/api/users/:id` | Update role/status/name   |
| DELETE   | `/api/users/:id` | Hard delete user          |

**Query filters (GET /api/users):**
- `?role=viewer|analyst|admin`
- `?status=active|inactive`

---

### Financial Records — `/api/records`

| Method   | Path              | Roles           | Description          |
|--------- |------------------ |---------------- |--------------------- |
| GET      | `/api/records`    | All             | List with filters    |
| GET      | `/api/records/:id`| All             | Get single record    |
| POST     | `/api/records`    | Admin only      | Create record        |
| PATCH    | `/api/records/:id`| Admin only      | Update record        |
| DELETE   | `/api/records/:id`| Admin only      | Soft delete          |

**Query filters (GET /api/records):**
- `?type=income|expense`
- `?category=Rent` (partial match)
- `?date_from=2024-01-01&date_to=2024-12-31`
- `?page=1&limit=20`

**Record fields:**
```json
{
  "amount": 1500.00,
  "type": "income",
  "category": "Salary",
  "date": "2024-06-15",
  "notes": "June paycheck"
}
```

---

### Dashboard — `/api/dashboard` (Analyst + Admin)

| Endpoint                         | Description                            |
|--------------------------------- |--------------------------------------- |
| `GET /api/dashboard/summary`     | Total income, expenses, net balance    |
| `GET /api/dashboard/by-category` | Breakdown by category                  |
| `GET /api/dashboard/monthly-trends` | Monthly income/expense trends       |
| `GET /api/dashboard/weekly-trends`  | Weekly income/expense trends        |
| `GET /api/dashboard/recent`      | Most recent N records                  |

**Optional query params:**
- `/summary?date_from=2024-01-01&date_to=2024-06-30`
- `/monthly-trends?months=6`
- `/weekly-trends?weeks=4`
- `/recent?limit=5`

**Example summary response:**
```json
{
  "income":      { "count": 25, "total": 42500.00 },
  "expenses":    { "count": 30, "total": 18200.00 },
  "net_balance": 24300.00,
  "total_records": 55
}
```

---

## Access Control Summary

| Action                    | Viewer | Analyst | Admin |
|-------------------------- |------- |-------- |------ |
| Login                     | ✅     | ✅      | ✅    |
| View records              | ✅     | ✅      | ✅    |
| Create/update/delete records | ❌  | ❌      | ✅    |
| Access dashboard          | ❌     | ✅      | ✅    |
| Manage users              | ❌     | ❌      | ✅    |

---

## Assumptions & Decisions

1. **SQLite** was chosen for simplicity — zero infrastructure setup. Swap `db.js` for Postgres/MySQL easily if needed.
2. **Soft delete** on records (`deleted = 1`) preserves audit history while hiding from normal queries.
3. **Registration is open** in this implementation for ease of testing. In production, restrict `POST /api/auth/register` to admins or remove it entirely.
4. **JWT is stateless** — logout is handled client-side by discarding the token. A token blacklist would be needed for immediate revocation.
5. **Viewer role** cannot access the dashboard (analysts and above only). This is a deliberate design choice — the dashboard is considered an analytical tool.
6. **Passwords** are never returned in any response (SELECT queries use explicit safe fields).

---

## Error Response Format

All errors follow a consistent shape:
```json
{
  "error": "Human readable message",
  "details": ["specific issue 1", "specific issue 2"]
}
```

HTTP status codes used:
- `200` OK, `201` Created
- `400` Bad Request (validation)
- `401` Unauthorized (missing/invalid token)
- `403` Forbidden (insufficient role)
- `404` Not Found
- `409` Conflict (duplicate email)
- `500` Internal Server Error

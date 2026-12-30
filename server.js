'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const JWT_SECRET = process.env.JWT_SECRET || '';

if (JWT_SECRET.length < 32) {
  console.error('يجب ضبط JWT_SECRET بطول 32 حرفاً على الأقل.');
  process.exit(1);
}

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'al-batma.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN ('designer','principal','teacher','parent','friend')
  ),
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_id) REFERENCES schools(id)
);
`);

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : '';

  if (!token) {
    return res.status(401).json({ error: 'يلزم تسجيل الدخول.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      issuer: 'al-batma-schools'
    });

    const user = db.prepare(`
      SELECT id, school_id, username, full_name, role, is_active
      FROM users WHERE id = ?
    `).get(Number(payload.sub));

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'الحساب غير متاح.' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({
      error: 'جلسة الدخول غير صالحة أو انتهت.'
    });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'ليست لديك صلاحية.'
      });
    }
    next();
  };
}

function bootstrapDesigner() {
  if (process.env.BOOTSTRAP_ADMIN !== 'true') return;

  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_NAME || 'مدير النظام').trim();

  if (!username || password.length < 12) {
    console.error('تحقق من إعدادات حساب المصمم.');
    return;
  }

  const existing = db.prepare(
    'SELECT id FROM users WHERE username = ?'
  ).get(username);

  if (existing) return;

  const passwordHash = bcrypt.hashSync(password, 12);

  db.prepare(`
    INSERT INTO users
    (school_id, username, password_hash, full_name, role)
    VALUES (NULL, ?, ?, ?, 'designer')
  `).run(username, passwordHash, fullName);
}

bootstrapDesigner();

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Al-Batma-Schools'
  });
});

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const username = typeof req.body.username === 'string'
    ? req.body.username.trim()
    : '';

  const password = typeof req.body.password === 'string'
    ? req.body.password
    : '';

  if (!username || !password) {
    return res.status(400).json({
      error: 'أدخل اسم المستخدم وكلمة المرور.'
    });
  }

  const user = db.prepare(`
    SELECT id, school_id, username, password_hash,
           full_name, role, is_active
    FROM users WHERE username = ?
  `).get(username);

  if (
    !user ||
    !user.is_active ||
    !bcrypt.compareSync(password, user.password_hash)
  ) {
    return res.status(401).json({
      error: 'بيانات تسجيل الدخول غير صحيحة.'
    });
  }

  const token = jwt.sign({
    sub: String(user.id),
    role: user.role,
    schoolId: user.school_id
  }, JWT_SECRET, {
    expiresIn: '8h',
    issuer: 'al-batma-schools'
  });

  res.json({
    token,
    user: {
      id: user.id,
      schoolId: user.school_id,
      username: user.username,
      fullName: user.full_name,
      role: user.role
    }
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      schoolId: req.user.school_id,
      username: req.user.username,
      fullName: req.user.full_name,
      role: req.user.role
    }
  });
});

app.get(
  '/api/schools',
  requireAuth,
  requireRole('designer'),
  (req, res) => {
    const schools = db.prepare(`
      SELECT id, name, created_at AS createdAt
      FROM schools ORDER BY id DESC
    `).all();

    res.json({ schools });
  }
);

app.post(
  '/api/schools',
  requireAuth,
  requireRole('designer'),
  (req, res) => {
    const name = typeof req.body.name === 'string'
      ? req.body.name.trim()
      : '';

    if (!name || name.length > 120) {
      return res.status(400).json({
        error: 'أدخل اسم مدرسة صحيحاً.'
      });
    }

    const result = db.prepare(
      'INSERT INTO schools (name) VALUES (?)'
    ).run(name);

    res.status(201).json({
      school: {
        id: Number(result.lastInsertRowid),
        name
      }
    });
  }
);

const publicDir = path.join(__dirname, 'public');

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'مسار API غير موجود.'
  });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err.message);
  res.status(500).json({
    error: 'حدث خطأ داخلي في الخادم.'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Al-Batma-Schools يعمل على المنفذ ${PORT}`);
});

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;

if (isProduction && !sessionSecret) {
  throw new Error("Defina SESSION_SECRET antes de iniciar em produção.");
}

if (isProduction) app.set("trust proxy", 1);

const databasePath = path.resolve(process.env.DB_PATH || path.join(__dirname, "truckzone.db"));
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions (expires_at);
`);

class SQLiteSessionStore extends session.Store {
  constructor(database) {
    super();
    this.database = database;
    this.getStatement = database.prepare("SELECT data, expires_at FROM sessions WHERE sid = ?");
    this.setStatement = database.prepare(`
      INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at
    `);
    this.touchStatement = database.prepare("UPDATE sessions SET expires_at = ? WHERE sid = ?");
    this.destroyStatement = database.prepare("DELETE FROM sessions WHERE sid = ?");
    this.cleanupStatement = database.prepare("DELETE FROM sessions WHERE expires_at <= ?");
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row) return callback(null, null);
      if (row.expires_at <= Date.now()) {
        this.destroyStatement.run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(row.data));
    } catch (error) {
      return callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      const expiry = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + 86400000;
      this.setStatement.run(sid, JSON.stringify(value), expiry);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, value, callback = () => {}) {
    try {
      const expiry = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + 86400000;
      this.touchStatement.run(expiry, sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.destroyStatement.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
const sessionCleanup = setInterval(() => {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}, 60 * 60 * 1000);
sessionCleanup.unref();

app.use(express.json({ limit: "10kb" }));
app.use(session({
  name: "truckzone.sid",
  secret: sessionSecret || crypto.randomBytes(32).toString("hex"),
  store: new SQLiteSessionStore(db),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

const findUserByEmail = db.prepare("SELECT id, name, email, password_hash FROM users WHERE email = ?");
const insertUser = db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)");

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function saveUserSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.user = user;
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/register", async (req, res, next) => {
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name || name.length > 100 || !validEmail(email) || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({ error: "Informe um nome, e-mail válido e senha de 8 a 72 bytes." });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const result = insertUser.run(name, email, passwordHash);
    const user = { id: Number(result.lastInsertRowid), name, email };
    await saveUserSession(req, user);
    return res.status(201).json({ user });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "Este e-mail já está cadastrado." });
    }
    return next(error);
  }
});

app.post("/api/login", async (req, res, next) => {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!validEmail(email) || !password || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(401).json({ error: "E-mail ou senha incorretos." });
  }

  try {
    const user = findUserByEmail.get(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: "E-mail ou senha incorretos." });
    }
    const sessionUser = { id: user.id, name: user.name, email: user.email };
    await saveUserSession(req, sessionUser);
    return res.json({ user: sessionUser });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/me", (req, res) => res.json({ user: req.session.user || null }));

app.post("/api/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("truckzone.sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction
    });
    return res.json({ ok: true });
  });
});

app.use("/assets", express.static(path.join(__dirname, "assets"), {
  maxAge: isProduction ? "1d" : 0
}));
app.use(express.static(path.join(__dirname, "public"), {
  maxAge: isProduction ? "1h" : 0
}));

app.use((error, _req, res, _next) => {
  console.error("Erro na requisição:", error);
  if (res.headersSent) return;
  return res.status(500).json({ error: "Não foi possível concluir a solicitação. Tente novamente." });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  console.log(`TruckZone rodando na porta ${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

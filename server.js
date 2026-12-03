require("dotenv").config();

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

if (!process.env.SESSION_SECRET) {
  console.error("Missing SESSION_SECRET. Copy .env.example to .env and configure it.");
  process.exit(1);
}

const db = new Database(path.join(dataDir, "donors.db"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS donors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    blood_group TEXT NOT NULL,
    city TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

app.use(helmet());
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(express.json({ limit: "20kb" }));
app.use(session({
  name: "bloodportal.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 2 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

const registrationLimiter = rateLimit({
  windowMs: 15 *  60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many submissions. Please try again later." }
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const clean = (v) => String(v || "").trim();
const validPhone = (v) => /^[0-9+() -]{7,20}$/.test(v);

function requireAdmin(req, res, next) {
  if (!req.session || req.session.isAdmin !== true) {
    return res.status(401).json({ error: "Please log in as admin." });
  }
  next();
}

app.post("/api/donors", registrationLimiter, (req, res) => {
  const name = clean(req.body.name);
  const bloodGroup = clean(req.body.blood_group);
  const city = clean(req.body.city);
  const address = clean(req.body.address);
  const phone = clean(req.body.phone);
  const consent = req.body.consent === true || req.body.consent === "on";

  if (!name || name.length > 100 ||
      !bloodGroups.includes(bloodGroup) ||
      !city || city.length > 100 ||
      !address || address.length > 300 ||
      !validPhone(phone) || !consent) {
    return res.status(400).json({ error: "Please provide valid details and confirm your consent." });
  }

  const result = db.prepare(`
    INSERT INTO donors (name, blood_group, city, address, phone)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, bloodGroup, city, address, phone);

  res.status(201).json({ message: "Thank you! Your willingness to donate has been registered.", id: result.lastInsertRowid });
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const username = clean(req.body.username);
  const password = String(req.body.password || "");
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const expectedPassword = process.env.ADMIN_PASSWORD || "";

  if (!expectedPassword || username !== expectedUser || !(await bcrypt.compare(password, await bcrypt.hash(expectedPassword, 10)))) {
    return res.status(401).json({ error: "Invalid username or password." });
  }

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Could not create session." });
    req.session.isAdmin = true;
    res.json({ message: "Logged in." });
  });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ message: "Logged out." }));
});

app.get("/api/admin/summary", requireAdmin, (req, res) => {
  const total = db.prepare("SELECT COUNT(*) AS count FROM donors").get().count;
  const byBloodGroup = db.prepare(`
    SELECT blood_group AS label, COUNT(*) AS count
    FROM donors GROUP BY blood_group ORDER BY blood_group
  `).all();
  const byCity = db.prepare(`
    SELECT city AS label, COUNT(*) AS count
    FROM donors GROUP BY city COLLATE NOCASE ORDER BY city COLLATE NOCASE
  `).all();
  res.json({ total, byBloodGroup, byCity });
});

app.get("/api/admin/donors", requireAdmin, (req, res) => {
  const city = clean(req.query.city);
  const bloodGroup = clean(req.query.blood_group);
  let sql = "SELECT id, name, blood_group, city, address, phone, created_at FROM donors WHERE 1=1";
  const params = [];
  if (city) { sql += " AND city = ? COLLATE NOCASE"; params.push(city); }
  if (bloodGroup && bloodGroups.includes(bloodGroup)) { sql += " AND blood_group = ?"; params.push(bloodGroup); }
  sql += " ORDER BY created_at DESC, id DESC";
  res.json(db.prepare(sql).all(...params));
});

app.delete("/api/admin/donors/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid donor ID." });
  const result = db.prepare("DELETE FROM donors WHERE id = ?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Donor not found." });
  res.json({ message: "Donor record deleted." });
});

app.get("/api/admin/export.csv", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT name, blood_group, city, address, phone, created_at FROM donors ORDER BY created_at DESC").all();
  const quote = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const csv = [
    ["Name", "Blood group", "City", "Address", "Phone", "Registered at"].map(quote).join(","),
    ...rows.map(r => [r.name, r.blood_group, r.city, r.address, r.phone, r.created_at].map(quote).join(","))
  ].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="blood-donors.csv"');
  res.send("\uFEFF" + csv);
});

app.listen(PORT, () => console.log(`Blood Donor Portal running at http://localhost:${PORT}`));

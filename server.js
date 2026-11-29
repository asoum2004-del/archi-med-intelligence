const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const Database = require("better-sqlite3");
const archiver = require("archiver");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// Tiny .env loader (no extra dependency required).
(function loadEnvFile(){
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx < 1) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
})();


const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.disable("x-powered-by");
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false, limit: "2mb" }));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 180, standardHeaders: true, legacyHeaders: false });
app.use("/api", limiter);

const db = new Database(path.join(DATA_DIR, "workspace.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS app_data (
  data_key TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS access_tokens (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('owner','supervisor')),
  label TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  session_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stored_files (
  id TEXT PRIMARY KEY,
  original_name TEXT NOT NULL,
  disk_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes INTEGER NOT NULL,
  category TEXT,
  description TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  uploaded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS supervisor_comments (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

const now = () => new Date().toISOString();
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const safeName = (name) => path.basename(String(name || "file")).replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 160) || "file";
const sessions = new Map();

function createOwnerAccess() {
  const existing = db.prepare("SELECT token_hash FROM access_tokens WHERE role='owner' LIMIT 1").get();
  if (existing) return;
  const token = randomToken();
  db.prepare("INSERT INTO access_tokens(token_hash, role, label, created_at) VALUES(?,?,?,?)")
    .run(hash(token), "owner", "Primary owner link", now());
  fs.writeFileSync(path.join(ROOT, ".owner-access.txt"),
    `ARCHI-MED INTELLIGENCE — OWNER ACCESS LINK\n\n${(process.env.BASE_URL || `http://localhost:${PORT}`)}/?access=${token}\n\nAnyone who obtains this link can access the owner workspace. Keep it private. Do not send it to the supervisor.\n`);
  console.log("\n==============================================================");
  console.log("OWNER ACCESS LINK (copy it and keep it private):");
  console.log(`${(process.env.BASE_URL || `http://localhost:${PORT}`)}/?access=${token}`);
  console.log("A copy is saved in .owner-access.txt. Do not share this link.");
  console.log("==============================================================\n");
}
createOwnerAccess();

function requireSession(req, res, next) {
  const raw = req.headers.cookie || "";
  const match = raw.match(/(?:^|; )ami_session=([^;]+)/);
  const sessionId = match ? decodeURIComponent(match[1]) : "";
  const session = sessionId ? sessions.get(hash(sessionId)) : null;
  if (!session || Date.parse(session.expiresAt) < Date.now()) {
    if (sessionId) sessions.delete(hash(sessionId));
    return res.status(401).json({ error: "Session expirée. Ouvrez votre lien d'accès privé." });
  }
  req.role = session.role;
  req.sessionId = sessionId;
  next();
}
const ownerOnly = (req, res, next) => req.role === "owner" ? next() : res.status(403).json({ error: "Action réservée à la propriétaire de l'espace." });

app.post("/api/login", (req, res) => {
  const token = String(req.body.token || "").trim();
  if (!token || token.length < 30) return res.status(401).json({ error: "Lien d'accès invalide." });
  const record = db.prepare("SELECT role, expires_at FROM access_tokens WHERE token_hash=?").get(hash(token));
  if (!record || (record.expires_at && Date.parse(record.expires_at) < Date.now())) {
    return res.status(401).json({ error: "Lien d'accès invalide ou expiré." });
  }
  if (record.role === "supervisor") {
    db.prepare("DELETE FROM access_tokens WHERE token_hash=?").run(hash(token));
  }
  const sessionId = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  sessions.set(hash(sessionId), { role: record.role, expiresAt });
  res.setHeader("Set-Cookie", `ami_session=${encodeURIComponent(sessionId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7*24*60*60}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  res.json({ ok: true, role: record.role });
});
app.post("/api/logout", requireSession, (req, res) => {
  sessions.delete(hash(req.sessionId));
  res.setHeader("Set-Cookie", "ami_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/me", requireSession, (req, res) => res.json({ role: req.role, app: "ARCHI-MED INTELLIGENCE" }));

const DEFAULTS = {
  profile: {
    student: "Asma Abdessamia",
    level: "Master 2 — Architecture",
    specialization: "Architecture, Technologie et Environnement",
    supervisor: "Yacine Rahman",
    academicYear: "2026–2027",
    country: "Algérie",
    projectTitle: "",
    topicStatus: "À explorer"
  },
  topics: [],
  phases: [
    { id:"p1", title:"Cadrage et définition du sujet", tasks:["Explorer les domaines et problématiques possibles","Délimiter le sujet et son contexte","Formuler la justification et l'intérêt du sujet","Définir la problématique, les objectifs et les hypothèses"] },
    { id:"p2", title:"Recherche documentaire et état de l’art", tasks:["Construire une stratégie de recherche bibliographique","Étudier les concepts théoriques et scientifiques utiles","Identifier les approches technologiques et environnementales pertinentes","Rédiger une synthèse critique de l’état de l’art"] },
    { id:"p3", title:"Étude analytique et comparative", tasks:["Sélectionner des études de cas pertinentes","Analyser les références nationales et internationales","Construire une grille d’analyse comparative"] },
    { id:"p4", title:"Étude du site et programmation architecturale", tasks:["Choisir et analyser le site","Établir le programme fonctionnel et surfacique","Étudier les flux, relations fonctionnelles et normes applicables"] },
    { id:"p5", title:"Développement de l’innovation / recherche appliquée", tasks:["Définir le principe de l’innovation à partir du sujet choisi","Décrire le protocole de recherche ou d’expérimentation","Construire un prototype ou une méthode de simulation si pertinent","Définir des indicateurs et comparer les résultats"] },
    { id:"p6", title:"Conception architecturale et développement", tasks:["Développer le concept architectural","Établir implantation, zoning et organisation spatiale","Développer plans, coupes, façades et détails","Évaluer confort, performances et cohérence du projet"] },
    { id:"p7", title:"Évaluation et finalisation", tasks:["Évaluer les résultats et les limites","Finaliser la rédaction et les illustrations","Vérifier les citations, références et annexes","Préparer la présentation et la soutenance"] }
  ],
  tasks: [],
  sections: [
    { id:"intro", title:"Introduction générale", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter1", title:"Chapitre 1 — Cadre théorique", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter2", title:"Chapitre 2 — État de l’art", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter3", title:"Chapitre 3 — Études analytiques", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter4", title:"Chapitre 4 — Analyse du site et programmation", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter5", title:"Chapitre 5 — Recherche appliquée et innovation", content:"", notes:"", shared:false, updatedAt:null },
    { id:"chapter6", title:"Chapitre 6 — Conception architecturale", content:"", notes:"", shared:false, updatedAt:null },
    { id:"conclusion", title:"Conclusion générale", content:"", notes:"", shared:false, updatedAt:null }
  ],
  references: [],
  researchNotes: [],
  siteAnalysis: { site:"", context:"", access:"", climate:"", topography:"", constraints:"", opportunities:"" },
  innovation: { problem:"", solution:"", prototype:"", tests:"", feasibility:"", startup:"" },
  settings: { language:"fr", citationStyle:"APA 7" }
};

function getData(key) {
  const row = db.prepare("SELECT data_json FROM app_data WHERE data_key=?").get(key);
  if (!row) return DEFAULTS[key] ?? null;
  try { return JSON.parse(row.data_json); } catch { return DEFAULTS[key] ?? null; }
}
function putData(key, value) {
  db.prepare(`INSERT INTO app_data(data_key,data_json,updated_at) VALUES(?,?,?)
    ON CONFLICT(data_key) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at`)
    .run(key, JSON.stringify(value), now());
}

app.get("/api/data/:key", requireSession, (req, res) => {
  const allowed = Object.keys(DEFAULTS);
  if (!allowed.includes(req.params.key)) return res.status(404).json({ error:"Donnée inconnue." });
  let value = getData(req.params.key);
  if (req.role === "supervisor") {
    if (req.params.key === "sections") value = (value || []).filter(x => x.shared);
    else if (req.params.key === "references") value = (value || []).filter(x => x.shared);
    else if (req.params.key === "topics") value = (value || []).filter(x => x.shared);
    else if (req.params.key === "tasks") value = (value || []).filter(x => x.shared);
    else if (req.params.key === "profile") value = { student:value.student, level:value.level, specialization:value.specialization, supervisor:value.supervisor, academicYear:value.academicYear, projectTitle:value.projectTitle };
    else return res.json([]);
  }
  res.json(value);
});
app.put("/api/data/:key", requireSession, ownerOnly, (req, res) => {
  const allowed = Object.keys(DEFAULTS);
  if (!allowed.includes(req.params.key)) return res.status(404).json({ error:"Donnée inconnue." });
  const body = req.body?.value;
  if (body === undefined) return res.status(400).json({ error:"Champ value obligatoire." });
  const size = Buffer.byteLength(JSON.stringify(body));
  if (size > 2_000_000) return res.status(413).json({ error:"Donnée trop volumineuse." });
  putData(req.params.key, body);
  res.json({ ok:true, updatedAt:now() });
});

app.post("/api/supervisor/invite", requireSession, ownerOnly, (req, res) => {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO access_tokens(token_hash,role,label,created_at,expires_at) VALUES(?,?,?,?,?)")
    .run(hash(token), "supervisor", String(req.body.label || "Encadrant").slice(0,100), now(), expiresAt);
  const base = process.env.BASE_URL || `${req.protocol}://${req.get("host")}`;
  res.json({ url:`${base}/?access=${token}`, expiresAt });
});

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: Math.max(1, Number(process.env.MAX_UPLOAD_MB || 100)) * 1024 * 1024, files: 20 }
});
app.get("/api/files", requireSession, (req, res) => {
  const rows = req.role === "owner"
    ? db.prepare("SELECT id,original_name,mime_type,size_bytes,category,description,shared,uploaded_at FROM stored_files ORDER BY uploaded_at DESC").all()
    : db.prepare("SELECT id,original_name,mime_type,size_bytes,category,description,shared,uploaded_at FROM stored_files WHERE shared=1 ORDER BY uploaded_at DESC").all();
  res.json(rows);
});
app.post("/api/files", requireSession, ownerOnly, upload.array("files", 20), (req, res) => {
  const category = String(req.body.category || "Autres").slice(0,80);
  const description = String(req.body.description || "").slice(0,500);
  const shared = req.body.shared === "true" ? 1 : 0;
  const insert = db.prepare(`INSERT INTO stored_files(id,original_name,disk_name,mime_type,size_bytes,category,description,shared,uploaded_at)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  const records = [];
  for (const f of (req.files || [])) {
    const id = crypto.randomUUID();
    insert.run(id, safeName(f.originalname), path.basename(f.filename), f.mimetype, f.size, category, description, shared, now());
    records.push({ id, name:safeName(f.originalname), size:f.size });
  }
  res.json({ ok:true, files:records });
});
app.get("/api/files/:id/download", requireSession, (req, res) => {
  const f = db.prepare("SELECT * FROM stored_files WHERE id=?").get(req.params.id);
  if (!f || (req.role === "supervisor" && !f.shared)) return res.status(404).json({ error:"Fichier introuvable." });
  const diskPath = path.join(UPLOAD_DIR, path.basename(f.disk_name));
  if (!fs.existsSync(diskPath)) return res.status(404).json({ error:"Fichier absent du stockage." });
  res.download(diskPath, f.original_name);
});
app.delete("/api/files/:id", requireSession, ownerOnly, (req, res) => {
  const f = db.prepare("SELECT * FROM stored_files WHERE id=?").get(req.params.id);
  if (!f) return res.status(404).json({ error:"Fichier introuvable." });
  const diskPath = path.join(UPLOAD_DIR, path.basename(f.disk_name));
  if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
  db.prepare("DELETE FROM stored_files WHERE id=?").run(req.params.id);
  res.json({ ok:true });
});

app.get("/api/comments", requireSession, (req,res) => {
  const rows = db.prepare("SELECT id,target_type,target_id,body,created_at FROM supervisor_comments ORDER BY created_at DESC").all();
  res.json(rows);
});
app.post("/api/comments", requireSession, (req,res) => {
  const { targetType, targetId, body } = req.body || {};
  if (!["section","topic","file","general"].includes(targetType) || !String(body||"").trim()) return res.status(400).json({error:"Commentaire invalide."});
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO supervisor_comments(id,target_type,target_id,body,created_at) VALUES(?,?,?,?,?)")
    .run(id,targetType,String(targetId||"").slice(0,100),String(body).slice(0,5000),now());
  res.json({ok:true,id});
});

app.get("/api/search/academic", requireSession, async (req,res) => {
  const q = String(req.query.q || "").trim().slice(0,300);
  if (q.length < 3) return res.status(400).json({error:"Saisissez au moins 3 caractères."});
  try {
    const url = new URL("https://api.crossref.org/works");
    url.searchParams.set("query",q);
    url.searchParams.set("rows","12");
    url.searchParams.set("select","DOI,title,author,published,container-title,publisher,type,URL,is-referenced-by-count");
    const response = await fetch(url, { headers: { "User-Agent":"ArchiMedIntelligence/1.0 (academic research workspace)" } });
    if (!response.ok) throw new Error("Crossref indisponible");
    const json = await response.json();
    const items = (json.message?.items || []).map(x => ({
      title:(x.title || ["Titre indisponible"])[0],
      authors:(x.author || []).map(a => [a.family,a.given].filter(Boolean).join(", ")).join("; "),
      year:x.published?.["date-parts"]?.[0]?.[0] || "",
      journal:(x["container-title"] || [])[0] || x.publisher || "",
      doi:x.DOI || "",
      url:x.DOI ? `https://doi.org/${x.DOI}` : (x.URL || ""),
      citations:x["is-referenced-by-count"] || 0,
      type:x.type || ""
    }));
    res.json({source:"Crossref", results:items, note:"Métadonnées bibliographiques indicatives. Vérifiez le texte intégral et la pertinence scientifique avant citation."});
  } catch (e) {
    res.status(502).json({error:"La recherche académique n'a pas abouti. Vérifiez la connexion Internet et réessayez."});
  }
});

app.post("/api/ai", requireSession, ownerOnly, async (req,res) => {
  const prompt = String(req.body.prompt || "").trim().slice(0,12000);
  if (!prompt) return res.status(400).json({error:"Prompt vide."});
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({error:"Assistant IA non configuré. Ajoutez OPENAI_API_KEY dans le fichier .env côté serveur. La clé ne doit jamais être placée dans le navigateur."});
  try {
    const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/,"");
    const response = await fetch(`${base}/chat/completions`, {
      method:"POST",
      headers:{ "Authorization":`Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type":"application/json" },
      body:JSON.stringify({
        model:process.env.OPENAI_MODEL || "gpt-4.1-mini",
        messages:[
          {role:"system",content:"Tu es un assistant de recherche académique en architecture. Ne fabrique jamais de références, DOI, citations, chiffres ou normes. Distingue faits, hypothèses et suggestions. Si une source manque, dis-le clairement. Aide à structurer, critiquer et améliorer le travail de l'étudiante."},
          {role:"user",content:prompt}
        ],
        temperature:0.3
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || "AI provider error");
    res.json({answer:data.choices?.[0]?.message?.content || "Aucune réponse reçue."});
  } catch (e) {
    res.status(502).json({error:"Le service IA n'a pas répondu. Vérifiez la configuration et réessayez."});
  }
});

app.get("/api/backup", requireSession, ownerOnly, (req,res) => {
  const filename = `archi-med-backup-${new Date().toISOString().slice(0,10)}.zip`;
  res.setHeader("Content-Type","application/zip");
  res.setHeader("Content-Disposition",`attachment; filename="${filename}"`);
  const archive = archiver("zip", { zlib:{level:9} });
  archive.on("error", err => { if (!res.headersSent) res.status(500).end("Backup error"); });
  archive.pipe(res);
  const exportData = {};
  for (const key of Object.keys(DEFAULTS)) exportData[key] = getData(key);
  exportData.files = db.prepare("SELECT id,original_name,mime_type,size_bytes,category,description,shared,uploaded_at FROM stored_files").all();
  exportData.comments = db.prepare("SELECT target_type,target_id,body,created_at FROM supervisor_comments").all();
  archive.append(JSON.stringify({app:"ARCHI-MED INTELLIGENCE",exportedAt:now(),data:exportData},null,2), {name:"workspace-export.json"});
  archive.directory(UPLOAD_DIR,false,{name:"uploads"});
  archive.finalize();
});

app.get("/api/health", (req,res) => res.json({ok:true,app:"ARCHI-MED INTELLIGENCE",time:now()}));
app.use(express.static(path.join(ROOT,"public")));
app.get("*", (req,res) => res.sendFile(path.join(ROOT,"public","index.html")));

app.listen(PORT, () => console.log(`ARCHI-MED INTELLIGENCE running on http://localhost:${PORT}`));

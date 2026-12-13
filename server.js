const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { GoogleGenAI, ThinkingLevel } = require("@google/genai");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json({ limit: "6mb" }));

const PORT = process.env.PORT || 3000;
const TOKEN_SECRET = process.env.JWT_SECRET || "campus_recovery_secret_key";
const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

// Optional MongoDB Connection (non-blocking offline fallback)
mongoose.set("bufferCommands", false);
if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 2000 })
    .then(() => console.log("✅ MongoDB Connected"))
    .catch((error) =>
      console.warn("MongoDB not connected — using file store:", error.message)
    );
}

// ===============================
// Persistent File Store
// ===============================
const DEFAULT_STORE = {
  users: [],
  items: [],
  messages: [],
  claims: [],
  feedbacks: [],
  queries: [],
};

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    fs.writeFileSync(STORE_FILE, JSON.stringify(DEFAULT_STORE, null, 2), "utf8");
  }
}

function readStore() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      claims: Array.isArray(parsed.claims) ? parsed.claims : [],
      feedbacks: Array.isArray(parsed.feedbacks) ? parsed.feedbacks : [],
      queries: Array.isArray(parsed.queries) ? parsed.queries : [],
    };
  } catch {
    return { users: [], items: [], messages: [], claims: [], feedbacks: [], queries: [] };
  }
}

function writeStore(data) {
  ensureStore();
  fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), "utf8");
}

// ===============================
// Crypto & Auth Helpers
// ===============================
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHash] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHash, "hex");
  if (derived.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derived, originalBuf);
}

function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  if (sig !== expected) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!decoded || !decoded.uid || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function getOptionalAuthUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  return verifyToken(token);
}

function requireAuth(req, res, next) {
  const decoded = getOptionalAuthUser(req);
  if (!decoded) {
    return res.status(401).json({ success: false, message: "Please sign in first." });
  }
  req.user = decoded;
  next();
}

// ===============================
// Entry Page: Public Intro Website
// ===============================
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.use(express.static(__dirname, { index: false }));
app.use("/css", express.static(__dirname, { index: false }));

// ===============================
// Health
// ===============================
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "College Lost & Found API Running" });
});

// ===============================
// Auth Routes (Multi-Student Accounts, Private Profile)
// ===============================
app.post("/api/auth/register", (req, res) => {
  const {
    firstName,
    middleName,
    lastName,
    name,
    collegeName,
    country,
    state,
    city,
    rollNo,
    prn,
    mobileNo,
    department,
    year,
    email,
    password,
    useDefaultPassword,
  } = req.body || {};

  const cleanFirst = String(firstName || "").trim();
  const cleanMiddle = String(middleName || "").trim();
  const cleanLast = String(lastName || "").trim();
  const fullName =
    [cleanFirst, cleanMiddle, cleanLast].filter(Boolean).join(" ") ||
    String(name || "").trim();

  const cleanCollege = String(collegeName || "").trim();
  const cleanCountry = String(country || "").trim();
  const cleanState = String(state || "").trim();
  const cleanCity = String(city || "").trim();
  const cleanRollNo = String(rollNo || "").trim().toUpperCase();
  const cleanPrn = String(prn || "").trim().toUpperCase();
  const cleanMobile = String(mobileNo || "").trim();
  const cleanDept = String(department || "").trim();
  const cleanYear = String(year || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const usingDefaultPw = Boolean(useDefaultPassword);
  const cleanPassword = usingDefaultPw ? "1234" : String(password || "");

  if (
    !cleanFirst ||
    !cleanLast ||
    !cleanCollege ||
    !cleanCountry ||
    !cleanState ||
    !cleanCity ||
    !cleanRollNo ||
    !cleanPrn ||
    !cleanMobile ||
    !cleanDept ||
    !cleanEmail ||
    !cleanPassword
  ) {
    return res.status(400).json({
      success: false,
      message:
        "First Name, Last Name, College Name, Country, State, City, Roll No., PRN No., Mobile No., Department, College Email, and Password are required.",
    });
  }

  if (!usingDefaultPw && !/[^A-Za-z0-9\s]/.test(cleanPassword)) {
    return res.status(400).json({
      success: false,
      message: "Password must include at least one special character (e.g. @, #, $, !, %, &).",
    });
  }

  const store = readStore();
  const duplicate = store.users.find(
    (u) => u.email === cleanEmail || u.prn === cleanPrn
  );
  if (duplicate) {
    return res.status(409).json({
      success: false,
      message: "An account with this Email or PRN already exists. Please sign in.",
    });
  }

  const newUser = {
    id: `usr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    firstName: cleanFirst,
    middleName: cleanMiddle,
    lastName: cleanLast,
    name: fullName,
    collegeName: cleanCollege,
    country: cleanCountry,
    state: cleanState,
    city: cleanCity,
    rollNo: cleanRollNo,
    prn: cleanPrn,
    mobileNo: cleanMobile,
    department: cleanDept,
    year: cleanYear,
    email: cleanEmail,
    passwordHash: hashPassword(cleanPassword),
    createdAt: new Date().toISOString(),
  };

  store.users.push(newUser);
  writeStore(store);

  const token = signToken({ uid: newUser.id });
  return res.status(201).json({
    success: true,
    message: "Account created successfully.",
    token,
  });
});

app.post("/api/auth/login", (req, res) => {
  const { identifier, email, password } = req.body || {};
  const lookup = String(identifier || email || "").trim();
  const cleanPassword = String(password || "");

  if (!lookup || !cleanPassword) {
    return res.status(400).json({
      success: false,
      message: "College Email/PRN/Roll No. and Password are required.",
    });
  }

  const store = readStore();
  const lower = lookup.toLowerCase();
  const upper = lookup.toUpperCase();
  const user = store.users.find(
    (u) => u.email === lower || u.prn === upper || u.rollNo === upper
  );

  if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
    return res.status(401).json({
      success: false,
      message: "Invalid Email/PRN/Roll No. or password.",
    });
  }

  const token = signToken({ uid: user.id });
  return res.json({
    success: true,
    message: "Signed in successfully.",
    token,
  });
});

app.get("/api/auth/session", requireAuth, (req, res) => {
  const store = readStore();
  const exists = store.users.some((u) => u.id === req.user.uid);
  if (!exists) {
    return res.status(401).json({ success: false, message: "Session expired." });
  }
  // Intentionally return only auth confirmation — no personal profile PII exposed
  return res.json({ success: true, authenticated: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  const store = readStore();
  const user = store.users.find((u) => u.id === req.user.uid);
  if (!user) {
    return res.status(401).json({ success: false, message: "Session expired." });
  }
  // Return signed-in user's own account info only (never exposed to other students)
  return res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      prn: user.prn || "",
      rollNo: user.rollNo || "",
      department: user.department || "",
      year: user.year || "",
      mobileNo: user.mobileNo || "",
      email: user.email || "",
      collegeName: user.collegeName || "",
      rewardPoints: Number(user.rewardPoints) || 0,
      returnsCount: Number(user.returnsCount) || 0,
      badgeTargetPoints: 200,
      badgeEarned: (Number(user.rewardPoints) || 0) >= 200,
    },
  });
});

app.post("/api/auth/change-password", requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const cur = String(currentPassword || "");
  const nextPw = String(newPassword || "");

  if (!cur || !nextPw) {
    return res.status(400).json({
      success: false,
      message: "Current password and new password are required.",
    });
  }

  if (!/[^A-Za-z0-9\s]/.test(nextPw)) {
    return res.status(400).json({
      success: false,
      message: "New password must include at least one special character (e.g. @, #, $, !, %, &).",
    });
  }

  const store = readStore();
  const user = store.users.find((u) => u.id === req.user.uid);
  if (!user) {
    return res.status(401).json({ success: false, message: "Session expired." });
  }

  if (!verifyPassword(cur, user.passwordHash)) {
    return res.status(400).json({
      success: false,
      message: "Current password is incorrect.",
    });
  }

  user.passwordHash = hashPassword(nextPw);
  writeStore(store);

  return res.json({
    success: true,
    message: "Password updated successfully.",
  });
});

// ===============================
// Forgot Password (Email Verification Code -> Verify -> Reset Password)
// ===============================
const passwordResetStore = new Map();

function hashResetOtp(email, code) {
  return crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(`${String(email).toLowerCase()}:${String(code)}`)
    .digest("hex");
}

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function sendPasswordResetEmail(toEmail, userName, code) {
  const safeName = String(userName || "Student").replace(/[<>&"]/g, "");
  const subject = "CampusRecovery Password Reset Verification Code";
  const textBody = `Hello ${userName || "Student"},\n\nYour CampusRecovery password reset verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this email.\n`;
  const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px;">
        <h2 style="margin: 0 0 8px; color: #0F172A;">CampusRecovery Password Reset</h2>
        <p style="color: #475569; font-size: 14px;">Hello ${safeName},</p>
        <p style="color: #475569; font-size: 14px;">Use the verification code below to reset your password. This code expires in <strong>10 minutes</strong>.</p>
        <div style="margin: 20px 0; padding: 14px 20px; background: #F1F5F9; border-radius: 8px; font-size: 28px; font-weight: 700; letter-spacing: 6px; text-align: center; color: #1E40AF;">
          ${code}
        </div>
        <p style="color: #64748B; font-size: 12px;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `;

  // 1. Optional Resend HTTPS API (easiest single-key delivery)
  const resendKey = String(process.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    const resendFrom = String(
      process.env.RESEND_FROM || process.env.SMTP_FROM || "CampusRecovery <onboarding@resend.dev>"
    ).trim();
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resendFrom,
        to: [toEmail],
        subject,
        text: textBody,
        html: htmlBody,
      }),
    });
    if (!r.ok) {
      const errText = await r.text();
      throw new Error(`Resend API error (${r.status}): ${errText}`);
    }
    return { sentViaEmail: true, provider: "resend" };
  }

  // 2. Gmail App Password or Custom SMTP via Nodemailer
  const host = String(process.env.SMTP_HOST || "").trim();
  const user = String(process.env.GMAIL_USER || process.env.SMTP_USER || "").trim();
  const rawPass = String(process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || "").trim();
  const pass = /@gmail\.com$|@googlemail\.com$/i.test(user) || !host ? rawPass.replace(/\s+/g, "") : rawPass;
  const port = Number(process.env.SMTP_PORT || 587);
  const from = String(process.env.SMTP_FROM || user || "no-reply@campusrecovery.edu").trim();

  if (!user || !pass) {
    return { sentViaEmail: false };
  }

  const isGmail = !host && /@gmail\.com$|@googlemail\.com$/i.test(user);
  if (!host && !isGmail) {
    return { sentViaEmail: false };
  }

  const transporter = nodemailer.createTransport(
    isGmail
      ? { service: "gmail", auth: { user, pass } }
      : { host, port, secure: port === 465, auth: { user, pass } }
  );

  await transporter.sendMail({
    from: `"CampusRecovery Security" <${from}>`,
    to: toEmail,
    subject,
    text: textBody,
    html: htmlBody,
  });

  return { sentViaEmail: true, provider: isGmail ? "gmail" : "smtp" };
}

app.post("/api/auth/forgot-password/request", async (req, res) => {
  const cleanEmail = String((req.body || {}).email || "").trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({
      success: false,
      message: "Please enter a valid College Email address.",
    });
  }

  const store = readStore();
  const user = store.users.find((u) => u.email === cleanEmail);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: "No account found with that College Email address.",
    });
  }

  const code = String(crypto.randomInt(100000, 1000000));
  passwordResetStore.set(cleanEmail, {
    codeHash: hashResetOtp(cleanEmail, code),
    expiresAt: Date.now() + 10 * 60 * 1000,
    attemptsLeft: 5,
    resetToken: "",
    resetExpiresAt: 0,
  });

  try {
    const emailResult = await sendPasswordResetEmail(cleanEmail, user.name, code);
    if (emailResult.sentViaEmail) {
      return res.json({
        success: true,
        deliveryMode: "email",
        message: "Verification code sent directly to your email inbox. Please check your Primary or Spam folder.",
      });
    }

    return res.json({
      success: true,
      deliveryMode: "preview",
      previewCode: code,
      message:
        "Real Gmail/Email delivery ke liye Settings > Secrets me GMAIL_USER aur GMAIL_APP_PASSWORD (ya RESEND_API_KEY) add karein. Abhi testing ke liye upar Preview Code use kar sakte hain.",
    });
  } catch (err) {
    console.error("Password reset email error:", err && err.message ? err.message : err);
    return res.status(502).json({
      success: false,
      message: "Email delivery failed. Please verify GMAIL_APP_PASSWORD / SMTP / RESEND_API_KEY credentials in Settings > Secrets.",
    });
  }
});

app.post("/api/auth/forgot-password/verify", (req, res) => {
  const cleanEmail = String((req.body || {}).email || "").trim().toLowerCase();
  const cleanCode = String((req.body || {}).code || "").trim();

  if (!cleanEmail || !cleanCode) {
    return res.status(400).json({
      success: false,
      message: "College Email and 6-digit verification code are required.",
    });
  }

  const record = passwordResetStore.get(cleanEmail);
  if (!record || !record.codeHash || Date.now() > record.expiresAt) {
    if (record && Date.now() > record.expiresAt) passwordResetStore.delete(cleanEmail);
    return res.status(400).json({
      success: false,
      message: "Verification code expired or not requested. Please request a new code.",
    });
  }

  if (record.attemptsLeft <= 0) {
    passwordResetStore.delete(cleanEmail);
    return res.status(429).json({
      success: false,
      message: "Too many invalid attempts. Please request a new verification code.",
    });
  }

  const submittedHash = hashResetOtp(cleanEmail, cleanCode);
  if (!timingSafeHexEqual(submittedHash, record.codeHash)) {
    record.attemptsLeft -= 1;
    if (record.attemptsLeft <= 0) {
      passwordResetStore.delete(cleanEmail);
      return res.status(429).json({
        success: false,
        message: "Too many invalid attempts. Please request a new verification code.",
      });
    }
    return res.status(400).json({
      success: false,
      message: `Invalid verification code. ${record.attemptsLeft} attempt(s) remaining.`,
    });
  }

  const resetToken = crypto.randomBytes(24).toString("hex");
  record.codeHash = "";
  record.resetToken = resetToken;
  record.resetExpiresAt = Date.now() + 10 * 60 * 1000;

  return res.json({
    success: true,
    resetToken,
    message: "Code verified! You can now set your new password.",
  });
});

app.post("/api/auth/forgot-password/reset", (req, res) => {
  const cleanEmail = String((req.body || {}).email || "").trim().toLowerCase();
  const cleanToken = String((req.body || {}).resetToken || "").trim();
  const nextPw = String((req.body || {}).newPassword || "");

  if (!cleanEmail || !cleanToken || !nextPw) {
    return res.status(400).json({
      success: false,
      message: "Email, verification session, and new password are required.",
    });
  }

  if (!/[^A-Za-z0-9\s]/.test(nextPw)) {
    return res.status(400).json({
      success: false,
      message: "New password must include at least one special character (e.g. @, #, $, !, %, &).",
    });
  }

  const record = passwordResetStore.get(cleanEmail);
  if (
    !record ||
    !record.resetToken ||
    Date.now() > record.resetExpiresAt ||
    !timingSafeHexEqual(cleanToken, record.resetToken)
  ) {
    return res.status(400).json({
      success: false,
      message: "Verification session expired or invalid. Please verify your email code again.",
    });
  }

  const store = readStore();
  const user = store.users.find((u) => u.email === cleanEmail);
  if (!user) {
    passwordResetStore.delete(cleanEmail);
    return res.status(404).json({
      success: false,
      message: "Account not found.",
    });
  }

  user.passwordHash = hashPassword(nextPw);
  writeStore(store);
  passwordResetStore.delete(cleanEmail);

  return res.json({
    success: true,
    message: "Password reset successfully! You can now sign in with your new password.",
  });
});

// ===============================
// Shared Broadcast Messages (Visible to All on Dashboard, Anonymous / No Profile Exposed)
// ===============================
function createItemNoticeMessage(item) {
  const isLost = item.type === "LOST";
  const urgentPrefix = isLost && item.urgency === "Urgent" ? "[URGENT] " : "";
  const extraDesc =
    !item.hidePublicDetails &&
    item.description &&
    item.description !== "No additional description provided." &&
    item.description !== "Turned in at campus location."
      ? ` — ${item.description}`
      : "";
  const baseText = isLost
    ? `${urgentPrefix}Lost Notice: ${item.itemName} (${item.category}) last seen at ${item.location} on ${item.date}${extraDesc}`
    : `Found Notice: ${item.itemName} (${item.category}) found at ${item.location} (${item.currentLocation}) on ${item.date}${extraDesc}`;

  return {
    id: `msg_item_${item.id}`,
    tag: isLost ? "Lost Query" : "Found Alert",
    isItemNotice: true,
    itemId: item.id,
    location: item.location || "Campus",
    text: baseText.slice(0, 400),
    acks: 0,
    createdAt: item.createdAt || new Date().toISOString(),
  };
}

function syncItemNotices(store) {
  if (!Array.isArray(store.items) || store.items.length === 0) return false;
  const existingItemIds = new Set(
    (store.messages || []).map((m) => m && m.itemId).filter(Boolean)
  );
  let changed = false;
  for (let i = store.items.length - 1; i >= 0; i--) {
    const item = store.items[i];
    if (item && item.id && !existingItemIds.has(item.id)) {
      store.messages.unshift(createItemNoticeMessage(item));
      existingItemIds.add(item.id);
      changed = true;
    }
  }
  if (changed && store.messages.length > 200) {
    store.messages = store.messages.slice(0, 200);
  }
  return changed;
}

app.get("/api/messages", requireAuth, (req, res) => {
  const store = readStore();
  if (syncItemNotices(store)) {
    writeStore(store);
  }
  const messages = store.messages.slice(0, 100);
  res.json({ success: true, messages });
});

app.post("/api/messages", requireAuth, (req, res) => {
  const { text, tag, location } = req.body || {};
  const cleanText = String(text || "").trim();
  const allowedTags = ["Lost Query", "Found Alert", "Campus Notice"];
  const cleanTag = allowedTags.includes(tag) ? tag : "Campus Notice";
  const cleanLocation = String(location || "Campus").trim().slice(0, 60);

  if (!cleanText || cleanText.length > 400) {
    return res.status(400).json({
      success: false,
      message: "Message must be between 1 and 400 characters.",
    });
  }

  const store = readStore();
  const msg = {
    id: `msg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    tag: cleanTag,
    location: cleanLocation || "Campus",
    text: cleanText,
    acks: 0,
    createdAt: new Date().toISOString(),
  };

  store.messages.unshift(msg);
  if (store.messages.length > 200) {
    store.messages = store.messages.slice(0, 200);
  }
  writeStore(store);

  return res.status(201).json({
    success: true,
    message: "Broadcast posted to all students.",
    data: msg,
  });
});

app.post("/api/messages/:id/ack", requireAuth, (req, res) => {
  const { id } = req.params;
  const store = readStore();
  const msg = store.messages.find((m) => String(m.id) === String(id));
  if (!msg) {
    return res.status(404).json({ success: false, message: "Message not found." });
  }
  msg.acks = (Number(msg.acks) || 0) + 1;
  writeStore(store);
  res.json({ success: true, acks: msg.acks });
});

// ===============================
// Lost & Found Items (Separate Queries & Reports + Privacy Masking)
// ===============================
function sanitizeItemForViewer(item, viewerUid) {
  const isMine = Boolean(viewerUid && item.reporterId && item.reporterId === viewerUid);
  const hasPrivateVerification = Boolean(
    item.privateDetails ||
      (item.cashDeclaration &&
        (item.cashDeclaration.openedStatus ||
          item.cashDeclaration.cashFound !== "" ||
          item.cashDeclaration.cardsFound))
  );

  const safeDescription =
    !isMine && item.hidePublicDetails
      ? "Details hidden to protect owner verification. Only Campus Admin and the reporter can view full details."
      : item.description;

  const out = {
    id: item.id,
    type: item.type,
    itemName: item.itemName,
    category: item.category,
    description: safeDescription,
    location: item.location,
    date: item.date,
    urgency: item.urgency || "Normal",
    reward: item.reward || "",
    currentLocation: item.currentLocation || "",
    image: item.image || "",
    status: item.status,
    notes: Array.isArray(item.notes) ? item.notes : [],
    hasPrivateVerification,
    hidePublicDetails: Boolean(item.hidePublicDetails),
    isMine,
    createdAt: item.createdAt,
  };

  if (isMine) {
    out.handoverToken = item.handoverToken || "";
    out.privateDetails = item.privateDetails || "";
    out.cashDeclaration = item.cashDeclaration || null;
    out.feedbackSubmitted = Boolean(item.feedbackSubmitted);
  }

  return out;
}

app.get("/api/lost", (req, res) => {
  const store = readStore();
  const auth = getOptionalAuthUser(req);
  const viewerUid = auth ? auth.uid : null;
  const items = store.items
    .filter((i) => i.type === "LOST")
    .map((i) => sanitizeItemForViewer(i, viewerUid));
  res.json({ success: true, items });
});

app.post("/api/lost", (req, res) => {
  const {
    itemName,
    name,
    category,
    description,
    location,
    dateLost,
    date,
    phone,
    contact,
    urgency,
    reward,
    hidePublicDetails,
    image,
  } = req.body || {};

  const finalName = String(itemName || name || "").trim();
  const finalDate = String(dateLost || date || "").trim();
  const finalLocation = String(location || "").trim();
  const finalDesc = String(description || "").trim();

  const auth = getOptionalAuthUser(req);
  const store = readStore();
  const reporter = auth ? store.users.find((u) => u.id === auth.uid) : null;
  const finalContact = String(phone || contact || (reporter ? reporter.mobileNo : "") || "").trim();

  if (!finalName || !finalLocation || !finalDate || !finalContact) {
    return res.status(400).json({
      success: false,
      message: "Item name, location, date, and contact are required.",
    });
  }

  const newItem = {
    id: `lost_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: "LOST",
    reporterId: reporter ? reporter.id : "",
    itemName: finalName,
    category: String(category || "Other").trim(),
    description: finalDesc || "No additional description provided.",
    hidePublicDetails: Boolean(hidePublicDetails),
    location: finalLocation,
    date: finalDate,
    contact: finalContact,
    urgency: urgency === "Urgent" ? "Urgent" : "Normal",
    reward: String(reward || "").trim().slice(0, 80),
    currentLocation: `Last Seen: ${finalLocation}`,
    handoverToken: `LST-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    image: typeof image === "string" ? image : "",
    status: "LOST",
    notes: [],
    createdAt: new Date().toISOString(),
  };

  store.items.unshift(newItem);
  store.messages.unshift(createItemNoticeMessage(newItem));
  if (store.messages.length > 200) {
    store.messages = store.messages.slice(0, 200);
  }
  writeStore(store);

  res.status(201).json({
    success: true,
    message: "Lost item query submitted and posted to Campus Notice.",
    data: sanitizeItemForViewer(newItem, reporter ? reporter.id : null),
  });
});

app.get("/api/found", (req, res) => {
  const store = readStore();
  const auth = getOptionalAuthUser(req);
  const viewerUid = auth ? auth.uid : null;
  const items = store.items
    .filter((i) => i.type === "FOUND")
    .map((i) => sanitizeItemForViewer(i, viewerUid));
  res.json({ success: true, items });
});

app.post("/api/found", (req, res) => {
  const {
    itemName,
    name,
    category,
    description,
    privateDetails,
    openedStatus,
    cashFound,
    cardsFound,
    declarationAccepted,
    location,
    dateFound,
    date,
    phone,
    contact,
    currentLocation,
    image,
  } = req.body || {};

  const finalName = String(itemName || name || "").trim();
  const finalDate = String(dateFound || date || "").trim();
  const finalLocation = String(location || "").trim();
  const finalDesc = String(description || "").trim();
  const finalPrivate = String(privateDetails || "").trim();
  const finalCustody = String(currentLocation || "Security Office").trim();
  const finalOpened = String(openedStatus || "").trim();
  const finalCards = String(cardsFound || "").trim();
  const cashRaw = cashFound === undefined || cashFound === null ? "" : String(cashFound).trim();

  const auth = getOptionalAuthUser(req);
  const store = readStore();
  const reporter = auth ? store.users.find((u) => u.id === auth.uid) : null;
  const finalContact = String(phone || contact || (reporter ? reporter.mobileNo : "") || "").trim();

  if (!finalName || !finalLocation || !finalDate || !finalContact) {
    return res.status(400).json({
      success: false,
      message: "Item name, location, date, and contact are required.",
    });
  }

  if (finalOpened === "Yes — Checked Contents" && cashRaw === "") {
    return res.status(400).json({
      success: false,
      message: "Please enter the cash amount found in INR (enter 0 if none) because you checked inside.",
    });
  }

  if (finalOpened && declarationAccepted === false) {
    return res.status(400).json({
      success: false,
      message: "Please confirm the Cash & Valuables Accountability Declaration checkbox.",
    });
  }

  const initialStatus =
    finalCustody === "With Finder (Temporary)" ? "AWAITING DROP-OFF" : "FOUND";

  const newItem = {
    id: `found_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    type: "FOUND",
    reporterId: reporter ? reporter.id : "",
    itemName: finalName,
    category: String(category || "Other").trim(),
    description: finalDesc || "Turned in at campus location.",
    privateDetails: finalPrivate,
    cashDeclaration: finalOpened
      ? {
          openedStatus: finalOpened,
          cashFound: cashRaw === "" ? "" : Number(cashRaw),
          cardsFound: finalCards,
          declarationAccepted: Boolean(declarationAccepted),
        }
      : null,
    location: finalLocation,
    date: finalDate,
    contact: finalContact,
    currentLocation: finalCustody,
    handoverToken: `FND-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    image: typeof image === "string" ? image : "",
    status: initialStatus,
    notes: [],
    createdAt: new Date().toISOString(),
  };

  store.items.unshift(newItem);
  store.messages.unshift(createItemNoticeMessage(newItem));
  if (store.messages.length > 200) {
    store.messages = store.messages.slice(0, 200);
  }
  writeStore(store);

  res.status(201).json({
    success: true,
    message: "Found item report submitted and posted to Campus Notice.",
    data: sanitizeItemForViewer(newItem, reporter ? reporter.id : null),
  });
});

app.get("/api/items", (req, res) => {
  const store = readStore();
  const auth = getOptionalAuthUser(req);
  const viewerUid = auth ? auth.uid : null;
  const typeFilter = String(req.query.type || "ALL").toUpperCase();
  const filtered =
    typeFilter === "LOST" || typeFilter === "FOUND"
      ? store.items.filter((i) => i.type === typeFilter)
      : store.items;
  res.json({
    success: true,
    items: filtered.map((i) => sanitizeItemForViewer(i, viewerUid)),
  });
});

app.patch("/api/items/:id", requireAuth, (req, res) => {
  const { id } = req.params;
  const store = readStore();
  const item = store.items.find((i) => String(i.id) === String(id));
  if (!item) {
    return res.status(404).json({ success: false, message: "Item not found." });
  }
  if (item.reporterId && item.reporterId !== req.user.uid) {
    return res.status(403).json({ success: false, message: "You can only edit your own reports." });
  }

  const { itemName, category, location, description, urgency, reward, currentLocation, date } = req.body || {};
  if (itemName !== undefined && String(itemName).trim()) item.itemName = String(itemName).trim();
  if (category !== undefined && String(category).trim()) item.category = String(category).trim();
  if (location !== undefined && String(location).trim()) item.location = String(location).trim();
  if (description !== undefined && String(description).trim()) item.description = String(description).trim();
  if (date !== undefined && String(date).trim()) item.date = String(date).trim();
  if (urgency !== undefined && item.type === "LOST") {
    item.urgency = urgency === "Urgent" ? "Urgent" : "Normal";
  }
  if (reward !== undefined && item.type === "LOST") {
    item.reward = String(reward).trim().slice(0, 80);
  }
  if (currentLocation !== undefined && item.type === "FOUND" && String(currentLocation).trim()) {
    item.currentLocation = String(currentLocation).trim();
    if (item.status === "AWAITING DROP-OFF" && item.currentLocation !== "With Finder (Temporary)") {
      item.status = "FOUND";
    }
  }
  item.updatedAt = new Date().toISOString();
  writeStore(store);

  return res.json({
    success: true,
    message: "Report updated successfully.",
    data: sanitizeItemForViewer(item, req.user.uid),
  });
});

app.delete("/api/items/:id", requireAuth, (req, res) => {
  const { id } = req.params;
  const store = readStore();
  const idx = store.items.findIndex((i) => String(i.id) === String(id));
  if (idx === -1) {
    return res.status(404).json({ success: false, message: "Item not found." });
  }
  const item = store.items[idx];
  if (item.reporterId && item.reporterId !== req.user.uid) {
    return res.status(403).json({ success: false, message: "You can only delete your own reports." });
  }

  store.items.splice(idx, 1);
  store.messages = store.messages.filter((m) => String(m.itemId || "") !== String(id));
  writeStore(store);

  return res.json({ success: true, message: "Report deleted." });
});

app.patch("/api/items/:id/status", requireAuth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  const allowed = ["LOST", "FOUND", "AWAITING DROP-OFF", "RETURNED"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid status." });
  }
  const store = readStore();
  const item = store.items.find((i) => String(i.id) === String(id));
  if (!item) {
    return res.status(404).json({ success: false, message: "Item not found." });
  }
  const wasReturned = item.status === "RETURNED";
  item.status = status;

  let pointsAwarded = 0;
  if (status === "RETURNED" && !wasReturned) {
    // Award Good Samaritan +5 points to the finder (either FOUND reporter or Verified lead claimant on a LOST item)
    if (!item.rewardAwarded) {
      let finderId = "";
      if (item.type === "FOUND" && item.reporterId) {
        finderId = item.reporterId;
      } else if (item.type === "LOST") {
        const verifiedLead = store.claims.find(
          (c) => String(c.itemId) === String(item.id) && c.status === "Verified" && c.claimantId && c.claimantId !== item.reporterId
        );
        if (verifiedLead) {
          finderId = verifiedLead.claimantId;
        }
      }

      if (finderId) {
        const finder = store.users.find((u) => u.id === finderId);
        if (finder) {
          finder.rewardPoints = (Number(finder.rewardPoints) || 0) + 5;
          finder.returnsCount = (Number(finder.returnsCount) || 0) + 1;
          item.rewardAwarded = true;
          pointsAwarded = 5;
        }
      }
    }

    store.messages.unshift({
      id: `msg_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      tag: "Campus Notice",
      isItemNotice: true,
      location: item.location || "Campus",
      text: `Returned Notice: ${item.itemName} (${item.category}) has been marked as returned to its owner.`,
      acks: 0,
      createdAt: new Date().toISOString(),
    });
    if (store.messages.length > 200) {
      store.messages = store.messages.slice(0, 200);
    }
  }
  writeStore(store);
  res.json({ success: true, pointsAwarded, data: sanitizeItemForViewer(item, req.user.uid) });
});

app.post("/api/items/:id/notes", requireAuth, (req, res) => {
  const { id } = req.params;
  const text = String((req.body && req.body.text) || "").trim();
  if (!text || text.length > 250) {
    return res.status(400).json({
      success: false,
      message: "Tip or query note must be 1 to 250 characters.",
    });
  }
  const store = readStore();
  const item = store.items.find((i) => String(i.id) === String(id));
  if (!item) {
    return res.status(404).json({ success: false, message: "Item not found." });
  }
  if (!Array.isArray(item.notes)) item.notes = [];
  const note = {
    id: `note_${Date.now()}`,
    text,
    createdAt: new Date().toISOString(),
  };
  item.notes.unshift(note);
  writeStore(store);
  res.status(201).json({ success: true, note, notes: item.notes });
});

// ===============================
// My Reports, Possible Matches & Good Samaritan Rewards
// ===============================
function computeMatchesForUser(store, uid) {
  const myOpenLost = store.items.filter(
    (i) => i.type === "LOST" && i.status !== "RETURNED" && i.reporterId === uid
  );
  if (myOpenLost.length === 0) return [];

  const openFound = store.items.filter(
    (i) => i.type === "FOUND" && i.status !== "RETURNED"
  );
  const matches = [];
  const seen = new Set();

  for (const lost of myOpenLost) {
    const lostWords = new Set(
      `${lost.itemName} ${lost.description}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
    );

    for (const found of openFound) {
      if (found.reporterId && found.reporterId === uid) continue;
      const sameCategory =
        lost.category && found.category && lost.category.toLowerCase() === found.category.toLowerCase();
      const foundTokens = `${found.itemName} ${found.description}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3);
      const overlap = foundTokens.filter((w) => lostWords.has(w));
      const sameLocation =
        lost.location && found.location && lost.location.toLowerCase() === found.location.toLowerCase();

      if (sameCategory || overlap.length > 0) {
        const key = `${lost.id}:${found.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        let score = 40;
        if (sameCategory) score += 30;
        if (sameLocation) score += 15;
        score += Math.min(15, overlap.length * 8);

        matches.push({
          lostId: lost.id,
          lostName: lost.itemName,
          foundId: found.id,
          foundName: found.itemName,
          category: found.category,
          location: found.location,
          currentLocation: found.currentLocation,
          date: found.date,
          score: Math.min(99, score),
        });
      }
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 6);
}

app.get("/api/my-reports", requireAuth, (req, res) => {
  const store = readStore();
  const uid = req.user.uid;
  const user = store.users.find((u) => u.id === uid);
  if (!user) {
    return res.status(401).json({ success: false, message: "Session expired." });
  }

  const myLost = store.items
    .filter((i) => i.type === "LOST" && i.reporterId === uid)
    .map((i) => sanitizeItemForViewer(i, uid));
  const myFound = store.items
    .filter((i) => i.type === "FOUND" && i.reporterId === uid)
    .map((i) => sanitizeItemForViewer(i, uid));

  const myItemIds = new Set([...myLost, ...myFound].map((i) => i.id));
  const myClaims = store.claims.filter(
    (c) => c.claimantId === uid || (!c.claimantId && myItemIds.has(c.itemId))
  );
  const incomingClaims = store.claims.filter(
    (c) => c.itemId && myItemIds.has(c.itemId) && c.claimantId !== uid
  );

  const matches = computeMatchesForUser(store, uid);

  const recentActivity = [
    ...myFound.map((i) => ({
      id: i.id,
      kind: "Found Report",
      title: i.itemName,
      status: i.status,
      createdAt: i.createdAt,
    })),
    ...myLost.map((i) => ({
      id: i.id,
      kind: "Lost Report",
      title: i.itemName,
      status: i.status === "LOST" ? "OPEN" : i.status,
      createdAt: i.createdAt,
    })),
    ...myClaims.map((c) => ({
      id: c.id,
      kind: "Ownership Claim",
      title: c.itemName,
      status: String(c.status || "Pending").toUpperCase(),
      createdAt: c.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);

  const topFinders = store.users
    .filter((u) => (Number(u.returnsCount) || 0) > 0 || (Number(u.rewardPoints) || 0) > 0)
    .map((u) => {
      const parts = String(u.name || "Student").trim().split(/\s+/);
      const safeLabel =
        parts.length > 1
          ? `${parts[0]} ${parts[parts.length - 1][0]}.`
          : parts[0];
      return {
        label: safeLabel,
        department: u.department || "Campus Member",
        returnsCount: Number(u.returnsCount) || 0,
        rewardPoints: Number(u.rewardPoints) || 0,
      };
    })
    .sort((a, b) => b.rewardPoints - a.rewardPoints || b.returnsCount - a.returnsCount)
    .slice(0, 5);

  res.json({
    success: true,
    myLost,
    myFound,
    myClaims,
    incomingClaims,
    matches,
    recentActivity,
    rewards: {
      points: Number(user.rewardPoints) || 0,
      returnsCount: Number(user.returnsCount) || 0,
      pointsPerReturn: 5,
      badgeTargetPoints: 200,
      badgeEarned: (Number(user.rewardPoints) || 0) >= 200,
    },
    topFinders,
  });
});

// ===============================
// Claims & Verification Q&A
// ===============================
app.get("/api/claims", requireAuth, (req, res) => {
  const store = readStore();
  const uid = req.user.uid;
  const myFoundIds = new Set(
    store.items.filter((i) => i.reporterId === uid).map((i) => i.id)
  );
  const claims = store.claims.map((c) => {
    const isClaimant = !c.claimantId || c.claimantId === uid;
    const isReporter = c.itemId && myFoundIds.has(c.itemId);
    if (isClaimant || isReporter) {
      return c;
    }
    return {
      id: c.id,
      itemId: c.itemId,
      itemName: c.itemName,
      color: c.color,
      brand: c.brand,
      uniqueMark: "Protected for verification",
      date: c.date,
      status: c.status,
      createdAt: c.createdAt,
    };
  });
  res.json({ success: true, claims });
});

app.post("/api/claims", requireAuth, (req, res) => {
  const { itemId, itemName, color, brand, uniqueMark, claimedCashOrCards, contact } = req.body || {};
  if (!itemName || !color || !uniqueMark || !contact) {
    return res.status(400).json({
      success: false,
      message: "Color, unique mark, and contact details are required.",
    });
  }
  const store = readStore();
  const claim = {
    id: `clm_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    claimCode: `CLM-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    claimantId: req.user.uid,
    itemId: String(itemId || ""),
    itemName: String(itemName).trim(),
    color: String(color).trim(),
    brand: String(brand || "").trim(),
    uniqueMark: String(uniqueMark).trim(),
    claimedCashOrCards: String(claimedCashOrCards || "").trim(),
    contact: String(contact).trim(),
    qaThread: [],
    date: new Date().toISOString().slice(0, 10),
    status: "Pending",
    createdAt: new Date().toISOString(),
  };
  store.claims.unshift(claim);
  writeStore(store);
  res.status(201).json({ success: true, claim });
});

app.post("/api/claims/:id/qa", requireAuth, (req, res) => {
  const { id } = req.params;
  const text = String((req.body && req.body.text) || "").trim();
  if (!text || text.length > 300) {
    return res.status(400).json({
      success: false,
      message: "Message must be between 1 and 300 characters.",
    });
  }
  const store = readStore();
  const claim = store.claims.find((c) => String(c.id) === String(id));
  if (!claim) {
    return res.status(404).json({ success: false, message: "Claim not found." });
  }
  const item = store.items.find((i) => String(i.id) === String(claim.itemId));
  const isClaimant = claim.claimantId === req.user.uid;
  const isFinder = item && item.reporterId === req.user.uid;
  if (!isClaimant && !isFinder) {
    return res.status(403).json({ success: false, message: "Not authorized for this claim Q&A." });
  }

  if (!Array.isArray(claim.qaThread)) claim.qaThread = [];
  const entry = {
    id: `qa_${Date.now()}`,
    senderRole: isFinder && !isClaimant ? "Finder / Custodian" : "Claimant",
    text,
    createdAt: new Date().toISOString(),
  };
  claim.qaThread.push(entry);
  writeStore(store);

  res.status(201).json({ success: true, entry, qaThread: claim.qaThread });
});

app.patch("/api/claims/:id/status", requireAuth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  const allowed = ["Pending", "Needs Info", "Verified", "Rejected"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid claim status." });
  }
  const store = readStore();
  const claim = store.claims.find((c) => String(c.id) === String(id));
  if (!claim) {
    return res.status(404).json({ success: false, message: "Claim not found." });
  }
  const item = store.items.find((i) => String(i.id) === String(claim.itemId));
  if (item && item.reporterId && item.reporterId !== req.user.uid) {
    return res.status(403).json({ success: false, message: "Only the item reporter can verify this claim." });
  }

  claim.status = status;
  writeStore(store);
  res.json({ success: true, claim });
});

app.get("/api/stats", (req, res) => {
  const store = readStore();
  if (syncItemNotices(store)) {
    writeStore(store);
  }
  const lostCount = store.items.filter((i) => i.type === "LOST" && i.status !== "RETURNED").length;
  const foundCount = store.items.filter((i) => i.type === "FOUND" && i.status !== "RETURNED").length;
  const returnedCount = store.items.filter((i) => i.status === "RETURNED").length;
  const claimsCount = store.claims.length;
  const messagesCount = store.messages.length;
  res.json({
    success: true,
    stats: {
      lostCount,
      foundCount,
      returnedCount,
      claimsCount,
      messagesCount,
      feedbackCount: store.feedbacks.length,
      queriesCount: store.queries.length,
    },
  });
});

// ===============================
// Recovery Feedback & Campus Queries
// ===============================
function formatSafeAuthorLabel(user, fallbackLabel) {
  if (!user) return fallbackLabel || "Campus Student";
  const first = String(user.firstName || user.name || "Student").trim().split(/\s+/)[0];
  const dept = String(user.department || "").trim();
  return dept ? `${first} · ${dept}` : first;
}

app.get("/api/feedback", (req, res) => {
  const store = readStore();
  const auth = getOptionalAuthUser(req);
  const uid = auth ? auth.uid : null;
  const feedbacks = store.feedbacks.slice(0, 50).map((f) => ({
    id: f.id,
    itemId: f.itemId || "",
    itemName: f.itemName || "Campus Recovery",
    rating: Number(f.rating) || 5,
    comment: f.comment,
    authorLabel: f.authorLabel || "Verified Student",
    isMine: Boolean(uid && f.userId && f.userId === uid),
    createdAt: f.createdAt,
  }));
  res.json({ success: true, feedbacks });
});

app.post("/api/feedback", requireAuth, (req, res) => {
  const { itemId, itemName, rating, comment } = req.body || {};
  const cleanRating = Math.round(Number(rating));
  const cleanComment = String(comment || "").trim();

  if (!Number.isFinite(cleanRating) || cleanRating < 1 || cleanRating > 5) {
    return res.status(400).json({
      success: false,
      message: "Please select a star rating from 1 to 5.",
    });
  }
  if (cleanComment.length < 3 || cleanComment.length > 500) {
    return res.status(400).json({
      success: false,
      message: "Please write your feedback (3 to 500 characters).",
    });
  }

  const store = readStore();
  const user = store.users.find((u) => u.id === req.user.uid);
  let resolvedItemName = String(itemName || "").trim().slice(0, 120) || "Campus Recovery Experience";
  const cleanItemId = String(itemId || "").trim();

  if (cleanItemId) {
    const item = store.items.find((i) => String(i.id) === cleanItemId);
    if (item) {
      resolvedItemName = item.itemName || resolvedItemName;
      if (item.reporterId === req.user.uid) {
        item.feedbackSubmitted = true;
      }
    }
  }

  const entry = {
    id: `fb_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    userId: req.user.uid,
    authorLabel: formatSafeAuthorLabel(user, "Verified Student"),
    itemId: cleanItemId,
    itemName: resolvedItemName,
    rating: cleanRating,
    comment: cleanComment,
    createdAt: new Date().toISOString(),
  };

  store.feedbacks.unshift(entry);
  if (store.feedbacks.length > 200) {
    store.feedbacks = store.feedbacks.slice(0, 200);
  }
  writeStore(store);

  return res.status(201).json({
    success: true,
    message: "Thank you! Your recovery feedback has been saved.",
    feedback: {
      id: entry.id,
      itemId: entry.itemId,
      itemName: entry.itemName,
      rating: entry.rating,
      comment: entry.comment,
      authorLabel: entry.authorLabel,
      isMine: true,
      createdAt: entry.createdAt,
    },
  });
});

app.get("/api/queries", (req, res) => {
  const store = readStore();
  const auth = getOptionalAuthUser(req);
  const uid = auth ? auth.uid : null;
  const queries = store.queries.slice(0, 60).map((q) => ({
    id: q.id,
    subject: q.subject,
    category: q.category || "General Query",
    location: q.location || "Campus",
    question: q.question,
    status: q.status || "Open",
    authorLabel: q.authorLabel || "Campus Student",
    replies: Array.isArray(q.replies) ? q.replies : [],
    isMine: Boolean(uid && q.userId && q.userId === uid),
    createdAt: q.createdAt,
  }));
  res.json({ success: true, queries });
});

app.post("/api/queries", (req, res) => {
  const { subject, category, location, question, studentName } = req.body || {};
  const cleanSubject = String(subject || "").trim();
  const cleanQuestion = String(question || "").trim();
  const cleanCategory = String(category || "General Query").trim().slice(0, 40);
  const cleanLocation = String(location || "Campus").trim().slice(0, 40);

  if (cleanSubject.length < 3 || cleanSubject.length > 120) {
    return res.status(400).json({
      success: false,
      message: "Query subject must be between 3 and 120 characters.",
    });
  }
  if (cleanQuestion.length < 5 || cleanQuestion.length > 600) {
    return res.status(400).json({
      success: false,
      message: "Please write your query details (5 to 600 characters).",
    });
  }

  const auth = getOptionalAuthUser(req);
  const store = readStore();
  const user = auth ? store.users.find((u) => u.id === auth.uid) : null;
  const guestFirst = String(studentName || "").trim().split(/\s+/)[0].slice(0, 30);
  const authorLabel = user
    ? formatSafeAuthorLabel(user, "Signed-in Student")
    : guestFirst
      ? `${guestFirst} · Visitor`
      : "Campus Visitor";

  const entry = {
    id: `qry_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    queryCode: `QRY-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    userId: user ? user.id : "",
    authorLabel,
    subject: cleanSubject,
    category: cleanCategory,
    location: cleanLocation,
    question: cleanQuestion,
    status: "Open",
    replies: [],
    createdAt: new Date().toISOString(),
  };

  store.queries.unshift(entry);
  if (store.queries.length > 200) {
    store.queries = store.queries.slice(0, 200);
  }
  writeStore(store);

  return res.status(201).json({
    success: true,
    message: "Your query has been posted to the Campus Query Desk.",
    query: {
      id: entry.id,
      subject: entry.subject,
      category: entry.category,
      location: entry.location,
      question: entry.question,
      status: entry.status,
      authorLabel: entry.authorLabel,
      replies: [],
      isMine: Boolean(user),
      createdAt: entry.createdAt,
    },
  });
});

app.post("/api/queries/:id/reply", requireAuth, (req, res) => {
  const { id } = req.params;
  const text = String((req.body && req.body.text) || "").trim();
  if (text.length < 2 || text.length > 400) {
    return res.status(400).json({
      success: false,
      message: "Reply must be between 2 and 400 characters.",
    });
  }

  const store = readStore();
  const q = store.queries.find((item) => String(item.id) === String(id));
  if (!q) {
    return res.status(404).json({ success: false, message: "Query not found." });
  }

  const user = store.users.find((u) => u.id === req.user.uid);
  if (!Array.isArray(q.replies)) q.replies = [];
  const replyEntry = {
    id: `qr_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
    authorLabel: formatSafeAuthorLabel(user, "Campus Member"),
    text,
    createdAt: new Date().toISOString(),
  };
  q.replies.push(replyEntry);
  if (q.status === "Open") {
    q.status = "Answered";
  }
  writeStore(store);

  return res.status(201).json({
    success: true,
    reply: replyEntry,
    status: q.status,
  });
});

app.patch("/api/queries/:id/status", requireAuth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!["Open", "Answered", "Resolved"].includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid query status." });
  }
  const store = readStore();
  const q = store.queries.find((item) => String(item.id) === String(id));
  if (!q) {
    return res.status(404).json({ success: false, message: "Query not found." });
  }
  if (q.userId && q.userId !== req.user.uid) {
    return res.status(403).json({ success: false, message: "Only the query author can update its status." });
  }
  q.status = status;
  writeStore(store);
  return res.json({ success: true, status: q.status });
});

// ===============================
// Gemini AI Routes (Server-Side)
// ===============================
function getGeminiApiKey() {
  const raw = String(process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  if (
    !raw ||
    raw === "your_gemini_api_key_here" ||
    raw === "MY_GEMINI_API_KEY"
  ) {
    return "";
  }
  return raw;
}

function getStandardAi() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getDecisionsAi() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

const APP_GUIDE_SYSTEM_INSTRUCTION = `You are the friendly Beginner AI Assistant for **CampusRecovery** (the College Lost & Found Portal).
Your job is to explain clearly how beginners can use every part of this app, and also provide helpful real-world advice (via Google Search when enabled) if someone lost important items like phones, ID cards, wallets, or keys.
Reply in the same language or style the user writes in (English, Hindi, or Hinglish) using short, clear, easy-to-follow steps.

App Knowledge (CampusRecovery):
1. Intro & Help Page (index.html): Explains how the portal works, Security Office pickup hours (Library & Student Commons Desk, Mon–Sat 08:30–18:00), and gives access to Sign In / Create Account, Light/Dark theme toggle, and this AI Assistant. Note: Dashboard is kept private until the student signs in.
2. Sign In / Create Account (login.html):
   - Toggle between "Sign In" and "Create Account" using the tabs at the bottom of the form.
   - Registration asks for: First Name, Middle Name (optional), Last Name, College Name, Country, State, City, Roll No. in College, PRN No., Mobile No., Department (required), Academic Year (optional), College Email, and Password (or optional "Default Password: 1234" toggle for quick onboarding, changeable anytime from Dashboard).
   - Custom password rule: Can be any number of words, letters, or numbers, and MUST include at least 1 special character (e.g., @, #, $, !, %, &).
   - Sign In accepts College Email, PRN No., or Roll No. along with Password.
3. Privacy Guarantee:
   - Your personal profile (name, PRN, Roll No., mobile, email, city) stays completely hidden from other students on the Dashboard and message board.
4. Campus Dashboard (dashboard.html):
   - Collapsible sidebar navigation between Dashboard, Lost Item, Found Item, Browse Directory, and My Reports & Claims, plus topbar Change Password, Dark/Light Theme toggle, Notification Bell, and Sign Out.
   - Broadcast Board: Post an anonymous Lost Query, Found Alert, or Campus Notice that goes to every signed-in student's dashboard. Students can click "Helpful / Seen" on messages.
   - Possible Matches, Claim Tracker & Admin Q&A links, Good Samaritan Rewards (+5 pts per verified return toward the 200-point Good Samaritan Badge), and Top Campus Finders Leaderboard.
5. Separate Lost & Found Workflows & My Reports:
   - Lost Item Page (lost.html): Report something you lost (including Electronics), hide sensitive public details, set Priority (Normal or Urgent), add an optional Reward/Appreciation note, upload an optional photo, and click "AI Auto-Categorize & Score" to auto-pick Category, Priority, and check description clarity.
   - Found Item Page (found.html): Log an item you found, choose Current Custody Location (e.g., Security Office, Library Desk, With Finder), add Admin-Only private verification details & Cash/Valuables Accountability Declaration, and use AI Auto-Categorize & Score.
   - Directory (search.html): Filter Lost/Found items by keyword, category, location, date range, and sort order; submit Ownership Claims ("This is mine") on found items; post anonymous Community Tips; or Copy Alert text.
   - My Reports & Claims (my-reports.html): Edit or delete reports, copy handover tokens, inspect possible matches, and chat with claimants/finders in private Claim Verification Q&A before marking items Returned.

Keep answers practical, encouraging for first-time users, and concise.`;

function formatGeminiError(err, fallbackMsg) {
  const raw = String(err?.message || "");
  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return {
      status: 400,
      isConfigIssue: true,
      message:
        "Gemini API key is not valid or not configured yet. In Settings > Secrets, replace or remove any placeholder GEMINI_API_KEY and set a valid Gemini API key (AIza...).",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || err?.status === 403) {
    return {
      status: 403,
      isConfigIssue: true,
      message: "Gemini API permission denied. Please verify your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || err?.status === 429) {
    return {
      status: 429,
      isConfigIssue: false,
      message: "Gemini API rate limit reached. Please wait a moment or check your key in Settings > Secrets.",
    };
  }
  if (raw.includes("UNAVAILABLE") || err?.status === 503) {
    return {
      status: 503,
      isConfigIssue: false,
      message: "AI Assistant is temporarily busy due to high demand. Please try again in a few seconds.",
    };
  }
  return {
    status: err?.status && err.status >= 400 && err.status < 600 ? err.status : 502,
    isConfigIssue: false,
    message: fallbackMsg,
  };
}

function extractGeminiText(response) {
  if (!response) return "";
  try {
    const direct = String(response.text || "").trim();
    if (direct) return direct;
  } catch {
    // response.text getter may throw on unusual candidates; inspect candidates directly
  }
  const candidates = Array.isArray(response.candidates) ? response.candidates : [];
  for (const cand of candidates) {
    const parts = cand?.content?.parts;
    if (!Array.isArray(parts)) continue;
    const text = parts
      .filter((p) => p && !p.thought && typeof p.text === "string" && p.text.trim())
      .map((p) => p.text.trim())
      .join("\n")
      .trim();
    if (text) return text;
  }
  return "";
}

function sanitizeHistoryForGemini(history) {
  if (!Array.isArray(history)) return [];
  const raw = history
    .slice(-10)
    .filter((m) => m && (m.role === "user" || m.role === "model") && typeof m.text === "string" && m.text.trim())
    .map((m) => ({
      role: m.role,
      text: m.text.trim().slice(0, 1500),
    }));

  // Drop leading model turns so conversation always starts with a user turn
  while (raw.length > 0 && raw[0].role === "model") {
    raw.shift();
  }

  // Merge consecutive turns of the same role so roles strictly alternate
  const alternating = [];
  for (const item of raw) {
    const prev = alternating[alternating.length - 1];
    if (prev && prev.role === item.role) {
      prev.text = `${prev.text}\n\n${item.text}`.slice(0, 2000);
    } else {
      alternating.push({ role: item.role, text: item.text });
    }
  }

  // Ensure the next appended turn (role: "user") alternates cleanly
  if (alternating.length > 0 && alternating[alternating.length - 1].role === "user") {
    alternating.pop();
  }

  return alternating.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label || "Request"} timed out after ${ms}ms`);
      err.status = 504;
      err.isTimeout = true;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function isKeyOrAuthError(err) {
  const msg = String(err?.message || "");
  return (
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid") ||
    msg.includes("PERMISSION_DENIED") ||
    err?.status === 400 ||
    err?.status === 403
  );
}

async function callAssistantModel(ai, model, contents, config, timeoutMs = 11000) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await withTimeout(
        ai.models.generateContent({ model, contents, config }),
        timeoutMs,
        model
      );
    } catch (err) {
      lastErr = err;
      if (isKeyOrAuthError(err)) throw err;
      const msg = String(err?.message || "");
      const isTransient = err?.status === 503 || msg.includes("UNAVAILABLE");
      if (!isTransient || attempt === 1) throw err;
      await sleep(300);
    }
  }
  throw lastErr;
}

app.post("/api/ai/assistant", async (req, res) => {
  const ai = getStandardAi();
  if (!ai) {
    return res.status(503).json({
      success: false,
      message:
        "Gemini API key is not configured on the server (or still set to a placeholder). In Settings > Secrets, remove any placeholder GEMINI_API_KEY or set a valid Gemini API key (AIza...).",
    });
  }

  const { message, history, useSearch, page } = req.body || {};
  const cleanMessage = String(message || "").trim();
  if (!cleanMessage || cleanMessage.length > 1500) {
    return res.status(400).json({
      success: false,
      message: "Please enter a question (1 to 1500 characters).",
    });
  }

  const safeHistory = sanitizeHistoryForGemini(history);
  const pageContext = page ? `[User is currently viewing page: ${String(page).slice(0, 40)}]\n` : "";
  const contents = [
    ...safeHistory,
    { role: "user", parts: [{ text: `${pageContext}${cleanMessage}` }] },
  ];

  const wantSearch = useSearch === true;

  const generateWithFallback = async (enableSearch) => {
    const hydrogenConfig = {
      systemInstruction: APP_GUIDE_SYSTEM_INSTRUCTION,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      ...(enableSearch ? { tools: [{ googleSearch: {} }] } : {}),
    };
    const liteConfig = {
      systemInstruction: APP_GUIDE_SYSTEM_INSTRUCTION,
      ...(enableSearch ? { tools: [{ googleSearch: {} }] } : {}),
    };

    try {
      const resp1 = await callAssistantModel(ai, "gemini-4-hydrogen", contents, hydrogenConfig, 11000);
      const text1 = extractGeminiText(resp1);
      if (text1) {
        return { response: resp1, reply: text1 };
      }
      console.warn("[AI Assistant] gemini-4-hydrogen returned empty text, falling back to gemini-3.5-flash-lite.");
    } catch (err) {
      if (isKeyOrAuthError(err)) throw err;
      // If search quota itself failed on hydrogen, immediately try lite only if not 429 or let outer search fallback handle it
      if (enableSearch && (err?.status === 429 || String(err?.message || "").includes("RESOURCE_EXHAUSTED"))) {
        throw err;
      }
      console.warn("[AI Assistant] gemini-4-hydrogen failed, falling back to gemini-3.5-flash-lite:", err?.message || err);
    }

    const resp2 = await callAssistantModel(ai, "gemini-3.5-flash-lite", contents, liteConfig, 11000);
    const text2 = extractGeminiText(resp2);
    if (!text2) {
      const emptyErr = new Error("Empty model response");
      emptyErr.status = 502;
      emptyErr.isEmpty = true;
      throw emptyErr;
    }
    return { response: resp2, reply: text2 };
  };

  try {
    let result;
    let searchFallback = false;

    if (wantSearch) {
      try {
        result = await generateWithFallback(true);
      } catch (searchErr) {
        if (isKeyOrAuthError(searchErr)) throw searchErr;
        searchFallback = true;
        console.warn("[AI Assistant] Google Search grounding unavailable, retrying standard Gemini:", searchErr?.message || searchErr);
        result = await generateWithFallback(false);
      }
    } else {
      result = await generateWithFallback(false);
    }

    const { response, reply } = result;
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seenUris = new Set();
    const sources = [];
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        sources.push({ uri, title: title || uri });
      }
    }

    return res.json({
      success: true,
      reply,
      sources,
      searchFallback,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, "Failed to reach Gemini AI Assistant.");
    if (formatted.isConfigIssue) {
      console.warn("[AI Assistant Config]", formatted.message);
    } else {
      console.error("[AI Assistant Error]", err?.message || err);
    }
    return res.status(formatted.status).json({
      success: false,
      message: formatted.message,
    });
  }
});

const CATEGORY_KEY_MAP = {
  id_card: "ID Card",
  wallet: "Wallet",
  mobile: "Mobile",
  electronics: "Electronics",
  laptop: "Laptop",
  bag: "Bag",
  keys: "Keys",
  watch: "Watch",
  books: "Books",
  bottle: "Bottle",
  other: "Other",
};

const QUALITY_CRITERIA = [
  "Very vague: missing color, brand, or identifying details.",
  "Basic: names the item or location, but few distinguishing details.",
  "Good: includes color, brand, or specific campus area.",
  "Complete: clear color, brand/model, campus location, and unique identifying marks.",
];

app.post("/api/ai/decide", async (req, res) => {
  const decisionsAi = getDecisionsAi();
  if (!decisionsAi) {
    return res.status(503).json({
      success: false,
      message:
        "Gemini API key is not configured on the server (or still set to a placeholder). In Settings > Secrets, remove any placeholder GEMINI_API_KEY or set a valid Gemini API key (AIza...).",
    });
  }

  const { itemName, description, location, type } = req.body || {};
  const cleanName = String(itemName || "").trim();
  const cleanDesc = String(description || "").trim();
  const cleanLoc = String(location || "").trim();
  const cleanType = type === "FOUND" ? "FOUND" : "LOST";

  if (!cleanName && !cleanDesc) {
    return res.status(400).json({
      success: false,
      message: "Enter an item name or description first so AI can categorize and score it.",
    });
  }

  const payloadText = JSON.stringify({
    reportType: cleanType,
    itemName: cleanName,
    location: cleanLoc,
    description: cleanDesc,
  });

  try {
    const result = await decisionsAi.decisions.create({
      model: "gemini-decision-1",
      input: payloadText,
      questions: {
        category: {
          type: "choice",
          instructions: "Which campus lost-and-found category best fits this item?",
          criteria: {
            id_card: "Student ID cards, library cards, hall tickets, badges, or lanyards.",
            wallet: "Wallets, purses, cardholders, or cash pouches.",
            mobile: "Smartphones, mobile phones, or phone cases.",
            electronics: "Earbuds, AirPods, headphones, calculators, power banks, or USB drives.",
            laptop: "Laptops, tablets, or laptop chargers.",
            bag: "Backpacks, laptop bags, handbags, or pouches.",
            keys: "Room keys, hostel keys, bike/car keys, or keychains.",
            watch: "Wristwatches, smartwatches, or fitness bands.",
            books: "Textbooks, notebooks, folders, or stationery.",
            bottle: "Water bottles, flasks, or tumblers.",
            other: "Any item outside the categories above.",
          },
        },
        is_urgent: {
          type: "noul",
          instructions: "Should this report be marked Urgent priority?",
          criteria: {
            true_description: "Essential or time-sensitive items like ID cards, hall tickets, phones, laptops, wallets, or keys.",
            false_description: "Non-urgent everyday items like water bottles, notebooks, umbrellas, or general accessories.",
          },
        },
        detail_quality: {
          type: "score",
          instructions: "How helpful and complete is the item description for campus recovery?",
          criteria: QUALITY_CRITERIA,
        },
      },
    });

    if (!result?.answers) {
      return res.status(400).json({
        success: false,
        message: "AI decision could not evaluate this input.",
      });
    }

    const catAns = result.answers.category;
    const urgAns = result.answers.is_urgent;
    const scoreAns = result.answers.detail_quality;

    const categoryKey = catAns?.type === "choice" ? catAns.choice : "other";
    const category = CATEGORY_KEY_MAP[categoryKey] || "Other";
    const categoryConfidence = catAns?.type === "choice" ? Number(catAns.confidence || 0) : 0;

    const urgentProb = urgAns?.type === "noul" ? Number(urgAns.noul || 0) : 0;
    const isUrgent = urgentProb >= 0.55;

    const rawScore = scoreAns?.type === "score" ? Number(scoreAns.score || 0) : 0;
    const maxScore = QUALITY_CRITERIA.length - 1;
    const roundedIdx = Math.min(maxScore, Math.max(0, Math.round(rawScore)));
    const qualityLabel = QUALITY_CRITERIA[roundedIdx];

    return res.json({
      success: true,
      category,
      categoryConfidence,
      isUrgent,
      urgentProbability: urgentProb,
      qualityScore: Number(rawScore.toFixed(2)),
      qualityMax: maxScore,
      qualityLabel,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, "Failed to evaluate item with Gemini Decision API.");
    if (formatted.isConfigIssue) {
      console.warn("[AI Decide Config]", formatted.message);
    } else {
      console.error("[AI Decide Error]", err?.message || err);
    }
    return res.status(formatted.status).json({
      success: false,
      message: formatted.message,
    });
  }
});

// Error Fallback Middleware
app.use((err, req, res, next) => {
  console.error("[Server Error]", err.message);
  res.status(500).json({
    success: false,
    message: err.message || "Internal server error",
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
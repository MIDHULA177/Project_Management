import crypto from "crypto";
import bcrypt from "bcrypt";
import { User } from "./models/User.js";

const SALT_ROUNDS = 12;

/** token -> { id, name, role } */
const sessions = new Map();

export async function registerUser({ username, password, name, role = "user", teamCode = "" }) {
  const TEAM_CODE = process.env.TEAM_CODE;
  if (teamCode && TEAM_CODE && teamCode === TEAM_CODE) {
    role = "admin";
  }
  const existing = await User.findOne({ username: username.trim().toLowerCase() });
  if (existing) {
    const err = new Error("Username already taken");
    err.statusCode = 409;
    throw err;
  }
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const id = crypto.randomUUID();
  const doc = await User.create({
    id,
    username: username.trim().toLowerCase(),
    passwordHash,
    name: name.trim(),
    role,
    createdAt: Date.now(),
  });
  return { id: doc.id, name: doc.name, role: doc.role };
}

export async function findUser(username, password) {
  const row = await User.findOne({ username: String(username).trim().toLowerCase() });
  if (!row) return null;
  const match = await bcrypt.compare(String(password), row.passwordHash);
  if (!match) return null;
  return { id: row.id, name: row.name, role: row.role };
}

export function createSession(user) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, user);
  return token;
}

export function getSessionUser(token) {
  if (!token) return null;
  return sessions.get(token) ?? null;
}

export function deleteSession(token) {
  sessions.delete(token);
}

export function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing or invalid Authorization header" });
  }
  const token = header.slice(7);
  const user = getSessionUser(token);
  if (!user) {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin role required" });
  }
  next();
}

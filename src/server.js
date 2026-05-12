import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import {
  authMiddleware,
  createSession,
  deleteSession,
  findUser,
  registerUser,
  requireAdmin,
} from "./auth.js";
import { connectDb } from "./db.js";
import {
  createProjectDoc,
  createTaskDoc,
  deleteProjectAndTasks,
  deleteTaskDoc,
  findTaskById,
  getSnapshot,
  replaceAllData,
  seedIfEmpty,
  updateTaskDoc,
} from "./services/dataService.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? ["http://localhost:5173"],
    credentials: true,
  })
);
app.use(express.json());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts, please try again later" },
});

const asyncHandler =
  (fn) =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

/** Health */
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "project-manager-api", db: "mongodb" });
});

/** Get all users (for assignee dropdown) */
app.get(
  "/api/users",
  authMiddleware,
  asyncHandler(async (_req, res) => {
    const { User } = await import("./models/User.js");
    const users = await User.find().lean();
    res.json(users.map((u) => ({ id: u.id, name: u.name, role: u.role, username: u.username })));
  })
);

/** Sign up — creates a new user account */
app.post("/api/auth/signup", loginLimiter, async (req, res, next) => {
  try {
    const { username, password, name, teamCode } = req.body ?? {};
    if (!username || !password || !name) {
      return res.status(400).json({ error: "username, password and name are required" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }
    const user = await registerUser({ username, password, name, teamCode: teamCode ?? "" });
    const token = createSession(user);
    res.status(201).json({ user, token });
  } catch (err) {
    next(err);
  }
});

/** Login — returns Bearer token for subsequent requests */
app.post("/api/auth/login", loginLimiter, async (req, res, next) => {
  try {
    const { username, password } = req.body ?? {};
    const user = await findUser(username, password);
    if (!user) {
      return res.status(401).json({ error: "Invalid username or password" });
    }
    const token = createSession(user);
    res.json({ user, token });
  } catch (err) {
    next(err);
  }
});

app.post("/api/auth/logout", authMiddleware, (req, res) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) deleteSession(token);
  res.status(204).end();
});

app.get(
  "/api/data",
  authMiddleware,
  asyncHandler(async (_req, res) => {
    const snapshot = await getSnapshot();
    res.json(snapshot);
  })
);

app.put(
  "/api/data",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (!body?.projects || !body?.tasks) {
      return res.status(400).json({ error: "Body must include projects and tasks arrays" });
    }
    await replaceAllData(body);
    const snapshot = await getSnapshot();
    res.json(snapshot);
  })
);

/** Update user role — admin only */
app.patch(
  "/api/users/:id/role",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { role } = req.body ?? {};
    if (!role || !["admin", "user"].includes(role)) {
      return res.status(400).json({ error: "role must be admin or user" });
    }
    const { User } = await import("./models/User.js");
    const updated = await User.findOneAndUpdate({ id }, { $set: { role } }, { new: true }).lean();
    if (!updated) return res.status(404).json({ error: "User not found" });
    res.json({ id: updated.id, name: updated.name, role: updated.role });
  })
);

app.post(
  "/api/projects",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { name, description } = req.body ?? {};
    const created = await createProjectDoc(name ?? "", description ?? "");
    res.status(201).json(created);
  })
);

app.delete(
  "/api/projects/:id",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    await deleteProjectAndTasks(id);
    res.status(204).end();
  })
);

app.post(
  "/api/tasks",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { projectId, title, assigneeId } = req.body ?? {};
    if (!projectId || !assigneeId) {
      return res.status(400).json({ error: "projectId and assigneeId are required" });
    }
    const created = await createTaskDoc({
      projectId,
      title: title ?? "",
      assigneeId,
    });
    res.status(201).json(created);
  })
);

app.patch(
  "/api/tasks/:id",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const task = await findTaskById(id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    const patch = req.body ?? {};
    if (patch.status != null) {
      const allowed = ["todo", "in_progress", "done"];
      if (!allowed.includes(patch.status)) {
        return res.status(400).json({ error: "Invalid status" });
      }
    }
    if (req.user.role === "user") {
      if (task.assigneeId !== req.user.id) {
        return res.status(403).json({ error: "You can only update tasks assigned to you" });
      }
      if (patch.title != null || patch.assigneeId != null || patch.projectId != null) {
        return res.status(403).json({ error: "Members may only change status" });
      }
    }
    const allowedPatch = {};
    if (patch.status != null) allowedPatch.status = patch.status;
    if (req.user.role === "admin") {
      if (patch.title != null) allowedPatch.title = String(patch.title).trim() || task.title;
      if (patch.assigneeId != null) allowedPatch.assigneeId = patch.assigneeId;
      if (patch.projectId != null) allowedPatch.projectId = patch.projectId;
    }
    const updated = await updateTaskDoc(id, allowedPatch);
    res.json(updated);
  })
);

app.delete(
  "/api/tasks/:id",
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    await deleteTaskDoc(id);
    res.status(204).end();
  })
);

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.statusCode ?? 500;
  const message =
    status === 500 ? "Internal server error" : err.message ?? "Error";
  res.status(status).json({ error: message });
});

async function start() {
  await connectDb();
  await seedIfEmpty();
  app.listen(PORT, () => {
    console.log(`✅ API listening on http://localhost:${PORT}`);
    console.log(`   Environment : ${process.env.NODE_ENV ?? "development"}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

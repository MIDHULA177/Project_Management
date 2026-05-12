import crypto from "node:crypto";
import { Project } from "../models/Project.js";
import { Task } from "../models/Task.js";
import { User } from "../models/User.js";
import { registerUser } from "../auth.js";

function uid() {
  return crypto.randomUUID();
}

function toProject(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    createdAt: p.createdAt,
  };
}

function toTask(t) {
  return {
    id: t.id,
    projectId: t.projectId,
    title: t.title,
    status: t.status,
    assigneeId: t.assigneeId,
    createdAt: t.createdAt,
  };
}

export async function getSnapshot() {
  const [projects, tasks] = await Promise.all([
    Project.find().sort({ createdAt: 1 }).lean(),
    Task.find().sort({ createdAt: 1 }).lean(),
  ]);
  return {
    projects: projects.map(toProject),
    tasks: tasks.map(toTask),
  };
}

/** Seed demo data when the database is empty */
export async function seedIfEmpty() {
  let adminUser = await User.findOne({ username: "admin" }).lean();
  let memberUser = await User.findOne({ username: "member" }).lean();

  if (!adminUser) {
    const adminPass = process.env.ADMIN_PASSWORD;
    if (adminPass) {
      const a = await registerUser({ username: "admin", password: adminPass, name: "Administrator", role: "admin" });
      adminUser = { id: a.id };
    }
  }
  if (!memberUser) {
    const memberPass = process.env.MEMBER_PASSWORD;
    if (memberPass) {
      const m = await registerUser({ username: "member", password: memberPass, name: "Team member", role: "user" });
      memberUser = { id: m.id };
    }
  }

  const count = await Project.countDocuments();
  if (count > 0) {
    // Fix any stale seed task that used the string "member" instead of the real UUID
    if (memberUser) {
      await Task.updateMany({ assigneeId: "member" }, { $set: { assigneeId: memberUser.id } });
    }
    return;
  }

  if (!memberUser) return;

  const pId = "p-seed";
  await Project.create({
    id: pId,
    name: "Sample project",
    description: "Created for demo — add more in Admin.",
    createdAt: Date.now(),
  });
  await Task.create({
    id: "t-seed-1",
    projectId: pId,
    title: "Review project requirements",
    status: "done",
    assigneeId: memberUser.id,
    createdAt: Date.now() - 3000,
  });
  await Task.create({
    id: "t-seed-2",
    projectId: pId,
    title: "Set up development environment",
    status: "in_progress",
    assigneeId: memberUser.id,
    createdAt: Date.now() - 2000,
  });
  await Task.create({
    id: "t-seed-3",
    projectId: pId,
    title: "Build the first feature",
    status: "todo",
    assigneeId: memberUser.id,
    createdAt: Date.now() - 1000,
  });
}

export async function replaceAllData({ projects, tasks }) {
  await Promise.all([Task.deleteMany({}), Project.deleteMany({})]);
  if (projects?.length) {
    await Project.insertMany(
      projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        createdAt: p.createdAt ?? Date.now(),
      }))
    );
  }
  if (tasks?.length) {
    await Task.insertMany(
      tasks.map((t) => ({
        id: t.id,
        projectId: t.projectId,
        title: t.title,
        status: t.status ?? "todo",
        assigneeId: t.assigneeId,
        createdAt: t.createdAt ?? Date.now(),
      }))
    );
  }
}

export async function createProjectDoc(name, description) {
  const id = uid();
  const doc = await Project.create({
    id,
    name: String(name ?? "").trim() || "Untitled project",
    description: String(description ?? "").trim(),
    createdAt: Date.now(),
  });
  return toProject(doc.toObject());
}

export async function deleteProjectAndTasks(projectId) {
  await Task.deleteMany({ projectId });
  await Project.deleteOne({ id: projectId });
}

export async function createTaskDoc({ projectId, title, assigneeId }) {
  const id = uid();
  const doc = await Task.create({
    id,
    projectId,
    title: String(title ?? "").trim() || "Untitled task",
    status: "todo",
    assigneeId,
    createdAt: Date.now(),
  });
  return toTask(doc.toObject());
}

export async function findTaskById(taskId) {
  const t = await Task.findOne({ id: taskId }).lean();
  return t ? toTask(t) : null;
}

export async function updateTaskDoc(taskId, patch) {
  const updated = await Task.findOneAndUpdate(
    { id: taskId },
    { $set: patch },
    { new: true, runValidators: true }
  ).lean();
  return updated ? toTask(updated) : null;
}

export async function deleteTaskDoc(taskId) {
  await Task.deleteOne({ id: taskId });
}

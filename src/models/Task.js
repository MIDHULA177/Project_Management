import mongoose from "mongoose";

const taskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: ["todo", "in_progress", "done"],
      default: "todo",
    },
    assigneeId: { type: String, required: true },
    createdAt: { type: Number, default: () => Date.now() },
  },
);

export const Task = mongoose.models.Task ?? mongoose.model("Task", taskSchema, "pm_tasks");

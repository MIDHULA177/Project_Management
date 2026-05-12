import mongoose from "mongoose";

const projectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    createdAt: { type: Number, default: () => Date.now() },
  },
);

export const Project =
  mongoose.models.Project ?? mongoose.model("Project", projectSchema, "pm_projects");

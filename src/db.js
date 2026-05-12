import mongoose from "mongoose";

/**
 * Connects to MongoDB Atlas (or any MongoDB URI).
 * Set `MONGODB_URI` in `.env` — get the connection string from Atlas → Connect → Drivers.
 */
export async function connectDb() {
  const uri = process.env.MONGO_URI;
  if (!uri || uri.trim() === "") {
    throw new Error(
      "MONGO_URI is missing. Create backend/.env with MONGO_URI=your_atlas_connection_string"
    );
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
  const { host, port, name } = mongoose.connection;
  console.log(`✅ MongoDB connected — ${host}:${port}/${name}`);
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

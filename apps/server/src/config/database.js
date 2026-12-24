import mongoose from "mongoose";
import { initializeModels } from "../models/index.js";

export async function connectDatabase(uri) {
  if (!uri) {
    console.warn("MONGODB_URI is empty. Database disabled.");
    return;
  }

  let stage = "Connecting to MongoDB";

  try {
    console.log("Connecting to MongoDB...");

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 30000,
      connectTimeoutMS: 30000
    });

    console.log("MongoDB connection established");

    stage = "Initializing database models";

    await initializeModels();

    console.log("Database models initialized");
    console.log("MongoDB connected");

  } catch (error) {
    console.error("Failed stage:", stage);
    console.error("Error name:", error.name);
    console.error("Error code:", error.code);

    console.error(
      "Error message:",
      error.message.replace(
        /mongodb(?:\+srv)?:\/\/[^\s]+/gi,
        "[redacted URI]"
      )
    );

    for (const [address, server] of error.reason?.servers ?? []) {
      console.error(
        address,
        server.error?.message
      );
    }

    throw error;
  }
}

export function databaseStatus() {
  return mongoose.connection.readyState === 1
    ? "connected"
    : "disconnected";
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}
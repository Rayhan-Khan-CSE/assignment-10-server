
import "dotenv/config";
import { MongoClient } from "mongodb";

const uri = process.env.DB_URI;

if (!uri) {
  throw new Error("DB_URI is missing. Please check your .env file.");
}

const client = new MongoClient(uri);

let db;

const connectDB = async () => {
  try {
    if (db) {
      return db;
    }

    await client.connect();

    db = client.db("CaterPro");

    console.log("MongoDB Connected Successfully!");

    return db;
  } catch (error) {
    console.error("MongoDB Connection Failed:", error);
    throw error;
  }
};

export default connectDB;

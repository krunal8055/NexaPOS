import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "../generated/client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";

const app = express();
const PORT = 3001;

// Database connection
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing from server/.env");
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

// Middleware
app.use(express.json());

app.use(
  cors({
    origin: "http://localhost:5173",
  }),
);

// Basic API health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    application: "NexaPOS",
    message: "Backend API is running",
  });
});

// PostgreSQL connection test
app.get("/api/db-health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: "Connected",
      database: "PostgreSQL",
      application: "NexaPOS",
    });
  } catch (error) {
    console.error("Database connection failed:", error);

    res.status(500).json({
      status: "Disconnected",
      message: "Database connection failed",
    });
  }
});

// Get all products from PostgreSQL
app.get("/api/products", async (req, res) => {
  try {
    const products = await prisma.product.findMany({
      include: {
        department: true,
        category: true,
        vendor: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    res.json(products);
  } catch (error) {
    console.error("Failed to retrieve products:", error);

    res.status(500).json({
      message: "Unable to retrieve products",
    });
  }
});

// Start backend
app.listen(PORT, "127.0.0.1", () => {
  console.log(`NexaPOS API running at http://localhost:${PORT}`);
});

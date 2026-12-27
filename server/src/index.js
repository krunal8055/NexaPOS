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

// CREATE PRODUCT
app.post("/api/products", async (req, res) => {
  try {
    const {
      name,
      sku,
      barcode,
      departmentId,
      categoryId,
      vendorId,
      cost,
      price,
      taxable,
      zeroRated,
      deposit,
      restricted,
      active,
      trackInventory,
    } = req.body ?? {};

    // Validate required fields
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Product name is required.",
      });
    }

    if (name.trim().length > 200) {
      return res.status(400).json({
        message: "Product name must be 200 characters or fewer.",
      });
    }

    if (typeof departmentId !== "string" || !departmentId.trim()) {
      return res.status(400).json({
        message: "Department is required.",
      });
    }

    // Validate monetary values to two decimal places
    const validMoney = (value) =>
      (typeof value === "number" || typeof value === "string") &&
      String(value).trim() !== "" &&
      /^\d+(\.\d{1,2})?$/.test(String(value)) &&
      Number.isFinite(Number(value)) &&
      Number(value) <= 9999999999.99;

    if (!validMoney(price)) {
      return res.status(400).json({
        message: "Enter a valid selling price.",
      });
    }

    if (cost != null && cost !== "" && !validMoney(cost)) {
      return res.status(400).json({
        message: "Enter a valid purchase cost.",
      });
    }

    if (deposit != null && !validMoney(deposit)) {
      return res.status(400).json({
        message: "Enter a valid bottle deposit.",
      });
    }

    const optionalText = (value) =>
      typeof value === "string" && value.trim() ? value.trim() : null;

    const cleanSku = optionalText(sku);
    const cleanBarcode = optionalText(barcode);

    if (sku != null && typeof sku !== "string") {
      return res.status(400).json({
        message: "SKU must be text.",
      });
    }

    if (barcode != null && typeof barcode !== "string") {
      return res.status(400).json({
        message: "Barcode must be text.",
      });
    }

    // Confirm department exists
    const department = await prisma.department.findUnique({
      where: { id: departmentId },
    });

    if (!department || !department.active) {
      return res.status(400).json({
        message: "Select a valid active department.",
      });
    }

    // Confirm category belongs to department
    if (categoryId) {
      const category = await prisma.category.findUnique({
        where: { id: categoryId },
      });

      if (
        !category ||
        !category.active ||
        category.departmentId !== departmentId
      ) {
        return res.status(400).json({
          message: "Category does not belong to the selected department.",
        });
      }
    }

    // Confirm vendor exists
    if (vendorId) {
      const vendor = await prisma.vendor.findUnique({
        where: { id: vendorId },
      });

      if (!vendor || !vendor.active) {
        return res.status(400).json({
          message: "Select a valid active vendor.",
        });
      }
    }

    const product = await prisma.product.create({
      data: {
        name: name.trim(),
        sku: cleanSku,
        barcode: cleanBarcode,

        departmentId,
        categoryId: categoryId || null,
        vendorId: vendorId || null,

        cost: cost == null || cost === "" ? null : String(cost),
        price: String(price),
        deposit: String(deposit ?? 0),

        taxable: zeroRated === true ? false : taxable !== false,
        zeroRated: zeroRated === true,

        restricted: restricted === true,
        active: active !== false,
        trackInventory: trackInventory === true,
      },

      include: {
        department: true,
        category: true,
        vendor: true,
      },
    });

    return res.status(201).json(product);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A product with this SKU or barcode already exists.",
      });
    }

    console.error("Product creation failed:", error);

    return res.status(500).json({
      message: "Unable to create product.",
    });
  }
});

// GET DEPARTMENTS
app.get("/api/departments", async (req, res) => {
  try {
    const departments = await prisma.department.findMany({
      where: req.query.includeInactive === "true" ? {} : { active: true },
      orderBy: { name: "asc" },
    });

    res.json(departments);
  } catch (error) {
    console.error("Failed to load departments:", error);
    res.status(500).json({ message: "Unable to load departments." });
  }
});

// GET CATEGORIES
app.get("/api/categories", async (req, res) => {
  try {
    const categories = await prisma.category.findMany({
      where: req.query.includeInactive === "true" ? {} : { active: true },
      include: { department: true },
      orderBy: { name: "asc" },
    });

    res.json(categories);
  } catch (error) {
    console.error("Failed to load categories:", error);
    res.status(500).json({ message: "Unable to load categories." });
  }
});

// GET VENDORS
app.get("/api/vendors", async (req, res) => {
  try {
    const vendors = await prisma.vendor.findMany({
      where: req.query.includeInactive === "true" ? {} : { active: true },
      orderBy: { name: "asc" },
    });

    res.json(vendors);
  } catch (error) {
    console.error("Failed to load vendors:", error);
    res.status(500).json({ message: "Unable to load vendors." });
  }
});

// UPDATE PRODUCT
app.put("/api/products/:id", async (req, res) => {
  try {
    const productId = req.params.id;

    const existing = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Product not found.",
      });
    }

    const {
      name,
      sku,
      barcode,
      departmentId,
      categoryId,
      vendorId,
      cost,
      price,
      zeroRated,
      deposit,
      restricted,
      active,
      trackInventory,
    } = req.body ?? {};

    if (typeof name !== "string" || !name.trim() || name.length > 200) {
      return res.status(400).json({
        message: "Enter a valid product name (maximum 200 characters).",
      });
    }

    const validMoney = (value) =>
      (typeof value === "string" || typeof value === "number") &&
      /^\d+(\.\d{1,2})?$/.test(String(value)) &&
      Number.isFinite(Number(value)) &&
      Number(value) <= 9999999999.99;

    if (!validMoney(price)) {
      return res.status(400).json({
        message: "Enter a valid selling price.",
      });
    }

    if (cost !== null && cost !== "" && !validMoney(cost)) {
      return res.status(400).json({
        message: "Enter a valid purchase cost.",
      });
    }

    if (!validMoney(deposit ?? 0)) {
      return res.status(400).json({
        message: "Enter a valid bottle deposit.",
      });
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
    });

    if (!department || !department.active) {
      return res.status(400).json({
        message: "Select a valid department.",
      });
    }

    if (categoryId) {
      const category = await prisma.category.findUnique({
        where: { id: categoryId },
      });

      if (
        !category ||
        !category.active ||
        category.departmentId !== departmentId
      ) {
        return res.status(400).json({
          message: "Category does not belong to the selected department.",
        });
      }
    }

    if (vendorId) {
      const vendor = await prisma.vendor.findUnique({
        where: { id: vendorId },
      });

      if (!vendor || !vendor.active) {
        return res.status(400).json({
          message: "Select a valid vendor.",
        });
      }
    }

    if (sku != null && typeof sku !== "string") {
      return res.status(400).json({
        message: "SKU must be text.",
      });
    }

    if (barcode != null && typeof barcode !== "string") {
      return res.status(400).json({
        message: "Barcode must be text.",
      });
    }

    const updated = await prisma.product.update({
      where: { id: productId },
      data: {
        name: name.trim(),
        sku: sku?.trim() || null,
        barcode: barcode?.trim() || null,
        departmentId,
        categoryId: categoryId || null,
        vendorId: vendorId || null,
        cost: cost === null || cost === "" ? null : String(cost),
        price: String(price),
        deposit: String(deposit ?? 0),
        taxable: zeroRated !== true,
        zeroRated: zeroRated === true,
        restricted: restricted === true,
        active: active !== false,
        trackInventory: trackInventory === true,
      },
      include: {
        department: true,
        category: true,
        vendor: true,
      },
    });

    return res.json(updated);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A product with this SKU or barcode already exists.",
      });
    }

    console.error("Product update failed:", error);

    return res.status(500).json({
      message: "Unable to update product.",
    });
  }
});

// CREATE DEPARTMENT
app.post("/api/departments", async (req, res) => {
  try {
    const { name, code } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Department name is required.",
      });
    }

    const cleanName = name.trim();
    const cleanCode =
      typeof code === "string" && code.trim()
        ? code.trim().toUpperCase()
        : null;

    const existing = await prisma.department.findFirst({
      where: {
        name: {
          equals: cleanName,
          mode: "insensitive",
        },
      },
    });

    if (existing) {
      return res.status(409).json({
        message: "A department with this name already exists.",
      });
    }

    const department = await prisma.department.create({
      data: {
        name: cleanName,
        code: cleanCode,
        active: true,
      },
    });

    return res.status(201).json(department);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Department code already exists.",
      });
    }

    console.error("Department creation failed:", error);

    return res.status(500).json({
      message: "Unable to create department.",
    });
  }
});

// UPDATE DEPARTMENT
app.put("/api/departments/:id", async (req, res) => {
  try {
    const departmentId = req.params.id;
    const { name, code, active } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Department name is required.",
      });
    }

    const existing = await prisma.department.findUnique({
      where: { id: departmentId },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Department not found.",
      });
    }

    const duplicateName = await prisma.department.findFirst({
      where: {
        id: { not: departmentId },
        name: {
          equals: name.trim(),
          mode: "insensitive",
        },
      },
    });

    if (duplicateName) {
      return res.status(409).json({
        message: "Another department already uses this name.",
      });
    }

    const updated = await prisma.department.update({
      where: { id: departmentId },
      data: {
        name: name.trim(),
        code:
          typeof code === "string" && code.trim()
            ? code.trim().toUpperCase()
            : null,
        active: active !== false,
      },
    });

    return res.json(updated);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Department code already exists.",
      });
    }

    console.error("Department update failed:", error);

    return res.status(500).json({
      message: "Unable to update department.",
    });
  }
});

// CREATE CATEGORY
app.post("/api/categories", async (req, res) => {
  try {
    const { name, departmentId } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Category name is required.",
      });
    }

    if (name.trim().length > 200) {
      return res.status(400).json({
        message: "Category name must be 200 characters or fewer.",
      });
    }

    if (typeof departmentId !== "string" || !departmentId.trim()) {
      return res.status(400).json({
        message: "Department is required.",
      });
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
    });

    if (!department || !department.active) {
      return res.status(400).json({
        message: "Select a valid active department.",
      });
    }

    const existing = await prisma.category.findFirst({
      where: {
        departmentId,
        name: {
          equals: name.trim(),
          mode: "insensitive",
        },
      },
    });

    if (existing) {
      return res.status(409).json({
        message: "This category already exists in the selected department.",
      });
    }

    const category = await prisma.category.create({
      data: {
        name: name.trim(),
        departmentId,
        active: true,
      },
      include: {
        department: true,
      },
    });

    return res.status(201).json(category);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A category with these details already exists.",
      });
    }

    console.error("Category creation failed:", error);

    return res.status(500).json({
      message: "Unable to create category.",
    });
  }
});

// UPDATE CATEGORY
app.put("/api/categories/:id", async (req, res) => {
  try {
    const categoryId = req.params.id;
    const { name, departmentId, active } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Category name is required.",
      });
    }

    if (name.trim().length > 200) {
      return res.status(400).json({
        message: "Category name must be 200 characters or fewer.",
      });
    }

    if (typeof departmentId !== "string" || !departmentId.trim()) {
      return res.status(400).json({
        message: "Department is required.",
      });
    }

    const existing = await prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Category not found.",
      });
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
    });

    if (!department || !department.active) {
      return res.status(400).json({
        message: "Select a valid active department.",
      });
    }

    const duplicate = await prisma.category.findFirst({
      where: {
        id: { not: categoryId },
        departmentId,
        name: {
          equals: name.trim(),
          mode: "insensitive",
        },
      },
    });

    if (duplicate) {
      return res.status(409).json({
        message:
          "Another category already uses this name in the selected department.",
      });
    }

    // Prevent moving a category that has assigned products.
    if (existing.departmentId !== departmentId) {
      const assignedProducts = await prisma.product.count({
        where: { categoryId },
      });

      if (assignedProducts > 0) {
        return res.status(409).json({
          message:
            `This category has ${assignedProducts} assigned product(s). ` +
            "Reassign those products before changing its department.",
        });
      }
    }

    // Prevent deactivating a category still used by active products.
    if (active === false && existing.active) {
      const activeProducts = await prisma.product.count({
        where: {
          categoryId,
          active: true,
        },
      });

      if (activeProducts > 0) {
        return res.status(409).json({
          message:
            `This category is assigned to ${activeProducts} active product(s). ` +
            "Reassign those products before deactivating the category.",
        });
      }
    }

    const updated = await prisma.category.update({
      where: { id: categoryId },
      data: {
        name: name.trim(),
        departmentId,
        active: active !== false,
      },
      include: {
        department: true,
      },
    });

    return res.json(updated);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A category with these details already exists.",
      });
    }

    console.error("Category update failed:", error);

    return res.status(500).json({
      message: "Unable to update category.",
    });
  }
});

// CREATE VENDOR
app.post("/api/vendors", async (req, res) => {
  try {
    const { name, email, phone, address } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Vendor name is required.",
      });
    }

    if (name.trim().length > 200) {
      return res.status(400).json({
        message: "Vendor name must be 200 characters or fewer.",
      });
    }

    const cleanName = name.trim();

    const duplicate = await prisma.vendor.findFirst({
      where: {
        name: {
          equals: cleanName,
          mode: "insensitive",
        },
      },
    });

    if (duplicate) {
      return res.status(409).json({
        message: "A vendor with this name already exists.",
      });
    }

    const optionalText = (value) =>
      typeof value === "string" && value.trim() ? value.trim() : null;

    const vendor = await prisma.vendor.create({
      data: {
        name: cleanName,
        email: optionalText(email),
        phone: optionalText(phone),
        address: optionalText(address),
        active: true,
      },
    });

    return res.status(201).json(vendor);
  } catch (error) {
    console.error("Vendor creation failed:", error);

    return res.status(500).json({
      message: "Unable to create vendor.",
    });
  }
});

// UPDATE VENDOR
app.put("/api/vendors/:id", async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { name, email, phone, address, active } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Vendor name is required.",
      });
    }

    if (name.trim().length > 200) {
      return res.status(400).json({
        message: "Vendor name must be 200 characters or fewer.",
      });
    }

    const existing = await prisma.vendor.findUnique({
      where: { id: vendorId },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Vendor not found.",
      });
    }

    const duplicate = await prisma.vendor.findFirst({
      where: {
        id: { not: vendorId },
        name: {
          equals: name.trim(),
          mode: "insensitive",
        },
      },
    });

    if (duplicate) {
      return res.status(409).json({
        message: "Another vendor already uses this name.",
      });
    }

    if (active === false && existing.active) {
      const activeProducts = await prisma.product.count({
        where: {
          vendorId,
          active: true,
        },
      });

      if (activeProducts > 0) {
        return res.status(409).json({
          message:
            `This vendor has ${activeProducts} active product(s). ` +
            "Reassign those products before deactivating the vendor.",
        });
      }
    }

    const optionalText = (value) =>
      typeof value === "string" && value.trim() ? value.trim() : null;

    const updated = await prisma.vendor.update({
      where: { id: vendorId },
      data: {
        name: name.trim(),
        email: optionalText(email),
        phone: optionalText(phone),
        address: optionalText(address),
        active: active !== false,
      },
    });

    return res.json(updated);
  } catch (error) {
    console.error("Vendor update failed:", error);

    return res.status(500).json({
      message: "Unable to update vendor.",
    });
  }
});

// Start backend
app.listen(PORT, "127.0.0.1", () => {
  console.log(`NexaPOS API running at http://localhost:${PORT}`);
});

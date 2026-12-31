import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "../generated/client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";

import { createHash, randomUUID } from "node:crypto";

const app = express();
const PORT = 3001;

// Format JSON API responses for easier sandbox debugging.
app.set("json spaces", 2);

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

// GET INVENTORY
app.get("/api/inventory", async (req, res) => {
  try {
    const products = await prisma.product.findMany({
      where: {
        trackInventory: true,
      },
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        stockQuantity: true,
        reorderLevel: true,
        active: true,
        department: {
          select: { name: true },
        },
        category: {
          select: { name: true },
        },
      },
      orderBy: {
        name: "asc",
      },
    });

    res.json(products);
  } catch (error) {
    console.error("Inventory load failed:", error);

    res.status(500).json({
      message: "Unable to load inventory.",
    });
  }
});

// ADJUST INVENTORY
app.post("/api/inventory/adjust", async (req, res) => {
  try {
    const { productId, type, quantity, reason } = req.body ?? {};

    if (typeof productId !== "string" || !productId.trim()) {
      return res.status(400).json({
        message: "Product is required.",
      });
    }

    if (!["RECEIVE", "ADJUST"].includes(type)) {
      return res.status(400).json({
        message: "Invalid inventory movement type.",
      });
    }

    if (
      !Number.isInteger(quantity) ||
      quantity === 0 ||
      Math.abs(quantity) > 1000000
    ) {
      return res.status(400).json({
        message: "Enter a valid non-zero whole-number quantity.",
      });
    }

    if (type === "RECEIVE" && quantity < 0) {
      return res.status(400).json({
        message: "Received quantity must be positive.",
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
      });

      if (!product) {
        throw new Error("PRODUCT_NOT_FOUND");
      }

      if (!product.trackInventory) {
        throw new Error("INVENTORY_NOT_ENABLED");
      }

      const previousQuantity = product.stockQuantity;
      const newQuantity = previousQuantity + quantity;

      if (newQuantity < 0) {
        throw new Error("INSUFFICIENT_STOCK");
      }

      const updatedProduct = await tx.product.update({
        where: { id: productId },
        data: {
          stockQuantity: newQuantity,
        },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          productId,
          type,
          quantity,
          previousQuantity,
          newQuantity,
          reason:
            typeof reason === "string" && reason.trim() ? reason.trim() : null,
        },
      });

      return {
        product: updatedProduct,
        movement,
      };
    });

    return res.json(result);
  } catch (error) {
    const knownErrors = {
      REGISTER_SESSION_NOT_OPEN: [
        409,
        "The register has no active PostgreSQL session.",
      ],
      PRODUCT_NOT_FOUND: [404, "Product not found."],
      INVENTORY_NOT_ENABLED: [400, "Inventory tracking is not enabled."],
      INSUFFICIENT_STOCK: [400, "Stock cannot become negative."],
    };

    if (knownErrors[error.message]) {
      const [status, message] = knownErrors[error.message];

      return res.status(status).json({ message });
    }

    console.error("Inventory adjustment failed:", error);

    return res.status(500).json({
      message: "Unable to adjust inventory.",
    });
  }
});

// GET INVENTORY MOVEMENTS
app.get("/api/inventory/movements", async (req, res) => {
  try {
    const movements = await prisma.inventoryMovement.findMany({
      include: {
        product: {
          select: {
            name: true,
            sku: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 100,
    });

    res.json(movements);
  } catch (error) {
    console.error("Inventory movements load failed:", error);

    res.status(500).json({
      message: "Unable to load inventory movements.",
    });
  }
});

// COMPLETE POS SALE INVENTORY
app.post("/api/inventory/complete-sale", async (req, res) => {
  const { saleId, items, storeId, registerId } = req.body ?? {};

  if (
    typeof storeId !== "string" ||
    !storeId.trim() ||
    storeId.length > 200 ||
    typeof registerId !== "string" ||
    !registerId.trim() ||
    registerId.length > 200
  ) {
    return res.status(400).json({
      success: false,
      message: "Valid store and register IDs are required.",
    });
  }

  if (typeof saleId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(saleId)) {
    return res.status(400).json({
      message: "A valid sale ID is required.",
    });
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 200) {
    return res.status(400).json({
      message: "Sale must contain between 1 and 200 items.",
    });
  }

  const quantities = new Map();

  for (const item of items) {
    if (
      typeof item.id !== "string" ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0 ||
      item.qty > 1000000
    ) {
      return res.status(400).json({
        message: "Invalid sale item or quantity.",
      });
    }

    quantities.set(item.id, (quantities.get(item.id) || 0) + item.qty);
  }

  const normalizedItems = [...quantities.entries()]
    .map(([id, qty]) => ({ id, qty }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const payloadHash = createHash("sha256")
    .update(JSON.stringify(normalizedItems))
    .digest("hex");

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Coordinate inventory processing with sales and Z Report closure.
        await tx.$queryRaw`
  SELECT pg_advisory_xact_lock(
    hashtext(${storeId}),
    hashtext(${registerId})
  )
`;

        // Check whether this sale was already processed.
        // Preserve idempotent recovery for completed inventory operations.
        const existingInventorySale = await tx.inventorySale.findUnique({
          where: { id: saleId },
        });

        if (!existingInventorySale) {
          // New inventory deductions require an open register session.
          const activeSession = await tx.registerSession.findFirst({
            where: {
              storeId,
              registerId,
              status: "OPEN",
              closedAt: null,
            },
          });

          if (!activeSession) {
            throw new Error("REGISTER_SESSION_NOT_OPEN");
          }
        }
        const existingSale = await tx.inventorySale.findUnique({
          where: { id: saleId },
        });

        if (existingSale) {
          if (existingSale.payloadHash !== payloadHash) {
            throw new Error("SALE_ID_CONFLICT");
          }

          return {
            alreadyProcessed: true,
            movements: [],
          };
        }

        // Reserve this sale ID inside the same transaction.
        await tx.inventorySale.create({
          data: {
            id: saleId,
            payloadHash,
            status: "COMPLETED",
          },
        });

        const movements = [];

        for (const item of normalizedItems) {
          const product = await tx.product.findUnique({
            where: { id: item.id },
          });

          if (!product || !product.active) {
            throw new Error("PRODUCT_UNAVAILABLE");
          }

          if (!product.trackInventory) {
            continue;
          }

          // Atomic conditional decrement.
          const updateResult = await tx.product.updateMany({
            where: {
              id: item.id,
              stockQuantity: {
                gte: item.qty,
              },
            },
            data: {
              stockQuantity: {
                decrement: item.qty,
              },
            },
          });

          if (updateResult.count !== 1) {
            throw new Error("INSUFFICIENT_STOCK");
          }

          const updatedProduct = await tx.product.findUnique({
            where: { id: item.id },
            select: { stockQuantity: true },
          });

          const newQuantity = updatedProduct.stockQuantity;
          const previousQuantity = newQuantity + item.qty;

          const movement = await tx.inventoryMovement.create({
            data: {
              productId: item.id,
              saleId,
              type: "SALE",
              quantity: -item.qty,
              previousQuantity,
              newQuantity,
              reason: "POS sale",
            },
          });

          movements.push(movement);
        }

        return {
          alreadyProcessed: false,
          movements,
        };
      },
      {
        isolationLevel: "Serializable",
        maxWait: 5000,
        timeout: 10000,
      },
    );

    return res.json({
      success: true,
      saleId,
      ...result,
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Sale ID already exists. Retry with the same sale details.",
      });
    }

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Inventory changed during checkout. Please retry.",
      });
    }

    const knownErrors = {
      REGISTER_SESSION_NOT_OPEN: [
        409,
        "The register has no active PostgreSQL session.",
      ],
      SALE_ID_CONFLICT: [409, "Sale ID was used with different items."],
      PRODUCT_UNAVAILABLE: [409, "A product is no longer available."],
      INSUFFICIENT_STOCK: [409, "Insufficient inventory for this sale."],
    };

    if (knownErrors[error.message]) {
      const [status, message] = knownErrors[error.message];

      return res.status(status).json({ message });
    }

    console.error("POS inventory completion failed:", error);

    return res.status(500).json({
      message: "Unable to complete inventory processing.",
    });
  }
});

// CHECK INVENTORY SALE STATUS
app.get("/api/inventory/sale-status/:saleId", async (req, res) => {
  try {
    const { saleId } = req.params;

    if (typeof saleId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(saleId)) {
      return res.status(400).json({
        message: "Invalid sale ID.",
      });
    }

    const sale = await prisma.inventorySale.findUnique({
      where: {
        id: saleId,
      },
    });

    if (!sale) {
      return res.json({
        saleId,
        status: "NOT_FOUND",
        processed: false,
      });
    }

    const movements = await prisma.inventoryMovement.findMany({
      where: {
        saleId,
      },
      select: {
        productId: true,
        quantity: true,
        previousQuantity: true,
        newQuantity: true,
      },
    });

    return res.json({
      saleId,
      status: sale.status,
      processed: sale.status === "COMPLETED",
      payloadHash: sale.payloadHash,
      movements,
    });
  } catch (error) {
    console.error("Sale status lookup failed:", error);

    return res.status(500).json({
      message: "Unable to verify inventory sale status.",
    });
  }
});

// Validate a non-negative monetary amount with at most two decimal places.
const isValidSaleMoney = (value) => {
  if (typeof value !== "number" && typeof value !== "string") {
    return false;
  }

  const text = String(value).trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return false;
  }

  const amount = Number(text);

  return Number.isFinite(amount) && amount <= 9999999999.99;
};

// Convert validated money to integer cents for safe comparisons.
const saleMoneyToCents = (value) => {
  if (!isValidSaleMoney(value)) {
    throw new Error("INVALID_SALE_AMOUNT");
  }

  return Math.round(Number(value) * 100);
};

// Allocate the next receipt number inside an existing Prisma transaction.
// This helper must only be called from a transaction that also saves the sale.
const allocateReceiptNumber = async (tx, storeId, registerId) => {
  if (
    typeof storeId !== "string" ||
    !storeId.trim() ||
    typeof registerId !== "string" ||
    !registerId.trim()
  ) {
    throw new Error("INVALID_REGISTER_REFERENCE");
  }

  const counter = await tx.receiptCounter.upsert({
    where: {
      storeId_registerId: {
        storeId,
        registerId,
      },
    },

    create: {
      storeId,
      registerId,
      lastNumber: 1,
    },

    update: {
      lastNumber: {
        increment: 1,
      },
    },

    select: {
      lastNumber: true,
    },
  });

  return counter.lastNumber;
};

// Normalize product quantities for multi-product sale verification.
// This helper does not modify inventory.
const normalizeSaleInventoryItems = (items) => {
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) {
    throw new Error("INVALID_SALE_ITEMS");
  }

  const quantities = new Map();

  for (const item of items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0 ||
      item.qty > 1000000
    ) {
      throw new Error("INVALID_SALE_ITEMS");
    }

    const productId = item.id.trim();

    const newQuantity = (quantities.get(productId) || 0) + item.qty;

    if (newQuantity > 1000000) {
      throw new Error("INVALID_SALE_ITEMS");
    }

    quantities.set(productId, newQuantity);
  }

  return [...quantities.entries()]
    .map(([id, qty]) => ({ id, qty }))
    .sort((a, b) => a.id.localeCompare(b.id));
};

// Generate the same inventory fingerprint used by complete-sale.
const createSaleInventoryHash = (items) => {
  const normalizedItems = normalizeSaleInventoryItems(items);

  return createHash("sha256")
    .update(JSON.stringify(normalizedItems))
    .digest("hex");
};

// Validate payment lines for sandbox sales.
// This does not authorize or process payments.
const validateSalePayments = (payments, expectedTotalCents) => {
  if (
    !Array.isArray(payments) ||
    payments.length === 0 ||
    payments.length > 10 ||
    !Number.isSafeInteger(expectedTotalCents) ||
    expectedTotalCents <= 0
  ) {
    throw new Error("INVALID_SALE_PAYMENTS");
  }

  const allowedMethods = ["Cash", "Debit", "Credit", "Gift Card"];

  const paymentIds = new Set();
  let totalAppliedCents = 0;

  const validatedPayments = payments.map((payment) => {
    if (
      !payment ||
      typeof payment.id !== "string" ||
      !payment.id.trim() ||
      paymentIds.has(payment.id) ||
      !allowedMethods.includes(payment.method) ||
      !isValidSaleMoney(payment.amountApplied) ||
      !isValidSaleMoney(payment.amountTendered) ||
      !isValidSaleMoney(payment.changeGiven ?? 0) ||
      !isValidSaleMoney(payment.surchargeAmount ?? 0)
    ) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    paymentIds.add(payment.id);

    const appliedCents = saleMoneyToCents(payment.amountApplied);
    const tenderedCents = saleMoneyToCents(payment.amountTendered);
    const changeCents = saleMoneyToCents(payment.changeGiven ?? 0);
    const surchargeCents = saleMoneyToCents(payment.surchargeAmount ?? 0);

    // Canadian cash rounding can be positive or negative.
    const roundingValue = payment.cashRounding ?? 0;

    const validRounding =
      (typeof roundingValue === "number" ||
        typeof roundingValue === "string") &&
      /^-?\d+(\.\d{1,2})?$/.test(String(roundingValue));

    if (!validRounding) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    const cashRoundingCents = Math.round(Number(roundingValue) * 100);

    if (
      !Number.isSafeInteger(cashRoundingCents) ||
      (payment.method !== "Cash" && cashRoundingCents !== 0) ||
      Math.abs(cashRoundingCents) > 2
    ) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    if (
      appliedCents <= 0 ||
      tenderedCents !==
        appliedCents + surchargeCents + cashRoundingCents + changeCents
    ) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    if (payment.method !== "Cash" && changeCents !== 0) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    if (payment.method !== "Credit" && surchargeCents !== 0) {
      throw new Error("INVALID_SALE_PAYMENTS");
    }

    totalAppliedCents += appliedCents;

    return {
      id: payment.id,
      method: payment.method,
      amountAppliedCents: appliedCents,
      amountTenderedCents: tenderedCents,
      changeGivenCents: changeCents,
      surchargeAmountCents: surchargeCents,
      cashRoundingCents,
    };
  });

  if (totalAppliedCents !== expectedTotalCents) {
    throw new Error("PAYMENT_TOTAL_MISMATCH");
  }

  return validatedPayments;
};

// TEMPORARY: Validate sandbox payment calculations.
// Remove after generalized sales API testing.
app.post("/api/sales/validate-payments", (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({
      message: "Sandbox validation is disabled in production.",
    });
  }

  try {
    const { payments, total } = req.body ?? {};

    const totalCents = saleMoneyToCents(total);

    const validatedPayments = validateSalePayments(payments, totalCents);

    return res.json({
      success: true,
      totalCents,
      payments: validatedPayments,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
});

// CREATE GENERALIZED SANDBOX SALE
// Inventory must already be completed under the same sale ID.
// This endpoint records financial data but never deducts inventory
// or authorizes a real payment.
app.post("/api/sales", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({
      message: "Sandbox sales recording is disabled in production.",
    });
  }

  const {
    saleId,
    storeId,
    storeName,
    registerId,
    registerName,
    cashier,
    items,
    payments,
  } = req.body ?? {};

  const validText = (value) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= 200;

  if (
    !validText(saleId) ||
    !/^SALE-[A-Za-z0-9-]{8,95}$/.test(saleId) ||
    !validText(storeId) ||
    !validText(storeName) ||
    !validText(registerId) ||
    !validText(registerName) ||
    !validText(cashier)
  ) {
    return res.status(400).json({
      message: "Invalid sale reference, store, register, or cashier.",
    });
  }

  let normalizedItems;

  try {
    normalizedItems = normalizeSaleInventoryItems(items);
  } catch {
    return res.status(400).json({
      message: "Invalid sale products or quantities.",
    });
  }

  const centsToMoney = (cents) => (cents / 100).toFixed(2);

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Verify inventory was completed for the original sale ID.
        const inventorySale = await tx.inventorySale.findUnique({
          where: { id: saleId },
        });

        if (!inventorySale || inventorySale.status !== "COMPLETED") {
          throw new Error("INVENTORY_NOT_COMPLETED");
        }

        const expectedHash = createSaleInventoryHash(normalizedItems);

        if (inventorySale.payloadHash !== expectedHash) {
          throw new Error("INVENTORY_MISMATCH");
        }

        const productIds = normalizedItems.map((item) => item.id);

        const products = await tx.product.findMany({
          where: {
            id: { in: productIds },
          },
          include: {
            department: true,
            category: true,
          },
        });

        if (products.length !== normalizedItems.length) {
          throw new Error("PRODUCT_NOT_FOUND");
        }

        const productMap = new Map(
          products.map((product) => [product.id, product]),
        );

        // Verify recorded deductions for inventory-tracked products.
        const movements = await tx.inventoryMovement.findMany({
          where: {
            saleId,
            type: "SALE",
          },
        });

        const expectedMovements = normalizedItems
          .filter((item) => productMap.get(item.id).trackInventory)
          .map((item) => ({
            productId: item.id,
            quantity: -item.qty,
          }))
          .sort((a, b) => a.productId.localeCompare(b.productId));

        const actualMovements = movements
          .map((movement) => ({
            productId: movement.productId,
            quantity: movement.quantity,
          }))
          .sort((a, b) => a.productId.localeCompare(b.productId));

        if (
          JSON.stringify(expectedMovements) !== JSON.stringify(actualMovements)
        ) {
          throw new Error("INVENTORY_MISMATCH");
        }

        // Calculate financial totals using current database prices.
        // This is for sandbox testing, not historical-price recovery.
        let subtotalCents = 0;
        let depositsCents = 0;
        let taxableCents = 0;

        const calculatedItems = normalizedItems.map((item) => {
          const product = productMap.get(item.id);

          const unitPriceCents = saleMoneyToCents(product.price.toString());

          const unitDepositCents = saleMoneyToCents(product.deposit.toString());

          const lineSubtotalCents = unitPriceCents * item.qty;
          const lineDepositCents = unitDepositCents * item.qty;

          subtotalCents += lineSubtotalCents;
          depositsCents += lineDepositCents;

          if (!product.zeroRated && product.taxable) {
            taxableCents += lineSubtotalCents;
          }

          return {
            product,
            quantity: item.qty,
            unitPriceCents,
            lineSubtotalCents,
            lineDepositCents,
            taxable: !product.zeroRated && product.taxable,
          };
        });

        // Match NexaPOS's current aggregate HST calculation.
        const taxCents = Math.round(taxableCents * 0.13);

        // Allocate aggregate tax to lines without losing a cent.
        let allocatedTaxCents = 0;

        const taxableLines = calculatedItems.filter((item) => item.taxable);

        const lastTaxableLine = taxableLines.at(-1);

        const saleItems = calculatedItems.map((item) => {
          let lineTaxCents = 0;

          if (item.taxable) {
            if (item === lastTaxableLine) {
              lineTaxCents = taxCents - allocatedTaxCents;
            } else {
              lineTaxCents = Math.round(item.lineSubtotalCents * 0.13);

              allocatedTaxCents += lineTaxCents;
            }
          }

          const lineTotalCents =
            item.lineSubtotalCents + item.lineDepositCents + lineTaxCents;

          return {
            productId: item.product.id,
            productName: item.product.name,
            sku: item.product.sku,
            barcode: item.product.barcode,
            department: item.product.department?.name ?? null,
            category: item.product.category?.name ?? null,

            quantity: item.quantity,
            unitPrice: centsToMoney(item.unitPriceCents),
            unitCost: item.product.cost,

            lineSubtotal: centsToMoney(item.lineSubtotalCents),
            lineTax: centsToMoney(lineTaxCents),
            lineDeposit: centsToMoney(item.lineDepositCents),
            lineTotal: centsToMoney(lineTotalCents),

            zeroRated: item.product.zeroRated,
            trackInventory: item.product.trackInventory,
          };
        });

        const baseTotalCents = subtotalCents + depositsCents + taxCents;

        // Validate all payment lines against the calculated sale total.
        const validatedPayments = validateSalePayments(
          payments,
          baseTotalCents,
        );

        const paymentMethods = [
          ...new Set(validatedPayments.map((payment) => payment.method)),
        ];

        const paymentMethod =
          paymentMethods.length === 1 ? paymentMethods[0] : "Mixed Tender";

        const creditSurchargeCents = validatedPayments.reduce(
          (sum, payment) => sum + payment.surchargeAmountCents,
          0,
        );

        const cashRoundingCents = validatedPayments.reduce(
          (sum, payment) => sum + payment.cashRoundingCents,
          0,
        );

        const totalTenderedCents = validatedPayments.reduce(
          (sum, payment) => sum + payment.amountTenderedCents,
          0,
        );

        const changeGivenCents = validatedPayments.reduce(
          (sum, payment) => sum + payment.changeGivenCents,
          0,
        );

        const totalChargedCents =
          baseTotalCents + creditSurchargeCents + cashRoundingCents;

        if (
          totalChargedCents <= 0 ||
          totalTenderedCents - changeGivenCents !== totalChargedCents
        ) {
          throw new Error("PAYMENT_TOTAL_MISMATCH");
        }

        // Build the complete financial snapshot.
        const salePayments = validatedPayments.map((payment) => ({
          id: payment.id,
          method: payment.method,

          // These are simulated sandbox payments, not terminal approvals.
          status: "Simulated",

          amountApplied: centsToMoney(payment.amountAppliedCents),

          amountTendered: centsToMoney(payment.amountTenderedCents),

          changeGiven: centsToMoney(payment.changeGivenCents),

          surchargeAmount: centsToMoney(payment.surchargeAmountCents),

          cashRounding: centsToMoney(payment.cashRoundingCents),
        }));

        // Check duplicate sale IDs before allocating a receipt.
        const existing = await tx.sale.findUnique({
          where: { id: saleId },
          include: {
            items: true,
            payments: true,
          },
        });

        if (existing) {
          const sameItems =
            JSON.stringify(
              existing.items
                .map((item) => ({
                  id: item.productId,
                  qty: item.quantity,
                }))
                .sort((a, b) => a.id.localeCompare(b.id)),
            ) === JSON.stringify(normalizedItems);

          const normalizePaymentsForComparison = (lines) =>
            lines
              .map((line) => ({
                id: line.id,
                method: line.method,
                applied: saleMoneyToCents(line.amountApplied.toString()),
                tendered: saleMoneyToCents(line.amountTendered.toString()),
                change: saleMoneyToCents(line.changeGiven.toString()),
                surcharge: saleMoneyToCents(line.surchargeAmount.toString()),
                rounding: Math.round(Number(line.cashRounding) * 100),
              }))
              .sort((a, b) => a.id.localeCompare(b.id));

          const samePayments =
            JSON.stringify(
              normalizePaymentsForComparison(existing.payments),
            ) === JSON.stringify(normalizePaymentsForComparison(salePayments));

          const sameDetails =
            existing.storeId === storeId &&
            existing.storeName === storeName &&
            existing.registerId === registerId &&
            existing.registerName === registerName &&
            existing.cashier === cashier &&
            existing.paymentMethod === paymentMethod &&
            saleMoneyToCents(existing.total.toString()) === totalChargedCents &&
            sameItems &&
            samePayments;

          if (!sameDetails) {
            throw new Error("SALE_DETAILS_CONFLICT");
          }

          return {
            alreadyRecorded: true,
            sale: existing,
          };
        }

        // Receipt allocation and financial persistence are atomic.
        const receiptNumber = await allocateReceiptNumber(
          tx,
          storeId,
          registerId,
        );

        const sale = await tx.sale.create({
          data: {
            id: saleId,
            receiptNumber,

            storeId,
            storeName,
            registerId,
            registerName,
            cashier,

            status: "COMPLETED",
            completedAt: new Date(),

            subtotal: centsToMoney(subtotalCents),
            tax: centsToMoney(taxCents),
            deposits: centsToMoney(depositsCents),

            baseTotal: centsToMoney(baseTotalCents),

            creditSurcharge: centsToMoney(creditSurchargeCents),

            cashRounding: centsToMoney(cashRoundingCents),

            total: centsToMoney(totalChargedCents),

            totalAmountApplied: centsToMoney(baseTotalCents),

            totalAmountTendered: centsToMoney(totalTenderedCents),

            changeGiven: centsToMoney(changeGivenCents),

            paymentMethod,

            items: {
              create: saleItems,
            },

            payments: {
              create: salePayments,
            },
          },

          include: {
            items: true,
            payments: true,
          },
        });

        return {
          alreadyRecorded: false,
          sale,
        };
      },
      {
        isolationLevel: "Serializable",
        maxWait: 5000,
        timeout: 10000,
      },
    );

    return res.status(result.alreadyRecorded ? 200 : 201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    const knownErrors = {
      INVALID_SALE_ITEMS: [400, "Invalid sale items."],
      INVALID_SALE_AMOUNT: [400, "Invalid financial amount."],
      INVALID_SALE_PAYMENTS: [400, "Invalid payment details."],

      INVENTORY_NOT_COMPLETED: [409, "Inventory processing has not completed."],

      INVENTORY_MISMATCH: [409, "Inventory does not match the sale."],

      PRODUCT_NOT_FOUND: [404, "A sale product was not found."],

      PAYMENT_TOTAL_MISMATCH: [409, "Payments do not match the sale total."],

      SALE_DETAILS_CONFLICT: [
        409,
        "This sale ID already exists with different details.",
      ],
    };

    if (knownErrors[error.message]) {
      const [status, message] = knownErrors[error.message];

      return res.status(status).json({ message });
    }

    if (error.code === "P2002" || error.code === "P2034") {
      return res.status(409).json({
        message:
          "Concurrent or duplicate sale detected. Verify the sale status.",
      });
    }

    console.error("Generalized sales creation failed:", error);

    return res.status(500).json({
      message: "Unable to save sale.",
    });
  }
});

// CHECK FINANCIAL SALE STATUS
// Read-only: does not create sales or modify inventory.
app.get("/api/sales/:saleId", async (req, res) => {
  try {
    const { saleId } = req.params;

    if (
      typeof saleId !== "string" ||
      !/^SALE-[A-Za-z0-9-]{8,95}$/.test(saleId)
    ) {
      return res.status(400).json({
        message: "Invalid sale ID.",
      });
    }

    const sale = await prisma.sale.findUnique({
      where: {
        id: saleId,
      },
      include: {
        items: true,
        payments: true,
      },
    });

    if (!sale) {
      return res.json({
        saleId,
        status: "NOT_FOUND",
        recorded: false,
      });
    }

    return res.json({
      saleId,
      status: sale.status,
      recorded: true,
      sale,
    });
  } catch (error) {
    console.error("Financial sale lookup failed:", error);

    return res.status(500).json({
      message: "Unable to verify financial sale status.",
    });
  }
});

// CREATE OR VERIFY REGISTER SESSION
// Sandbox only. Does not close registers or create Z Reports.
app.post("/api/register-sessions", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({
      success: false,
      message: "Sandbox register sessions are disabled in production.",
    });
  }

  try {
    const { storeId, registerId, openedAt, openingFloat } = req.body ?? {};

    if (
      typeof storeId !== "string" ||
      !storeId.trim() ||
      typeof registerId !== "string" ||
      !registerId.trim() ||
      storeId.length > 200 ||
      registerId.length > 200
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid store and register IDs are required.",
      });
    }

    const openedDate = new Date(openedAt);

    if (
      typeof openedAt !== "string" ||
      !Number.isFinite(openedDate.getTime()) ||
      openedDate.getTime() > Date.now()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid register opening timestamp is required.",
      });
    }

    if (!isValidSaleMoney(openingFloat)) {
      return res.status(400).json({
        success: false,
        message: "Invalid opening float.",
      });
    }

    const normalizedFloat = (saleMoneyToCents(openingFloat) / 100).toFixed(2);

    // Stable identifier for retries of the same register opening.
    const sessionId = createHash("sha256")
      .update(
        JSON.stringify([
          storeId.trim(),
          registerId.trim(),
          openedDate.toISOString(),
        ]),
      )
      .digest("hex");

    const existingSession = await prisma.registerSession.findUnique({
      where: { id: sessionId },
    });

    if (existingSession) {
      if (
        existingSession.storeId !== storeId.trim() ||
        existingSession.registerId !== registerId.trim() ||
        existingSession.openedAt.getTime() !== openedDate.getTime() ||
        Number(existingSession.openingFloat) !== Number(normalizedFloat)
      ) {
        return res.status(409).json({
          success: false,
          message: "Register session details conflict.",
        });
      }

      return res.json({
        success: true,
        alreadyExists: true,
        session: existingSession,
      });
    }

    // Avoid creating another open session for the same register.
    const openSession = await prisma.registerSession.findFirst({
      where: {
        storeId: storeId.trim(),
        registerId: registerId.trim(),
        status: "OPEN",
      },
    });

    if (openSession) {
      return res.status(409).json({
        success: false,
        message: "This register already has an open database session.",
      });
    }

    const session = await prisma.registerSession.create({
      data: {
        id: sessionId,
        storeId: storeId.trim(),
        registerId: registerId.trim(),
        openedAt: openedDate,
        openingFloat: normalizedFloat,
        status: "OPEN",
      },
    });

    return res.status(201).json({
      success: true,
      alreadyExists: false,
      session,
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: "Concurrent register session creation detected.",
      });
    }

    console.error("Register session creation failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create register session.",
    });
  }
});

// GET REGISTER SESSION
// Read-only: does not open or close a register.
app.get("/api/register-sessions/:sessionId", async (req, res) => {
  try {
    const { sessionId } = req.params;

    if (typeof sessionId !== "string" || !/^[a-f0-9]{64}$/.test(sessionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid register session ID.",
      });
    }

    const session = await prisma.registerSession.findUnique({
      where: { id: sessionId },
      include: {
        zReport: true,
      },
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Register session not found.",
      });
    }

    return res.json({
      success: true,
      session,
    });
  } catch (error) {
    console.error("Register session lookup failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve register session.",
    });
  }
});

// VALIDATE Z REPORT PREVIEW
// Read-only: does not create a Z Report or close a register.
app.post(
  "/api/register-sessions/:sessionId/validate-zreport",
  async (req, res) => {
    try {
      const { sessionId } = req.params;
      const { snapshot } = req.body ?? {};

      if (typeof sessionId !== "string" || !/^[a-f0-9]{64}$/.test(sessionId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid register session ID.",
        });
      }

      const session = await prisma.registerSession.findUnique({
        where: { id: sessionId },
        include: { zReport: true },
      });

      if (!session) {
        return res.status(404).json({
          success: false,
          message: "Register session not found.",
        });
      }

      if (session.status !== "OPEN" || session.zReport) {
        return res.status(409).json({
          success: false,
          message: "Register session is already finalized.",
        });
      }

      if (
        !snapshot ||
        typeof snapshot !== "object" ||
        Array.isArray(snapshot)
      ) {
        return res.status(400).json({
          success: false,
          message: "A valid Z Report snapshot is required.",
        });
      }

      if (
        snapshot.storeId !== session.storeId ||
        snapshot.registerId !== session.registerId ||
        new Date(snapshot.openedAt).getTime() !== session.openedAt.getTime() ||
        Number(snapshot.openingFloat) !== Number(session.openingFloat)
      ) {
        return res.status(409).json({
          success: false,
          message: "Z Report does not match the register session.",
        });
      }

      if (
        !Array.isArray(snapshot.transactions) ||
        snapshot.transactions.length === 0 ||
        snapshot.transactionCount !== snapshot.transactions.length
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid Z Report transaction count.",
        });
      }

      const saleIds = snapshot.transactions.map(
        (transaction) => transaction.id,
      );

      if (
        saleIds.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(saleIds).size !== saleIds.length
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid or duplicate sale IDs.",
        });
      }

      const openingTime = session.openedAt.getTime();
      const closingTime = new Date(snapshot.closedAt).getTime();

      if (
        !Number.isFinite(closingTime) ||
        closingTime < openingTime ||
        closingTime > Date.now()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid register closing timestamp.",
        });
      }

      for (const transaction of snapshot.transactions) {
        const transactionTime = new Date(transaction.date).getTime();

        if (
          transaction.storeId !== session.storeId ||
          transaction.registerId !== session.registerId ||
          !Number.isFinite(transactionTime) ||
          transactionTime < openingTime ||
          transactionTime > closingTime
        ) {
          return res.status(400).json({
            success: false,
            message: "Transaction does not belong to this register session.",
          });
        }
      }

      // Validate financial amounts before performing calculations.
      // Legacy transaction tax may contain up to four decimal places.
      const isValidReportAmount = (value, allowNegative = false) => {
        if (
          (typeof value !== "number" && typeof value !== "string") ||
          String(value).trim() === ""
        ) {
          return false;
        }

        const text = String(value).trim();

        if (!/^-?\d+(\.\d{1,4})?$/.test(text)) {
          return false;
        }

        const amount = Number(text);

        return (
          Number.isFinite(amount) &&
          Math.abs(amount) <= 9999999999.99 &&
          (allowNegative || amount >= 0)
        );
      };

      // Validate transaction financial fields.
      for (const transaction of snapshot.transactions) {
        if (
          !isValidReportAmount(transaction.subtotal, true) ||
          !isValidReportAmount(transaction.tax, true) ||
          !isValidReportAmount(transaction.deposits, true) ||
          !isValidReportAmount(transaction.total, true)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid transaction financial amounts.",
          });
        }
      }

      // Validate report-level financial fields.
      const requiredReportAmounts = [
        "openingFloat",
        "grossSales",
        "hstCollected",
        "bottleDeposits",
        "cashSales",
        "debitSales",
        "creditAppliedSales",
        "creditSales",
        "creditSurcharges",
        "giftCardSales",
        "expectedDrawerCash",
        "countedDrawerCash",
      ];

      for (const field of requiredReportAmounts) {
        if (!isValidReportAmount(snapshot[field])) {
          return res.status(400).json({
            success: false,
            message: `Invalid Z Report amount: ${field}.`,
          });
        }
      }

      // Signed values are permitted for rounding and variance.
      const signedReportAmounts = [
        "positiveCashRounding",
        "negativeCashRounding",
        "netCashRounding",
        "lottoSales",
        "lottoPayouts",
        "scratchSales",
        "scratchPayouts",
        "variance",
      ];

      for (const field of signedReportAmounts) {
        if (!isValidReportAmount(snapshot[field], true)) {
          return res.status(400).json({
            success: false,
            message: `Invalid Z Report amount: ${field}.`,
          });
        }
      }

      // Match NexaPOS legacy reporting: sum first, then round.
      const sumTransactionAmount = (field) =>
        Math.round(
          snapshot.transactions.reduce(
            (sum, transaction) => sum + Number(transaction[field] || 0),
            0,
          ) * 100,
        );

      const grossCents = sumTransactionAmount("subtotal");
      const taxCents = sumTransactionAmount("tax");
      const depositCents = sumTransactionAmount("deposits");

      const reportMoneyToCents = (value) => Math.round(Number(value) * 100);

      if (
        reportMoneyToCents(snapshot.grossSales) !== grossCents ||
        reportMoneyToCents(snapshot.hstCollected) !== taxCents ||
        reportMoneyToCents(snapshot.bottleDeposits) !== depositCents
      ) {
        return res.status(400).json({
          success: false,
          message: "Z Report financial totals do not match transactions.",
        });
      }

      // Verify all completed PostgreSQL sales for this register session.
      // Read-only: no database records are modified.
      const databaseSales = await prisma.sale.findMany({
        where: {
          storeId: session.storeId,
          registerId: session.registerId,
          status: "COMPLETED",
          completedAt: {
            gte: session.openedAt,
            lte: new Date(snapshot.closedAt),
          },
        },
        include: {
          items: true,
          payments: true,
        },
      });

      const snapshotSalesById = new Map(
        snapshot.transactions.map((transaction) => [
          transaction.id,
          transaction,
        ]),
      );

      for (const databaseSale of databaseSales) {
        const snapshotSale = snapshotSalesById.get(databaseSale.id);

        if (!snapshotSale) {
          return res.status(409).json({
            success: false,
            message:
              "A completed PostgreSQL sale is missing from the Z Report.",
          });
        }

        const amountsMatch = [
          ["subtotal", "subtotal"],
          ["tax", "tax"],
          ["deposits", "deposits"],
          ["total", "total"],
        ].every(
          ([snapshotField, databaseField]) =>
            Math.round(Number(snapshotSale[snapshotField]) * 100) ===
            Math.round(Number(databaseSale[databaseField]) * 100),
        );

        if (!amountsMatch) {
          return res.status(409).json({
            success: false,
            message: "Z Report sale amounts do not match PostgreSQL.",
          });
        }

        if (
          snapshotSale.storeId !== databaseSale.storeId ||
          snapshotSale.registerId !== databaseSale.registerId
        ) {
          return res.status(409).json({
            success: false,
            message: "Z Report sale register details do not match PostgreSQL.",
          });
        }
        // Verify PostgreSQL sale items against the Z Report snapshot.
        const snapshotItems = (snapshotSale.items || [])
          .map((item) => ({
            productId: item.databaseId || item.id,
            quantity: Number(item.qty),
            unitPriceCents: Math.round(Number(item.price) * 100),
          }))
          .sort((a, b) => a.productId.localeCompare(b.productId));

        const databaseItems = databaseSale.items
          .map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPriceCents: Math.round(Number(item.unitPrice) * 100),
          }))
          .sort((a, b) => a.productId.localeCompare(b.productId));

        if (JSON.stringify(snapshotItems) !== JSON.stringify(databaseItems)) {
          return res.status(409).json({
            success: false,
            message: "Z Report sale items do not match PostgreSQL.",
          });
        }

        // Verify PostgreSQL payment lines against the Z Report snapshot.
        const normalizePayments = (payments) =>
          payments
            .map((payment) => ({
              id: payment.id,
              method: payment.method,
              amountAppliedCents: Math.round(
                Number(payment.amountApplied) * 100,
              ),
              amountTenderedCents: Math.round(
                Number(payment.amountTendered) * 100,
              ),
              changeGivenCents: Math.round(
                Number(payment.changeGiven || 0) * 100,
              ),
              surchargeCents: Math.round(
                Number(payment.surchargeAmount || 0) * 100,
              ),
              cashRoundingCents: Math.round(
                Number(payment.cashRounding || 0) * 100,
              ),
            }))
            .sort((a, b) => a.id.localeCompare(b.id));

        if (
          JSON.stringify(normalizePayments(snapshotSale.payments || [])) !==
          JSON.stringify(normalizePayments(databaseSale.payments))
        ) {
          return res.status(409).json({
            success: false,
            message: "Z Report payment lines do not match PostgreSQL.",
          });
        }
      }

      // Identify legacy transactions without PostgreSQL Sale records.
      const databaseSaleIds = new Set(databaseSales.map((sale) => sale.id));

      const legacyTransactions = snapshot.transactions.filter(
        (transaction) => !databaseSaleIds.has(transaction.id),
      );

      console.log("Z REPORT LEGACY TRANSACTION CHECK", {
        sessionId,
        databaseSales: databaseSales.length,
        legacyTransactions: legacyTransactions.length,
        legacySaleIds: legacyTransactions.map((transaction) => transaction.id),
      });

      console.log("Z REPORT DATABASE RECONCILIATION", {
        sessionId,
        databaseSalesVerified: databaseSales.length,
        snapshotTransactions: snapshot.transactions.length,
      });

      // Recalculate report tender totals from transaction payment lines.
      const tenderTotals = {
        Cash: 0,
        Debit: 0,
        Credit: 0,
        "Gift Card": 0,
      };

      let creditSurchargeCents = 0;
      let mixedTenderCount = 0;

      for (const transaction of snapshot.transactions) {
        const paymentLines =
          Array.isArray(transaction.payments) && transaction.payments.length > 0
            ? transaction.payments
            : transaction.paymentMethod
              ? [
                  {
                    method: transaction.paymentMethod,
                    amountApplied:
                      transaction.baseTotal ??
                      transaction.unroundedTotal ??
                      transaction.total ??
                      0,
                    surchargeAmount: transaction.creditSurcharge || 0,
                  },
                ]
              : [];

        const methods = new Set();

        for (const payment of paymentLines) {
          if (!(payment.method in tenderTotals)) {
            return res.status(400).json({
              success: false,
              message: "Unsupported Z Report payment method.",
            });
          }

          const appliedCents = Math.round(Number(payment.amountApplied) * 100);
          const surchargeCents = Math.round(
            Number(payment.surchargeAmount || 0) * 100,
          );

          if (
            !Number.isSafeInteger(appliedCents) ||
            appliedCents < 0 ||
            !Number.isSafeInteger(surchargeCents) ||
            surchargeCents < 0
          ) {
            return res.status(400).json({
              success: false,
              message: "Invalid Z Report payment amount.",
            });
          }

          tenderTotals[payment.method] += appliedCents;

          if (payment.method === "Credit") {
            creditSurchargeCents += surchargeCents;
          }

          methods.add(payment.method);
        }

        if (methods.size > 1) {
          mixedTenderCount += 1;
        }
      }

      const matchesReportCents = (field, expectedCents) =>
        Math.round(Number(snapshot[field]) * 100) === expectedCents;

      if (
        !matchesReportCents("cashSales", tenderTotals.Cash) ||
        !matchesReportCents("debitSales", tenderTotals.Debit) ||
        !matchesReportCents("creditAppliedSales", tenderTotals.Credit) ||
        !matchesReportCents("giftCardSales", tenderTotals["Gift Card"]) ||
        !matchesReportCents("creditSurcharges", creditSurchargeCents) ||
        !matchesReportCents(
          "creditSales",
          tenderTotals.Credit + creditSurchargeCents,
        ) ||
        snapshot.mixedTenderTransactionCount !== mixedTenderCount
      ) {
        return res.status(400).json({
          success: false,
          message: "Z Report tender totals do not match transaction payments.",
        });
      }

      console.log("Z REPORT TENDER RECONCILIATION", {
        sessionId,
        cashCents: tenderTotals.Cash,
        debitCents: tenderTotals.Debit,
        creditAppliedCents: tenderTotals.Credit,
        giftCardCents: tenderTotals["Gift Card"],
        creditSurchargeCents,
        mixedTenderCount,
      });

      // Recalculate cash rounding from transaction snapshots.
      let positiveRounding = 0;
      let negativeRounding = 0;

      let lottoPayouts = 0;
      let scratchPayouts = 0;

      for (const transaction of snapshot.transactions) {
        const rounding = Number(transaction.cashRounding || 0);

        if (!Number.isFinite(rounding)) {
          return res.status(400).json({
            success: false,
            message: "Invalid transaction cash rounding.",
          });
        }

        if (rounding > 0) {
          positiveRounding += rounding;
        } else {
          negativeRounding += rounding;
        }

        for (const item of transaction.items || []) {
          const amount = Number(item.price || 0) * Number(item.qty || 0);

          if (item.type === "lotto-pay") {
            lottoPayouts += amount;
          }

          if (item.type === "scratch-pay") {
            scratchPayouts += amount;
          }
        }
      }

      const toCents = (amount) => Math.round(amount * 100);

      const netRounding = positiveRounding + negativeRounding;

      const expectedDrawerCents =
        toCents(session.openingFloat) +
        tenderTotals.Cash +
        toCents(netRounding) +
        toCents(lottoPayouts) +
        toCents(scratchPayouts);

      const countedDrawerCents = toCents(snapshot.countedDrawerCash);

      const varianceCents = countedDrawerCents - expectedDrawerCents;

      if (
        toCents(snapshot.positiveCashRounding) !== toCents(positiveRounding) ||
        toCents(snapshot.negativeCashRounding) !== toCents(negativeRounding) ||
        toCents(snapshot.netCashRounding) !== toCents(netRounding) ||
        toCents(snapshot.lottoPayouts) !== toCents(lottoPayouts) ||
        toCents(snapshot.scratchPayouts) !== toCents(scratchPayouts) ||
        toCents(snapshot.expectedDrawerCash) !== expectedDrawerCents ||
        toCents(snapshot.variance) !== varianceCents
      ) {
        return res.status(400).json({
          success: false,
          message: "Z Report cash reconciliation does not match transactions.",
        });
      }

      console.log("Z REPORT DRAWER RECONCILIATION", {
        sessionId,
        expectedDrawerCents,
        countedDrawerCents,
        varianceCents,
      });

      return res.json({
        success: true,
        valid: true,
        sessionId,
        transactionCount: saleIds.length,
        message: "Z Report preview validation passed.",
      });
    } catch (error) {
      console.error("Z Report preview validation failed:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to validate Z Report preview.",
      });
    }
  },
);

// NEW ENDPOINT STARTS HERE
// FINALIZE REGISTER SESSION AND CREATE Z REPORT
// FINALIZE REGISTER SESSION AND CREATE Z REPORT
// Sandbox implementation.
//
// The Z Report and register closure are committed atomically.
// A retry with the identical snapshot returns the existing report.
//
// IMPORTANT:
// All sale-writing paths must acquire the same register lock
// before this endpoint is enabled for actual closing.

// Reject stale Z Report snapshots.
// Completed sales after the proposed closing time must not be omitted.
const newerSaleCount = await tx.sale.count({
  where: {
    storeId: session.storeId,
    registerId: session.registerId,
    status: "COMPLETED",
    completedAt: {
      gt: new Date(snapshot.closedAt),
    },
  },
});

if (newerSaleCount > 0) {
  throw new Error("STALE_ZREPORT_SNAPSHOT");
}

app.post("/api/register-sessions/:sessionId/finalize", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({
      success: false,
      message: "Sandbox Z Report finalization is disabled in production.",
    });
  }

  const { sessionId } = req.params;
  const { snapshot } = req.body ?? {};

  if (!/^[a-f0-9]{64}$/.test(sessionId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid register session ID.",
    });
  }

  if (
    !snapshot ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot) ||
    !Array.isArray(snapshot.transactions)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid Z Report snapshot.",
    });
  }

  // Ignore display-only identifiers when calculating retry identity.
  const canonicalSnapshot = {
    ...snapshot,
  };

  delete canonicalSnapshot.id;
  delete canonicalSnapshot.generatedAt;

  const snapshotHash = createHash("sha256")
    .update(JSON.stringify(canonicalSnapshot))
    .digest("hex");

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Coordinate sale recording with Z Report finalization.
        await tx.$queryRaw`
  SELECT pg_advisory_xact_lock(
    hashtext(${storeId}),
    hashtext(${registerId})
  )
`;

        // Verify that this register has an active PostgreSQL session.
        const activeSession = await tx.registerSession.findFirst({
          where: {
            storeId,
            registerId,
            status: "OPEN",
          },
          orderBy: {
            openedAt: "desc",
          },
        });

        if (!activeSession) {
          throw new Error("REGISTER_SESSION_NOT_OPEN");
        }

        // A financial sale must belong to an open register session.
        if (activeSession.closedAt !== null) {
          throw new Error("REGISTER_SESSION_NOT_OPEN");
        }
        // Serialize finalization and cooperating sale writers
        // for the same store/register.
        const sessionReference = await tx.registerSession.findUnique({
          where: { id: sessionId },
          select: {
            storeId: true,
            registerId: true,
          },
        });

        if (!sessionReference) {
          throw new Error("SESSION_NOT_FOUND");
        }

        await tx.$queryRaw`
  SELECT pg_advisory_xact_lock(
    hashtext(${sessionReference.storeId}),
    hashtext(${sessionReference.registerId})
  )
`;

        const session = await tx.registerSession.findUnique({
          where: { id: sessionId },
          include: { zReport: true },
        });

        if (session.zReport) {
          if (session.zReport.snapshotHash !== snapshotHash) {
            throw new Error("FINALIZATION_CONFLICT");
          }

          return {
            alreadyFinalized: true,
            report: session.zReport,
          };
        }

        if (session.status !== "OPEN") {
          throw new Error("SESSION_NOT_OPEN");
        }

        const openingTime = session.openedAt.getTime();
        const closingTime = new Date(snapshot.closedAt).getTime();

        if (
          snapshot.storeId !== session.storeId ||
          snapshot.registerId !== session.registerId ||
          new Date(snapshot.openedAt).getTime() !== openingTime ||
          Number(snapshot.openingFloat) !== Number(session.openingFloat) ||
          !Number.isFinite(closingTime) ||
          closingTime < openingTime ||
          closingTime > Date.now()
        ) {
          throw new Error("SESSION_MISMATCH");
        }

        const transactions = snapshot.transactions;

        if (
          transactions.length === 0 ||
          transactions.length > 10000 ||
          snapshot.transactionCount !== transactions.length
        ) {
          throw new Error("INVALID_TRANSACTIONS");
        }

        const ids = transactions.map((transaction) => transaction.id);

        if (
          ids.some((id) => typeof id !== "string" || !id.trim()) ||
          new Set(ids).size !== ids.length
        ) {
          throw new Error("DUPLICATE_TRANSACTIONS");
        }

        const validMoney = (value, signed = false) => {
          if (
            (typeof value !== "number" && typeof value !== "string") ||
            !/^-?\d+(\.\d{1,4})?$/.test(String(value))
          ) {
            return false;
          }

          const amount = Number(value);

          return (
            Number.isFinite(amount) &&
            Math.abs(amount) <= 9999999999.99 &&
            (signed || amount >= 0)
          );
        };

        const cents = (value) => Math.round(Number(value) * 100);

        for (const transaction of transactions) {
          const time = new Date(transaction.date).getTime();

          if (
            transaction.storeId !== session.storeId ||
            transaction.registerId !== session.registerId ||
            !Number.isFinite(time) ||
            time < openingTime ||
            time > closingTime ||
            !validMoney(transaction.subtotal, true) ||
            !validMoney(transaction.tax, true) ||
            !validMoney(transaction.deposits, true) ||
            !validMoney(transaction.total, true) ||
            !validMoney(transaction.cashRounding ?? 0, true)
          ) {
            throw new Error("INVALID_TRANSACTIONS");
          }
        }

        const sumRounded = (field) =>
          cents(
            transactions.reduce(
              (sum, transaction) => sum + Number(transaction[field]),
              0,
            ),
          );

        if (
          !validMoney(snapshot.grossSales, true) ||
          !validMoney(snapshot.hstCollected, true) ||
          !validMoney(snapshot.bottleDeposits, true) ||
          cents(snapshot.grossSales) !== sumRounded("subtotal") ||
          cents(snapshot.hstCollected) !== sumRounded("tax") ||
          cents(snapshot.bottleDeposits) !== sumRounded("deposits")
        ) {
          throw new Error("FINANCIAL_MISMATCH");
        }

        // Retrieve all completed PostgreSQL sales within the session.
        const databaseSales = await tx.sale.findMany({
          where: {
            storeId: session.storeId,
            registerId: session.registerId,
            status: "COMPLETED",
            completedAt: {
              gte: session.openedAt,
              lte: new Date(snapshot.closedAt),
            },
          },
          include: {
            items: true,
            payments: true,
          },
        });

        const snapshotById = new Map(
          transactions.map((transaction) => [transaction.id, transaction]),
        );

        const normalizePayments = (payments) =>
          payments
            .map((payment) => ({
              id: payment.id,
              method: payment.method,
              applied: cents(payment.amountApplied),
              tendered: cents(payment.amountTendered),
              change: cents(payment.changeGiven ?? 0),
              surcharge: cents(payment.surchargeAmount ?? 0),
              rounding: cents(payment.cashRounding ?? 0),
            }))
            .sort((a, b) => a.id.localeCompare(b.id));

        for (const sale of databaseSales) {
          const transaction = snapshotById.get(sale.id);

          if (!transaction) {
            throw new Error("DATABASE_SALE_MISSING");
          }

          if (
            cents(transaction.subtotal) !== cents(sale.subtotal) ||
            cents(transaction.tax) !== cents(sale.tax) ||
            cents(transaction.deposits) !== cents(sale.deposits) ||
            cents(transaction.total) !== cents(sale.total)
          ) {
            throw new Error("DATABASE_SALE_MISMATCH");
          }

          const snapshotItems = (transaction.items || [])
            .map((item) => ({
              productId: item.databaseId || item.id,
              quantity: Number(item.qty),
              price: cents(item.price),
            }))
            .sort((a, b) => a.productId.localeCompare(b.productId));

          const databaseItems = sale.items
            .map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: cents(item.unitPrice),
            }))
            .sort((a, b) => a.productId.localeCompare(b.productId));

          if (
            JSON.stringify(snapshotItems) !== JSON.stringify(databaseItems) ||
            JSON.stringify(normalizePayments(transaction.payments || [])) !==
              JSON.stringify(normalizePayments(sale.payments))
          ) {
            throw new Error("DATABASE_SALE_MISMATCH");
          }
        }

        // Recalculate tender totals, including legacy payment fallback.
        const tenders = {
          Cash: 0,
          Debit: 0,
          Credit: 0,
          "Gift Card": 0,
        };

        let creditSurcharges = 0;
        let mixedTenderCount = 0;
        let positiveRounding = 0;
        let negativeRounding = 0;
        let lottoPayouts = 0;
        let scratchPayouts = 0;

        for (const transaction of transactions) {
          const payments =
            Array.isArray(transaction.payments) && transaction.payments.length
              ? transaction.payments
              : transaction.paymentMethod
                ? [
                    {
                      method: transaction.paymentMethod,
                      amountApplied:
                        transaction.baseTotal ??
                        transaction.unroundedTotal ??
                        transaction.total,
                      surchargeAmount: transaction.creditSurcharge ?? 0,
                    },
                  ]
                : [];

          const methods = new Set();

          for (const payment of payments) {
            if (
              !Object.hasOwn(tenders, payment.method) ||
              !validMoney(payment.amountApplied) ||
              !validMoney(payment.surchargeAmount ?? 0)
            ) {
              throw new Error("TENDER_MISMATCH");
            }

            tenders[payment.method] += cents(payment.amountApplied);

            if (payment.method === "Credit") {
              creditSurcharges += cents(payment.surchargeAmount ?? 0);
            }

            methods.add(payment.method);
          }

          if (methods.size > 1) mixedTenderCount++;

          const rounding = Number(transaction.cashRounding ?? 0);

          if (rounding >= 0) {
            positiveRounding += rounding;
          } else {
            negativeRounding += rounding;
          }

          for (const item of transaction.items || []) {
            const amount = Number(item.price ?? 0) * Number(item.qty ?? 0);

            if (!Number.isFinite(amount)) {
              throw new Error("INVALID_TRANSACTIONS");
            }

            if (item.type === "lotto-pay") lottoPayouts += amount;
            if (item.type === "scratch-pay") scratchPayouts += amount;
          }
        }

        const checks = [
          ["cashSales", tenders.Cash],
          ["debitSales", tenders.Debit],
          ["creditAppliedSales", tenders.Credit],
          ["giftCardSales", tenders["Gift Card"]],
          ["creditSurcharges", creditSurcharges],
          ["creditSales", tenders.Credit + creditSurcharges],
          ["positiveCashRounding", cents(positiveRounding)],
          ["negativeCashRounding", cents(negativeRounding)],
          ["netCashRounding", cents(positiveRounding + negativeRounding)],
          ["lottoPayouts", cents(lottoPayouts)],
          ["scratchPayouts", cents(scratchPayouts)],
        ];

        for (const [field, expected] of checks) {
          if (
            !validMoney(snapshot[field], true) ||
            cents(snapshot[field]) !== expected
          ) {
            throw new Error("TENDER_MISMATCH");
          }
        }

        if (snapshot.mixedTenderTransactionCount !== mixedTenderCount) {
          throw new Error("TENDER_MISMATCH");
        }

        const expectedCash =
          cents(session.openingFloat) +
          tenders.Cash +
          cents(positiveRounding + negativeRounding) +
          cents(lottoPayouts) +
          cents(scratchPayouts);

        if (!validMoney(snapshot.countedDrawerCash)) {
          throw new Error("CASH_MISMATCH");
        }

        if (
          cents(snapshot.expectedDrawerCash) !== expectedCash ||
          cents(snapshot.variance) !==
            cents(snapshot.countedDrawerCash) - expectedCash
        ) {
          throw new Error("CASH_MISMATCH");
        }

        // Legacy records are explicitly identified in the saved snapshot.
        const databaseIds = new Set(databaseSales.map((sale) => sale.id));

        const verifiedSnapshot = {
          ...snapshot,
          transactions: transactions.map((transaction) => ({
            ...transaction,
            source: databaseIds.has(transaction.id)
              ? "postgresql"
              : "legacy-local",
          })),
          legacyTransactionCount: transactions.filter(
            (transaction) => !databaseIds.has(transaction.id),
          ).length,
          postgresTransactionCount: databaseSales.length,
        };

        const report = await tx.zReport.create({
          data: {
            id: `Z-${sessionId}`,
            sessionId,
            storeId: session.storeId,
            registerId: session.registerId,
            openedAt: session.openedAt,
            closedAt: new Date(snapshot.closedAt),
            transactionCount: transactions.length,
            snapshot: verifiedSnapshot,
            snapshotHash,
          },
        });

        await tx.registerSession.update({
          where: { id: sessionId },
          data: {
            status: "CLOSED",
            closedAt: new Date(snapshot.closedAt),
          },
        });

        return {
          alreadyFinalized: false,
          report,
        };
      },
      {
        isolationLevel: "Serializable",
        maxWait: 10000,
        timeout: 30000,
      },
    );

    return res.status(result.alreadyFinalized ? 200 : 201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    const conflicts = new Set([
      "FINALIZATION_CONFLICT",
      "SESSION_NOT_OPEN",
      "SESSION_MISMATCH",
      "INVALID_TRANSACTIONS",
      "DUPLICATE_TRANSACTIONS",
      "FINANCIAL_MISMATCH",
      "DATABASE_SALE_MISSING",
      "DATABASE_SALE_MISMATCH",
      "TENDER_MISMATCH",
      "CASH_MISMATCH",
      "STALE_ZREPORT_SNAPSHOT",
    ]);

    if (error.message === "SESSION_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Register session not found.",
      });
    }

    if (
      conflicts.has(error.message) ||
      error.code === "P2002" ||
      error.code === "P2034"
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Z Report finalization failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to finalize Z Report.",
    });
  }
});

// Existing routes continue below.

// GET COMPLETED SALES FROM POSTGRESQL
// Read-only paginated retrieval.
app.get("/api/sales", async (req, res) => {
  try {
    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 100);

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters.",
      });
    }

    const where = {
      status: "COMPLETED",
    };

    const [total, sales] = await Promise.all([
      prisma.sale.count({ where }),

      prisma.sale.findMany({
        where,

        include: {
          items: true,
          payments: true,
        },

        orderBy: [{ createdAt: "desc" }, { id: "desc" }],

        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return res.json({
      success: true,
      sales,

      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
        hasMore: page * pageSize < total,
      },
    });
  } catch (error) {
    console.error("Failed to retrieve sales:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve sales.",
    });
  }
});

// Start backend
app.listen(PORT, "127.0.0.1", () => {
  console.log(`NexaPOS API running at http://localhost:${PORT}`);
});

import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "../generated/client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";

import { createHash, randomUUID } from "node:crypto";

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
  const { saleId, items } = req.body ?? {};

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

// CREATE SANDBOX CASH SALE RECORD
// Inventory must already be completed.
// This endpoint never processes a payment or deducts inventory.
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
    productId,
    quantity,
    amountApplied,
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
    !validText(cashier) ||
    !validText(productId) ||
    quantity !== 1 ||
    !isValidSaleMoney(amountApplied)
  ) {
    return res.status(400).json({
      message: "Invalid sandbox sale details.",
    });
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Prevent recording the same sale twice.
        const existing = await tx.sale.findUnique({
          where: { id: saleId },
          include: {
            items: true,
            payments: true,
          },
        });

        if (existing) {
          const sameRequest =
            existing.storeId === storeId &&
            existing.registerId === registerId &&
            existing.paymentMethod === "Cash" &&
            existing.items?.length === 1 &&
            existing.items[0]?.productId === productId &&
            existing.items[0]?.quantity === quantity &&
            saleMoneyToCents(existing.totalAmountApplied.toString()) ===
              saleMoneyToCents(amountApplied);

          if (!sameRequest) {
            throw new Error("SALE_DETAILS_CONFLICT");
          }

          return {
            alreadyRecorded: true,
            sale: existing,
          };
        }

        // Inventory must have been processed previously.
        const inventorySale = await tx.inventorySale.findUnique({
          where: { id: saleId },
        });

        if (!inventorySale || inventorySale.status !== "COMPLETED") {
          throw new Error("INVENTORY_NOT_COMPLETED");
        }

        const movements = await tx.inventoryMovement.findMany({
          where: { saleId },
        });

        if (
          movements.length !== 1 ||
          movements[0].productId !== productId ||
          movements[0].quantity !== -1 ||
          movements[0].type !== "SALE"
        ) {
          throw new Error("INVENTORY_MISMATCH");
        }

        // Verify the original inventory request fingerprint.
        const expectedHash = createHash("sha256")
          .update(JSON.stringify([{ id: productId, qty: 1 }]))
          .digest("hex");

        if (inventorySale.payloadHash !== expectedHash) {
          throw new Error("INVENTORY_MISMATCH");
        }

        const product = await tx.product.findUnique({
          where: { id: productId },
          include: {
            department: true,
            category: true,
          },
        });

        if (!product) {
          throw new Error("PRODUCT_NOT_FOUND");
        }

        // Sandbox calculation using the current product configuration.
        // Historical price snapshots will be supported in the full API.
        const subtotalCents = saleMoneyToCents(product.price.toString());
        const depositCents = saleMoneyToCents(product.deposit.toString());

        const taxCents = product.zeroRated
          ? 0
          : Math.round(subtotalCents * 0.13);

        const totalCents = subtotalCents + depositCents + taxCents;

        const cashTotalCents = Math.round(totalCents / 5) * 5;
        const appliedCents = saleMoneyToCents(amountApplied);

        if (appliedCents !== totalCents) {
          throw new Error("PAYMENT_TOTAL_MISMATCH");
        }

        const centsToMoney = (cents) => (cents / 100).toFixed(2);

        // Allocate receipt inside the same database transaction.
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
            deposits: centsToMoney(depositCents),

            baseTotal: centsToMoney(totalCents),
            creditSurcharge: "0.00",
            cashRounding: centsToMoney(cashTotalCents - totalCents),

            total: centsToMoney(cashTotalCents),
            totalAmountApplied: centsToMoney(appliedCents),
            totalAmountTendered: centsToMoney(cashTotalCents),
            changeGiven: "0.00",

            paymentMethod: "Cash",

            items: {
              create: [
                {
                  productId,
                  productName: product.name,
                  sku: product.sku,
                  barcode: product.barcode,
                  department: product.department?.name ?? null,
                  category: product.category?.name ?? null,

                  quantity: 1,
                  unitPrice: product.price,
                  unitCost: product.cost,

                  lineSubtotal: centsToMoney(subtotalCents),
                  lineTax: centsToMoney(taxCents),
                  lineDeposit: centsToMoney(depositCents),
                  lineTotal: centsToMoney(totalCents),

                  zeroRated: product.zeroRated,
                  trackInventory: product.trackInventory,
                },
              ],
            },

            payments: {
              create: [
                {
                  id: `PAY-${randomUUID()}`,
                  method: "Cash",
                  status: "Approved",

                  amountApplied: centsToMoney(appliedCents),
                  amountTendered: centsToMoney(cashTotalCents),
                  changeGiven: "0.00",
                  cashRounding: centsToMoney(cashTotalCents - totalCents),
                },
              ],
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
      SALE_DETAILS_CONFLICT:
        "This sale ID already exists with different transaction details.",
      INVENTORY_NOT_COMPLETED: "Inventory has not been completed.",
      INVENTORY_MISMATCH: "Inventory movements do not match this sale.",
      PRODUCT_NOT_FOUND: "Product was not found.",
      PAYMENT_TOTAL_MISMATCH: "Payment does not match the sale total.",
    };

    if (knownErrors[error.message]) {
      return res.status(409).json({
        message: knownErrors[error.message],
      });
    }

    if (error.code === "P2002" || error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent or duplicate sale detected. Verify sale status.",
      });
    }

    console.error("Sales creation failed:", error);

    return res.status(500).json({
      message: "Unable to save sale.",
    });
  }
});

// GET SALES FROM POSTGRESQL
app.get("/api/sales", async (req, res) => {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        items: true,
        payments: true,
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 100,
    });

    return res.json({
      success: true,
      sales,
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

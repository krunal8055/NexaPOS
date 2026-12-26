import "dotenv/config";
import { PrismaClient } from "../generated/client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { products } from "../../src/data/products.js";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

async function seedProducts() {
  console.log("Starting NexaPOS product import...");

  for (const product of products) {
    const departmentName = product.category || "Uncategorized";

    // Find or create department
    let department = await prisma.department.findFirst({
      where: { name: departmentName },
    });

    if (!department) {
      department = await prisma.department.create({
        data: {
          name: departmentName,
          active: true,
        },
      });
    }

    // Find or create category
    let category = await prisma.category.findFirst({
      where: {
        name: departmentName,
        departmentId: department.id,
      },
    });

    if (!category) {
      category = await prisma.category.create({
        data: {
          name: departmentName,
          departmentId: department.id,
          active: true,
        },
      });
    }

    // Preserve existing products using legacyId
    const existingProduct = await prisma.product.findUnique({
      where: {
        legacyId: product.id,
      },
    });

    if (existingProduct) {
      console.log(`Skipping existing product: ${product.name}`);
      continue;
    }

    await prisma.product.create({
      data: {
        legacyId: product.id,
        name: product.name,
        price: product.price,
        deposit: product.deposit || 0,
        taxable: !product.zeroRated,
        zeroRated: Boolean(product.zeroRated),
        restricted: Boolean(product.restricted),
        active: true,
        trackInventory: false,

        departmentId: department.id,
        categoryId: category.id,
      },
    });

    console.log(`Imported: ${product.name}`);
  }

  console.log("NexaPOS product import completed.");
}

seedProducts()
  .catch((error) => {
    console.error("Product import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

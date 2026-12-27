const API_URL = "http://localhost:3001";

export async function getPOSProducts() {
  const response = await fetch(`${API_URL}/api/products`);

  if (!response.ok) {
    throw new Error("Unable to load POS products.");
  }

  const databaseProducts = await response.json();

  if (!Array.isArray(databaseProducts)) {
    throw new Error("Invalid product catalog response.");
  }

  return databaseProducts
    .filter((product) => product.active === true)
    .map((product) => ({
      // Preserve database identity and original POS identity
      id: product.legacyId ?? product.id,
      databaseId: product.id,
      legacyId: product.legacyId,

      name: product.name,
      sku: product.sku || "",
      barcode: product.barcode || "",

      price: Number(product.price),
      cost:
        product.cost === null || product.cost === undefined
          ? null
          : Number(product.cost),

      deposit: Number(product.deposit || 0),

      category:
        product.category?.name || product.department?.name || "Uncategorized",

      department: product.department?.name || "Uncategorized",

      zeroRated: Boolean(product.zeroRated),
      restricted: Boolean(product.restricted),

      trackInventory: Boolean(product.trackInventory),
      active: Boolean(product.active),

      // Existing product tiles use emoji icons.
      icon: product.icon || "📦",
    }));
}

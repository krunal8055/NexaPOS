import { products as defaultProducts } from "../data/products";

const PRODUCT_STORAGE_KEY = "nexapos-product-catalog";

const cloneProduct = (product) => ({
  ...product,
});

export function getProducts() {
  try {
    const saved = localStorage.getItem(PRODUCT_STORAGE_KEY);

    if (saved !== null) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed)) {
        return parsed.map(cloneProduct);
      }
    }
  } catch (error) {
    console.error("Unable to load NexaPOS products:", error);
  }

  return defaultProducts.map(cloneProduct);
}

export function saveProducts(products) {
  if (!Array.isArray(products)) {
    throw new Error("Products must be an array.");
  }

  const catalog = products.map(cloneProduct);

  localStorage.setItem(PRODUCT_STORAGE_KEY, JSON.stringify(catalog));

  window.dispatchEvent(new Event("nexapos-products-updated"));

  return catalog;
}

export function addProduct(product) {
  const currentProducts = getProducts();

  const newProduct = {
    ...product,
    id: `PRODUCT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    active: product.active !== false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  saveProducts([...currentProducts, newProduct]);

  return newProduct;
}

export function updateProduct(productId, updates) {
  const currentProducts = getProducts();

  const updatedProducts = currentProducts.map((product) =>
    String(product.id) === String(productId)
      ? {
          ...product,
          ...updates,
          id: product.id,
          updatedAt: new Date().toISOString(),
        }
      : product,
  );

  saveProducts(updatedProducts);

  return updatedProducts.find(
    (product) => String(product.id) === String(productId),
  );
}

export function deactivateProduct(productId) {
  return updateProduct(productId, {
    active: false,
  });
}

export function activateProduct(productId) {
  return updateProduct(productId, {
    active: true,
  });
}

const API_BASE_URL = "http://localhost:3001";

// Retrieve completed sales from PostgreSQL.
// Retrieve all completed PostgreSQL sales using pagination.
// Read-only: does not modify sales, payments, or inventory.
export async function getSales() {
  const pageSize = 100;
  let page = 1;
  let totalPages = 1;

  const salesById = new Map();

  do {
    const response = await fetch(
      `${API_BASE_URL}/api/sales?page=${page}&pageSize=${pageSize}`,
    );

    if (!response.ok) {
      throw new Error(`Unable to retrieve sales page ${page}.`);
    }

    const result = await response.json();

    if (
      !result.success ||
      !Array.isArray(result.sales) ||
      !result.pagination ||
      !Number.isInteger(result.pagination.totalPages)
    ) {
      throw new Error(`Invalid sales response on page ${page}.`);
    }

    totalPages = result.pagination.totalPages;

    for (const sale of result.sales) {
      if (sale.id) {
        salesById.set(sale.id, sale);
      }
    }

    page += 1;
  } while (page <= totalPages);

  return [...salesById.values()];
}

// Save a sandbox sale using the existing backend API.
// This does not authorize payments or deduct inventory.
export async function createSale(saleData) {
  if (!saleData?.saleId) {
    throw new Error("Sale ID is required.");
  }

  const response = await fetch(`${API_BASE_URL}/api/sales`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(saleData),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.message || "Unable to save sale.");
  }

  if (!result.success || result.sale?.id !== saleData.saleId) {
    throw new Error("Sale confirmation does not match the request.");
  }

  return result;
}

// Convert a saved checkout snapshot into the Sales API request format.
// This function does not send requests or modify inventory.
export function buildSalePayload(snapshot) {
  if (
    !snapshot ||
    typeof snapshot.saleId !== "string" ||
    !snapshot.saleId ||
    !snapshot.storeId ||
    !snapshot.store ||
    !snapshot.registerId ||
    !snapshot.register ||
    !snapshot.cashier ||
    !Array.isArray(snapshot.cart) ||
    snapshot.cart.length === 0 ||
    !Array.isArray(snapshot.payments) ||
    snapshot.payments.length === 0
  ) {
    throw new Error("Invalid checkout snapshot for sales persistence.");
  }

  // The current Sales API supports ordinary catalog products only.
  if (snapshot.cart.some((item) => item.special)) {
    throw new Error(
      "Special-item sales are not supported by the Sales API yet.",
    );
  }

  const items = snapshot.cart.map((item) => {
    const productId = item.databaseId;

    if (
      typeof productId !== "string" ||
      !productId.trim() ||
      !Number.isInteger(item.qty) ||
      item.qty <= 0
    ) {
      throw new Error("Invalid product ID or quantity.");
    }

    return {
      id: productId,
      qty: item.qty,
    };
  });

  const payments = snapshot.payments.map((payment) => ({
    id: payment.id,
    method: payment.method,
    amountApplied: payment.amountApplied,
    amountTendered: payment.amountTendered,
    changeGiven: payment.changeGiven ?? 0,
    cashRounding: payment.cashRounding ?? 0,
    surchargeAmount: payment.surchargeAmount ?? 0,
  }));

  return {
    saleId: snapshot.saleId,

    storeId: snapshot.storeId,
    storeName: snapshot.store,

    registerId: snapshot.registerId,
    registerName: snapshot.register,

    cashier: snapshot.cashier,

    items,
    payments,
  };
}

// Check whether a financial sale already exists in PostgreSQL.
// Read-only: does not create payments, sales, or inventory movements.
export async function getSaleStatus(saleId) {
  if (typeof saleId !== "string" || !/^SALE-[A-Za-z0-9-]{8,95}$/.test(saleId)) {
    throw new Error("Invalid sale ID.");
  }

  const response = await fetch(
    `http://localhost:3001/api/sales/${encodeURIComponent(saleId)}`,
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.message || "Unable to verify financial sale.");
  }

  if (result.saleId !== saleId || typeof result.recorded !== "boolean") {
    throw new Error("Invalid financial sale status response.");
  }

  return result;
}

// Retrieve a PostgreSQL register session.
export async function getRegisterSession(sessionId) {
  const response = await fetch(
    `${API_BASE_URL}/api/register-sessions/${encodeURIComponent(sessionId)}`,
  );

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Unable to retrieve register session.");
  }

  return result.session;
}

// Finalize a Z Report in PostgreSQL.
export async function finalizeRegisterSession(sessionId, snapshot) {
  const response = await fetch(
    `${API_BASE_URL}/api/register-sessions/${encodeURIComponent(sessionId)}/finalize`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ snapshot }),
    },
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.success || !result.report) {
    throw new Error(result.message || "Unable to finalize Z Report.");
  }

  return result;
}

// Create or recover a PostgreSQL register session.
// Repeating the same request returns the existing session.
export async function createRegisterSession({
  storeId,
  registerId,
  openedAt,
  openingFloat,
}) {
  const response = await fetch(`${API_BASE_URL}/api/register-sessions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      storeId,
      registerId,
      openedAt,
      openingFloat,
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.success || !result.session?.id) {
    throw new Error(
      result.message || "Unable to create PostgreSQL register session.",
    );
  }

  return result.session;
}

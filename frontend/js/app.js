const API_BASE =  "https://trinatra-billing-api.onrender.com";;
const TOKEN_KEY = "trinatra_token";

const PAGE_META = {
  dashboard: {
    title: "Dashboard",
    subtitle: "Quick snapshot of your store today",
  },
  billing: {
    title: "New Bill",
    subtitle: "Add items and generate a customer invoice",
  },
  products: {
    title: "Products",
    subtitle: "Manage store items, pricing, and barcodes",
  },
  inventory: {
    title: "Inventory",
    subtitle: "Monitor stock levels and restock quickly",
  },
  history: {
    title: "Bill History",
    subtitle: "Search past invoices and print receipts",
  },
  reports: {
    title: "Sales Reports",
    subtitle: "Track daily, monthly, and payment-wise sales",
  },
};

// Auth state
let authMode = "login";
let currentToken = localStorage.getItem(TOKEN_KEY) || "";
let currentUser = null;

// Live state loaded from FastAPI + SQLite
let products = [];
let inventoryItems = [];
let bills = [];
let summary = {
  total_products: 0,
  low_stock_count: 0,
  total_bills: 0,
  total_revenue: 0,
  total_inventory_value: 0,
};

let cart = [];
let inventoryFilter = "all";

/* ---------- Helpers ---------- */

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso || "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthString() {
  return new Date().toISOString().slice(0, 7);
}

function showMessage(elementId, text, type = "") {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = text;
  el.className = `form-msg ${type}`.trim();
}

function setApiStatus(online, text) {
  const dot = document.getElementById("api-status-dot");
  const label = document.getElementById("api-status-text");
  if (dot) dot.style.background = online ? "#22c55e" : "#ef4444";
  if (label) label.textContent = text;
}

function showAuthScreen(message = "", type = "") {
  document.getElementById("auth-screen").hidden = false;
  document.getElementById("app-shell").hidden = true;
  showMessage("auth-msg", message, type);
}

function showAppShell(user) {
  currentUser = user;
  document.getElementById("sidebar-user-name").textContent = user.full_name || user.username;
  document.getElementById("sidebar-user-role").textContent = user.role || "admin";
  document.getElementById("auth-screen").hidden = true;
  document.getElementById("app-shell").hidden = false;
}

function logout(message = "") {
  currentToken = "";
  currentUser = null;
  cart = [];
  localStorage.removeItem(TOKEN_KEY);
  showAuthScreen(message, message ? "error" : "");
}

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (currentToken) {
    headers["Authorization"] = `Bearer ${currentToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
    logout("Session expired. Please sign in again.");
    throw new Error("Authentication required.");
  }

  if (!response.ok) {
    let errorDetail = `Request failed (${response.status})`;
    try {
      const errData = await response.json();
      if (errData.detail) errorDetail = errData.detail;
    } catch (_) {
      // keep default message
    }
    throw new Error(errorDetail);
  }

  return response.json();
}

function switchView(viewName) {
  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${viewName}`);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  const meta = PAGE_META[viewName];
  if (meta) {
    document.getElementById("page-title").textContent = meta.title;
    document.getElementById("page-subtitle").textContent = meta.subtitle;
  }

  const topCreateBtn = document.getElementById("topbar-create-bill");
  if (topCreateBtn) {
    topCreateBtn.hidden = viewName !== "dashboard";
  }
}

/* ---------- Auth UI ---------- */

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.authMode === mode);
  });
  document.getElementById("auth-fullname-wrap").hidden = mode !== "register";
  document.getElementById("auth-submit-btn").textContent =
    mode === "register" ? "Create Account" : "Sign In";
  showMessage("auth-msg", "");
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const username = document.getElementById("auth-username").value.trim();
  const password = document.getElementById("auth-password").value;
  const full_name = document.getElementById("auth-fullname").value.trim() || "Store Owner";

  const path = authMode === "register" ? "/auth/register" : "/auth/login";
  const body =
    authMode === "register" ? { username, full_name, password } : { username, password };

  try {
    const data = await apiFetch(path, {
      method: "POST",
      body: JSON.stringify(body),
    });

    currentToken = data.access_token;
    localStorage.setItem(TOKEN_KEY, currentToken);
    document.getElementById("auth-form").reset();
    showAppShell(data.user);
    await loadAllData();
  } catch (err) {
    showMessage("auth-msg", err.message, "error");
  }
}

async function bootstrapSession() {
  if (!currentToken) {
    showAuthScreen();
    return;
  }

  try {
    const user = await apiFetch("/auth/me");
    showAppShell(user);
    await loadAllData();
  } catch (_) {
    showAuthScreen();
  }
}

/* ---------- Load Live Data ---------- */

async function loadAllData() {
  try {
    await apiFetch("/health");
    const [prodData, invData, billData, summaryData] = await Promise.all([
      apiFetch("/products/"),
      apiFetch("/inventory/"),
      apiFetch("/billing/"),
      apiFetch("/reports/summary"),
    ]);

    products = prodData;
    inventoryItems = invData;
    bills = billData;
    summary = summaryData;

    setApiStatus(true, "Live API Connected");
    refreshAllViews();
    await loadPeriodReports();
  } catch (err) {
    setApiStatus(false, "API Offline");
  }
}

async function loadPeriodReports() {
  const dateInput = document.getElementById("report-date");
  const monthInput = document.getElementById("report-month");
  if (!dateInput || !monthInput) return;

  if (!dateInput.value) dateInput.value = todayDateString();
  if (!monthInput.value) monthInput.value = currentMonthString();

  try {
    const [daily, monthly] = await Promise.all([
      apiFetch(`/reports/daily?date=${encodeURIComponent(dateInput.value)}`),
      apiFetch(`/reports/monthly?month=${encodeURIComponent(monthInput.value)}`),
    ]);

    document.getElementById("rep-daily-bills").textContent = String(daily.total_bills);
    document.getElementById("rep-daily-revenue").textContent = formatINR(daily.total_revenue);
    document.getElementById("rep-daily-label").textContent = `Period: ${daily.period}`;

    document.getElementById("rep-monthly-bills").textContent = String(monthly.total_bills);
    document.getElementById("rep-monthly-revenue").textContent = formatINR(monthly.total_revenue);
    document.getElementById("rep-monthly-label").textContent = `Period: ${monthly.period}`;
  } catch (_) {
    // status dot already reflects connectivity
  }
}

/* ---------- Dashboard ---------- */

function updateDashboardStats() {
  document.getElementById("kpi-revenue").textContent = formatINR(summary.total_revenue);
  document.getElementById("kpi-bills").textContent = String(summary.total_bills);
  document.getElementById("kpi-products").textContent = String(summary.total_products);
  document.getElementById("kpi-inventory-value").textContent = formatINR(
    summary.total_inventory_value
  );

  const lowItems = inventoryItems.filter((item) => item.is_low_stock);
  const lowPillEl = document.getElementById("kpi-low-stock");
  const lowListEl = document.getElementById("low-stock-list");

  lowPillEl.textContent = `${summary.low_stock_count} low`;
  lowPillEl.classList.toggle("low", summary.low_stock_count > 0);

  if (lowItems.length === 0) {
    lowListEl.textContent = "All products are above their low-stock threshold.";
  } else {
    lowListEl.textContent = lowItems
      .map((item) => `${item.name} (${item.stock_quantity} ${item.unit} left)`)
      .join(" • ");
  }

  const recentBody = document.getElementById("recent-bills-body");
  if (bills.length === 0) {
    recentBody.innerHTML = `<tr><td colspan="4" class="empty-state">No bills yet.</td></tr>`;
    return;
  }

  recentBody.innerHTML = bills
    .slice(0, 5)
    .map(
      (b) => `
      <tr>
        <td><strong>${b.invoice_number}</strong></td>
        <td>${b.customer_name}</td>
        <td><span class="badge">${b.payment_method}</span></td>
        <td>${formatINR(b.total_amount)}</td>
      </tr>
    `
    )
    .join("");
}

/* ---------- Billing (POS) ---------- */

function loadProductDropdown() {
  const select = document.getElementById("bill-product");
  if (!select) return;

  if (products.length === 0) {
    select.innerHTML = `<option value="">No products available</option>`;
    return;
  }

  select.innerHTML = products
    .map(
      (p) =>
        `<option value="${p.id}">${p.name} — ₹${p.price}/${p.unit} (${p.stock_quantity} ${p.unit} left)</option>`
    )
    .join("");
}

function renderCart() {
  const body = document.getElementById("cart-body");
  const countEl = document.getElementById("cart-item-count");
  const totalEl = document.getElementById("cart-grand-total");
  if (!body || !countEl || !totalEl) return;

  if (cart.length === 0) {
    body.innerHTML = `<tr><td colspan="5" class="empty-state">No items added yet.</td></tr>`;
    countEl.textContent = "0";
    totalEl.textContent = "₹0.00";
    return;
  }

  let grandTotal = 0;
  body.innerHTML = cart
    .map((item, idx) => {
      const lineTotal = item.price * item.qty;
      grandTotal += lineTotal;
      return `
        <tr>
          <td><strong>${item.name}</strong></td>
          <td>${item.qty} ${item.unit}</td>
          <td>₹${item.price.toFixed(2)}</td>
          <td>${formatINR(lineTotal)}</td>
          <td><button class="remove-btn" data-remove="${idx}" aria-label="Remove">×</button></td>
        </tr>
      `;
    })
    .join("");

  countEl.textContent = String(cart.length);
  totalEl.textContent = formatINR(grandTotal);

  body.querySelectorAll("[data-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cart.splice(Number(btn.dataset.remove), 1);
      renderCart();
    });
  });
}

function addItemToCart() {
  const productId = Number(document.getElementById("bill-product").value);
  const qty = Number(document.getElementById("bill-qty").value);
  const product = products.find((p) => p.id === productId);

  if (!product) return;
  if (!qty || qty <= 0) {
    showMessage("billing-msg", "Please enter a valid quantity.", "error");
    return;
  }
  if (qty > product.stock_quantity) {
    showMessage(
      "billing-msg",
      `Only ${product.stock_quantity} ${product.unit} available in stock.`,
      "error"
    );
    return;
  }

  const existing = cart.find((item) => item.id === productId);
  if (existing) {
    if (existing.qty + qty > product.stock_quantity) {
      showMessage(
        "billing-msg",
        `Cannot exceed ${product.stock_quantity} ${product.unit} in stock.`,
        "error"
      );
      return;
    }
    existing.qty = Math.round((existing.qty + qty) * 1000) / 1000;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: product.price,
      unit: product.unit,
      qty,
    });
  }

  showMessage("billing-msg", `Added ${qty} ${product.unit} of ${product.name}.`, "success");
  renderCart();
}

async function generateLiveBill() {
  const customer_name =
    document.getElementById("bill-customer").value.trim() || "Walk-in Customer";
  const payment_method = document.getElementById("bill-payment").value;

  if (cart.length === 0) {
    showMessage("billing-msg", "Add at least one item before generating a bill.", "error");
    return;
  }

  try {
    const createdBill = await apiFetch("/billing/", {
      method: "POST",
      body: JSON.stringify({
        customer_name,
        payment_method,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.qty,
        })),
      }),
    });

    cart = [];
    document.getElementById("bill-customer").value = "";
    showMessage(
      "billing-msg",
      `Saved ${createdBill.invoice_number} for ${createdBill.customer_name} — ${formatINR(
        createdBill.total_amount
      )}.`,
      "success"
    );
    await loadAllData();
    openInvoiceModal(createdBill);
  } catch (err) {
    showMessage("billing-msg", err.message, "error");
  }
}

/* ---------- Products ---------- */

function renderProducts(query = "") {
  const body = document.getElementById("products-body");
  if (!body) return;

  const q = query.trim().toLowerCase();
  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.barcode || "").toLowerCase().includes(q)
  );

  if (filtered.length === 0) {
    body.innerHTML = `<tr><td colspan="7" class="empty-state">No matching products found.</td></tr>`;
    return;
  }

  body.innerHTML = filtered
    .map((p) => {
      const isLow = p.stock_quantity <= p.low_stock_threshold;
      return `
        <tr>
          <td><strong>${p.name}</strong></td>
          <td>${p.category}</td>
          <td class="mono">${p.barcode || "—"}</td>
          <td>₹${Number(p.price).toFixed(2)}/${p.unit}</td>
          <td>${p.stock_quantity} ${p.unit}</td>
          <td>
            <span class="status-pill ${isLow ? "low" : "ok"}">
              ${isLow ? "Low Stock" : "In Stock"}
            </span>
          </td>
          <td>
            <button class="remove-btn" data-delete-product="${p.id}" aria-label="Delete product">×</button>
          </td>
        </tr>
      `;
    })
    .join("");

  body.querySelectorAll("[data-delete-product]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.deleteProduct);
      try {
        await apiFetch(`/products/${id}`, { method: "DELETE" });
        cart = cart.filter((item) => item.id !== id);
        showMessage("product-msg", "Product deleted from database.", "success");
        await loadAllData();
      } catch (err) {
        showMessage("product-msg", err.message, "error");
      }
    });
  });
}

async function handleAddProduct(event) {
  event.preventDefault();

  const barcodeVal = document.getElementById("prod-barcode").value.trim();
  const payload = {
    name: document.getElementById("prod-name").value.trim(),
    category: document.getElementById("prod-category").value.trim(),
    price: Number(document.getElementById("prod-price").value),
    unit: document.getElementById("prod-unit").value,
    stock_quantity: Number(document.getElementById("prod-stock").value),
    low_stock_threshold: Number(document.getElementById("prod-threshold").value),
    barcode: barcodeVal || null,
  };

  try {
    const created = await apiFetch("/products/", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    document.getElementById("product-form").reset();
    document.getElementById("prod-threshold").value = "5";
    showMessage(
      "product-msg",
      `Saved "${created.name}" (${created.stock_quantity} ${created.unit}) to database.`,
      "success"
    );
    await loadAllData();
  } catch (err) {
    showMessage("product-msg", err.message, "error");
  }
}

/* ---------- Inventory ---------- */

function renderInventory() {
  const body = document.getElementById("inventory-body");
  if (!body) return;

  const lowItems = inventoryItems.filter((item) => item.is_low_stock);
  document.getElementById("inv-total-items").textContent = String(summary.total_products);
  document.getElementById("inv-low-count").textContent = String(summary.low_stock_count);
  document.getElementById("inv-stock-value").textContent = formatINR(
    summary.total_inventory_value
  );

  const list = inventoryFilter === "low" ? lowItems : inventoryItems;
  if (list.length === 0) {
    body.innerHTML = `<tr><td colspan="7" class="empty-state">No low-stock items right now.</td></tr>`;
    return;
  }

  body.innerHTML = list
    .map(
      (item) => `
      <tr>
        <td><strong>${item.name}</strong></td>
        <td>${item.category}</td>
        <td>${item.stock_quantity} ${item.unit}</td>
        <td>${item.low_stock_threshold} ${item.unit}</td>
        <td>${formatINR(item.stock_value)}</td>
        <td>
          <span class="status-pill ${item.is_low_stock ? "low" : "ok"}">
            ${item.is_low_stock ? "Low Stock" : "In Stock"}
          </span>
        </td>
        <td>
          <div class="stock-actions">
            <input type="number" class="stock-input" id="inv-qty-${item.product_id}" min="0" step="0.5" value="5" />
            <button type="button" class="btn-sm restock" data-restock="${item.product_id}">+ Restock</button>
            <button type="button" class="btn-sm adjust" data-adjust="${item.product_id}">Set</button>
          </div>
        </td>
      </tr>
    `
    )
    .join("");

  body.querySelectorAll("[data-restock]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.restock);
      const qty = Number(document.getElementById(`inv-qty-${id}`).value);
      if (isNaN(qty) || qty <= 0) {
        showMessage("inventory-msg", "Enter a positive quantity to restock.", "error");
        return;
      }
      try {
        const updated = await apiFetch(`/inventory/${id}/restock`, {
          method: "POST",
          body: JSON.stringify({ quantity: qty }),
        });
        showMessage(
          "inventory-msg",
          `Restocked ${updated.name} by ${qty} ${updated.unit} (now ${updated.stock_quantity} ${updated.unit}).`,
          "success"
        );
        await loadAllData();
      } catch (err) {
        showMessage("inventory-msg", err.message, "error");
      }
    });
  });

  body.querySelectorAll("[data-adjust]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.adjust);
      const newQty = Number(document.getElementById(`inv-qty-${id}`).value);
      if (isNaN(newQty) || newQty < 0) {
        showMessage("inventory-msg", "Enter a valid non-negative quantity to set.", "error");
        return;
      }
      try {
        const updated = await apiFetch(`/inventory/${id}/adjust`, {
          method: "PUT",
          body: JSON.stringify({ new_quantity: newQty }),
        });
        showMessage(
          "inventory-msg",
          `Adjusted ${updated.name} stock to ${updated.stock_quantity} ${updated.unit}.`,
          "success"
        );
        await loadAllData();
      } catch (err) {
        showMessage("inventory-msg", err.message, "error");
      }
    });
  });
}

/* ---------- Billing History & Receipt Modal ---------- */

function renderHistory() {
  const body = document.getElementById("history-body");
  if (!body) return;

  const query = (document.getElementById("history-search")?.value || "").trim().toLowerCase();
  const paymentFilter = document.getElementById("history-payment-filter")?.value || "all";

  const filtered = bills.filter((b) => {
    const matchesText =
      b.invoice_number.toLowerCase().includes(query) ||
      b.customer_name.toLowerCase().includes(query);
    const matchesPayment = paymentFilter === "all" || b.payment_method === paymentFilter;
    return matchesText && matchesPayment;
  });

  if (filtered.length === 0) {
    body.innerHTML = `<tr><td colspan="7" class="empty-state">No matching invoices found.</td></tr>`;
    return;
  }

  body.innerHTML = filtered
    .map(
      (b) => `
      <tr>
        <td><strong>${b.invoice_number}</strong></td>
        <td>${formatDate(b.created_at)}</td>
        <td>${b.customer_name}</td>
        <td><span class="badge">${b.payment_method}</span></td>
        <td>${b.items.length} item${b.items.length === 1 ? "" : "s"}</td>
        <td><strong>${formatINR(b.total_amount)}</strong></td>
        <td><button type="button" class="btn-sm restock" data-view-bill="${b.id}">View Receipt</button></td>
      </tr>
    `
    )
    .join("");

  body.querySelectorAll("[data-view-bill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = bills.find((b) => b.id === Number(btn.dataset.viewBill));
      if (found) openInvoiceModal(found);
    });
  });
}

function openInvoiceModal(bill) {
  const modal = document.getElementById("invoice-modal");
  if (!bill || !modal) return;

  document.getElementById("modal-invoice-title").textContent = bill.invoice_number;
  document.getElementById("modal-invoice-date").textContent = formatDate(bill.created_at);
  document.getElementById("modal-customer").textContent = bill.customer_name;
  document.getElementById("modal-payment").textContent = bill.payment_method;
  document.getElementById("modal-grand-total").textContent = formatINR(bill.total_amount);

  document.getElementById("modal-items-body").innerHTML = bill.items
    .map(
      (item) => `
      <tr>
        <td><strong>${item.product_name}</strong></td>
        <td>${item.quantity}</td>
        <td>₹${Number(item.unit_price).toFixed(2)}</td>
        <td>${formatINR(item.line_total)}</td>
      </tr>
    `
    )
    .join("");

  modal.hidden = false;
}

function closeInvoiceModal() {
  const modal = document.getElementById("invoice-modal");
  if (modal) modal.hidden = true;
}

/* ---------- Sales Reports ---------- */

function renderReportsSummary() {
  const avgBill = summary.total_bills > 0 ? summary.total_revenue / summary.total_bills : 0;

  document.getElementById("rep-total-revenue").textContent = formatINR(summary.total_revenue);
  document.getElementById("rep-total-bills").textContent = String(summary.total_bills);
  document.getElementById("rep-avg-bill").textContent = formatINR(avgBill);

  const breakdownEl = document.getElementById("payment-breakdown");
  const methods = ["UPI", "Cash", "Card"];
  breakdownEl.innerHTML = methods
    .map((method) => {
      const matched = bills.filter((b) => b.payment_method === method);
      const rev = matched.reduce((sum, b) => sum + b.total_amount, 0);
      const pct = summary.total_revenue > 0 ? Math.round((rev / summary.total_revenue) * 100) : 0;
      return `
        <div class="breakdown-item">
          <div class="breakdown-head">
            <span><strong>${method}</strong> · ${matched.length} bill${matched.length === 1 ? "" : "s"}</span>
            <span><strong>${formatINR(rev)}</strong> (${pct}%)</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function refreshAllViews() {
  const searchVal = document.getElementById("product-search")?.value || "";
  renderProducts(searchVal);
  renderInventory();
  renderHistory();
  renderReportsSummary();
  loadProductDropdown();
  renderCart();
  updateDashboardStats();
}

/* ---------- Event Wiring ---------- */

document.querySelectorAll(".auth-tab").forEach((tab) => {
  tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
});
document.getElementById("auth-form")?.addEventListener("submit", handleAuthSubmit);
document.getElementById("btn-logout")?.addEventListener("click", () => logout());

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
document.querySelectorAll("[data-jump]").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.jump));
});

document.getElementById("btn-add-item")?.addEventListener("click", addItemToCart);
document.getElementById("btn-clear-cart")?.addEventListener("click", () => {
  cart = [];
  renderCart();
  showMessage("billing-msg", "Cart cleared.");
});
document.getElementById("btn-generate-bill")?.addEventListener("click", generateLiveBill);

document.getElementById("product-form")?.addEventListener("submit", handleAddProduct);
document.getElementById("product-search")?.addEventListener("input", (e) => {
  renderProducts(e.target.value);
});

document.querySelectorAll("[data-inv-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    inventoryFilter = btn.dataset.invFilter;
    document.querySelectorAll("[data-inv-filter]").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderInventory();
  });
});

document.getElementById("history-search")?.addEventListener("input", renderHistory);
document.getElementById("history-payment-filter")?.addEventListener("change", renderHistory);

document.getElementById("report-date")?.addEventListener("change", loadPeriodReports);
document.getElementById("report-month")?.addEventListener("change", loadPeriodReports);

document.getElementById("btn-close-modal")?.addEventListener("click", closeInvoiceModal);
document.getElementById("btn-done-modal")?.addEventListener("click", closeInvoiceModal);
document.getElementById("btn-print-invoice")?.addEventListener("click", () => window.print());
document.getElementById("invoice-modal")?.addEventListener("click", (e) => {
  if (e.target.id === "invoice-modal") closeInvoiceModal();
});

// Start app
bootstrapSession();
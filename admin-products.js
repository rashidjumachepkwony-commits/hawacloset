(() => {
  "use strict";

  const apiBase = (
    window.HAWA_API_BASE ||
    "https://hawa-closet-worker.rashidjumachepkwony.workers.dev"
  ).replace(/\/+$/, "");
  const sessionKey = "hawa-closet-admin-session";
  const legacyBackupKey = "hawa_legacy_products_backup_v1";
  let refreshPromise = null;

  function readSession() {
    try {
      return JSON.parse(sessionStorage.getItem(sessionKey) || "null");
    } catch {
      return null;
    }
  }

  function writeSession(session) {
    sessionStorage.setItem(sessionKey, JSON.stringify(session));
  }

  async function refreshSession() {
    if (refreshPromise) return refreshPromise;
    const current = readSession();
    if (!current?.refresh_token) {
      sessionStorage.removeItem(sessionKey);
      return false;
    }

    refreshPromise = fetch(`${apiBase}/api/admin/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    })
      .then(async (result) => {
        if (!result.ok) {
          sessionStorage.removeItem(sessionKey);
          return false;
        }
        writeSession(await result.json());
        return true;
      })
      .catch(() => {
        sessionStorage.removeItem(sessionKey);
        return false;
      })
      .finally(() => {
        refreshPromise = null;
      });
    return refreshPromise;
  }

  async function request(path, options = {}, retry = true) {
    const headers = new Headers(options.headers || {});
    const session = readSession();
    if (session?.access_token) {
      headers.set("Authorization", `Bearer ${session.access_token}`);
    }
    const result = await fetch(`${apiBase}${path}`, {
      ...options,
      headers,
    });

    if (result.status === 401 && retry && session?.refresh_token) {
      if (await refreshSession()) return request(path, options, false);
      throw new Error("Your session expired. Please sign in again.");
    }

    if (!result.ok) {
      let message = `Request failed (${result.status})`;
      try {
        const body = await result.json();
        if (typeof body.error === "string") message = body.error;
      } catch {
        // Keep the HTTP status message when the server response is not JSON.
      }
      if (result.status === 401) sessionStorage.removeItem(sessionKey);
      throw new Error(message);
    }
    return result.status === 204 ? null : result.json();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function showLogin(target, onSuccess) {
    const overlay = target.id === "hcsOverlay";
    target.innerHTML = `
      <div class="${overlay ? "modal" : "admin-login"}" style="${overlay ? "width:min(440px,100%)" : ""}">
        <div class="eyebrow">HAWA CLOSET · SECURE OWNER ACCESS</div>
        <h2>Sign in to manage products</h2>
        <p>Use the business email account authorized for the store.</p>
        <form id="cloudAdminLogin">
          <label>Email address<input class="field" name="email" type="email" autocomplete="username" required></label>
          <label>Password<input class="field" name="password" type="password" autocomplete="current-password" required></label>
          <button class="btn" type="submit">Sign in</button>
          <p id="cloudAdminError" role="alert"></p>
        </form>
      </div>`;
    if (overlay) {
      target.classList.add("show");
      document.body.style.overflow = "hidden";
    }

    const form = target.querySelector("#cloudAdminLogin");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const error = target.querySelector("#cloudAdminError");
      button.disabled = true;
      error.textContent = "";
      try {
        const values = new FormData(form);
        const result = await request(
          "/api/admin/login",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: values.get("email"),
              password: values.get("password"),
            }),
          },
          false,
        );
        writeSession(result);
        await loadProducts();
        onSuccess();
      } catch (reason) {
        error.textContent =
          reason instanceof Error ? reason.message : "Could not sign in.";
      } finally {
        button.disabled = false;
      }
    });
  }

  function normalizeProduct(row) {
    return {
      id: Number(row.id),
      name: row.name,
      category: row.category,
      audience: row.audience,
      price: Number(row.price),
      oldPrice: Number(row.old_price || 0),
      discount: Number(row.discount || 0),
      stock: Number(row.stock || 0),
      sizes: Array.isArray(row.sizes) ? row.sizes : [],
      colours: Array.isArray(row.colours) ? row.colours : [],
      description: row.description || "",
      image: row.image_url || "",
      featured: Boolean(row.featured),
      created: Date.parse(row.created_at) || Date.now(),
    };
  }

  async function loadProducts() {
    const rows = await request("/api/products", {}, false);
    if (!Array.isArray(rows)) throw new Error("The product catalogue response was invalid.");
    const storedProducts = localStorage.getItem("hawa_products_v1");
    if (storedProducts && !localStorage.getItem(legacyBackupKey)) {
      const localProducts = JSON.parse(storedProducts);
      if (Array.isArray(localProducts) && localProducts.length) {
        localStorage.setItem(
          legacyBackupKey,
          JSON.stringify({ savedAt: new Date().toISOString(), products: localProducts }),
        );
      }
    }
    products = rows.map(normalizeProduct);
    save();
    renderProducts();
    updateCounts();
    return products;
  }

  function currentProduct(id) {
    return products.find((product) => String(product.id) === String(id));
  }

  function downloadLegacyBackup() {
    const backup = localStorage.getItem(legacyBackupKey);
    if (!backup) return;
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
    link.href = objectUrl;
    link.download = "hawa-closet-previous-local-products.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  function isBusinessSuiteOpen() {
    return Boolean(document.querySelector("#hcsOverlay.show"));
  }

  function showProductList() {
    if (isBusinessSuiteOpen()) {
      window.HawaClosetSuite.open();
      return;
    }
    window.renderAdmin("products");
  }

  function productEditor(id) {
    if (!readSession()?.access_token) {
      showLogin(document.getElementById("hcsOverlay")?.classList.contains("show")
        ? document.getElementById("hcsOverlay")
        : document.getElementById("adminContent"), () => productEditor(id));
      return;
    }

    const product = currentProduct(id) || {
      name: "",
      category: "Women",
      audience: "Women",
      price: "",
      oldPrice: 0,
      discount: 0,
      stock: 0,
      sizes: [],
      colours: [],
      description: "",
      image: "",
      featured: false,
    };
    const panel = isBusinessSuiteOpen()
      ? document.getElementById("hcsContent")
      : document.getElementById("adminPanel");
    if (!panel) return;

    panel.innerHTML = `
      <div class="hcs-panel">
        ${localStorage.getItem(legacyBackupKey)
          ? `<p class="full notice">Your previous browser-only product catalogue has been preserved on this device. <button class="hcs-link" type="button" id="downloadLegacyProducts">Download its backup</button></p>`
          : ""}
        <div class="hcs-panelhead">
          <h3>${id ? "Edit product" : "Add a product"}</h3>
          <span>Changes appear in the online store</span>
        </div>
        <form id="cloudProductForm" class="hcs-form hcs-form2">
          <label>Product name *
            <input name="name" maxlength="120" required value="${escapeHtml(product.name)}"
              placeholder="Quality Track Suit – 3pc Set">
          </label>
          <label>Category *
            <select name="category" required>
              ${["Women", "Men", "Kids", "Dresses", "Tops", "Trousers", "Shoes", "Accessories", "Beauty"]
                .map((category) => `<option ${product.category === category ? "selected" : ""}>${category}</option>`)
                .join("")}
            </select>
          </label>
          <label>Audience
            <select name="audience">
              ${["Women", "Men", "Kids", "Unisex"]
                .map((audience) => `<option ${product.audience === audience ? "selected" : ""}>${audience}</option>`)
                .join("")}
            </select>
          </label>
          <label>Price (KSh) *
            <input name="price" type="number" min="1" step="1" required value="${escapeHtml(product.price)}">
          </label>
          <label>Previous price (optional)
            <input name="oldPrice" type="number" min="0" step="1" value="${escapeHtml(product.oldPrice)}">
          </label>
          <label>Discount (%)
            <input name="discount" type="number" min="0" max="99" step="1" value="${escapeHtml(product.discount)}">
          </label>
          <label>Stock quantity
            <input name="stock" type="number" min="0" step="1" value="${escapeHtml(product.stock)}">
          </label>
          <label>Sizes (comma-separated)
            <input name="sizes" maxlength="500" value="${escapeHtml(product.sizes.join(", "))}"
              placeholder="4XL, 5XL, 6XL, 7XL">
          </label>
          <label>Colours or colour options
            <input name="colours" maxlength="500" value="${escapeHtml(product.colours.join(", "))}"
              placeholder="Black, Navy, Grey, Red">
          </label>
          <label class="full">Product photo ${id ? "(leave empty to keep current photo)" : "*"}
            <input id="cloudProductImage" name="image" type="file"
              accept="image/jpeg,image/png,image/webp" ${id ? "" : "required"}>
            <small>JPEG, PNG or WebP; maximum 5 MB. Photos are uploaded to Supabase Storage.</small>
          </label>
          <img id="cloudProductPreview" class="full" alt="Product photo preview"
            src="${escapeHtml(product.image)}"
            style="display:${product.image ? "block" : "none"};width:130px;height:150px;object-fit:cover;border-radius:10px">
          <label class="full">Description *
            <textarea name="description" rows="4" maxlength="2000" required
              placeholder="Describe the material, fit, set contents and other details.">${escapeHtml(product.description)}</textarea>
          </label>
          <label class="full"><span>
            <input type="checkbox" name="featured" ${product.featured ? "checked" : ""}> Feature this product
          </span></label>
          <p class="full hcs-muted">For example: price KSh 3,500; sizes 4XL, 5XL, 6XL, 7XL; list the four colour names; description “Quality 3-piece tracksuit set.” Enter actual colours and stock rather than guessing.</p>
          <p class="full" id="cloudProductError" role="alert"></p>
          <div class="full hcs-actions">
            <button class="btn" type="submit">Save product</button>
            <button class="btn outline" type="button" id="cancelCloudProduct">Cancel</button>
          </div>
        </form>
      </div>`;

    const form = panel.querySelector("#cloudProductForm");
    panel.querySelector("#downloadLegacyProducts")?.addEventListener("click", downloadLegacyBackup);
    const imageInput = form.querySelector("#cloudProductImage");
    imageInput.addEventListener("change", () => {
      const image = imageInput.files?.[0];
      if (!image) return;
      const preview = panel.querySelector("#cloudProductPreview");
      preview.src = URL.createObjectURL(image);
      preview.style.display = "block";
    });
    panel.querySelector("#cancelCloudProduct").addEventListener("click", showProductList);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const error = panel.querySelector("#cloudProductError");
      const button = form.querySelector('button[type="submit"]');
      error.textContent = "";
      button.disabled = true;
      try {
        const values = new FormData(form);
        const payload = {
          name: String(values.get("name")).trim(),
          category: values.get("category"),
          audience: values.get("audience"),
          price: Number(values.get("price")),
          oldPrice: Number(values.get("oldPrice") || 0),
          discount: Number(values.get("discount") || 0),
          stock: Number(values.get("stock") || 0),
          sizes: String(values.get("sizes") || "").split(",").map((value) => value.trim()).filter(Boolean),
          colours: String(values.get("colours") || "").split(",").map((value) => value.trim()).filter(Boolean),
          description: String(values.get("description")).trim(),
          featured: values.has("featured"),
        };
        const body = new FormData();
        body.set("product", JSON.stringify(payload));
        const image = imageInput.files?.[0];
        if (image) body.set("image", image);
        const saved = await request(
          id ? `/api/products/${encodeURIComponent(id)}` : "/api/products",
          { method: id ? "PUT" : "POST", body },
        );
        const normalized = normalizeProduct(saved);
        if (id) {
          products = products.map((item) => String(item.id) === String(id) ? normalized : item);
        } else {
          products.unshift(normalized);
        }
        save();
        renderProducts();
        updateCounts();
        if (typeof window.toast === "function") window.toast("Product saved to the online store.");
        showProductList();
      } catch (reason) {
        error.textContent = reason instanceof Error ? reason.message : "Could not save product.";
      } finally {
        button.disabled = false;
      }
    });
  }

  async function deleteProduct(id) {
    if (!confirm("Delete this product and its uploaded photo from the online store?")) return;
    try {
      await request(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" });
      products = products.filter((product) => String(product.id) !== String(id));
      cart = cart.filter((item) => String(item.id) !== String(id));
      wishlist = wishlist.filter((item) => String(item) !== String(id));
      save();
      renderProducts();
      updateCounts();
      showProductList();
      if (typeof window.toast === "function") window.toast("Product deleted.");
    } catch (reason) {
      if (typeof window.toast === "function") {
        window.toast(reason instanceof Error ? reason.message : "Could not delete product.");
      }
    }
  }

  window.HawaProductAdmin = { login: (onSuccess, surface) => {
    let target;
    if (surface === "suite") {
      target = document.getElementById("hcsOverlay");
      target.classList.add("show");
      document.body.style.overflow = "hidden";
    } else {
      target = document.querySelector("#hcsOverlay.show")
        ? document.getElementById("hcsOverlay")
        : document.getElementById("adminContent");
    }
    showLogin(target, onSuccess);
  } };
  window.downloadLegacyProductBackup = downloadLegacyBackup;
  window.adminLogin = () => window.HawaProductAdmin.login(() => window.renderAdmin("products"));
  window.productEditor = productEditor;
  window.saveProduct = (event, id) => {
    event.preventDefault();
    productEditor(id);
  };
  window.deleteProduct = deleteProduct;

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("#hcsLogout")) {
      sessionStorage.removeItem(sessionKey);
      return;
    }
    const button = target?.closest("[data-action='new-product'], [data-edit-product], [data-delete-product]");
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    if (button.hasAttribute("data-delete-product")) {
      void deleteProduct(button.getAttribute("data-delete-product"));
    } else {
      productEditor(button.getAttribute("data-edit-product"));
    }
  }, true);

  void loadProducts().catch((error) => {
    console.error("Could not load the cloud product catalogue", error);
  });
})();

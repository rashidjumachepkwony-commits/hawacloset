interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_EMAILS?: string;
  ALLOWED_ORIGINS?: string;
}

interface ProductInput {
  name: string;
  category: string;
  audience: string;
  price: number;
  oldPrice: number;
  discount: number;
  stock: number;
  sizes: string[];
  colours: string[];
  description: string;
  featured: boolean;
}

const productColumns =
  "id,name,category,audience,price,old_price,discount,stock,sizes,colours,description,image_url,featured,created_at";
const allowedCategories = new Set([
  "Women",
  "Men",
  "Kids",
  "Dresses",
  "Tops",
  "Trousers",
  "Shoes",
  "Accessories",
  "Beauty",
]);
const allowedAudiences = new Set(["Women", "Men", "Kids", "Unisex"]);
const allowedImageTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);
const maxImageBytes = 5 * 1024 * 1024;
async function validImageFile(file: File): Promise<boolean> {
  if (!allowedImageTypes.has(file.type) || file.size < 1 || file.size > maxImageBytes) {
    return false;
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (file.type === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return (
    file.type === "image/webp" &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  );
}
const defaultOrigins = new Set([
  "https://hawacloset.pages.dev",
  "https://hawacloset.startechafrica.co.ke",
  "http://localhost:8788",
  "http://127.0.0.1:8788",
]);

function response(
  body: unknown,
  status: number,
  origin: string | null,
  allowedOrigin: boolean,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  });
  if (origin && allowedOrigin) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

function configured(env: Env): env is Env & {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
} {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

function serviceConfigured(env: Env): env is Env & {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
} {
  return Boolean(
    configured(env) &&
      env.SUPABASE_SERVICE_ROLE_KEY &&
      env.ADMIN_EMAILS?.trim(),
  );
}

function adminEmails(env: Env): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

function supabaseUrl(env: Env, path: string): URL {
  return new URL(`${env.SUPABASE_URL!.replace(/\/+$/, "")}${path}`);
}

async function supabaseUser(
  token: string,
  env: Env & { SUPABASE_URL: string; SUPABASE_ANON_KEY: string },
): Promise<{ email: string } | null> {
  const result = await fetch(supabaseUrl(env, "/auth/v1/user"), {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!result.ok) return null;

  const user: unknown = await result.json();
  if (
    typeof user !== "object" ||
    user === null ||
    !("email" in user) ||
    typeof user.email !== "string"
  ) {
    return null;
  }
  return { email: user.email };
}

async function requireAdmin(
  request: Request,
  env: Env,
): Promise<{ email: string } | null> {
  if (!configured(env)) return null;
  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;

  try {
    const user = await supabaseUser(token, env);
    if (!user || !adminEmails(env).has(user.email.toLowerCase())) return null;
    return user;
  } catch (error) {
    console.error(
      "Admin identity verification failed",
      error instanceof Error ? error.message : "Unknown fetch error",
    );
    return null;
  }
}

function productInput(value: unknown): ProductInput | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const list = (item: unknown, limit: number): string[] | null => {
    if (!Array.isArray(item) || item.length > limit) return null;
    if (
      !item.every(
        (entry) => typeof entry === "string" && entry.trim().length <= 50,
      )
    ) {
      return null;
    }
    return item.map((entry) => (entry as string).trim()).filter(Boolean);
  };
  const number = (item: unknown, min: number, max: number): number | null => {
    if (typeof item !== "number" || !Number.isInteger(item)) return null;
    return item >= min && item <= max ? item : null;
  };

  if (
    typeof record.name !== "string" ||
    !record.name.trim() ||
    record.name.trim().length > 120 ||
    typeof record.category !== "string" ||
    !allowedCategories.has(record.category) ||
    typeof record.audience !== "string" ||
    !allowedAudiences.has(record.audience) ||
    typeof record.description !== "string" ||
    record.description.length > 2000 ||
    typeof record.featured !== "boolean"
  ) {
    return null;
  }

  const price = number(record.price, 1, 2_000_000_000);
  const oldPrice = number(record.oldPrice, 0, 2_000_000_000);
  const discount = number(record.discount, 0, 99);
  const stock = number(record.stock, 0, 1_000_000);
  const sizes = list(record.sizes, 30);
  const colours = list(record.colours, 30);
  if (
    price === null ||
    oldPrice === null ||
    discount === null ||
    stock === null ||
    sizes === null ||
    colours === null
  ) {
    return null;
  }

  return {
    name: record.name.trim(),
    category: record.category,
    audience: record.audience,
    price,
    oldPrice,
    discount,
    stock,
    sizes,
    colours,
    description: record.description.trim(),
    featured: record.featured,
  };
}

function supabaseHeaders(env: Env & {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}): Headers {
  return new Headers({
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  });
}

async function uploadProductImage(
  file: File,
  env: Env & {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
  },
): Promise<{ path: string; url: string } | null> {
  const extension = allowedImageTypes.get(file.type);
  if (!extension || !(await validImageFile(file))) return null;

  const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}${extension}`;
  const upload = await fetch(
    supabaseUrl(
      env,
      `/storage/v1/object/product-images/${path
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
    ),
    {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": file.type,
        "Cache-Control": "public, max-age=31536000, immutable",
        "x-upsert": "false",
      },
      body: file,
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!upload.ok) {
    console.error("Supabase image upload failed", upload.status);
    return null;
  }

  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  const publicPath = path
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return {
    path,
    url: `${base}/storage/v1/object/public/product-images/${publicPath}`,
  };
}

async function removeProductImage(
  imageUrl: unknown,
  env: Env & {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
  },
): Promise<void> {
  if (typeof imageUrl !== "string") return;
  try {
    const source = new URL(imageUrl);
    const base = new URL(env.SUPABASE_URL);
    const prefix = "/storage/v1/object/public/product-images/";
    if (source.origin !== base.origin || !source.pathname.startsWith(prefix)) return;

    const path = decodeURIComponent(source.pathname.slice(prefix.length));
    if (!path || path.includes("..")) return;
    const result = await fetch(supabaseUrl(env, "/storage/v1/object/product-images"), {
      method: "DELETE",
      headers: supabaseHeaders(env),
      body: JSON.stringify({ prefixes: [path] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) console.error("Supabase image cleanup failed", result.status);
  } catch (error) {
    console.error(
      "Supabase image cleanup failed",
      error instanceof Error ? error.message : "Unknown cleanup error",
    );
  }
}

async function getProduct(
  id: string,
  env: Env & {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
  },
): Promise<Record<string, unknown> | null> {
  const endpoint = supabaseUrl(env, "/rest/v1/products");
  endpoint.searchParams.set("id", `eq.${id}`);
  endpoint.searchParams.set("select", productColumns);
  endpoint.searchParams.set("limit", "1");
  const result = await fetch(endpoint, { headers: supabaseHeaders(env) });
  if (!result.ok) return null;
  const rows: unknown = await result.json();
  return Array.isArray(rows) && typeof rows[0] === "object" && rows[0] !== null
    ? (rows[0] as Record<string, unknown>)
    : null;
}

async function handleProductWrite(
  request: Request,
  id: string | null,
  env: Env,
): Promise<Response> {
  if (!serviceConfigured(env)) {
    return new Response(
      JSON.stringify({ error: "Product management is not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const existing = id ? await getProduct(id, env) : null;
  if (id && !existing) {
    return new Response(JSON.stringify({ error: "Product not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (request.method === "DELETE") {
    const endpoint = supabaseUrl(env, "/rest/v1/products");
    endpoint.searchParams.set("id", `eq.${id}`);
    const deleted = await fetch(endpoint, {
      method: "DELETE",
      headers: supabaseHeaders(env),
      signal: AbortSignal.timeout(10_000),
    });
    if (!deleted.ok) {
      console.error("Supabase product delete failed", deleted.status);
      return new Response(JSON.stringify({ error: "Could not delete product" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }
    await removeProductImage(existing?.image_url, env);
    return new Response(null, { status: 204 });
  }

  const length = Number(request.headers.get("Content-Length") ?? "0");
  if (length > maxImageBytes + 100_000) {
    return new Response(JSON.stringify({ error: "Image must be 5 MB or smaller" }), {
      status: 413,
      headers: { "Content-Type": "application/json" },
    });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid product form data" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const rawProduct = form.get("product");
  if (typeof rawProduct !== "string") {
    return new Response(JSON.stringify({ error: "Product details are required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawProduct);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid product details" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const product = productInput(parsed);
  if (!product) {
    return new Response(JSON.stringify({ error: "Check the product details" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const imageField = form.get("image");
  const imageFile = imageField instanceof File && imageField.size ? imageField : null;
  if (imageField instanceof File && imageFile) {
    if (!(await validImageFile(imageFile))) {
      return new Response(
        JSON.stringify({ error: "Use a valid JPEG, PNG, or WebP image up to 5 MB" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
  }
  if (!existing && !imageFile) {
    return new Response(JSON.stringify({ error: "Upload a product image" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let uploaded: { path: string; url: string } | null = null;
  if (imageFile) {
    try {
      uploaded = await uploadProductImage(imageFile, env);
    } catch (error) {
      console.error(
        "Supabase image upload request failed",
        error instanceof Error ? error.message : "Unknown upload error",
      );
    }
    if (!uploaded) {
      return new Response(JSON.stringify({ error: "Could not upload product image" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  const row = {
    name: product.name,
    category: product.category,
    audience: product.audience,
    price: product.price,
    old_price: product.oldPrice,
    discount: product.discount,
    stock: product.stock,
    sizes: product.sizes,
    colours: product.colours,
    description: product.description,
    image_url: uploaded?.url ?? existing?.image_url ?? null,
    featured: product.featured,
  };
  const endpoint = supabaseUrl(env, "/rest/v1/products");
  endpoint.searchParams.set("select", productColumns);
  if (id) {
    endpoint.searchParams.set("id", `eq.${id}`);
  }
  const headers = supabaseHeaders(env);
  headers.set("Prefer", "return=representation");
  const result = await fetch(endpoint, {
    method: id ? "PATCH" : "POST",
    headers,
    body: JSON.stringify(row),
    signal: AbortSignal.timeout(15_000),
  });
  if (!result.ok) {
    console.error("Supabase product save failed", result.status);
    if (uploaded) await removeProductImage(uploaded.url, env);
    return new Response(JSON.stringify({ error: "Could not save product details" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  const rows: unknown = await result.json();
  if (!Array.isArray(rows) || !rows[0]) {
    if (uploaded) await removeProductImage(uploaded.url, env);
    return new Response(JSON.stringify({ error: "Product was not saved" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (uploaded && existing?.image_url) {
    await removeProductImage(existing.image_url, env);
  }
  return new Response(JSON.stringify(rows[0]), {
    status: id ? 200 : 201,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowedOrigins = new Set([
      ...defaultOrigins,
      ...(env.ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    ]);
    const allowedOrigin = !origin || allowedOrigins.has(origin);

    if (!allowedOrigin) {
      return response({ error: "Origin not allowed" }, 403, origin, false);
    }
    if (request.method === "OPTIONS") {
      const headers = new Headers({
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      });
      if (origin) headers.set("Access-Control-Allow-Origin", origin);
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      return response(
        {
          status: "ok",
          supabaseConfigured: configured(env),
          productManagementConfigured: serviceConfigured(env),
        },
        200,
        origin,
        allowedOrigin,
      );
    }

    if (url.pathname === "/api/admin/login" && request.method === "POST") {
      if (!configured(env) || !env.ADMIN_EMAILS?.trim()) {
        return response(
          { error: "Admin sign-in is not configured" },
          503,
          origin,
          allowedOrigin,
        );
      }

      let credentials: unknown;
      try {
        const text = await request.text();
        if (text.length > 8_000) {
          return response({ error: "Request is too large" }, 413, origin, allowedOrigin);
        }
        credentials = JSON.parse(text);
      } catch {
        return response({ error: "Invalid sign-in request" }, 400, origin, allowedOrigin);
      }
      if (
        typeof credentials !== "object" ||
        credentials === null ||
        !("email" in credentials) ||
        !("password" in credentials) ||
        typeof credentials.email !== "string" ||
        typeof credentials.password !== "string" ||
        credentials.email.length > 254 ||
        credentials.password.length > 256 ||
        !adminEmails(env).has(credentials.email.trim().toLowerCase())
      ) {
        return response({ error: "Invalid email or password" }, 401, origin, allowedOrigin);
      }

      try {
        const result = await fetch(
          supabaseUrl(env, "/auth/v1/token?grant_type=password"),
          {
            method: "POST",
            headers: {
              apikey: env.SUPABASE_ANON_KEY!,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: credentials.email.trim(),
              password: credentials.password,
            }),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!result.ok) {
          return response(
            { error: "Invalid email or password" },
            401,
            origin,
            allowedOrigin,
          );
        }
        const session: unknown = await result.json();
        if (
          typeof session !== "object" ||
          session === null ||
          !("access_token" in session) ||
          typeof session.access_token !== "string" ||
          !("refresh_token" in session) ||
          typeof session.refresh_token !== "string" ||
          !("user" in session) ||
          typeof session.user !== "object" ||
          session.user === null ||
          !("email" in session.user) ||
          typeof session.user.email !== "string" ||
          !adminEmails(env).has(session.user.email.toLowerCase())
        ) {
          return response({ error: "Could not start admin session" }, 502, origin, allowedOrigin);
        }
        return response(
          {
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            expires_in:
              "expires_in" in session && typeof session.expires_in === "number"
                ? session.expires_in
                : 3600,
          },
          200,
          origin,
          allowedOrigin,
        );
      } catch (error) {
        console.error(
          "Supabase admin sign-in failed",
          error instanceof Error ? error.message : "Unknown auth error",
        );
        return response({ error: "Sign-in service is unavailable" }, 502, origin, allowedOrigin);
      }
    }

    if (url.pathname === "/api/admin/refresh" && request.method === "POST") {
      if (!configured(env) || !env.ADMIN_EMAILS?.trim()) {
        return response({ error: "Admin sign-in is not configured" }, 503, origin, allowedOrigin);
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return response({ error: "Invalid session request" }, 400, origin, allowedOrigin);
      }
      if (
        typeof body !== "object" ||
        body === null ||
        !("refresh_token" in body) ||
        typeof body.refresh_token !== "string" ||
        body.refresh_token.length > 2_000
      ) {
        return response({ error: "Invalid session request" }, 400, origin, allowedOrigin);
      }
      try {
        const refreshed = await fetch(
          supabaseUrl(env, "/auth/v1/token?grant_type=refresh_token"),
          {
            method: "POST",
            headers: {
              apikey: env.SUPABASE_ANON_KEY!,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ refresh_token: body.refresh_token }),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!refreshed.ok) {
          return response({ error: "Session expired. Please sign in again." }, 401, origin, allowedOrigin);
        }
        const session: unknown = await refreshed.json();
        if (
          typeof session !== "object" ||
          session === null ||
          !("access_token" in session) ||
          typeof session.access_token !== "string" ||
          !("refresh_token" in session) ||
          typeof session.refresh_token !== "string"
        ) {
          return response({ error: "Could not refresh admin session" }, 502, origin, allowedOrigin);
        }
        const user = await supabaseUser(session.access_token, env);
        if (!user || !adminEmails(env).has(user.email.toLowerCase())) {
          return response({ error: "Admin access is not allowed" }, 403, origin, allowedOrigin);
        }
        return response(
          { access_token: session.access_token, refresh_token: session.refresh_token },
          200,
          origin,
          allowedOrigin,
        );
      } catch (error) {
        console.error(
          "Supabase admin refresh failed",
          error instanceof Error ? error.message : "Unknown auth error",
        );
        return response({ error: "Session refresh is unavailable" }, 502, origin, allowedOrigin);
      }
    }

    if (url.pathname === "/api/products" && request.method === "GET") {
      if (!configured(env)) {
        return response({ error: "Product service is not configured" }, 503, origin, allowedOrigin);
      }
      const endpoint = supabaseUrl(env, "/rest/v1/products");
      endpoint.searchParams.set("select", productColumns);
      endpoint.searchParams.set("order", "featured.desc,created_at.desc");
      endpoint.searchParams.set("limit", "100");
      try {
        const result = await fetch(endpoint, {
          headers: {
            apikey: env.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          },
          signal: AbortSignal.timeout(10_000),
        });
        if (!result.ok) {
          console.error("Supabase product list failed", result.status);
          return response({ error: "Product service is temporarily unavailable" }, 502, origin, allowedOrigin);
        }
        return response(await result.json(), 200, origin, allowedOrigin);
      } catch (error) {
        console.error(
          "Supabase product request failed",
          error instanceof Error ? error.message : "Unknown fetch error",
        );
        return response({ error: "Product service is temporarily unavailable" }, 502, origin, allowedOrigin);
      }
    }

    const productId = url.pathname.match(/^\/api\/products\/(\d+)$/)?.[1] ?? null;
    if (
      (url.pathname === "/api/products" && request.method === "POST") ||
      (productId &&
        ["PUT", "DELETE"].includes(request.method))
    ) {
      if (!await requireAdmin(request, env)) {
        return response({ error: "Admin sign-in required" }, 401, origin, allowedOrigin);
      }
      try {
        const result = await handleProductWrite(request, productId, env);
        const headers = new Headers(result.headers);
        headers.set("Vary", "Origin");
        headers.set("X-Content-Type-Options", "nosniff");
        if (origin) headers.set("Access-Control-Allow-Origin", origin);
        return new Response(result.body, { status: result.status, headers });
      } catch (error) {
        console.error(
          "Product management request failed",
          error instanceof Error ? error.message : "Unknown error",
        );
        return response({ error: "Product service is temporarily unavailable" }, 502, origin, allowedOrigin);
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return response({ error: "Not found" }, 404, origin, allowedOrigin);
    }
    return response({ error: "Not found" }, 404, origin, allowedOrigin);
  },
};

export default worker;

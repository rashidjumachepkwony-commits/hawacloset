interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  ALLOWED_ORIGINS?: string;
}

const productColumns =
  "id,name,category,audience,price,old_price,discount,stock,sizes,colours,description,image_url,featured,created_at";

function jsonResponse(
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

  if (origin && allowedOrigin) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return new Response(JSON.stringify(body), { status, headers });
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowedOrigins = new Set(
      (env.ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    const allowedOrigin = !origin || allowedOrigins.has(origin);

    if (!allowedOrigin) {
      return jsonResponse({ error: "Origin not allowed" }, 403, origin, false);
    }

    if (request.method === "OPTIONS") {
      const headers = new Headers({
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      });

      if (origin) {
        headers.set("Access-Control-Allow-Origin", origin);
      }

      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse(
        {
          status: "ok",
          supabaseConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
        },
        200,
        origin,
        allowedOrigin,
      );
    }

    if (url.pathname === "/api/products" && request.method === "GET") {
      if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
        return jsonResponse(
          { error: "Product service is not configured" },
          503,
          origin,
          allowedOrigin,
        );
      }

      const endpoint = new URL(
        `${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/products`,
      );
      endpoint.searchParams.set("select", productColumns);
      endpoint.searchParams.set("order", "featured.desc,created_at.desc");
      endpoint.searchParams.set("limit", "100");

      try {
        const response = await fetch(endpoint, {
          headers: {
            apikey: env.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          },
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          return jsonResponse(
            { error: "Product service is temporarily unavailable" },
            502,
            origin,
            allowedOrigin,
          );
        }

        return jsonResponse(await response.json(), 200, origin, allowedOrigin);
      } catch (error) {
        console.error(
          "Supabase product request failed",
          error instanceof Error ? error.message : "Unknown fetch error",
        );
        return jsonResponse(
          { error: "Product service is temporarily unavailable" },
          502,
          origin,
          allowedOrigin,
        );
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not found" }, 404, origin, allowedOrigin);
    }

    return jsonResponse({ error: "Not found" }, 404, origin, allowedOrigin);
  },
};

export default worker;
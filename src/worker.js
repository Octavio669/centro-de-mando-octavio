export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Expose only whether a server-side GEMINI_API_KEY secret is configured (never the key itself)
    if (url.pathname === "/api/config" && request.method === "GET") {
      const serverKeyConfigured = Boolean(env && env.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim().length > 10);
      return Response.json(
        { serverKeyConfigured, model: "gemini-3.5-flash-lite" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Secure edge proxy for Gemini 3.5 Flash-Lite when GEMINI_API_KEY is configured in Cloudflare
    if (url.pathname === "/api/gemini" && request.method === "POST") {
      const apiKey = env && env.GEMINI_API_KEY ? String(env.GEMINI_API_KEY).trim() : "";
      if (!apiKey) {
        return Response.json(
          { error: { message: "GEMINI_API_KEY no configurada en las variables de entorno del Worker." } },
          { status: 400 }
        );
      }

      try {
        const body = await request.json();
        const payload = body && body.payload ? body.payload : body;
        const model = "gemini-3.5-flash-lite";
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          }
        );

        const text = await upstream.text();
        return new Response(text, {
          status: upstream.status,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });
      } catch (err) {
        return Response.json(
          { error: { message: err && err.message ? err.message : "Error de conexión en Worker proxy" } },
          { status: 500 }
        );
      }
    }

    // Serve static assets from ./public
    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Assets binding not configured", { status: 500 });
  }
};

import { generateVapidKeys, sendWebPush } from "./webpush.js";

const STORE_KEYS = {
  VAPID: "vapid_keys",
  SUBSCRIPTIONS: "push_subscriptions",
  REMINDERS: "scheduled_reminders"
};

/**
 * SQLite-backed Durable Object for strongly consistent Web Push storage
 * (works automatically on Cloudflare Workers Free Plan via new_sqlite_classes).
 */
export class PushStoreDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const key = url.searchParams.get("key") || "";
    if (!key) return Response.json({ error: "Missing key" }, { status: 400 });

    if (request.method === "GET") {
      const value = await this.state.storage.get(key);
      return Response.json({ value: value ?? null });
    }

    if (request.method === "PUT") {
      const body = await request.json();
      await this.state.storage.put(key, body.value);
      return Response.json({ ok: true });
    }

    if (request.method === "DELETE") {
      await this.state.storage.delete(key);
      return Response.json({ ok: true });
    }

    return new Response("Method Not Allowed", { status: 405 });
  }
}

/**
 * Unified persistent storage adapter:
 * - Uses Cloudflare KV (`env.PUSH_KV`) if bound in Cloudflare Dashboard / wrangler.jsonc
 * - Otherwise uses built-in Durable Object (`env.PUSH_STORE`) with zero manual setup
 */
function createStore(env) {
  if (env && env.PUSH_KV && typeof env.PUSH_KV.get === "function") {
    return {
      backend: "kv",
      async getJson(key, fallback) {
        const val = await env.PUSH_KV.get(key, { type: "json" });
        return val === null || val === undefined ? fallback : val;
      },
      async putJson(key, value) {
        await env.PUSH_KV.put(key, JSON.stringify(value));
      }
    };
  }

  if (env && env.PUSH_STORE && typeof env.PUSH_STORE.idFromName === "function") {
    const stub = env.PUSH_STORE.get(env.PUSH_STORE.idFromName("octavio-primary"));
    return {
      backend: "durable_object",
      async getJson(key, fallback) {
        const res = await stub.fetch(new Request(`https://push-store.internal/?key=${encodeURIComponent(key)}`));
        if (!res.ok) return fallback;
        const data = await res.json();
        return data.value === null || data.value === undefined ? fallback : data.value;
      },
      async putJson(key, value) {
        await stub.fetch(new Request(`https://push-store.internal/?key=${encodeURIComponent(key)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ value })
        }));
      }
    };
  }

  return null;
}

async function getOrCreateVapidConfig(env, store) {
  const envPub = env && env.VAPID_PUBLIC_KEY ? String(env.VAPID_PUBLIC_KEY).trim() : "";
  const envPriv = env && env.VAPID_PRIVATE_KEY ? String(env.VAPID_PRIVATE_KEY).trim() : "";
  const subject = env && env.VAPID_SUBJECT ? String(env.VAPID_SUBJECT).trim() : "mailto:octavio@centro-de-mando.app";

  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv, subject, source: "env" };
  }

  if (!store) return null;
  let stored = await store.getJson(STORE_KEYS.VAPID, null);
  if (!stored || !stored.publicKey || !stored.privateKey) {
    stored = await generateVapidKeys();
    await store.putJson(STORE_KEYS.VAPID, stored);
  }
  return { publicKey: stored.publicKey, privateKey: stored.privateKey, subject, source: store.backend };
}

function isValidSubscription(sub) {
  return Boolean(
    sub &&
    typeof sub.endpoint === "string" &&
    sub.endpoint.startsWith("https://") &&
    sub.keys &&
    typeof sub.keys.p256dh === "string" &&
    typeof sub.keys.auth === "string" &&
    sub.keys.p256dh.length >= 40 &&
    sub.keys.auth.length >= 16
  );
}

async function dispatchToSubscriptions(subscriptions, payloadObj, vapidConfig) {
  const expiredEndpoints = new Set();
  const details = [];
  let sent = 0;
  let failed = 0;

  for (const item of subscriptions) {
    const sub = item.subscription || item;
    if (!isValidSubscription(sub)) continue;
    try {
      const res = await sendWebPush(sub, payloadObj, vapidConfig, 86400);
      if (res.ok) {
        sent++;
        details.push({ endpointHost: new URL(sub.endpoint).host, ok: true, status: res.status });
      } else {
        failed++;
        if (res.expired) expiredEndpoints.add(sub.endpoint);
        details.push({ endpointHost: new URL(sub.endpoint).host, ok: false, status: res.status, error: res.error });
      }
    } catch (err) {
      failed++;
      details.push({ endpointHost: "unknown", ok: false, error: err && err.message ? err.message : "Error de envío" });
    }
  }

  return { sent, failed, expiredEndpoints, details };
}

async function processDueReminders(env) {
  const store = createStore(env);
  if (!store) return { checked: 0, sent: 0 };

  const reminders = await store.getJson(STORE_KEYS.REMINDERS, []);
  if (!Array.isArray(reminders) || reminders.length === 0) return { checked: 0, sent: 0 };

  const now = Date.now();
  const graceMs = 15000;
  const due = reminders.filter((r) => r && r.status === "pendiente" && Number.isFinite(Date.parse(r.fireAtIso)) && Date.parse(r.fireAtIso) <= now + graceMs);

  if (due.length === 0) return { checked: reminders.length, sent: 0 };

  let subscriptions = await store.getJson(STORE_KEYS.SUBSCRIPTIONS, []);
  if (!Array.isArray(subscriptions)) subscriptions = [];
  const vapid = await getOrCreateVapidConfig(env, store);

  let totalSent = 0;
  const allExpired = new Set();

  for (const rem of due) {
    if (subscriptions.length === 0 || !vapid) {
      rem.status = "sin_dispositivo";
      rem.sentAt = new Date().toISOString();
      continue;
    }

    const delivery = await dispatchToSubscriptions(
      subscriptions,
      {
        title: rem.title || "Centro de Mando — Recordatorio",
        body: rem.message || "Tienes un recordatorio programado.",
        tag: `cm-rem-${rem.id}`,
        url: "/",
        reminderId: rem.id
      },
      vapid
    );

    delivery.expiredEndpoints.forEach((ep) => allExpired.add(ep));
    rem.status = delivery.sent > 0 ? "enviado" : "error";
    rem.sentAt = new Date().toISOString();
    rem.lastError = delivery.sent > 0 ? "" : (delivery.details[0]?.error || `HTTP ${delivery.details[0]?.status || "?"}`);
    if (delivery.sent > 0) totalSent++;
  }

  if (allExpired.size > 0) {
    subscriptions = subscriptions.filter((s) => !allExpired.has((s.subscription || s).endpoint));
    await store.putJson(STORE_KEYS.SUBSCRIPTIONS, subscriptions);
  }

  // Keep all pending reminders + sent reminders from the last 7 days
  const sevenDaysAgo = now - 7 * 24 * 3600 * 1000;
  const pruned = reminders.filter((r) => r.status === "pendiente" || (r.sentAt && Date.parse(r.sentAt) > sevenDaysAgo));
  await store.putJson(STORE_KEYS.REMINDERS, pruned);

  return { checked: reminders.length, due: due.length, sent: totalSent };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const noStoreHeaders = { "Cache-Control": "no-store" };

    // 1. Public runtime config (Gemini server key flag + VAPID public key)
    if (url.pathname === "/api/config" && request.method === "GET") {
      const serverKeyConfigured = Boolean(env && env.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim().length > 10);
      const store = createStore(env);
      const vapid = store ? await getOrCreateVapidConfig(env, store).catch(() => null) : null;
      return Response.json(
        {
          serverKeyConfigured,
          model: "gemini-3.5-flash-lite",
          pushReady: Boolean(vapid && vapid.publicKey),
          vapidPublicKey: vapid ? vapid.publicKey : "",
          storageBackend: store ? store.backend : "none"
        },
        { headers: noStoreHeaders }
      );
    }

    // 2. Gemini 3.5 Flash-Lite proxy (supports native Function Calling & multimodal)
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
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          }
        );
        const text = await upstream.text();
        return new Response(text, {
          status: upstream.status,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      } catch (err) {
        return Response.json(
          { error: { message: err && err.message ? err.message : "Error de conexión en Worker proxy" } },
          { status: 500 }
        );
      }
    }

    // 3. Web Push: get VAPID public key & subscription status
    if (url.pathname === "/api/push/public-key" && request.method === "GET") {
      const store = createStore(env);
      if (!store) {
        return Response.json({ error: "Almacenamiento Push no configurado en el Worker." }, { status: 503 });
      }
      const vapid = await getOrCreateVapidConfig(env, store);
      const subs = await store.getJson(STORE_KEYS.SUBSCRIPTIONS, []);
      return Response.json(
        {
          publicKey: vapid.publicKey,
          subscribedCount: Array.isArray(subs) ? subs.length : 0,
          storageBackend: store.backend
        },
        { headers: noStoreHeaders }
      );
    }

    // 4. Web Push: save device pushSubscription
    if (url.pathname === "/api/push/subscribe" && request.method === "POST") {
      const store = createStore(env);
      if (!store) return Response.json({ error: "Almacenamiento Push no configurado." }, { status: 503 });
      try {
        const body = await request.json();
        const sub = body && body.subscription ? body.subscription : body;
        if (!isValidSubscription(sub)) {
          return Response.json({ error: "Suscripción Push inválida (faltan endpoint, p256dh o auth)." }, { status: 400 });
        }
        let subs = await store.getJson(STORE_KEYS.SUBSCRIPTIONS, []);
        if (!Array.isArray(subs)) subs = [];
        const entry = {
          endpoint: sub.endpoint,
          subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
          timezone: String(body.timezone || "America/Caracas").slice(0, 60),
          deviceLabel: String(body.deviceLabel || "iPhone").slice(0, 60),
          updatedAt: new Date().toISOString()
        };
        subs = subs.filter((s) => (s.subscription || s).endpoint !== sub.endpoint);
        subs.unshift(entry);
        subs = subs.slice(0, 10);
        await store.putJson(STORE_KEYS.SUBSCRIPTIONS, subs);
        return Response.json({ ok: true, subscribedCount: subs.length }, { headers: noStoreHeaders });
      } catch (err) {
        return Response.json({ error: err && err.message ? err.message : "Error al guardar suscripción" }, { status: 500 });
      }
    }

    // 5. Web Push: unsubscribe device
    if (url.pathname === "/api/push/unsubscribe" && request.method === "POST") {
      const store = createStore(env);
      if (!store) return Response.json({ error: "Almacenamiento Push no configurado." }, { status: 503 });
      const body = await request.json().catch(() => ({}));
      const endpoint = String(body.endpoint || "");
      let subs = await store.getJson(STORE_KEYS.SUBSCRIPTIONS, []);
      if (!Array.isArray(subs)) subs = [];
      if (endpoint) subs = subs.filter((s) => (s.subscription || s).endpoint !== endpoint);
      await store.putJson(STORE_KEYS.SUBSCRIPTIONS, subs);
      return Response.json({ ok: true, subscribedCount: subs.length }, { headers: noStoreHeaders });
    }

    // 6. Web Push: immediate test notification
    if (url.pathname === "/api/push/test" && request.method === "POST") {
      const store = createStore(env);
      if (!store) return Response.json({ error: "Almacenamiento Push no configurado." }, { status: 503 });
      try {
        const body = await request.json().catch(() => ({}));
        const vapid = await getOrCreateVapidConfig(env, store);
        let subs = await store.getJson(STORE_KEYS.SUBSCRIPTIONS, []);
        if (!Array.isArray(subs)) subs = [];

        const targets = body && isValidSubscription(body.subscription) ? [{ subscription: body.subscription }] : subs;
        if (targets.length === 0) {
          return Response.json(
            { ok: false, error: "No hay ningún dispositivo suscrito. Pulsa primero «Activar notificaciones en este teléfono»." },
            { status: 400, headers: noStoreHeaders }
          );
        }

        const delivery = await dispatchToSubscriptions(
          targets,
          {
            title: String(body.title || "Centro de Mando — Octavio").slice(0, 90),
            body: String(body.message || "Prueba exitosa: tus notificaciones Push en iPhone están activas.").slice(0, 220),
            tag: "cm-test-push",
            url: "/"
          },
          vapid
        );

        if (delivery.expiredEndpoints.size > 0 && subs.length > 0) {
          subs = subs.filter((s) => !delivery.expiredEndpoints.has((s.subscription || s).endpoint));
          await store.putJson(STORE_KEYS.SUBSCRIPTIONS, subs);
        }

        return Response.json(
          { ok: delivery.sent > 0, sent: delivery.sent, failed: delivery.failed, details: delivery.details },
          { status: delivery.sent > 0 ? 200 : 502, headers: noStoreHeaders }
        );
      } catch (err) {
        return Response.json({ ok: false, error: err && err.message ? err.message : "Error enviando prueba" }, { status: 500 });
      }
    }

    // 7. Web Push: list scheduled reminders
    if (url.pathname === "/api/push/reminders" && request.method === "GET") {
      const store = createStore(env);
      if (!store) return Response.json({ ok: true, reminders: [] }, { headers: noStoreHeaders });
      const reminders = await store.getJson(STORE_KEYS.REMINDERS, []);
      const sorted = (Array.isArray(reminders) ? reminders : []).sort((a, b) => Date.parse(a.fireAtIso || 0) - Date.parse(b.fireAtIso || 0));
      return Response.json({ ok: true, reminders: sorted }, { headers: noStoreHeaders });
    }

    // 8. Web Push: schedule a new reminder (called by AI Agent tool `programar_notificacion` or UI)
    if (url.pathname === "/api/push/schedule" && request.method === "POST") {
      const store = createStore(env);
      if (!store) return Response.json({ error: "Almacenamiento Push no configurado." }, { status: 503 });
      try {
        const body = await request.json();
        const title = String(body.title || body.titulo || "Centro de Mando — Recordatorio").trim().slice(0, 100);
        const message = String(body.message || body.mensaje || "").trim().slice(0, 240);
        const rawDate = String(body.fireAtIso || body.fecha_hora_iso || "").trim();
        const ts = Date.parse(rawDate);
        if (!Number.isFinite(ts)) {
          return Response.json({ ok: false, error: "Fecha y hora ISO inválida." }, { status: 400 });
        }

        let reminders = await store.getJson(STORE_KEYS.REMINDERS, []);
        if (!Array.isArray(reminders)) reminders = [];

        const reminder = {
          id: "rem_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
          title,
          message: message || title,
          fireAtIso: new Date(ts).toISOString(),
          timezone: String(body.timezone || "America/Caracas").slice(0, 60),
          status: "pendiente",
          createdAt: new Date().toISOString()
        };

        reminders.push(reminder);
        reminders.sort((a, b) => Date.parse(a.fireAtIso || 0) - Date.parse(b.fireAtIso || 0));
        await store.putJson(STORE_KEYS.REMINDERS, reminders);

        // If scheduled for right now (within next 20 seconds), dispatch immediately!
        if (ts <= Date.now() + 20000) {
          await processDueReminders(env);
        }

        return Response.json(
          {
            ok: true,
            reminder,
            pendingCount: reminders.filter((r) => r.status === "pendiente").length
          },
          { headers: noStoreHeaders }
        );
      } catch (err) {
        return Response.json({ ok: false, error: err && err.message ? err.message : "Error al programar" }, { status: 500 });
      }
    }

    // 9. Web Push: cancel / delete a reminder
    if ((url.pathname.startsWith("/api/push/reminders/") && request.method === "DELETE") || (url.pathname === "/api/push/cancel" && request.method === "POST")) {
      const store = createStore(env);
      if (!store) return Response.json({ error: "Almacenamiento Push no configurado." }, { status: 503 });
      let targetId = "";
      if (url.pathname.startsWith("/api/push/reminders/")) {
        targetId = decodeURIComponent(url.pathname.slice("/api/push/reminders/".length));
      } else {
        const body = await request.json().catch(() => ({}));
        targetId = String(body.id || "");
      }
      let reminders = await store.getJson(STORE_KEYS.REMINDERS, []);
      if (!Array.isArray(reminders)) reminders = [];
      const before = reminders.length;
      reminders = reminders.filter((r) => r.id !== targetId);
      await store.putJson(STORE_KEYS.REMINDERS, reminders);
      return Response.json({ ok: true, deleted: reminders.length < before }, { headers: noStoreHeaders });
    }

    // 10. Serve static assets from ./public
    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Assets binding not configured", { status: 500 });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(processDueReminders(env));
  }
};

const http = require("node:http");

const PORT = process.env.PORT || 10000;
const CONTACT_API = "https://dasoco.fr/api/contact";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "https://dasoco.onrender.com";
const requests = new Map();

function send(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function clean(value, max) {
  return String(value || "").trim().slice(0, max);
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const origin = req.headers.origin || "";
  if (origin && origin !== ALLOWED_ORIGIN) return send(res, 403, { error: "Origine non autorisée." });

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    });
    return res.end();
  }

  if (req.method === "GET" && pathname === "/health") {
    return send(res, 200, {
      ok: true,
      configured: Boolean(CONTACT_API),
      provider: "dasoco.fr"
    });
  }

  if (req.method !== "POST" || pathname !== "/api/contact") {
    return send(res, 404, { error: "Route introuvable." });
  }

  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const recent = (requests.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  if (recent.length >= 8) return send(res, 429, { error: "Trop de demandes. Réessayez dans quelques minutes." });
  recent.push(now);
  requests.set(ip, recent);

  req.setEncoding("utf8");
  let raw = "";
  req.on("data", chunk => {
    raw += chunk;
    if (raw.length > 12000) req.destroy();
  });
  req.on("end", async () => {
    try {
      const data = JSON.parse(raw || "{}");
      if (clean(data.website, 200)) return send(res, 200, { ok: true });

      const name = clean(data.name, 120);
      const company = clean(data.company, 160);
      const email = clean(data.email, 254);
      const need = clean(data.need, 5000);
      if (!name || !need || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return send(res, 400, { error: "Merci de vérifier les champs obligatoires." });
      }
      // Anciennes pages en cache : le destinataire est défini uniquement chez o2switch.
      const response = await fetch(CONTACT_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, company, email, need }),
        redirect: "error",
        signal: AbortSignal.timeout(25000)
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        const status = [400, 429].includes(response.status) ? response.status : 502;
        return send(res, status, { error: result.error || "Envoi impossible. Écrivez à contact@dasoco.fr." });
      }
      return send(res, 200, { ok: true });
    } catch (error) {
      console.error("Contact relay error:", error.name);
      return send(res, 502, { error: "L'envoi a échoué. Réessayez ou écrivez à contact@dasoco.fr." });
    }
  });
});

server.listen(PORT, "0.0.0.0", () => console.log("DASOCO contact API listening on " + PORT));

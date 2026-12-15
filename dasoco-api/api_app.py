"""DASOCO contact and analytics APIs for cPanel Passenger."""
import json
import os
import re
import time
from datetime import datetime, timezone
import subprocess
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

import psycopg

ORIGIN = os.environ.get("ALLOWED_ORIGIN", "https://biya5520.odns.fr").rstrip("/")
DATABASE_URL = os.environ.get("DATABASE_URL", "")
ADMIN_SECRET = os.environ.get("ANALYTICS_ADMIN_SECRET", "")
CONTACT_TO = "contact@dasoco.fr"
CONTACT_ORIGINS = {ORIGIN, "https://dasoco.fr", "https://www.dasoco.fr", "https://dasoco.onrender.com"}
_rate = {}
_last_cleanup = 0


def _json(start_response, status, data, origin=ORIGIN):
    body = b"" if status == 204 else json.dumps(data, ensure_ascii=False).encode("utf-8")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
        ("Access-Control-Allow-Origin", origin),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
        ("Access-Control-Allow-Methods", "POST, GET, OPTIONS"),
        ("Vary", "Origin"),
    ]
    start_response("{} {}".format(status, {200:"OK",202:"Accepted",204:"No Content",400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",429:"Too Many Requests",502:"Bad Gateway",503:"Service Unavailable"}.get(status,"Error")), headers)
    return [body]


def _path(environ):
    script = (environ.get("SCRIPT_NAME") or "").rstrip("/")
    info = environ.get("PATH_INFO") or "/"
    full = (script + info) if script else info
    if full.startswith("/api/api/"):
        full = full[4:]
    return full


def _read_body(environ, limit):
    try:
        length = int(environ.get("CONTENT_LENGTH") or "0")
    except ValueError:
        length = limit + 1
    if length <= 0 or length > limit:
        raise ValueError("Payload invalide")
    raw = environ["wsgi.input"].read(length)
    value = json.loads(raw.decode("utf-8"))
    if not isinstance(value, dict):
        raise ValueError("Objet JSON attendu")
    return value


def _connection():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL absent")
    return psycopg.connect(DATABASE_URL, connect_timeout=10)


def _init_analytics(db):
    db.execute("""CREATE TABLE IF NOT EXISTS analytics_events (
        id BIGSERIAL PRIMARY KEY,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        page_path VARCHAR(240) NOT NULL,
        traffic_source VARCHAR(32) NOT NULL,
        campaign VARCHAR(100) NOT NULL DEFAULT '',
        is_visit BOOLEAN NOT NULL DEFAULT FALSE
    )""")


def _throttle(key, limit, span):
    now = time.time()
    history = [stamp for stamp in _rate.get(key, []) if now - stamp < span]
    if len(history) >= limit:
        return False
    history.append(now)
    _rate[key] = history
    if len(_rate) > 3000:
        for item in list(_rate):
            if not _rate[item] or now - _rate[item][-1] >= 900:
                del _rate[item]
    return True


def _contact(environ, start_response):
    def respond(status, data):
        return _json(start_response, status, data, environ.get("HTTP_ORIGIN") or ORIGIN)

    ip = (environ.get("HTTP_X_FORWARDED_FOR") or environ.get("REMOTE_ADDR") or "unknown").split(",")[0].strip()
    if not _throttle("contact:" + ip, 8, 900):
        return respond(429, {"error": "Trop de demandes. Réessayez dans quelques minutes."})
    try:
        data = _read_body(environ, 12000)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        return respond(400, {"error": "Le contenu de la demande est invalide."})
    if str(data.get("website") or "").strip():
        return respond(200, {"ok": True})
    name = str(data.get("name") or "").strip()[:120]
    company = str(data.get("company") or "").strip()[:160]
    email = str(data.get("email") or "").strip()[:254]
    need = str(data.get("need") or "").strip()[:5000]
    if not name or not need or not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
        return respond(400, {"error": "Merci de vérifier les champs obligatoires."})
    title = re.sub(r"[\r\n]+", " ", company or name)
    message = "Nouvelle demande depuis le site DASOCO\n\nNom : {}\nEntreprise : {}\nE-mail : {}\n\nBesoin :\n{}".format(name, company or "Non précisée", email, need)
    try:
        mail = EmailMessage()
        mail["From"] = "DASOCO <" + CONTACT_TO + ">"
        mail["To"] = CONTACT_TO
        mail["Reply-To"] = email
        mail["Subject"] = "Demande de contact DASOCO - " + title
        mail["Date"] = formatdate(localtime=True)
        mail["Message-ID"] = make_msgid(domain="dasoco.fr")
        mail.set_content(message, cte="quoted-printable")
        subprocess.run(["/usr/sbin/sendmail", "-i", "-f", CONTACT_TO, CONTACT_TO],
                       input=mail.as_bytes(), check=True, timeout=20,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return respond(200, {"ok": True})
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print("Contact delivery failed:", type(error).__name__)
        return respond(502, {"error": "L'envoi a échoué. Réessayez ou contactez-nous directement."})


def _collect(environ, start_response):
    ip = (environ.get("HTTP_X_FORWARDED_FOR") or environ.get("REMOTE_ADDR") or "unknown").split(",")[0].strip()
    if not _throttle("analytics:" + ip, 90, 60):
        return _json(start_response, 429, {"error": "Trop de requêtes"})
    try:
        body = _read_body(environ, 1800)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        return _json(start_response, 400, {"error": "Événement invalide"})
    page = str(body.get("path") or "")[:240]
    if not re.match(r"^/[a-zA-Z0-9/_\-.]*$", page) or page.startswith("/stats"):
        return _json(start_response, 400, {"error": "Page invalide"})
    valid = {"direct", "google", "linkedin", "bing", "facebook", "instagram", "autre"}
    source = body.get("source") if body.get("source") in valid else "autre"
    campaign = str(body.get("campaign") or "")[:100]
    if not re.match(r"^[a-zA-Z0-9_\- .]*$", campaign):
        campaign = ""
    try:
        with _connection() as db:
            _init_analytics(db)
            db.execute("INSERT INTO analytics_events (page_path, traffic_source, campaign, is_visit) VALUES (%s, %s, %s, %s)",
                       (page, source, campaign, body.get("visit") is True))
            global _last_cleanup
            if time.time() - _last_cleanup > 86400:
                db.execute("DELETE FROM analytics_events WHERE occurred_at < now() - interval '90 days'")
                _last_cleanup = time.time()
    except Exception as error:
        print("Analytics write failed:", type(error).__name__)
        return _json(start_response, 503, {"error": "Service temporairement indisponible"})
    return _json(start_response, 202, {"ok": True})


def _summary(environ, start_response):
    if not ADMIN_SECRET or environ.get("HTTP_AUTHORIZATION", "").removeprefix("Bearer ") != ADMIN_SECRET:
        return _json(start_response, 401, {"error": "Code d'accès incorrect"})
    try:
        qs = environ.get("QUERY_STRING", "")
        days_match = re.search(r"(?:^|&)days=(\d+)(?:&|$)", qs)
        days = int(days_match.group(1)) if days_match else 30
        days = days if days in (7, 30, 90) else 30
        with _connection() as db:
            _init_analytics(db)
            totals = db.execute("SELECT count(*)::int AS pageviews, coalesce(sum(is_visit::int),0)::int AS visits FROM analytics_events WHERE occurred_at >= now() - make_interval(days => %s)", (days,)).fetchone()
            daily = db.execute("SELECT to_char(occurred_at AT TIME ZONE 'Europe/Paris','YYYY-MM-DD') AS date,count(*)::int AS pageviews,coalesce(sum(is_visit::int),0)::int AS visits FROM analytics_events WHERE occurred_at >= now() - make_interval(days => %s) GROUP BY date ORDER BY date", (days,)).fetchall()
            pages = db.execute("SELECT page_path AS name,count(*)::int AS pageviews FROM analytics_events WHERE occurred_at >= now() - make_interval(days => %s) GROUP BY page_path ORDER BY pageviews DESC LIMIT 15", (days,)).fetchall()
            sources = db.execute("SELECT traffic_source AS name,count(*)::int AS pageviews,coalesce(sum(is_visit::int),0)::int AS visits FROM analytics_events WHERE occurred_at >= now() - make_interval(days => %s) GROUP BY traffic_source ORDER BY visits DESC,pageviews DESC", (days,)).fetchall()
            campaigns = db.execute("SELECT campaign AS name,count(*)::int AS pageviews,coalesce(sum(is_visit::int),0)::int AS visits FROM analytics_events WHERE occurred_at >= now() - make_interval(days => %s) AND campaign <> '' GROUP BY campaign ORDER BY visits DESC,pageviews DESC LIMIT 10", (days,)).fetchall()
        data = {"days": days, "total": dict(totals), "daily": [dict(row) for row in daily],
                "pages": [dict(row) for row in pages], "sources": [dict(row) for row in sources],
                "campaigns": [dict(row) for row in campaigns], "updatedAt": datetime.now(timezone.utc).isoformat()}
        return _json(start_response, 200, data)
    except Exception as error:
        print("Analytics summary failed:", type(error).__name__)
        return _json(start_response, 503, {"error": "Données temporairement indisponibles"})


def application(environ, start_response):
    origin = environ.get("HTTP_ORIGIN", "")
    path = _path(environ)
    method = environ.get("REQUEST_METHOD", "GET")
    contact = path in ("/api/contact", "/contact")
    allowed = CONTACT_ORIGINS if contact else {ORIGIN}
    if origin and origin not in allowed:
        return _json(start_response, 403, {"error": "Origine non autorisée."})
    if method == "OPTIONS":
        return _json(start_response, 204, {}, origin or ORIGIN)
    if method == "GET" and path in ("/api/health", "/health"):
        try:
            with _connection() as db:
                db.execute("SELECT 1")
            return _json(start_response, 200, {"ok": True, "service": "dasoco-api"})
        except Exception:
            return _json(start_response, 503, {"ok": False, "reason": "database unavailable"})
    if method == "POST" and contact:
        return _contact(environ, start_response)
    if method == "POST" and path in ("/api/collect", "/collect"):
        return _collect(environ, start_response)
    if method == "GET" and path in ("/api/summary", "/summary"):
        return _summary(environ, start_response)
    return _json(start_response, 404, {"error": "Route introuvable."})

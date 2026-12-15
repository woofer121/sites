"""Private DASOCO form outbox. The local o2switch Exim submits directly to each recipient."""
import hashlib
import json
import logging
import os
import re
import sqlite3
import subprocess
import time
import uuid
from contextlib import closing
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path

SENDER = "contact@dasoco.fr"
ROOT = Path(os.environ.get("DASOCO_CONTACT_STATE", str(Path.home() / ".dasoco-contact")))
LIMIT = 8
RETRY = (300, 900, 3600, 14400, 43200, 86400, 86400, 86400)
LOG = logging.getLogger(__name__)


def prospect_address(value):
    if not isinstance(value, str) or not re.fullmatch(r"[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+", value):
        raise ValueError("Invalid address")
    value.encode("ascii")
    return Address(addr_spec=value)


def recipients():
    secondary = str(prospect_address((ROOT / "secondary-recipient").read_text(encoding="utf-8").strip()))
    if secondary.casefold() == SENDER.casefold():
        raise ValueError("Secondary recipient must be distinct")
    return (SENDER, secondary)


def db():
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    if ROOT.is_symlink() or ROOT.stat().st_mode & 0o077:
        raise OSError("Unsafe contact storage directory")
    path = ROOT / "outbox.sqlite3"
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    conn = sqlite3.connect(str(path), timeout=5)
    with conn:
        conn.execute("CREATE TABLE IF NOT EXISTS submission (id TEXT PRIMARY KEY, digest TEXT NOT NULL, created INTEGER NOT NULL, payload TEXT NOT NULL)")
        conn.execute("CREATE INDEX IF NOT EXISTS submission_dedup ON submission (digest,created)")
        conn.execute("CREATE TABLE IF NOT EXISTS delivery (submission TEXT NOT NULL, target TEXT NOT NULL, accepted INTEGER, attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, lease TEXT, PRIMARY KEY(submission,target))")
        conn.execute("CREATE INDEX IF NOT EXISTS delivery_due ON delivery (accepted,due)")
    return conn


def record(name, company, address, need):
    prospect_address(address)
    payload = json.dumps([name, company, address, need], ensure_ascii=True, separators=(",", ":"))
    digest = hashlib.sha256(payload.encode("ascii")).hexdigest()
    now = int(time.time())
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT id FROM submission WHERE digest=? AND created>=? ORDER BY created DESC LIMIT 1", (digest, now-900)).fetchone()
        if row:
            return row[0]
        ident = uuid.uuid4().hex
        conn.execute("INSERT INTO submission VALUES (?,?,?,?)", (ident, digest, now, payload))
        conn.executemany("INSERT INTO delivery(submission,target,due) VALUES(?,?,?)", [(ident, target, now) for target in recipients()])
    return ident


def submit_mail(ident, target, created, payload):
    name, company, address, need = json.loads(payload)
    mail = EmailMessage()
    mail["From"] = Address("DASOCO", addr_spec=SENDER)
    mail["To"] = Address(addr_spec=target)
    mail["Reply-To"] = prospect_address(address)
    mail["Subject"] = "Demande de contact DASOCO - " + re.sub(r"[\x00-\x1f\x7f]+", " ", company or name)
    mail["Date"] = formatdate(created, localtime=True)
    mail["Message-ID"] = "<dasoco-form-{}.{}@dasoco.fr>".format(ident, recipients().index(target))
    mail.set_content("Nouvelle demande depuis le site DASOCO\n\nRéférence : {}\nNom : {}\nEntreprise : {}\nE-mail : {}\nBesoin :\n{}\n".format(ident, name, company or "Non précisée", address, need), cte="quoted-printable")
    subprocess.run(["/usr/sbin/sendmail", "-i", "-f", SENDER, target], input=mail.as_bytes(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=12, check=True)


def deliver(ident, target):
    if target not in recipients():
        raise ValueError("Unexpected recipient")
    now = int(time.time())
    lease = uuid.uuid4().hex
    with closing(db()) as conn, conn:
        row = conn.execute("SELECT s.created,s.payload,d.attempts FROM submission s JOIN delivery d ON s.id=d.submission WHERE s.id=? AND d.target=? AND d.accepted IS NULL AND d.due<=? AND d.attempts<?", (ident, target, now, LIMIT)).fetchone()
        if not row:
            return
        acquired = conn.execute("UPDATE delivery SET due=?,lease=?,attempts=attempts+1 WHERE submission=? AND target=? AND accepted IS NULL AND due<=? AND attempts=?", (now+120, lease, ident, target, now, row[2])).rowcount
        if not acquired:
            return
    try:
        submit_mail(ident, target, row[0], row[1])
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        LOG.warning("DASOCO contact %s attempt %s: %s", ident, row[2]+1, type(error).__name__)
        with closing(db()) as conn, conn:
            conn.execute("UPDATE delivery SET due=?,lease=NULL WHERE submission=? AND target=? AND lease=?", (int(time.time())+RETRY[row[2]], ident, target, lease))
    else:
        with closing(db()) as conn, conn:
            conn.execute("UPDATE delivery SET accepted=?,lease=NULL WHERE submission=? AND target=? AND lease=?", (int(time.time()), ident, target, lease))


def accepted_by_both(ident):
    for target in recipients():
        deliver(ident, target)
    with closing(db()) as conn:
        return conn.execute("SELECT count(*) FROM delivery WHERE submission=? AND accepted IS NOT NULL", (ident,)).fetchone()[0] == len(recipients())


def retry_due():
    with closing(db()) as conn:
        rows = conn.execute("SELECT submission,target FROM delivery WHERE accepted IS NULL AND due<=? AND attempts<? ORDER BY due LIMIT 6", (int(time.time()), LIMIT)).fetchall()
    for ident, target in rows:
        deliver(ident, target)


if __name__ == "__main__":
    retry_due()

"""Accounts, roles and signed sessions.

Two ways in, both honest about what they are:
  * public demo: visitors pick one of three fictional personas. No password exists, nothing is secret.
  * private install: email and password, with passwords hashed using scrypt. A password for the seeded
    accounts is read from CT_USER_PASSWORD; it is never stored in the repository or returned by the API.
Sessions are an HMAC-signed, HttpOnly cookie. Without CT_SESSION_SECRET a random key is made at start-up,
so sessions end when the server restarts.
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from . import config, db

SESSION_HOURS = 12
COOKIE = "ct_session"

# role -> label, and what each role may do. The API enforces `WRITE_ROLES`; the UI reads the same table.
ROLES = {
    "analyst": {"label": "Analyst", "can": ["Open cases and read every source", "Start applications and upload documents",
                                            "Re-run checks"], "cannot": ["Record review decisions", "Change thresholds"]},
    "reviewer": {"label": "Reviewer", "can": ["Everything an analyst can read", "Confirm or dismiss findings",
                                              "Close a case as approved or declined"], "cannot": ["Change thresholds", "Manage people"]},
    "admin": {"label": "Administrator", "can": ["Everything a reviewer can do", "Change risk thresholds", "Manage people and roles"],
              "cannot": []},
}

PEOPLE = [
    ("u-amara", "Amara Okafor", "amara.okafor@marginalia.example", "analyst", "Credit analyst",
     "Prepares cases and reads the evidence. Cannot sign anything off."),
    ("u-priya", "Priya Nair", "priya.nair@marginalia.example", "reviewer", "Senior reviewer",
     "Confirms or dismisses findings and closes cases."),
    ("u-daniel", "Daniel Whitfield", "daniel.whitfield@marginalia.example", "admin", "Head of credit risk",
     "Sets thresholds and manages the team."),
]

_secret = secrets.token_bytes(32)
_attempts: dict[str, list[float]] = {}


def auth_required() -> bool:
    return config.public_demo() or os.getenv("CT_AUTH") == "1"


def _key() -> bytes:
    env = os.getenv("CT_SESSION_SECRET")
    return env.encode() if env else _secret


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(h).decode()}"


def check_password(password: str, stored: str | None) -> bool:
    if not stored or not stored.startswith("scrypt$"):
        return False
    _, salt, digest = stored.split("$")
    probe = hash_password(password, base64.b64decode(salt)).split("$")[2]
    return hmac.compare_digest(probe, digest)


def ensure_users():
    """Seed the three fictional accounts. Raises if sign-in would be impossible."""
    password = os.getenv("CT_USER_PASSWORD")
    if auth_required() and not config.public_demo() and not password:
        raise RuntimeError("CT_AUTH=1 needs CT_USER_PASSWORD (the password for the seeded accounts).")
    with db.session() as con:
        for uid, name, email, role, title, blurb in PEOPLE:
            if not db.one(con, "SELECT id FROM users WHERE id=?", uid):
                db.insert(con, "users", id=uid, name=name, email=email, role=role, title=title, blurb=blurb, active=1,
                          created_at=db.now())
            if password and not config.public_demo():
                con.execute("UPDATE users SET password_hash=? WHERE id=?", (hash_password(password), uid))


def public(u: dict) -> dict:
    return {k: u[k] for k in ("id", "name", "email", "role", "title", "blurb", "active", "last_login_at") if k in u}


def make_token(uid: str) -> str:
    body = base64.urlsafe_b64encode(json.dumps({"u": uid, "e": int(time.time()) + SESSION_HOURS * 3600}).encode()).decode()
    sig = hmac.new(_key(), body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def read_token(token: str | None) -> str | None:
    if not token or "." not in token:
        return None
    body, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(hmac.new(_key(), body.encode(), hashlib.sha256).hexdigest(), sig):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(body))
    except ValueError:
        return None
    return data["u"] if data.get("e", 0) > time.time() else None


def user_from(cookies) -> dict | None:
    uid = read_token(cookies.get(COOKIE))
    if not uid:
        return None
    with db.session() as con:
        u = db.one(con, "SELECT * FROM users WHERE id=? AND active=1", uid)
    return u


def throttled(key: str) -> bool:
    """Five failed sign-ins in ten minutes lock that email and address pair for the rest of the window."""
    now = time.time()
    _attempts[key] = [t for t in _attempts.get(key, []) if now - t < 600]
    return len(_attempts[key]) >= 5


def fail(key: str):
    _attempts.setdefault(key, []).append(time.time())

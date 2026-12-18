"""Servidor WSGI para Abogados Consultores.

Sirve el sitio estático (HTML, CSS, JavaScript, fuentes e imágenes) y
expone ``POST /api/contact`` para enviar las consultas del formulario
directamente al Gmail del despacho mediante SMTP.

Variables de entorno (elige una de las dos formas de envío):
    WEB3FORMS_KEY        Clave de acceso de Web3Forms (https://web3forms.com).
                         Envía por HTTPS; funciona en cualquier hosting.
                         Si no se define, se usa la clave pública configurada
                         en DEFAULT_WEB3FORMS_KEY.
    GMAIL_APP_PASSWORD   Contraseña de aplicación de Google. Envía por SMTP
                         directo (requiere que el hosting permita los puertos
                         465 o 587).

    GMAIL_USER           Cuenta de Gmail que envía. Por defecto:
                         abogadosconsultoreslatacunga@gmail.com
    CONTACT_TO           Destinatario. Por defecto, GMAIL_USER.
    SMTP_HOST            Servidor SMTP. Por defecto: smtp.gmail.com
    SMTP_PORT            465 (SSL) por defecto; 587 usa STARTTLS.

Uso local:
    gunicorn app:app
    # o directamente:
    python app.py
"""

import json
import mimetypes
import os
import re
import smtplib
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import unquote

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DEFAULT_GMAIL_USER = "abogadosconsultoreslatacunga@gmail.com"
DEFAULT_WEB3FORMS_KEY = "57d648ff-8426-479c-9617-4d6466d42892"
SMTP_TIMEOUT = 15
MAX_BODY_BYTES = 32 * 1024
MAX_MESSAGE_CHARS = 5000
RATE_WINDOW_SECONDS = 600
RATE_MAX_REQUESTS = 8
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")

# Archivos internos que no deben servirse públicamente.
PRIVATE_FILES = {"app.py", "requirements.txt", "Procfile", "README.md"}

MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".pdf": "application/pdf",
}

CACHE_HEADERS = {
    ".html": "no-cache",
    ".css": "public, max-age=3600",
    ".js": "public, max-age=3600",
    ".woff2": "public, max-age=31536000, immutable",
    ".png": "public, max-age=604800",
    ".jpg": "public, max-age=604800",
    ".jpeg": "public, max-age=604800",
}

_rate_lock = threading.Lock()
_rate_hits = {}


class MailConfigError(Exception):
    """Falta configurar las credenciales de Gmail en el servidor."""


class MailDeliveryError(Exception):
    """Gmail rechazó el envío o no se pudo conectar."""


def _resolve_path(path_info):
    """Devuelve la ruta absoluta de un archivo seguro dentro de BASE_DIR."""
    raw = unquote(path_info or "/")
    if "\x00" in raw:
        return None

    raw = raw.lstrip("/")
    if not raw or raw.endswith("/"):
        raw += "index.html"

    parts = [part for part in raw.replace("\\", "/").split("/") if part not in ("", ".")]
    if any(part == ".." or part.startswith(".") for part in parts):
        return None
    if len(parts) == 1 and parts[0] in PRIVATE_FILES:
        return None

    candidate = os.path.abspath(os.path.join(BASE_DIR, *parts))
    try:
        if os.path.commonpath([BASE_DIR, candidate]) != BASE_DIR:
            return None
    except ValueError:
        return None
    return candidate


def _json_response(start_response, status, payload, extra_headers=None):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
    ]
    if extra_headers:
        headers.extend(extra_headers)
    start_response(status, headers)
    return [body]


def _single_line(value, limit):
    if not isinstance(value, str):
        return ""
    cleaned = " ".join(value.replace("\r", " ").replace("\n", " ").split())
    return cleaned[:limit]


def _multiline(value, limit):
    if not isinstance(value, str):
        return ""
    cleaned = value.replace("\r\n", "\n").replace("\r", "\n").strip()
    return cleaned[:limit]


def _validate_contact(data):
    errors = {}

    name = _single_line(data.get("name"), 200)
    phone = _single_line(data.get("phone"), 80)
    email = _single_line(data.get("email"), 300)
    topic = _single_line(data.get("topic"), 200)
    message = _multiline(data.get("message"), MAX_MESSAGE_CHARS + 1)

    if len(name) < 3:
        errors["name"] = "Escribe tu nombre completo."
    elif len(name) > 120:
        errors["name"] = "El nombre es demasiado largo."

    digits = re.sub(r"\D", "", phone)
    if len(digits) < 7:
        errors["phone"] = "Escribe un número de contacto válido."
    elif len(digits) > 20 or len(phone) > 40:
        errors["phone"] = "El número de contacto es demasiado largo."

    if email and (len(email) > 254 or not EMAIL_RE.match(email)):
        errors["email"] = "Revisa el formato del correo."

    if not topic:
        topic = "Consulta general"
    elif len(topic) > 120:
        errors["topic"] = "El tipo de caso es demasiado largo."

    if len(message) < 15:
        errors["message"] = "Cuéntanos brevemente qué pasó (al menos una frase)."
    elif len(message) > MAX_MESSAGE_CHARS:
        errors["message"] = "El mensaje es demasiado largo."

    if data.get("consent") is not True:
        errors["consent"] = "Debes aceptar el uso de tus datos para responder tu consulta."

    if data.get("botcheck"):
        errors["botcheck"] = "No se pudo enviar el formulario."

    return {
        "name": name,
        "phone": phone,
        "email": email,
        "topic": topic,
        "message": message,
    }, errors


def _get_mail_config():
    user = (os.environ.get("GMAIL_USER") or DEFAULT_GMAIL_USER).strip()
    password = (os.environ.get("GMAIL_APP_PASSWORD") or "").replace(" ", "").strip()
    recipient = (os.environ.get("CONTACT_TO") or user).strip()
    host = (os.environ.get("SMTP_HOST") or "smtp.gmail.com").strip() or "smtp.gmail.com"

    port_raw = (os.environ.get("SMTP_PORT") or "465").strip()
    try:
        port = int(port_raw)
    except ValueError:
        port = 465

    if not user or not password or not recipient:
        raise MailConfigError("Falta configurar GMAIL_USER / GMAIL_APP_PASSWORD.")
    if "@" not in user or "@" not in recipient:
        raise MailConfigError("Las direcciones de correo configuradas no son válidas.")
    return user, password, recipient, host, port


def _contact_subject(data):
    subject = "Nueva consulta gratuita: {0} - {1}".format(data["topic"], data["name"])
    return " ".join(subject.replace("\r", " ").replace("\n", " ").split())[:180]


def _send_via_gmail_smtp(data):
    user, password, recipient, host, port = _get_mail_config()

    subject = _contact_subject(data)

    lines = [
        "Nueva consulta gratuita desde la web",
        "",
        "Nombre: " + data["name"],
        "Teléfono / WhatsApp: " + data["phone"],
        "Correo: " + (data["email"] or "No indicado"),
        "Tipo de caso: " + data["topic"],
        "",
        "Mensaje:",
        data["message"],
    ]

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr(("Web Abogados Consultores", user))
    msg["To"] = recipient
    if data["email"]:
        msg["Reply-To"] = data["email"]
    msg.set_content("\n".join(lines))

    context = ssl.create_default_context()
    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=SMTP_TIMEOUT, context=context) as server:
                server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                server.login(user, password)
                server.send_message(msg)
    except smtplib.SMTPAuthenticationError as exc:
        print("SMTP authentication error (%s)" % exc.smtp_code, file=sys.stderr)
        raise MailDeliveryError("Gmail rechazó las credenciales.") from exc
    except (smtplib.SMTPException, OSError) as exc:
        print("SMTP error: %s" % type(exc).__name__, file=sys.stderr)
        raise MailDeliveryError("No se pudo entregar el correo.") from exc


def _web3forms_key():
    return (os.environ.get("WEB3FORMS_KEY") or DEFAULT_WEB3FORMS_KEY).strip()


def _send_via_web3forms(data):
    access_key = _web3forms_key()
    if not access_key:
        raise MailConfigError("Falta configurar WEB3FORMS_KEY.")

    message = [
        "Nueva consulta gratuita desde la web",
        "",
        "Nombre: " + data["name"],
        "Teléfono / WhatsApp: " + data["phone"],
        "Correo: " + (data["email"] or "No indicado"),
        "Tipo de caso: " + data["topic"],
        "",
        "Mensaje:",
        data["message"],
    ]
    payload = {
        "access_key": access_key,
        "subject": _contact_subject(data),
        "from_name": "Web Abogados Consultores",
        "name": data["name"],
        "phone": data["phone"],
        "message": "\n".join(message),
        "botcheck": False,
    }
    if data["email"]:
        payload["email"] = data["email"]
        payload["replyto"] = data["email"]

    request = urllib.request.Request(
        "https://api.web3forms.com/submit",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "AbogadosConsultores-Web/1.0",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=SMTP_TIMEOUT) as response:
            body = response.read(65536)
    except urllib.error.HTTPError as exc:
        print("Web3Forms HTTP error: %s" % exc.code, file=sys.stderr)
        raise MailDeliveryError("Web3Forms rechazó el envío.") from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print("Web3Forms error: %s" % type(exc).__name__, file=sys.stderr)
        raise MailDeliveryError("No se pudo conectar con Web3Forms.") from exc

    try:
        result = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        print("Web3Forms devolvió una respuesta inválida.", file=sys.stderr)
        raise MailDeliveryError("Respuesta inválida de Web3Forms.") from exc

    success = isinstance(result, dict) and (
        result.get("success") is True or str(result.get("success")).lower() == "true"
    )
    if not success:
        detail = ""
        if isinstance(result, dict):
            detail = str(result.get("message", ""))[:200]
        print("Web3Forms rechazó el envío: %s" % detail, file=sys.stderr)
        raise MailDeliveryError("Web3Forms rechazó el envío.")


def _send_contact_email(data):
    if _web3forms_key():
        _send_via_web3forms(data)
        return
    _send_via_gmail_smtp(data)


def _client_ip(environ):
    forwarded = environ.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip() or "desconocido"
    return environ.get("REMOTE_ADDR", "desconocido")


def _allow_request(environ):
    client = _client_ip(environ)
    now = time.time()
    with _rate_lock:
        hits = [stamp for stamp in _rate_hits.get(client, []) if now - stamp < RATE_WINDOW_SECONDS]
        if len(hits) >= RATE_MAX_REQUESTS:
            _rate_hits[client] = hits
            return False
        hits.append(now)
        _rate_hits[client] = hits

        if len(_rate_hits) > 500:
            for key in list(_rate_hits.keys()):
                fresh = [stamp for stamp in _rate_hits[key] if now - stamp < RATE_WINDOW_SECONDS]
                if fresh:
                    _rate_hits[key] = fresh
                else:
                    del _rate_hits[key]
    return True


def _read_json_body(environ):
    raw_length = environ.get("CONTENT_LENGTH") or "0"
    try:
        length = int(raw_length)
    except (TypeError, ValueError):
        return None, "invalid"
    if length <= 0:
        return None, "empty"
    if length > MAX_BODY_BYTES:
        return None, "too_large"

    stream = environ.get("wsgi.input")
    if stream is None:
        return None, "invalid"
    try:
        body = stream.read(length)
    except (OSError, ValueError):
        return None, "invalid"
    if len(body) != length:
        return None, "invalid"
    try:
        data = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None, "invalid"
    if not isinstance(data, dict):
        return None, "invalid"
    return data, None


def _handle_contact(environ, start_response):
    content_type = (environ.get("CONTENT_TYPE") or "").split(";")[0].strip().lower()
    if content_type != "application/json":
        return _json_response(
            start_response,
            "415 Unsupported Media Type",
            {"success": False, "message": "Solicitud inválida."},
        )

    data, error = _read_json_body(environ)
    if error == "too_large":
        return _json_response(
            start_response,
            "413 Payload Too Large",
            {"success": False, "message": "El mensaje es demasiado largo."},
        )
    if error:
        return _json_response(
            start_response,
            "400 Bad Request",
            {"success": False, "message": "Solicitud inválida."},
        )

    clean, errors = _validate_contact(data)
    if errors:
        public_fields = {"name", "phone", "email", "message", "consent"}
        message = "Revisa los datos del formulario e inténtalo de nuevo."
        if set(errors).issubset(public_fields):
            message = next(iter(errors.values()))
        return _json_response(
            start_response,
            "400 Bad Request",
            {"success": False, "message": message, "errors": errors},
        )

    if not _allow_request(environ):
        return _json_response(
            start_response,
            "429 Too Many Requests",
            {
                "success": False,
                "message": "Demasiados envíos seguidos. Espera unos minutos e inténtalo de nuevo.",
            },
        )

    try:
        _send_contact_email(clean)
    except MailConfigError:
        print(
            "Correo no configurado: define GMAIL_APP_PASSWORD o WEB3FORMS_KEY en el servidor.",
            file=sys.stderr,
        )
        return _json_response(
            start_response,
            "503 Service Unavailable",
            {
                "success": False,
                "message": "El envío de correo aún no está configurado. Escríbenos por WhatsApp mientras lo activamos.",
            },
        )
    except MailDeliveryError:
        return _json_response(
            start_response,
            "502 Bad Gateway",
            {
                "success": False,
                "message": "No se pudo enviar tu consulta en este momento. Inténtalo de nuevo en unos minutos o escríbenos por WhatsApp.",
            },
        )

    return _json_response(
        start_response,
        "200 OK",
        {
            "success": True,
            "message": "Tu consulta se ha enviado exitosamente. Te responderemos pronto por WhatsApp o correo.",
        },
    )


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    path_info = environ.get("PATH_INFO", "/") or "/"

    if path_info.rstrip("/") == "/api/contact":
        if method == "POST":
            return _handle_contact(environ, start_response)
        return _json_response(
            start_response,
            "405 Method Not Allowed",
            {"success": False, "message": "Método no permitido."},
            [("Allow", "POST")],
        )

    if method not in ("GET", "HEAD"):
        start_response(
            "405 Method Not Allowed",
            [("Allow", "GET, HEAD"), ("Content-Type", "text/plain; charset=utf-8")],
        )
        return [b"Method Not Allowed"]

    path = _resolve_path(path_info)
    if not path or not os.path.isfile(path):
        start_response("404 Not Found", [("Content-Type", "text/html; charset=utf-8")])
        body = (
            '<!doctype html><html lang="es"><head><meta charset="utf-8">'
            "<title>Página no encontrada</title></head>"
            '<body><p>Página no encontrada. <a href="/">Volver al inicio</a>.</p></body></html>'
        ).encode("utf-8")
        return [body]

    ext = os.path.splitext(path)[1].lower()
    content_type = (
        MIME_OVERRIDES.get(ext)
        or mimetypes.guess_type(path)[0]
        or "application/octet-stream"
    )

    try:
        size = os.path.getsize(path)
        start_response(
            "200 OK",
            [
                ("Content-Type", content_type),
                ("Content-Length", str(size)),
                ("Cache-Control", CACHE_HEADERS.get(ext, "public, max-age=3600")),
                ("X-Content-Type-Options", "nosniff"),
            ],
        )
        if method == "HEAD":
            return [b""]
        with open(path, "rb") as handle:
            return [handle.read()]
    except OSError:
        start_response(
            "500 Internal Server Error",
            [("Content-Type", "text/plain; charset=utf-8")],
        )
        return [b"Internal Server Error"]


if __name__ == "__main__":
    from wsgiref.simple_server import make_server

    port = int(os.environ.get("PORT", "8000"))
    with make_server("0.0.0.0", port, app) as server:
        print("Sirviendo la web en http://127.0.0.1:%d" % port)
        server.serve_forever()

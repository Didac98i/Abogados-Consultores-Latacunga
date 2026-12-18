"""Servidor WSGI mínimo para Abogados Consultores.

El sitio es estático (HTML, CSS, JavaScript, fuentes e imágenes). Este
archivo existe para que plataformas que requieren un proceso web
(Procfile: ``web: gunicorn app:app``) puedan iniciar y servir la página.

Uso local:
    gunicorn app:app
    # o directamente:
    python app.py
"""

import mimetypes
import os
from urllib.parse import unquote

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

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


def app(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    if method not in ("GET", "HEAD"):
        start_response(
            "405 Method Not Allowed",
            [("Allow", "GET, HEAD"), ("Content-Type", "text/plain; charset=utf-8")],
        )
        return [b"Method Not Allowed"]

    path = _resolve_path(environ.get("PATH_INFO", "/"))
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

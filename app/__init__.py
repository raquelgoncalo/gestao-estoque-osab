import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask
from flask_session import Session
from werkzeug.middleware.proxy_fix import ProxyFix

from .extensions import csrf, limiter


def create_app():
    load_dotenv()

    app = Flask(__name__)
    production = os.getenv("FLASK_ENV", "development").lower() == "production"
    secret = os.environ["FLASK_SECRET_KEY"]

    if production and len(secret) < 32:
        raise RuntimeError("FLASK_SECRET_KEY precisa ter pelo menos 32 caracteres em produção.")

    session_dir = Path(os.getenv("SESSION_FILE_DIR", ".flask_session"))
    session_dir.mkdir(parents=True, exist_ok=True)

    app.config.update(
        SECRET_KEY=secret,
        SESSION_TYPE="filesystem",
        SESSION_FILE_DIR=str(session_dir),
        SESSION_USE_SIGNER=True,
        SESSION_PERMANENT=True,
        SESSION_COOKIE_NAME="osab_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=production,
        PERMANENT_SESSION_LIFETIME=3600,
        MAX_CONTENT_LENGTH=2 * 1024 * 1024,
        WTF_CSRF_TIME_LIMIT=3600,
    )

    # Necessário quando publicado atrás do proxy HTTPS do provedor.
    if production:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    Session(app)
    csrf.init_app(app)
    limiter.init_app(app)

    from .routes import bp
    app.register_blueprint(bp)

    from .organizations import organizations_bp
    app.register_blueprint(organizations_bp)

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "img-src 'self' data:; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; "
            "font-src 'self'; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'"
        )
        if production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        if response.mimetype == "text/html" or response.mimetype == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
            response.headers["Cache-Control"] = "no-store, max-age=0, private"
            response.headers["Pragma"] = "no-cache"
        return response

    return app

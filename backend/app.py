"""
Flask application factory for crossword helper API.

This module creates and configures the Flask application with all routes,
middleware, and error handlers.
"""

import os

from flask import Flask, send_from_directory
from flask_cors import CORS

from backend.api.assistant_routes import assistant_api
from backend.api.clue_routes import clue_api
from backend.api.constraint_routes import constraint_bp
from backend.api.fill_check_routes import fill_check_api
from backend.api.grid_file_routes import grid_file_api
from backend.api.grid_routes import grid_api
from backend.api.pause_resume_routes import pause_resume_api
from backend.api.progress_routes import progress_api
from backend.api.routes import api
from backend.api.theme_routes import theme_api
from backend.api.wordlist_routes import wordlist_api
from backend.core.state_paths import ensure_dirs


def create_app(testing=False):
    """
    Create and configure Flask application.

    Args:
        testing: If True, configure for testing mode

    Returns:
        Configured Flask application instance
    """
    # Create the solver-state and pause-flag directories at startup, not at
    # import time (issue #21 sub-item 4) — an unwritable CROSSWORD_STATE_DIR
    # should fail here, not merely on import.
    ensure_dirs()

    # Determine base directory (project root)
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    app = Flask(__name__)

    # Configuration
    app.config["TESTING"] = testing
    app.config["JSON_SORT_KEYS"] = False  # Preserve key order in JSON responses

    # CORS (allow localhost for both Flask server and React dev server)
    CORS(
        app,
        origins=[
            "http://localhost:5000",  # Flask server
            "http://127.0.0.1:5000",
            "http://localhost:3000",  # React dev server
            "http://127.0.0.1:3000",
        ],
    )

    # Register API blueprints
    app.register_blueprint(api, url_prefix="/api")
    app.register_blueprint(wordlist_api, url_prefix="/api")
    app.register_blueprint(progress_api, url_prefix="/api")
    app.register_blueprint(pause_resume_api, url_prefix="/api")
    app.register_blueprint(theme_api, url_prefix="/api")
    app.register_blueprint(assistant_api, url_prefix="/api")
    app.register_blueprint(grid_api, url_prefix="/api")
    app.register_blueprint(constraint_bp, url_prefix="/api")
    app.register_blueprint(clue_api, url_prefix="/api")
    app.register_blueprint(grid_file_api, url_prefix="/api")
    app.register_blueprint(fill_check_api, url_prefix="/api")

    # Error handlers (same envelope shape as handle_error: {"error": {"code", "message"}})
    @app.errorhandler(404)
    def not_found(error):
        """Handle 404 Not Found errors with JSON envelope."""
        from flask import jsonify

        return (
            jsonify({"error": {"code": "NOT_FOUND", "message": "Not found"}}),
            404,
        )

    @app.errorhandler(405)
    def method_not_allowed(error):
        """Handle 405 Method Not Allowed errors with JSON envelope."""
        from flask import jsonify

        return (
            jsonify({"error": {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}}),
            405,
        )

    # Serve frontend (Vite build)
    frontend_dist = os.path.join(base_dir, "frontend", "dist")

    @app.route("/")
    def index():
        """Serve main HTML page from Vite build."""
        if os.path.exists(frontend_dist):
            return send_from_directory(frontend_dist, "index.html")
        else:
            return (
                """
            <html>
            <body>
                <h1>Development Mode</h1>
                <p>The frontend hasn't been built yet. To run in development mode:</p>
                <ol>
                    <li>Install dependencies: <code>npm install</code></li>
                    <li>Run Vite dev server: <code>npm run dev</code></li>
                    <li>Open browser to: <a href="http://localhost:3000">http://localhost:3000</a></li>
                </ol>
                <p>To run in production mode:</p>
                <ol>
                    <li>Build frontend: <code>npm run build</code></li>
                    <li>Restart Flask server</li>
                    <li>Access at: <a href="http://localhost:5000">http://localhost:5000</a></li>
                </ol>
            </body>
            </html>
            """,
                200,
            )

    @app.route("/assets/<path:path>")
    def serve_assets(path):
        """Serve Vite-built assets (JS, CSS, images)."""
        assets_dir = os.path.join(frontend_dist, "assets")
        return send_from_directory(assets_dir, path)

    # Note: Catch-all route should NOT be registered to avoid interfering with API error handling
    # The SPA routing is handled by the root route serving index.html
    # Frontend routes are handled by React Router on the client side

    return app


# Create application instance for direct running
app = create_app()

if __name__ == "__main__":
    # novice-readiness spec 0.2.4 §5 (I6, SERVE-1): debug only when FLASK_DEBUG=1;
    # PORT overrides 5000 (empty counts as unset, spec 0.2.6 §5). run.py is the launcher that explains a port in use.
    app.run(
        host="localhost",
        port=int(os.environ.get("PORT") or "5000"),
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )

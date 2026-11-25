from flask import Blueprint, jsonify

gemini_bp = Blueprint(
    "gemini",
    __name__,
    url_prefix="/api/ai"
)

@gemini_bp.route("/health", methods=["GET"])
def gemini_health():
    return jsonify({
        "status": "ok",
        "message": "Gemini API route aktif"
    })
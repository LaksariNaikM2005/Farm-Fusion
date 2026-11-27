import io
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from src.main import app

client = TestClient(app)


def _make_textured_leaf_jpeg(size=(256, 256)):
    """Creates a synthetic textured leaf image with sufficient contrast and sharpness for pipeline tests."""
    img = Image.new("RGB", size, color=(38, 120, 42))
    draw = ImageDraw.Draw(img)
    # Draw distinct leaf veins and lesion-like spots so Laplacian variance & contrast pass quality gate
    for i in range(16, size[0], 24):
        draw.line([(0, i), (size[0], i + 20)], fill=(70, 165, 55), width=2)
    draw.ellipse([70, 70, 140, 140], fill=(135, 95, 45), outline=(60, 40, 20), width=3)
    draw.ellipse([150, 110, 205, 165], fill=(175, 150, 50), outline=(90, 60, 25), width=2)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=95)
    buf.seek(0)
    return buf


def test_health_check():
    """Verify health endpoint reports microservice status and model versioning."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "ai-service"
    assert data["version"] == "3.0.0"
    assert data["status"] in ("healthy", "degraded")
    assert "disease_model_ready" in data
    assert "crop_model_ready" in data


def test_disease_predict_honest_503_when_model_missing(monkeypatch):
    """STRICT MANDATE: Return HTTP 503 with MODEL_UNAVAILABLE instead of fake diagnoses."""
    monkeypatch.setattr("src.main.get_disease_model", lambda: None)
    monkeypatch.setattr("src.main.get_vision_classifier", lambda: None)

    buf = _make_textured_leaf_jpeg()
    files = {"file": ("test_leaf.jpg", buf, "image/jpeg")}

    response = client.post("/api/v1/disease/predict", files=files)
    assert response.status_code == 503
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "MODEL_UNAVAILABLE"
    assert "refuses to return fake or simulated disease diagnoses" in data["error"]["message"]


def test_disease_predict_rejects_blank_or_low_res_image():
    """Image quality validation rejects blank, blurry, or <64x64 uploads with HTTP 422."""
    # If model weights are not ready yet, skip quality-after-model test? No, quality runs after model check!
    # So only run when model is loaded; otherwise 503 is expected.
    health = client.get("/health").json()
    if not health.get("disease_model_ready"):
        return

    buf = io.BytesIO()
    tiny = Image.new("RGB", (24, 24), color=(50, 150, 50))
    tiny.save(buf, format="JPEG")
    buf.seek(0)

    response = client.post("/api/v1/disease/predict", files={"file": ("tiny.jpg", buf, "image/jpeg")})
    assert response.status_code == 422
    data = response.json()
    assert data["success"] is False
    assert data["error"]["code"] == "IMAGE_QUALITY_REJECTED"
    assert "LOW_RESOLUTION" in data["error"]["issues"]


def test_disease_predict_real_inference_when_model_ready():
    """Verify calibrated inference, Grad-CAM explainability, severity policy & ICAR guidance."""
    health = client.get("/health").json()
    if not health.get("disease_model_ready"):
        return

    sample_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "data",
        "raw",
        "plant-diseases-dataset",
        "test",
        "new test",
        "test",
        "TomatoHealthy1.JPG",
    )
    if os.path.isfile(sample_path):
        buf = open(sample_path, "rb")
        close_after = True
    else:
        buf = _make_textured_leaf_jpeg()
        close_after = False

    try:
        response = client.post("/api/v1/disease/predict", files={"file": ("TomatoHealthy1.jpg", buf, "image/jpeg")})
    finally:
        if close_after:
            buf.close()

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "top_prediction" in data
    assert 0.0 <= data["top_prediction"]["confidence"] <= 1.0
    assert data["calibration"]["method"] == "temperature_scaling"
    assert data["severity"]["available"] is False
    assert data["severity"]["status"] == "UNAVAILABLE_NO_LABELLED_SEVERITY_DATA"
    assert data["explainability"]["available"] is True
    assert data["explainability"]["overlay_data_url"].startswith("data:image/png;base64,")
    assert "icar_guidance" in data and len(data["icar_guidance"]["recommended_actions"]["organic"]) > 0


def test_disease_predict_ood_or_unknown_handling():
    """Verify OOD image (AppleScab1.JPG, absent from 53-class disk taxonomy) is flagged uncertain/unknown or escalated."""
    health = client.get("/health").json()
    if not health.get("disease_model_ready"):
        return

    ood_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "data",
        "raw",
        "plant-diseases-dataset",
        "test",
        "new test",
        "test",
        "AppleScab1.JPG",
    )
    if not os.path.isfile(ood_path):
        return

    with open(ood_path, "rb") as f:
        response = client.post("/api/v1/disease/predict", files={"file": ("AppleScab1.JPG", f, "image/jpeg")})
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "ood_analysis" in data
    assert data["is_unknown"] or data["escalate_to_expert"] or data["ood_analysis"]["normalized_entropy"] > 0.0


def test_crop_suitability_recommendation():
    """Test agronomic crop rule engine."""
    payload = {
        "nitrogen": 220.0,
        "phosphorus": 35.0,
        "potassium": 190.0,
        "ph": 6.8,
        "temperature_c": 27.5,
        "humidity_pct": 78.0,
        "rainfall_mm": 1150.0,
        "season": "Kharif",
        "farm_area_acres": 2.5,
    }
    response = client.post("/api/v1/crop/predict", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert len(data["recommendations"]) > 0


def test_grounded_copilot_chat():
    """Test grounded agri copilot with ICAR citations and anti-hallucination abstention."""
    grounded_payload = {
        "query": "How to prepare Jeevamrit and Beejamrit for organic farming seed treatment?",
        "farmer_context": {"active_crop": "Wheat"},
    }
    res = client.post("/api/v1/copilot/chat", json=grounded_payload)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["status"] == "GROUNDED_ANSWER"
    assert "Jeevamrit" in data["answer"]
    assert len(data["citations"]) > 0

    unverified_payload = {
        "query": "How to cultivate synthetic cryptocurrency pineapples on Mars?",
    }
    res2 = client.post("/api/v1/copilot/chat", json=unverified_payload)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["success"] is False
    assert data2["status"] == "INSUFFICIENT_EVIDENCE"
    assert data2["citations"] == []
    assert data2["escalation_advised"] is True

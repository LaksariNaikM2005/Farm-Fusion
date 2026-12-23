import os
import io
import time
import logging

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(BASE_DIR, ".ultralytics_config"))
os.environ.setdefault("HF_HOME", os.path.join(BASE_DIR, ".model_cache", "hf"))
from fastapi import FastAPI, HTTPException, UploadFile, File, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv

from .models.schemas import (
    CropPredictionInput,
    CropPredictionResponse,
    CopilotChatInput,
    CopilotChatResponse,
)
from .services.crop_engine import evaluate_crop_suitability
from .services.copilot_engine import (
    clear_rag_cache,
    execute_grounded_copilot_chat,
    get_loaded_rag_docs,
)
from .services.ollama_rag import build_and_save_vector_index, get_ollama_status
from .services.quality_validator import assess_image_quality
from .services.icar_guidance import get_icar_guidance

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("farm_fusion.api")

app = FastAPI(
    title="Farm Fusion AI Service",
    description="Grounded Agricultural AI, Calibrated Plant Disease Vision & Explainability Microservice",
    version="3.0.0",
)

_cors_raw = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:8098,http://127.0.0.1:8098,http://localhost:4000,http://127.0.0.1:4000",
)
_cors_origins = [origin.strip() for origin in _cors_raw.split(",") if origin.strip()]
_allow_wildcard = "*" in _cors_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_wildcard else _cors_origins,
    allow_credentials=not _allow_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Model paths (BASE_DIR defined above)


def resolve_model_path(rel_path: str) -> str:
    if os.path.isfile(rel_path):
        return rel_path
    candidate = os.path.join(BASE_DIR, rel_path)
    if os.path.isfile(candidate):
        return candidate
    return candidate


# Model paths
# DISEASE_MODEL_BACKEND: "yolo" (prefer trained YOLOv8 best.pt), "efficientnet", or "auto" (default: efficientnet then yolo)
DISEASE_MODEL_BACKEND = os.getenv("DISEASE_MODEL_BACKEND", "auto").strip().lower()
MODEL_PATH = resolve_model_path(os.getenv("MODEL_PATH", "models/disease_yolov8.pt"))
YOLO_ROI_PATH = resolve_model_path(os.getenv("YOLO_ROI_PATH", "models/disease_yolo_roi.pt"))
EFFICIENTNET_MODEL_PATH = resolve_model_path(
    os.getenv("EFFICIENTNET_MODEL_PATH", "models/efficientnet_b3_disease_v3.pt")
)
CROP_MODEL_PATH = resolve_model_path(os.getenv("CROP_MODEL_PATH", "models/crop_production_regressor.pkl"))
YOLO_CONF_THRESHOLD = float(os.getenv("YOLO_CONF_THRESHOLD", "0.72"))
YOLO_UNKNOWN_THRESHOLD = float(os.getenv("YOLO_UNKNOWN_THRESHOLD", "0.50"))
YOLO_MIN_MARGIN = float(os.getenv("YOLO_MIN_MARGIN", "0.12"))

_disease_model = None
_vision_model = None


def _resolve_active_backend():
    """Return ('yolo', yolo_model, None) or ('efficientnet', None, vision_engine) or ('none', None, None)."""
    if DISEASE_MODEL_BACKEND == "yolo":
        yolo_model = get_disease_model()
        if yolo_model is not None:
            return "yolo", yolo_model, None
        vision_engine = get_vision_classifier()
        if vision_engine is not None:
            return "efficientnet", None, vision_engine
        return "none", None, None

    vision_engine = get_vision_classifier()
    if vision_engine is not None:
        return "efficientnet", None, vision_engine
    if DISEASE_MODEL_BACKEND != "efficientnet":
        yolo_model = get_disease_model()
        if yolo_model is not None:
            return "yolo", yolo_model, None
    return "none", None, None


def _build_yolo_prediction_response(image, yolo_model, filename: str, quality_report: dict) -> dict:
    """Run YOLOv8 inference and format the response to match the Farm Fusion backend contract."""
    t0 = time.perf_counter()
    results = yolo_model(image, verbose=False)
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    predictions = []
    for r in results:
        if getattr(r, "probs", None) is not None:
            top5 = r.probs.top5
            top5conf = r.probs.top5conf.tolist()
            for idx, conf in zip(top5, top5conf):
                predictions.append({
                    "disease": r.names.get(int(idx), f"Class_{idx}"),
                    "confidence": round(float(conf), 4),
                    "raw_confidence": round(float(conf), 4),
                    "boundingBox": None,
                })
        elif getattr(r, "boxes", None) is not None:
            for box in r.boxes:
                cls_id = int(box.cls[0].item())
                cls_name = r.names.get(cls_id, f"Class_{cls_id}")
                conf = float(box.conf[0].item())
                coords = box.xyxy[0].tolist()
                predictions.append({
                    "disease": cls_name,
                    "confidence": round(conf, 4),
                    "raw_confidence": round(conf, 4),
                    "boundingBox": {
                        "xMin": round(coords[0], 2),
                        "yMin": round(coords[1], 2),
                        "xMax": round(coords[2], 2),
                        "yMax": round(coords[3], 2),
                    },
                })

    if not predictions:
        raise RuntimeError("YOLO inference produced no predictions.")

    predictions.sort(key=lambda p: p["confidence"], reverse=True)
    top_cand = predictions[0]
    top_conf = float(top_cand["confidence"])
    second_conf = float(predictions[1]["confidence"]) if len(predictions) > 1 else 0.0
    margin = round(top_conf - second_conf, 4)

    is_unknown = top_conf < YOLO_UNKNOWN_THRESHOLD
    escalate = is_unknown or top_conf < YOLO_CONF_THRESHOLD or margin < YOLO_MIN_MARGIN
    diagnosed_label = "UNKNOWN_OR_UNCERTAIN" if is_unknown else top_cand["disease"]

    if is_unknown:
        prediction_status = "UNKNOWN_OR_UNCERTAIN"
        warning = (
            f"Low confidence ({top_conf * 100:.1f}%) — unknown or out-of-distribution leaf condition detected. "
            "Diagnosis withheld to protect crop safety and escalated for Agricultural Expert review."
        )
    elif escalate:
        prediction_status = "UNCERTAIN_ESCALATE_TO_EXPERT"
        warning = (
            f"Confidence ({top_conf * 100:.1f}%) or top-2 margin ({margin * 100:.1f}%) is uncertain. "
            "Please verify with an Agricultural Expert before applying treatments."
        )
    else:
        prediction_status = "DIAGNOSED"
        warning = None

    icar_guidance = get_icar_guidance(diagnosed_label, base_dir=BASE_DIR)
    model_arch = "yolov8n-cls" if getattr(yolo_model, "task", "") == "classify" else f"yolov8-{getattr(yolo_model, 'task', 'unknown')}"

    top_prediction = {
        "disease": diagnosed_label,
        "candidate_disease": top_cand["disease"],
        "confidence": top_cand["confidence"],
        "raw_confidence": top_cand["raw_confidence"],
        "boundingBox": top_cand["boundingBox"],
    }

    return {
        "success": True,
        "filename": filename,
        "model_version": "yolov8-best-pt",
        "model_arch": model_arch,
        "prediction_status": prediction_status,
        "is_unknown": is_unknown,
        "detected_count": len(predictions),
        "top_prediction": top_prediction,
        "all_predictions": predictions,
        "escalate_to_expert": escalate,
        "warning": warning,
        "calibration": {
            "method": "none_raw_softmax",
            "temperature": 1.0,
            "raw_confidence": top_cand["raw_confidence"],
            "calibrated_confidence": top_cand["confidence"],
        },
        "ood_analysis": {
            "is_unknown": is_unknown,
            "escalate_to_expert": escalate,
            "calibrated_confidence": top_cand["confidence"],
            "top2_margin": margin,
            "min_confidence": YOLO_UNKNOWN_THRESHOLD,
            "min_margin": YOLO_MIN_MARGIN,
        },
        "region_detection": {
            "mode": "FULL_IMAGE_CLASSIFICATION" if getattr(yolo_model, "task", "") == "classify" else "YOLO_DETECTION",
            "primary_box": top_cand["boundingBox"],
        },
        "explainability": {
            "available": False,
            "reason": "Grad-CAM is not enabled for standalone YOLOv8n-cls backend.",
        },
        "severity": {
            "available": False,
            "status": "UNAVAILABLE_NO_LABELLED_SEVERITY_DATA",
            "message": (
                "Quantitative severity estimation is not enabled because the training dataset "
                "contains disease class labels without ground-truth % lesion severity annotations."
            ),
        },
        "icar_guidance": icar_guidance,
        "quality_report": quality_report,
        "inference_latency_ms": latency_ms,
    }


def get_disease_model():
    """Lazily load standalone YOLOv8 weights if mounted."""
    global _disease_model
    if _disease_model is not None:
        return _disease_model
    if not os.path.isfile(MODEL_PATH):
        return None
    try:
        from ultralytics import YOLO
        _disease_model = YOLO(MODEL_PATH)
        return _disease_model
    except Exception as e:
        logger.warning("Failed to initialize YOLO model from %s: %s", MODEL_PATH, e)
        return None


def get_vision_classifier():
    """Lazily load the calibrated EfficientNet-B3 disease diagnosis engine."""
    global _vision_model
    if _vision_model is not None:
        return _vision_model
    if not os.path.isfile(EFFICIENTNET_MODEL_PATH):
        return None
    try:
        from .services.inference_engine import UpgradedDiseaseDiagnosisEngine
        roi_path = YOLO_ROI_PATH if os.path.isfile(YOLO_ROI_PATH) else None
        _vision_model = UpgradedDiseaseDiagnosisEngine(
            checkpoint_path=EFFICIENTNET_MODEL_PATH,
            yolo_roi_weights_path=roi_path,
            base_dir=BASE_DIR,
        )
        return _vision_model
    except Exception as e:
        logger.exception("Failed to load UpgradedDiseaseDiagnosisEngine: %s", e)
        return None


@app.get("/health")
async def health():
    """Health check reporting accurate model readiness, calibration, and versioning status."""
    backend, yolo_model, vision_engine = _resolve_active_backend()
    has_crop_weights = os.path.isfile(CROP_MODEL_PATH)

    if backend == "yolo" and yolo_model is not None:
        disease_ready = True
        active_path = MODEL_PATH
        model_type = f"YOLOV8_{str(getattr(yolo_model, 'task', 'classify')).upper()}"
        num_classes = len(getattr(yolo_model, "names", {}) or {})
        roi_mode = "FULL_IMAGE_CLASSIFICATION" if getattr(yolo_model, "task", "") == "classify" else "YOLO_DETECTION"
    elif backend == "efficientnet" and vision_engine is not None:
        disease_ready = True
        active_path = EFFICIENTNET_MODEL_PATH
        model_type = "EFFICIENTNET_B3_CALIBRATED+YOLO_ROI"
        num_classes = getattr(vision_engine, "num_classes", 0)
        roi_mode = getattr(getattr(vision_engine, "roi_detector", None), "mode", "NONE")
    else:
        disease_ready = False
        active_path = MODEL_PATH if DISEASE_MODEL_BACKEND == "yolo" else EFFICIENTNET_MODEL_PATH
        model_type = "NONE"
        num_classes = 0
        roi_mode = "NONE"

    return {
        "service": "ai-service",
        "version": "3.0.0",
        "status": "healthy" if disease_ready else "degraded",
        "disease_model_backend": DISEASE_MODEL_BACKEND,
        "disease_model_ready": disease_ready,
        "disease_model_path": active_path,
        "disease_model_type": model_type,
        "calibrated_temperature": getattr(vision_engine, "temperature", None) if backend == "efficientnet" else None,
        "yolo_roi_mode": roi_mode,
        "num_classes": num_classes,
        "crop_model_ready": has_crop_weights,
        "crop_model_path": CROP_MODEL_PATH,
        "rag_ready": True,
        "ollama": get_ollama_status(timeout_sec=1.5),
    }


@app.post("/predict/disease", summary="Legacy alias for disease prediction", status_code=status.HTTP_200_OK)
@app.post("/disease/predict", summary="Modular alias for disease prediction", status_code=status.HTTP_200_OK)
@app.post("/disease/detect", summary="Detect plant diseases (alias)", status_code=status.HTTP_200_OK)
@app.post("/api/v1/disease/detect", summary="Detect plant diseases (alias)", status_code=status.HTTP_200_OK)
@app.post("/api/v1/disease/predict", summary="Detect plant diseases from crop leaf photograph", status_code=status.HTTP_200_OK)
async def predict_plant_disease(
    file: UploadFile = File(..., description="Crop leaf image file (JPEG, PNG, WEBP)"),
    include_gradcam: bool = Query(True, description="Include Grad-CAM heatmap overlay"),
):
    """
    Production plant disease diagnosis endpoint:
    1. Rejects with HTTP 503 MODEL_UNAVAILABLE if validated weights are absent (no fake predictions).
    2. Validates MIME type, size (<= 5 MB), and image integrity.
    3. Validates image quality (resolution, blur, exposure, contrast) -> HTTP 422 IMAGE_QUALITY_REJECTED.
    4. Runs YOLO/ROI localization + calibrated EfficientNet-B3 + OOD rejection + Grad-CAM + ICAR guidance.
    """
    backend, yolo_model, vision_engine = _resolve_active_backend()

    if backend == "none":
        logger.error("Inference rejected: no validated disease model weights loaded.")
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "error": {
                    "code": "MODEL_UNAVAILABLE",
                    "message": (
                        "Plant disease vision model weights are not found or offline. "
                        f"Expected calibrated weights at '{EFFICIENTNET_MODEL_PATH}' or YOLO weights at '{MODEL_PATH}'. "
                        "To protect crop health, Farm Fusion refuses to return fake or simulated disease diagnoses."
                    ),
                },
            },
        )

    # Normalize Content-Type and support common browser/camera image formats (including AVIF/BMP/GIF/TIFF/JFIF)
    mime_aliases = {
        "image/jpg": "image/jpeg",
        "image/pjpeg": "image/jpeg",
        "image/jfif": "image/jpeg",
        "image/x-png": "image/png",
        "image/x-webp": "image/webp",
        "image/x-ms-bmp": "image/bmp",
    }
    raw_content_type = (file.content_type or "").split(";")[0].strip().lower()
    normalized_type = mime_aliases.get(raw_content_type, raw_content_type)
    allowed_mime_types = {
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif",
        "image/bmp",
        "image/tiff",
        "application/octet-stream",
        "",
    }
    if normalized_type not in allowed_mime_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file type '{file.content_type}'. Supported: JPEG, PNG, WEBP, AVIF, BMP, GIF, TIFF.",
        )

    contents = await file.read()
    if not contents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    max_size_bytes = 5 * 1024 * 1024
    if len(contents) > max_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File size exceeds the 5 MB limit.",
        )

    from PIL import Image, UnidentifiedImageError
    try:
        parsed = Image.open(io.BytesIO(contents))
        detected_format = (parsed.format or "").upper()
        if detected_format not in {"JPEG", "JPG", "PNG", "WEBP", "MPO", "AVIF", "GIF", "BMP", "TIFF"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported image format '{detected_format or 'unknown'}'. Supported: JPEG, PNG, WEBP, AVIF, BMP, GIF, TIFF.",
            )
        image = parsed.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to parse image file. Please provide a valid JPEG, PNG, WEBP, or AVIF image.",
        )

    # Image Quality Gate
    quality_report = assess_image_quality(image)
    if not quality_report["passed"]:
        logger.info("Rejected low-quality upload '%s': %s", file.filename, quality_report["issues"])
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "success": False,
                "error": {
                    "code": "IMAGE_QUALITY_REJECTED",
                    "message": "Uploaded image failed quality validation checks. Please retake a clearer, well-lit leaf photo.",
                    "issues": quality_report["issues"],
                    "recommendations": quality_report["recommendations"],
                },
                "quality_report": quality_report,
            },
        )

    try:
        if backend == "efficientnet" and vision_engine is not None:
            result = vision_engine.predict(image, include_gradcam=include_gradcam)
            logger.info(
                "Diagnosis file='%s' status=%s disease='%s' cal_conf=%.4f ood=%s latency=%.1fms",
                file.filename,
                result["prediction_status"],
                result["top_prediction"]["disease"],
                result["top_prediction"]["confidence"],
                result["is_unknown"],
                result["inference_latency_ms"],
            )
            return {
                "success": True,
                "filename": file.filename,
                "detected_count": len(result["all_predictions"]),
                "quality_report": quality_report,
                **result,
            }

        # YOLOv8 classification/detection backend (e.g., trained best.pt)
        result = _build_yolo_prediction_response(
            image=image,
            yolo_model=yolo_model,
            filename=file.filename or "leaf.jpg",
            quality_report=quality_report,
        )
        logger.info(
            "YOLO Diagnosis file='%s' status=%s disease='%s' conf=%.4f ood=%s latency=%.1fms",
            file.filename,
            result["prediction_status"],
            result["top_prediction"]["disease"],
            result["top_prediction"]["confidence"],
            result["is_unknown"],
            result["inference_latency_ms"],
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Inference failure on '%s': %s", file.filename, e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Inference failure: {str(e)}",
        )


@app.post("/crop/recommend", response_model=CropPredictionResponse, summary="Legacy alias for crop recommendation")
@app.post("/api/v1/crop/predict", response_model=CropPredictionResponse, summary="Evaluate crop suitability and expected yield")
async def predict_crop_suitability(input_data: CropPredictionInput):
    try:
        return evaluate_crop_suitability(input_data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Crop prediction evaluation failed: {str(e)}",
        )


@app.post("/api/v1/ai/copilot", response_model=CopilotChatResponse, summary="Grounded Agricultural Copilot Chat (alias)")
@app.post("/api/v1/copilot/chat", response_model=CopilotChatResponse, summary="Grounded Agricultural Copilot Chat")
async def copilot_chat(chat_input: CopilotChatInput):
    try:
        return execute_grounded_copilot_chat(chat_input)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Agricultural copilot search failed: {str(e)}",
        )


@app.post("/api/v1/copilot/index/rebuild", summary="Rebuild Ollama semantic vector index for RAG corpus")
async def rebuild_copilot_vector_index():
    docs = get_loaded_rag_docs()
    result = build_and_save_vector_index(docs)
    clear_rag_cache()
    if not result.get("success"):
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=result)
    return result

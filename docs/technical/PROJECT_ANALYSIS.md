# Farm Fusion — Project Analysis (Phase 1)

**Date:** 2026-12-22  
**Repository Root:** `C:\Users\AAA\farm fusion`

## 1. Existing Architecture

Farm Fusion is a three-service monorepo:

1. **Frontend (`frontend/`)** — React 18 SPA built with Vite 8, Redux Toolkit, React Router 7, Tailwind CSS 3, Axios, React Hot Toast, React Icons, Recharts, and Socket.IO client. Default dev port: `8098`.
2. **Backend API (`backend/`)** — Node.js (ESM) Express 4 server with Mongoose 8 (MongoDB), JWT auth, Helmet, CORS, rate limiting, Morgan logging, Multer (memory storage, 5 MB limit), and Socket.IO 4. Default port: `4000`.
3. **AI Microservice (`ai-service/`)** — Python 3.11 FastAPI service with PyTorch `2.6.0+cu124` (CUDA RTX 3050 6 GB), Ultralytics `8.4.220`, Pillow `13.0.0`, OpenCV, NumPy, and scikit-learn. Default port: `8000`.

## 2. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18.3, Vite 8.3, Redux Toolkit 2.11, React Router 7.18, Tailwind CSS 3.4, Axios 1.7 |
| Backend | Node.js ESM, Express 4.19, Mongoose 8.5, JWT, bcryptjs, Multer, Socket.IO 4.8 |
| AI Service | Python 3.11.9, FastAPI, PyTorch 2.6+cu124, Ultralytics 8.4, Pillow 13, EfficientNet-B3, YOLOv8n |
| Database | MongoDB (`farm_fusion` default via `MONGODB_URI`) |
| DevOps | Docker Compose, GitHub Actions CI |

## 3. Disease Classification Pipeline

- **Upload Entry (Frontend):** `frontend/src/pages/farmer/AIDiagnosis.jsx` uploads leaf photos (normalizing non-JPEG/PNG/WEBP formats such as AVIF/BMP/GIF to JPEG via canvas) to `POST /api/v1/disease/detect`.
- **Proxy Controller (Backend):** `backend/src/controllers/diseaseDiagnosis.controller.js` verifies image magic bytes, validates 5 MB cap, forwards multipart payload to `${env.aiServiceUrl}/api/v1/disease/predict`, persists a `DiseaseDiagnosis` document in MongoDB, and broadcasts Socket.IO notifications to the farmer (and active experts when escalated).
- **Vision Microservice (`ai-service/src/main.py`):**
  1. Validates/normalizes MIME type and Pillow image format.
  2. Runs quality gate (`ai-service/src/services/quality_validator.py`) returning HTTP `422 IMAGE_QUALITY_REJECTED` on blurry/blank/low-res/overexposed inputs.
  3. Runs YOLO leaf ROI localization (`ai-service/models/disease_yolo_roi.pt`, mAP@50 `0.9033`).
  4. Runs calibrated **EfficientNet-B3** (`ai-service/models/efficientnet_b3_disease_v3.pt`, 53 classes, temperature-scaled, OOD rejection via entropy + cosine similarity).
  5. Generates Grad-CAM saliency overlay (`explainability.overlay_data_url`).
  6. Attaches basic guidance from `ai-service/src/services/icar_guidance.py`.
- **Additional Trained Classifier:** `runs/classify/farm_fusion_disease/weights/best.pt` (`YOLOv8n-cls`, 3.10 MB, 53 classes, trained on leakage-free `splits_v3/yolo_cls_view` — 99.2% held-out test Top-1, 100.0% Top-5, 1.1 ms GPU inference).

### Existing Disease Prediction Response Format
`POST /api/v1/disease/detect` returns HTTP `201`:
- `success`: `true`
- `detection`: `{ diagnosisId, potentialDisease, candidateDisease, confidencePercentage, calibratedConfidence, predictionStatus, isUnknown, escalateToExpert, modelVersion, modelArch, symptoms, recommendedActions: { organic, chemical }, verifiedSource, escalationAdvice, disclaimer, explainability, qualityReport, calibration, oodAnalysis, regionDetection, severity, allPredictions, warning }`
- `data`: persisted MongoDB summary object.

## 4. Dataset Class Inventory

- **Raw Path:** `C:\Users\AAA\farm fusion\ai-service\data\raw\plant-diseases-dataset\Plant Diseases Dataset(Augmented)`
- **Raw `Train` & `Valid`:** `55` top-level folders each (`67,690` files in `Train` and `67,690` identical duplicates in `Valid`).
- **Hidden Nested Class:** `Apple___Apple_scab` (`2,016` images) is nested inside `Apple___Cedar_apple_rust/Apple___Apple_scab/`, excluded from `splits_v3` (3 images exist in independent test).
- **Duplicate Container Folders:** `Maize/` (`400` files) and `Rice/` (`452` files) duplicate the flat `Corn_(maize)___*` and `Rice___*` classes.
- **Clean Leakage-Free Split (`splits_v3`):** `53` classes, `64,784` unique images (`45,350` train, `9,735` val, `9,699` test) with `0` hash/group overlap.
- **Master Treatment Scope:** `54` dataset classes (`53` in `splits_v3` + `Apple___Apple_scab`) + `1` `UNKNOWN_OR_UNCERTAIN` fallback = **`55` records**.

## 5. Existing API Endpoints (Backend `backend/src/app.js`)

- `/health` — service health checks.
- `/api/v1/auth` — registration, login, invite, reset password.
- `/api/v1/farms`, `/api/v1/soil-tests` (`/crops`), `/api/v1/crop-cycles` (`/lifecycle`), `/api/v1/finance` (`/expenses`).
- `/api/v1/disease-diagnoses` (`/disease`) — `POST /upload`, `POST /detect`, `GET /`, `GET /:id`, `PATCH /:id/escalate`, `PATCH /:id/review`.
- `/api/v1/livestock` (`/veterinary`), `/api/v1/education` (`/student`), `/api/v1/forum`, `/api/v1/notifications`.
- `/api/v1/equipment`, `/api/v1/consultations` (`/appointments`), `/api/v1/external`, `/api/v1/marketplace` (`/products`).
- `/api/v1/admin`, `/api/v1/orders`, `/api/v1/reviews`, `/api/v1/schemes`, `/api/v1/sustainability`, `/api/v1/cases`, `/api/v1/knowledge`, `/api/v1/chat`, `/api/v1/analytics`, `/api/v1/ai`, `/api/v1/institutions`, `/api/v1/monitoring` (`/automation`).

*Gap discovered:* No dedicated `/api/treatments` or `/api/v1/treatments` endpoints existed prior to this module.

## 6. Database Structure (MongoDB / Mongoose)

Core models relevant to disease diagnosis & management:
- `user.model.js` — accounts, `role`, `isActive`, `expertVerificationStatus`, `organizationId`.
- `diseaseDiagnosis.model.js` — persists `farmerId`, `farmId`, `plotId`, `cropName`, `imageUrl`, `diagnosedDisease`, `confidence`, `boundingBox`, `allPredictions`, `aiModelAvailable`, `escalatedToExpert`, `treatmentRecommendations`, `expertReview`, `status`.
- `notification.model.js`, `knowledgeDocument.model.js`, `farm.model.js`, `plot.model.js`, `cropCycle.model.js`.

## 7. Authentication & Role Permissions (`backend/src/middleware/rbac.middleware.js`)

- Bearer JWT verified against `env.jwtSecret` (`requireAuthentication` / `protect` and `optionalAuthentication`).
- Roles: `FARMER`, `STUDENT`, `EXPERT`, `PROFESSOR`, `SCIENTIST`, `ADMIN`, `BUILDER_ADMIN`, `CLIENT_ADMIN`.
- `requireVerifiedSpecialist` blocks unverified experts from specialist-only actions.
- `requireOrganizationScope` enforces tenant boundaries.

## 8. Existing Treatment Module Status & Missing Features

- `backend/src/controllers/diseaseDiagnosis.controller.js` contained a small unused `ICAR_TREATMENTS` constant (4 generic keys).
- `ai-service/src/services/icar_guidance.py` provided basic inline disease strings, without unified verification-status taxonomy, regulatory blocking (`Streptocycline`, `Captafol`), alias resolution across nested dataset names, audit logging, or farmer feedback capture.
- A partial `solution/` folder already held `DISEASE_TREATMENT_MASTER.{csv,xlsx,json}`, `data/*.json`, and `reports/TREATMENT_COVERAGE.md`.
- Missing prior to this integration: `PROJECT_ANALYSIS.md`, `README.md`, `sources/`, `schemas/`, `backend/` service/routes/validator wired into Express, `frontend/` `TreatmentPanel.jsx` + CSS wired into `AIDiagnosis.jsx`, automated `tests/`, `DATASET_AUDIT.md`, and `IMPLEMENTATION_REPORT.md`.

## 9. Integration Requirements & Risks

- **Zero disruption:** Preserve all existing disease detection endpoints, Grad-CAM overlays, quality gates, model weights, and unrelated dashboard pages.
- **Regulatory safety:** Never expose `Streptocycline`/`Streptomycin`/`Tetracycline`/`Captafol`, never claim `CIBRC_LABEL_VERIFIED` without inspecting current label PDFs, never auto-spray pests/viruses/low-confidence predictions.
- **Lab-to-field domain shift:** Documented in `ai-service/docs/PLANT_DISEASE_SYSTEM_REPORT.md` — EfficientNet-B3 scores 99.57% on curated lab split vs 21.02% on external PlantDoc field images, making OOD rejection and expert escalation mandatory.

## 10. Implementation Plan

1. Validate existing `solution/DISEASE_TREATMENT_MASTER.*` and `solution/data/*.json`.
2. Complete `sources/`, `schemas/`, `DATASET_AUDIT.md`, and `README.md`.
3. Implement `solution/backend/{treatment_validator.js,treatment_service.js,treatment_routes.js}` with audit logging, feedback capture, blocked-active filtering, and strict alias/confidence rules.
4. Mount routes in `backend/src/app.js` (`/api/treatments` and `/api/v1/treatments`) and enrich `diseaseDiagnosis.controller.js` with `treatmentPlan` (non-breaking).
5. Build `solution/frontend/{TreatmentPanel.jsx,treatment.css}` and render inside `frontend/src/pages/farmer/AIDiagnosis.jsx`.
6. Write and run automated tests covering all 54 dataset classes, validation/safety rules, API endpoints, and RBAC.
7. Run frontend production build (`vite build`), syntax checks, and generate `solution/reports/IMPLEMENTATION_REPORT.md`.

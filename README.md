# Farm Fusion

Farm Fusion is a full-stack smart agriculture platform combining plant disease diagnostics, crop intelligence, an AI Farmer Copilot (hybrid RAG + local Ollama), equipment rentals, an agri marketplace with UPI and COD checkout, government schemes, farm lifecycle reminders, and expert consultations.

## Architecture

- **Frontend** (`frontend/`): React 18, Vite, TypeScript/JSX, Tailwind CSS, Redux Toolkit, Recharts
- **Backend** (`backend/`): Node.js 20+, Express, MongoDB (Mongoose), JWT RBAC, Socket.IO
- **AI Service** (`ai-service/`): Python 3.11+, FastAPI, PyTorch, Ultralytics YOLOv8, NumPy, Ollama (`nomic-embed-text` + optional `qwen2.5:3b`)

```text
React Frontend (:5173)  ──►  Express API (:4000)  ──►  MongoDB
                                  │
                                  └──►  FastAPI AI Service (:8000)  ──►  Ollama (:11434)
```

## Key Features

- **Plant Disease Diagnostics**: YOLO leaf ROI detection + calibrated EfficientNet-B3 / ConvNeXt-Tiny / YOLOv8n-cls classification, OOD rejection, Grad-CAM overlays, and ICAR-aligned treatment guidance. Returns HTTP `503 MODEL_UNAVAILABLE` if model weights are offline—never fabricates diagnoses.
- **AI Farmer Copilot (Hybrid RAG)**: Retrieves from 221 verified ICAR/DAHD/KCC/scheme documents using Ollama `nomic-embed-text` dense embeddings + BM25-IDF with whole-word title matching, multi-token OOD abstention, and blocked-active safety filtering (`Streptocycline`, `Streptomycin`, `Tetracycline`, `Plantomycin`, `Captafol`).
- **Crop Intelligence & Profitability**: Dynamic crop scoring, NPK/Urea/DAP/MOP calculator, live APMC market prices, Bear/Base/Bull scenarios, and sensitivity analysis.
- **Agri Marketplace & Equipment Rental**: Browse 150+ farm inputs and 40+ rental machines with atomic stock reservation, conflict-free date booking, and unified payment checkout supporting **Online UPI (BHIM, PhonePe, Paytm)** and **Cash on Delivery (COD)**.
- **Farm Lifecycle Engine**: Stage-based crop tracking with automated SMS reminders (`Twilio`, `MSG91`, or preview log).
- **Expert Consultations & Case Studies**: Verified ICAR-KVK desks, Google Meet / WhatsApp scheduling, and nearby institution lookup.

## Model Benchmarks

Measured on held-out test splits:

| Model | Task | Key Metric |
|---|---|---|
| **EfficientNet-B3** | 53-class leaf disease | **99.57%** test accuracy (`9,699` images, ECE `0.00166` after temperature scaling) |
| **ConvNeXt-Tiny** | 53-class leaf disease | **99.02%** test accuracy (`9,699` images, `18.2 ms` mean latency) |
| **YOLOv8n-cls (v1)** | 53-class leaf disease | **99.29%** val top-1 accuracy (38 epochs, early-stopped) |
| **YOLOv8n-cls (v2)** | 53-class leaf disease | **98.77%** test top-1 / **99.92%** top-5 (10 epochs, batch 8, `0.8 ms` inference) |
| **YOLOv8n Leaf ROI** | Leaf detection | **0.9033** mAP@50 (`2,332` train / `236` val) |
| **Copilot Hybrid RAG** | Retrieval & abstention | **1.000** Hit@1 / Hit@3 / MRR, **1.000** OOD abstention (30% held-out test split, 0 safety leaks) |

Dataset split ratios:
- Plant disease vision (`ai-service/data/processed/splits_v3/`): **70.00% : 15.03% : 14.97%** (`45,350` train / `9,735` val / `9,699` test)
- Copilot RAG evaluation (`ai-service/data/datasets/rag/copilot_eval_benchmark.json`): **70% val / 30% held-out test** (`100` queries)

## Quick Start

### Prerequisites
- Node.js 20+
- Python 3.11+
- MongoDB running locally or remotely
- Optional: [Ollama](https://ollama.com/) (`ollama pull nomic-embed-text`; optionally `ollama pull qwen2.5:3b` for generative answers)

### 1. Install Dependencies

```powershell
# Frontend
npm --prefix frontend install

# Backend
npm --prefix backend install

# AI Service
cd ai-service
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
cd ..
```

### 2. Configure Environment

Copy each `.env.example` to `.env` and fill in your values:

- `backend/.env` (`MONGO_URI`, `JWT_SECRET`, `PORT=4000`, `AI_SERVICE_URL=http://localhost:8000`, optional SMS provider keys)
- `frontend/.env` (`VITE_API_URL=http://localhost:4000/api/v1`, `VITE_MERCHANT_UPI_ID=farmfusion@upi`)
- `ai-service/.env` (`OLLAMA_ENABLED=true`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`, `OLLAMA_EMBED_MODEL=nomic-embed-text`, `OLLAMA_MODEL=qwen2.5:3b`)

### 3. Run All Services

```powershell
npm run dev
```

Or run individually:
```powershell
npm run dev:backend     # http://localhost:4000
npm run dev:frontend    # http://localhost:5173
npm run dev:ai          # http://localhost:8000
```

### 4. Build RAG Index & Evaluate

```powershell
cd ai-service
.\.venv\Scripts\python.exe scripts/build_rag_index.py
.\.venv\Scripts\python.exe scripts/evaluate_copilot_rag.py
```

### 5. Re-train YOLOv8n-cls Disease Classifier

```powershell
cd ai-service
.\.venv\Scripts\python.exe scripts/retrain_yolov8_cls.py
```

## Project Structure

```text
farm-fusion/
├── ai-service/        # FastAPI service, models, datasets, RAG vector store, scripts & tests
├── backend/           # Express API, MongoDB models, controllers, routes & services
├── frontend/          # React + Vite SPA
├── docs/              # Technical documentation and project records
├── scripts/           # Development launcher and utilities
└── docker-compose.yml # Containerized deployment configuration
```

## Core API Routes

| Service | Base URL | Main Routes |
|---|---|---|
| **Backend** | `/api/v1` | `/auth`, `/farmer-profile`, `/farms`, `/crop-cycles`, `/crops`, `/disease`, `/schemes`, `/marketplace`, `/products`, `/orders`, `/orders/:id/pay`, `/equipment`, `/equipment/bookings`, `/equipment/bookings/:id/pay`, `/consultations`, `/cases`, `/institutions`, `/ai` |
| **AI Service** | `:8000` | `/health`, `/api/v1/disease/predict`, `/api/v1/crop/predict`, `/api/v1/copilot/chat`, `/api/v1/copilot/index/rebuild` |

## Testing

```powershell
# Frontend production build
npm run build

# AI service tests
cd ai-service
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD="1"
.\.venv\Scripts\python.exe -m pytest tests/test_ollama_rag.py tests/test_endpoints.py -v
```

## License

See [LICENSE](LICENSE).

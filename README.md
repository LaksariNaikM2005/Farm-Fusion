# 🌱 Farm Fusion — Smart Agriculture Ecosystem

> **Production-grade, grounded smart agriculture platform unifying precision agronomy, AI leaf disease diagnostics, APMC Mandi market intelligence, equipment rentals, verified commerce, and expert consultations.**

---

## 📑 Table of Contents
1. [Architectural Overview](#-architectural-overview)
2. [Strict Engineering Mandates](#-strict-engineering-mandates)
3. [Technology Stack](#-technology-stack)
4. [Monorepo Structure](#-monorepo-structure)
5. [Prerequisites & Environment Configuration](#-prerequisites--environment-configuration)
6. [Initial Builder Admin Bootstrap (CLI)](#-initial-builder-admin-bootstrap-cli)
7. [Cryptographic Invitation System](#-cryptographic-invitation-system)
8. [Running the Services](#-running-the-services)
   - [Local Development](#local-development)
   - [Docker Deployment](#docker-deployment)
9. [API Documentation & Endpoints](#-api-documentation--endpoints)
   - [Backend API (`http://localhost:4000/api/v1`)](#backend-api)
   - [AI/ML Microservice (`http://localhost:8000`)](#aiml-microservice)
10. [Automated Testing & Verification](#-automated-testing--verification)

---

## 🏛 Architectural Overview

```
                      ┌─────────────────────────────────────────┐
                      │          React 18 + Vite SPA            │
                      │  (Tailwind CSS, 3-State Theme System)   │
                      └────────────────────┬────────────────────┘
                                           │
                   HTTP/REST & WebSockets  │  (JWT Authentication)
                                           ▼
                      ┌─────────────────────────────────────────┐
                      │          Node.js Express Backend        │
                      │  - Multi-Tenant RBAC & Org Scope        │
                      │  - Atomic Inventory & Conflict Engine   │
                      │  - APMC Mandi Analytics & Open-Meteo    │
                      │  - Stripe SDK Checkout & Webhooks       │
                      └────────────┬───────────────┬────────────┘
                                   │               │
                     Mongoose ODM  │               │  HTTP REST (JSON/Multipart)
                                   ▼               ▼
          ┌───────────────────────────┐  ┌────────────────────────────────────┐
          │   MongoDB Replica Set     │  │   Python 3.11+ FastAPI AI Service  │
          │   - Users & Audit Logs    │  │   - YOLOv8 Vision Disease Engine   │
          │   - Farms, Plots, Soils   │  │   - ICAR Agronomic Regressor       │
          │   - Bookings & Orders     │  │   - Grounded Copilot (RAG Engine)  │
          └───────────────────────────┘  └────────────────────────────────────┘
```

---

## 🛡 Strict Engineering Mandates

1. **NO FAKE FALLBACKS**: The AI vision diagnosis endpoint never returns simulated or hardcoded disease predictions (e.g. fake "Tomato Early Blight" at 0.92 confidence) when model weights are missing or offline. If weights are absent, it strictly returns **HTTP 503 `MODEL_UNAVAILABLE`**.
2. **NO FABRICATED RAG**: The Agricultural Copilot RAG service uses source document chunking, semantic retrieval, and exact source attribution. If retrieval similarity falls below threshold, it strictly returns **`INSUFFICIENT_EVIDENCE`** rather than fabricating ungrounded advice.
3. **NO PUBLIC ADMIN REGISTRATION**: Public registration endpoints (`/auth/register`) strictly reject any attempt to register as `BUILDER_ADMIN`, `CLIENT_ADMIN`, or specialist roles (`EXPERT`, `PROFESSOR`, `SCIENTIST`). Only `FARMER` or `STUDENT` accounts can register publicly.
4. **BACKEND-ENFORCED RBAC & TENANT ISOLATION**: Permissions, ownership (`farmerId` / `ownerId`), and organizational boundaries (`organizationId`) are enforced on every backend route, independent of frontend routing.
5. **VERIFIED COMMERCE & PAYMENTS**: Order totals and equipment rental rates are calculated strictly on the server. Orders are never marked `PAID` from frontend callbacks; fulfillment is verified via Stripe Webhooks with atomic stock locking and idempotency protection.
6. **UNIFIED FRONTEND STYLING**: Built with React + Vite + Tailwind CSS with CSS custom variables for light, dark, and system themes (`localStorage.ff_theme`).
7. **HYGIENE & AUDIT LOGGING**: Sensitive credentials are never hardcoded. All administrative, elevation, and invitation redemption events are immutably written to `AuditLog`.

---

## 💻 Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite, TypeScript/TSX, Tailwind CSS, TanStack Query, React Hook Form, Zod, React Router v6, Recharts, Lucide Icons |
| **Backend** | Node.js 20+, Express.js, MongoDB (Mongoose), JWT, Bcrypt.js (12 rounds), Stripe SDK, Helmet, Express Rate Limit, Morgan, CORS |
| **AI / ML Service** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, Ultralytics (YOLOv8), Scikit-Learn, Joblib, Sentence-Transformers |
| **DevOps & Infra** | Docker, Docker Compose, Multi-stage Dockerfiles, GitHub Actions CI/CD |

---

## 📂 Monorepo Structure

```
farm-fusion/
├── backend/
│   ├── scripts/
│   │   └── createBuilderAdmin.js         # Interactive CLI super-admin bootstrap
│   ├── src/
│   │   ├── config/
│   │   │   └── env.js                    # Strict environment variable validation
│   │   ├── controllers/
│   │   │   ├── auth.controller.js        # Registration, cryptographic invite redemption
│   │   │   ├── login.controller.js       # Authenticated login & JWT issuance
│   │   │   ├── farm.controller.js        # Farm & subplot GeoJSON CRUD
│   │   │   ├── equipment.controller.js   # Conflict-free rentals & date math
│   │   │   ├── consultation.controller.js# Expert scheduling & chat history
│   │   │   ├── marketplace.controller.js # Atomic stock locking & Stripe webhook
│   │   │   └── external.controller.js    # APMC Mandi parser, weather, scheme rules
│   │   ├── middleware/
│   │   │   ├── errorHandler.js           # Central JSON error handling
│   │   │   └── rbac.middleware.js        # Authentication & tenant role guards
│   │   ├── models/
│   │   │   ├── user.model.js
│   │   │   ├── invitation.model.js
│   │   │   ├── auditLog.model.js
│   │   │   ├── farm.model.js & plot.model.js
│   │   │   ├── equipment.model.js & equipmentBooking.model.js
│   │   │   ├── appointment.model.js, conversation.model.js, message.model.js
│   │   │   └── product.model.js & order.model.js
│   │   ├── routes/
│   │   └── app.js                        # Express server entry point
│   ├── package.json
│   └── .env.example
├── ai-service/
│   ├── data/raw/                         # Real APMC Mandi price datasets & soil surveys
│   ├── models/                           # Mounted YOLOv8 weights & sklearn artifacts
│   ├── src/
│   │   ├── models/
│   │   │   └── schemas.py                # Pydantic validation schemas
│   │   ├── services/
│   │   │   ├── crop_engine.py            # ICAR agronomic benchmark engine
│   │   │   └── copilot_engine.py         # Grounded RAG retrieval & citations
│   │   └── main.py                       # FastAPI application & health routes
│   ├── package.json
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/                   # UI Primitives: Button, Card, Input, Modal, ProtectedRoute
│   │   ├── context/
│   │   │   └── ThemeContext.tsx          # 3-State (system/light/dark) theming
│   │   ├── pages/
│   │   │   ├── Login.tsx
│   │   │   ├── Register.tsx
│   │   │   ├── Invite.tsx
│   │   │   └── AdminDashboard.tsx
│   │   ├── App.tsx
│   │   └── index.css                     # Tailwind CSS & theme variables
│   ├── vite.config.ts
│   ├── tailwind.config.cjs
│   └── package.json
└── README.md
```

---

## ⚙️ Prerequisites & Environment Configuration

### System Prerequisites
- **Node.js**: v20.x or later
- **Python**: v3.11.x or later
- **MongoDB**: v6.0+ running locally or a MongoDB Atlas URI

### Configuration Files

#### 1. Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:
```env
PORT=4000
MONGODB_URI=mongodb://localhost:27017/farm_fusion
JWT_SECRET=super_secret_jwt_key_at_least_32_characters_long
AI_SERVICE_URL=http://localhost:8000
FRONTEND_URL=http://localhost:8098
STRIPE_SECRET_KEY=sk_test_XXXXXXXXXXXXXXXX
STRIPE_WEBHOOK_SECRET=whsec_XXXXXXXXXXXXXXXX
OPENWEATHER_API_KEY=
```

#### 2. AI Service (`ai-service/.env`)
Copy `ai-service/.env.example` to `ai-service/.env`:
```env
MODEL_PATH=models/disease_yolov8.pt
CROP_MODEL_PATH=models/crop_production_regressor.pkl
VECTOR_STORE_PATH=vector_store/
PORT=8000
```

#### 3. Frontend (`frontend/.env`)
Copy `frontend/.env.example` to `frontend/.env`:
```env
VITE_API_BASE_URL=http://localhost:4000/api/v1
VITE_AI_SERVICE_URL=http://localhost:8000/api/v1
VITE_SOCKET_URL=ws://localhost:4000
```

---

## 🔑 Initial Builder Admin Bootstrap (CLI)

Per strict security regulations, **no super-admin can ever be registered via the web UI or public HTTP endpoints**. You must initialize the initial platform super-admin (`BUILDER_ADMIN`) via the interactive terminal CLI.

```bash
cd backend
npm run admin:create-builder
```

1. The script connects to MongoDB and verifies whether a `BUILDER_ADMIN` already exists.
2. If an admin already exists, execution is **strictly terminated** with a `[SECURITY BLOCK]` error and logged to `AuditLog`.
3. If no admin exists, you are interactively prompted for **Full Name**, **Email**, and a **Strong Password** (≥10 characters, mixed uppercase, lowercase, digit, and symbol).
4. Password is salted and hashed with `bcryptjs` (12 rounds), stored to MongoDB, and written to `AuditLog` as `BUILDER_ADMIN_BOOTSTRAPPED`.

---

## 🎫 Cryptographic Invitation System

Specialist and administrator roles (`CLIENT_ADMIN`, `EXPERT`, `PROFESSOR`, `SCIENTIST`) are provisioned exclusively via single-use cryptographic invitation tokens.

1. **Invitation Generation** (`POST /api/v1/auth/invitations/generate`):
   - Authorized admins generate unambiguous codes formatted `FF-XXXX-XXXX-XX` using `crypto.randomBytes` (excluding confusing characters `0, O, 1, I, L`).
   - The database stores only the SHA-256 `codeHash`, invited email, role, and expiration date.
2. **Invitation Redemption** (`POST /api/v1/auth/invitations/accept`):
   - Uses atomic `findOneAndUpdate` with status check (`PENDING` → `ACCEPTED`) to prevent race-condition replays.
   - Assigns role strictly from the database invitation record.
   - Logs `INVITATION_ACCEPTED` to `AuditLog`.

---

## 🚀 Running the Services

### Local Development

#### 1. Start MongoDB
Ensure MongoDB is running locally on port 27017:
```bash
mongod --dbpath <data-directory>
```

#### 2. Start the AI/ML Microservice (FastAPI)
Use the dedicated virtual environment inside `ai-service\.venv` (not the root `.venv`) and launch via `python -m uvicorn` so Windows Application Control policies do not block unsigned `.exe` wrappers:
```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python -m uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
```
Or from the repository root:
```powershell
npm run dev:ai
```
*Health endpoint will be available at `http://localhost:8000/health`.*

#### 3. Start the Backend API (Node.js Express)
```bash
cd backend
npm install
npm run dev
```
*Backend API will be available at `http://localhost:4000/api/v1`.*

#### 4. Start the Frontend (Vite + React)
```bash
cd frontend
npm install
npm run dev
```
*Frontend will be running at `http://localhost:8098`.*

---

## 📡 API Documentation & Endpoints

### Backend API (`/api/v1`)

#### Authentication & Invitations
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/auth/login` | Public | Authenticates user; returns signed JWT and profile |
| `POST` | `/auth/register` | Public | Public registration restricted strictly to `FARMER` or `STUDENT` |
| `POST` | `/auth/invitations/accept` | Public | Redeems `FF-XXXX-XXXX-XX` code atomically |
| `POST` | `/auth/invitations/generate` | Admin | Generates single-use cryptographic invitation code |

#### Farm & Plot Management
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/farms` | Authenticated | Creates a new farm with acreage and GeoJSON location |
| `GET` | `/farms` | Authenticated | Lists all farms owned by the logged-in farmer |
| `GET` | `/farms/:id` | Authenticated | Retrieves farm details and nested subplots |
| `POST` | `/farms/:id/plots` | Authenticated | Adds a subplot to an existing farm |

#### Equipment Rentals
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/equipment` | Public | Browses rental equipment with category, rate, and district filters |
| `GET` | `/equipment/:id` | Public | Retrieves specific equipment details and owner info |
| `POST` | `/equipment` | Authenticated | Creates equipment listing (Tractor, Harvester, Drone, etc.) |
| `POST` | `/equipment/:id/book` | Authenticated | Books equipment with atomic date conflict verification |
| `GET` | `/equipment/bookings/my` | Authenticated | Lists user's bookings (as renter or equipment owner) |
| `PATCH` | `/equipment/bookings/:id/cancel` | Authenticated | Cancels a booking before commencement |

#### Consultations & Chat
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/consultations/appointments` | Authenticated | Books slot with verified Agricultural Expert |
| `GET` | `/consultations/appointments` | Authenticated | Lists user appointments with role-based filtering |
| `PATCH` | `/consultations/appointments/:id/status` | Authenticated | Transitions status (`CONFIRMED`, `IN_PROGRESS`, `COMPLETED`) |
| `POST` | `/consultations/appointments/:id/review` | Authenticated | Submits farmer rating and review after session completion |
| `GET` | `/consultations/conversations/:id/messages` | Authenticated | Retrieves paginated message history |
| `POST` | `/consultations/conversations/:id/messages` | Authenticated | Sends consultation message |

#### Agricultural Marketplace
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/marketplace/products` | Public | Lists agricultural inputs, seeds, and bio-fertilizers |
| `POST` | `/marketplace/products` | Seller/Admin | Creates verified product listing |
| `POST` | `/marketplace/orders/checkout` | Authenticated | Atomic inventory lock (`stock >= qty`) & checkout creation |
| `POST` | `/marketplace/webhooks/stripe` | Stripe Webhook | Verifies signature, updates order to `PAID`, or rolls back stock |

#### External Intelligence
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/external/weather` | Public | 10-min cached agricultural weather via Open-Meteo |
| `GET` | `/external/market-prices` | Public | 60-min cached APMC Mandi prices across 27 States |
| `GET` | `/external/schemes` | Public | Rule-by-rule government subsidy and scheme eligibility engine |

#### Livestock Management (`/api/v1/livestock`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/livestock` | Farmer, Admin | Register animal with unique tag number |
| `GET` | `/livestock` | Authenticated | List animals with species/health/lactation filters |
| `GET` | `/livestock/summary` | Authenticated | Total animals, milk output, vaccine alert summary |
| `GET` | `/livestock/alerts` | Authenticated | Upcoming & overdue vaccination timeline |
| `POST` | `/livestock/:id/health-records` | Farmer, Expert | Log health record & auto-record vet expense |

#### Education & Tripartite Case Studies (`/api/v1/education`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/education/courses` | Professor, Admin | Publish university agronomy courses |
| `GET` | `/education/courses` | Authenticated | Course catalog with module syllabus |
| `POST` | `/education/courses/:id/quizzes` | Professor, Admin | Create quiz with answer keys |
| `GET` | `/education/quizzes/:id` | Authenticated | Get sanitized quiz questions (answers stripped) |
| `POST` | `/education/quizzes/:id/submit` | Student | Authoritative server evaluation & explanations |
| `POST` | `/education/cases` | Farmer, Student | Submit field problem for diagnostic review |
| `POST` | `/education/cases/:id/diagnose` | Student | Submit diagnostic analysis & citations |
| `POST` | `/education/cases/:id/review` | Professor, Expert | Review, grade (0-100), and publish to KB |

#### Community Forum & Notifications (`/api/v1/forum`, `/api/v1/notifications`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/forum` | Authenticated | Create crop-tagged discussion thread |
| `GET` | `/forum` | Authenticated | List forum posts with category/crop filter |
| `POST` | `/forum/:id/answers` | Authenticated | Add answer (auto-marks expert verified for specialists) |
| `POST` | `/forum/:id/report` | Authenticated | Flag post (transitions to FLAGGED when flags >= 3) |
| `PATCH` | `/forum/:id/moderate` | Admin, Expert | Moderate post to REMOVED with audit trail |
| `GET` | `/notifications` | Authenticated | In-app notification alerts with unread counter |

---

### AI/ML Microservice (`:8000` local / `:2025` Docker)

| Method | Endpoint | Payload / Params | Response Behavior |
|---|---|---|---|
| `GET` | `/health` | None | Reports health and status of vision, crop, and RAG models |
| `POST` | `/api/v1/disease/predict` | Multipart Form: `file` (image) | Returns YOLOv8 detections, bounding boxes, confidence; **strictly returns HTTP 503 if weights are missing** |
| `POST` | `/api/v1/crop/predict` | JSON: `nitrogen, phosphorus, potassium, ph, rainfall_mm, temperature_c, humidity_pct` | Returns ranked crop suitability scores, water profile, yield estimates, tagged `engineType: "AGRONOMIC_RULE_BASELINE"` |
| `POST` | `/api/v1/copilot/chat` | JSON: `query, farmer_context` | Returns grounded answer with exact document citations; returns `INSUFFICIENT_EVIDENCE` if query is ungrounded |

---

## 🧪 Automated Testing & Verification

Run the verification suites across all monorepo tiers:

### 1. Backend Milestone Suites
```bash
cd backend
npm test
```
Runs `socket.test.js`, `milestone2.test.js`, `milestone3.test.js`, `milestone4.test.js`, and `milestone5.test.js`.

### 2. Deterministic Demo Ecosystem Seeder
```bash
cd backend
npm run seed:demo
```
This populates MongoDB with deterministic data across all platform tiers:
- **Builder Admin:** `admin@farmfusion.com` (Password: `FarmFusion@2026`)
- **Farmer:** `farmer@farmfusion.com`
- **Agronomist Expert:** `expert@farmfusion.com`
- **Agri Student:** `student@farmfusion.com`
- **Professor:** `professor@farmfusion.com`

### 3. AI Service Tests
```bash
cd ai-service
.\.venv\Scripts\python.exe -m pytest tests/test_endpoints.py -v
```

### 4. Frontend Production Build Verification
```bash
cd frontend
npm run build
```

---

## 🐳 Docker Deployment

To launch the complete multi-container stack in isolated production mode:

```bash
docker-compose up --build
```
This brings up:
- **Frontend SPA**: `http://localhost:8098`
- **Express Backend & Socket.IO**: `http://localhost:4000`
- **AI Microservice**: `http://localhost:2025`
- **MongoDB Database**: `mongodb://localhost:27017/farm_fusion`

---

## 📄 License
This project is licensed under the Apache 2.0 License.

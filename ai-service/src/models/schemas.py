from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any


class SoilProfile(BaseModel):
    nitrogen: float = Field(..., ge=0, le=500, description="Nitrogen content in mg/kg or kg/ha")
    phosphorus: float = Field(..., ge=0, le=300, description="Phosphorus content in mg/kg or kg/ha")
    potassium: float = Field(..., ge=0, le=500, description="Potassium content in mg/kg or kg/ha")
    ph: float = Field(..., ge=3.0, le=10.0, description="Soil pH value between 3.0 and 10.0")
    organic_carbon_pct: Optional[float] = Field(None, ge=0, le=10.0, description="Organic Carbon percentage")


class CropPredictionInput(BaseModel):
    nitrogen: float = Field(..., ge=0, le=500, description="Nitrogen level (N)")
    phosphorus: float = Field(..., ge=0, le=300, description="Phosphorus level (P)")
    potassium: float = Field(..., ge=0, le=500, description="Potassium level (K)")
    ph: float = Field(..., ge=3.0, le=10.0, description="Soil pH")
    rainfall_mm: float = Field(..., ge=0, le=5000, description="Annual or seasonal rainfall in mm")
    temperature_c: float = Field(..., ge=-10, le=60, description="Ambient temperature in Celsius")
    humidity_pct: float = Field(..., ge=0, le=100, description="Relative humidity percentage")
    season: Optional[str] = Field("Kharif", description="Kharif, Rabi, Zaid, or Whole Year")
    farm_area_acres: Optional[float] = Field(1.0, ge=0.01, le=10000, description="Farm plot size in acres")


class CropRecommendation(BaseModel):
    crop: str
    suitability_score: float = Field(..., ge=0, le=1.0)
    risk_profile: str  # LOW, MODERATE, HIGH
    water_requirement: str  # LOW, MEDIUM, HIGH, VERY_HIGH
    expected_yield_range: str  # e.g., "3.5 - 4.2 tonnes/acre"
    ideal_season: str
    feature_factors: Dict[str, str]  # Explainability: reasons for score


class CropPredictionResponse(BaseModel):
    success: bool
    engineType: str  # "SCIKIT_LEARN_ML" or "AGRONOMIC_RULE_BASELINE"
    notice: Optional[str] = None
    recommendations: List[CropRecommendation]


class FarmerContext(BaseModel):
    state: Optional[str] = None
    district: Optional[str] = None
    active_crop: Optional[str] = None
    soil: Optional[SoilProfile] = None


class ChatMessage(BaseModel):
    role: str = Field(..., description="user or assistant")
    content: str = Field(..., min_length=1, max_length=4000)


class CopilotChatInput(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    language: Optional[str] = Field("en", description="Preferred language code: en, kn, hi")
    farmer_context: Optional[FarmerContext] = None
    history: Optional[List[ChatMessage]] = Field(None, description="Recent conversation messages for multi-turn context")


class Citation(BaseModel):
    title: str
    source: str
    section: Optional[str] = None
    relevance_score: float


class CopilotChatResponse(BaseModel):
    success: bool
    status: str  # "GROUNDED_ANSWER", "OUT_OF_SCOPE", or "INSUFFICIENT_EVIDENCE"
    answer: str
    citations: List[Citation]
    escalation_advised: bool = False
    domain_allowed: bool = True
    engine: Optional[str] = "EXTRACTIVE_RAG_FALLBACK"
    llm_model: Optional[str] = None
    retrieval_mode: Optional[str] = None
    ollama_available: bool = False
    latency_ms: Optional[int] = None

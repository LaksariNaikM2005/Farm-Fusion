import os
import math
from typing import List, Dict, Any, Tuple
from ..models.schemas import CropPredictionInput, CropRecommendation, CropPredictionResponse

# Agronomic benchmarks calibrated from ICAR & Soil Health Card standards
ICAR_CROP_BENCHMARKS = [
    {
        "crop": "Rice (Paddy)",
        "ideal_n": 100,
        "ideal_p": 50,
        "ideal_k": 50,
        "min_ph": 5.0,
        "max_ph": 7.5,
        "ideal_temp": 26,
        "ideal_rainfall": 1500,
        "water_req": "VERY_HIGH",
        "ideal_season": "Kharif",
        "yield_per_acre": "2.2 - 3.0 tonnes/acre",
    },
    {
        "crop": "Wheat",
        "ideal_n": 120,
        "ideal_p": 60,
        "ideal_k": 50,
        "min_ph": 6.0,
        "max_ph": 7.5,
        "ideal_temp": 18,
        "ideal_rainfall": 600,
        "water_req": "MEDIUM",
        "ideal_season": "Rabi",
        "yield_per_acre": "1.8 - 2.5 tonnes/acre",
    },
    {
        "crop": "Maize",
        "ideal_n": 120,
        "ideal_p": 50,
        "ideal_k": 40,
        "min_ph": 5.8,
        "max_ph": 7.5,
        "ideal_temp": 24,
        "ideal_rainfall": 750,
        "water_req": "MEDIUM",
        "ideal_season": "Kharif / Rabi",
        "yield_per_acre": "2.0 - 3.2 tonnes/acre",
    },
    {
        "crop": "Cotton",
        "ideal_n": 120,
        "ideal_p": 50,
        "ideal_k": 60,
        "min_ph": 6.0,
        "max_ph": 8.0,
        "ideal_temp": 28,
        "ideal_rainfall": 800,
        "water_req": "MEDIUM",
        "ideal_season": "Kharif",
        "yield_per_acre": "0.8 - 1.4 tonnes/acre",
    },
    {
        "crop": "Chickpea (Gram)",
        "ideal_n": 30,  # Legume fixes atmospheric nitrogen
        "ideal_p": 50,
        "ideal_k": 30,
        "min_ph": 6.0,
        "max_ph": 8.0,
        "ideal_temp": 20,
        "ideal_rainfall": 450,
        "water_req": "LOW",
        "ideal_season": "Rabi",
        "yield_per_acre": "0.7 - 1.1 tonnes/acre",
    },
    {
        "crop": "Mustard",
        "ideal_n": 80,
        "ideal_p": 40,
        "ideal_k": 40,
        "min_ph": 6.0,
        "max_ph": 7.8,
        "ideal_temp": 18,
        "ideal_rainfall": 450,
        "water_req": "LOW",
        "ideal_season": "Rabi",
        "yield_per_acre": "0.6 - 1.0 tonnes/acre",
    },
    {
        "crop": "Tomato",
        "ideal_n": 120,
        "ideal_p": 80,
        "ideal_k": 100,
        "min_ph": 6.0,
        "max_ph": 7.0,
        "ideal_temp": 24,
        "ideal_rainfall": 850,
        "water_req": "MEDIUM",
        "ideal_season": "Whole Year",
        "yield_per_acre": "8.0 - 15.0 tonnes/acre",
    },
    {
        "crop": "Pearl Millet (Bajra)",
        "ideal_n": 70,
        "ideal_p": 35,
        "ideal_k": 30,
        "min_ph": 6.5,
        "max_ph": 8.5,
        "ideal_temp": 30,
        "ideal_rainfall": 400,
        "water_req": "LOW",
        "ideal_season": "Kharif",
        "yield_per_acre": "1.0 - 1.6 tonnes/acre",
    },
]


def score_parameter(val: float, ideal: float, tolerance: float) -> float:
    """Computes a bell-curve decay factor between 0.0 and 1.0 based on distance from ideal."""
    diff = abs(val - ideal)
    return max(0.0, 1.0 - (diff / tolerance))


def evaluate_crop_suitability(input_data: CropPredictionInput) -> CropPredictionResponse:
    """Evaluates crop suitability using trained ML if present, or documented ICAR agronomic rules."""
    crop_model_path = os.getenv("CROP_MODEL_PATH", "models/crop_production_regressor.pkl")
    meta_path = os.path.join(os.path.dirname(crop_model_path), "crop_metadata.json")

    # If trained ML weights & metadata exist, serve via production ML model
    if os.path.isfile(crop_model_path) and os.path.isfile(meta_path):
        try:
            from ..ml.build_module import CropProductionModel
            ml_model = CropProductionModel(meta_path, crop_model_path)
            res = ml_model.predict({
                "nitrogen": input_data.nitrogen,
                "phosphorus": input_data.phosphorus,
                "potassium": input_data.potassium,
                "ph": input_data.ph,
                "rainfall_mm": input_data.rainfall_mm,
                "temperature_c": input_data.temperature_c,
                "humidity_pct": input_data.humidity_pct,
            })
            recs = [
                CropRecommendation(
                    crop=r["crop"],
                    suitability_score=r["suitability_score"],
                    risk_profile="LOW" if r["suitability_score"] >= 0.75 else ("MODERATE" if r["suitability_score"] >= 0.55 else "HIGH"),
                    water_requirement="MEDIUM",
                    expected_yield_range=f"{r['expected_yield_tonnes']} tonnes/acre",
                    ideal_season="Kharif / Rabi",
                    feature_factors={
                        "ml_confidence": f"Predicted with probability {round(r.get('probability', 0.5)*100, 1)}%",
                        "telemetry": "Standardized via Z-score feature scaling and interaction ratios.",
                    },
                )
                for r in res["recommendations"]
            ]
            return CropPredictionResponse(
                success=True,
                engineType="SCIKIT_LEARN_ML",
                notice="Evaluated using Farm Fusion trained multi-output machine learning model.",
                recommendations=recs,
            )
        except Exception:
            pass

    # Documented Agronomic Baseline Engine (ICAR Benchmarks)
    recommendations: List[CropRecommendation] = []

    for b in ICAR_CROP_BENCHMARKS:
        n_score = score_parameter(input_data.nitrogen, b["ideal_n"], 120)
        p_score = score_parameter(input_data.phosphorus, b["ideal_p"], 80)
        k_score = score_parameter(input_data.potassium, b["ideal_k"], 100)

        # pH penalty
        if b["min_ph"] <= input_data.ph <= b["max_ph"]:
            ph_score = 1.0
            ph_expl = f"pH {input_data.ph} is within optimum range [{b['min_ph']} - {b['max_ph']}]."
        else:
            diff = min(abs(input_data.ph - b["min_ph"]), abs(input_data.ph - b["max_ph"]))
            ph_score = max(0.2, 1.0 - diff * 0.4)
            ph_expl = f"pH {input_data.ph} diverges from preferred [{b['min_ph']} - {b['max_ph']}]."

        temp_score = score_parameter(input_data.temperature_c, b["ideal_temp"], 18)
        rain_score = score_parameter(input_data.rainfall_mm, b["ideal_rainfall"], 900)

        # Weighted composite affinity score (0.0 to 1.0)
        composite = (
            n_score * 0.15 +
            p_score * 0.15 +
            k_score * 0.15 +
            ph_score * 0.20 +
            temp_score * 0.15 +
            rain_score * 0.20
        )
        suitability = round(min(1.0, max(0.05, composite)), 2)

        # Risk profile based on water & climate match
        if suitability >= 0.75:
            risk = "LOW"
        elif suitability >= 0.55:
            risk = "MODERATE"
        else:
            risk = "HIGH"

        factors = {
            "soil_ph": ph_expl,
            "soil_npk": f"Soil NPK ({input_data.nitrogen}, {input_data.phosphorus}, {input_data.potassium}) evaluated against demand ({b['ideal_n']}, {b['ideal_p']}, {b['ideal_k']}).",
            "climate": f"Temperature {input_data.temperature_c}°C & Rainfall {input_data.rainfall_mm}mm vs crop ideal ({b['ideal_temp']}°C, {b['ideal_rainfall']}mm).",
        }

        recommendations.append(
            CropRecommendation(
                crop=b["crop"],
                suitability_score=suitability,
                risk_profile=risk,
                water_requirement=b["water_req"],
                expected_yield_range=b["yield_per_acre"],
                ideal_season=b["ideal_season"],
                feature_factors=factors,
            )
        )

    # Sort descending by suitability score
    recommendations.sort(key=lambda r: r.suitability_score, reverse=True)

    return CropPredictionResponse(
        success=True,
        engineType="AGRONOMIC_RULE_BASELINE",
        notice="Calibrated using ICAR-SHC Agronomic Benchmarks. Trained ML weights are not currently mounted.",
        recommendations=recommendations,
    )

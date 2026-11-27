"""
Farm Fusion Machine Learning & Deep Learning Subsystem
------------------------------------------------------
Modules:
- preprocessing: Data loading, cleaning, feature engineering, augmentation & splitting
- train: Training pipelines for Crop Recommendation/Yield & Plant Disease Vision
- evaluate: Validation, test metrics (RMSE, R2, Accuracy, F1, Confusion Matrix)
- build_module: Packaging, artifact serialization, export, and production serving
- run_pipeline: Master orchestrator CLI
"""

from .preprocessing import CropDataPreprocessor, PlantDiseasePreprocessor
from .train import CropModelTrainer, DiseaseModelTrainer
from .evaluate import ModelEvaluator
from .build_module import ModuleBuilder

__all__ = [
    "CropDataPreprocessor",
    "PlantDiseasePreprocessor",
    "CropModelTrainer",
    "DiseaseModelTrainer",
    "ModelEvaluator",
    "ModuleBuilder",
]

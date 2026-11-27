from typing import Dict, Any, List
import numpy as np
from PIL import Image


def assess_image_quality(
    image: Image.Image,
    min_width: int = 64,
    min_height: int = 64,
    min_blur_variance: float = 20.0,
    min_brightness: float = 18.0,
    max_brightness: float = 245.0,
    min_std_contrast: float = 8.0,
) -> Dict[str, Any]:
    """
    Validates field/upload leaf image quality before running disease inference.
    Checks resolution, aspect ratio, Laplacian blur variance, exposure/brightness,
    contrast/texture, and plant-foliage color presence.
    """
    rgb = image.convert("RGB")
    width, height = rgb.size
    aspect_ratio = max(width / max(1, height), height / max(1, width))

    arr = np.asarray(rgb, dtype=np.float32)
    # Luminance (Rec. 601)
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    mean_brightness = float(np.mean(gray))
    std_contrast = float(np.std(gray))

    # Discrete 2D Laplacian for sharpness / blur detection
    if width >= 8 and height >= 8:
        lap = (
            gray[:-2, 1:-1]
            + gray[2:, 1:-1]
            + gray[1:-1, :-2]
            + gray[1:-1, 2:]
            - 4.0 * gray[1:-1, 1:-1]
        )
        blur_variance = float(np.var(lap))
    else:
        blur_variance = 0.0

    # Foliage/organic color ratio (green or yellow/brown lesion tones vs sterile grey/white)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    green_dominant = (g > r * 0.92) & (g > b * 1.05) & (g > 30)
    earthy_lesion = (r > 40) & (g > 25) & (r > b * 1.15)
    plant_pixel_ratio = float(np.mean(green_dominant | earthy_lesion))

    issues: List[str] = []
    recommendations: List[str] = []

    if width < min_width or height < min_height:
        issues.append("LOW_RESOLUTION")
        recommendations.append(
            f"Image resolution ({width}x{height}) is too small. Capture a closer, higher-resolution photo (at least 224x224)."
        )

    if aspect_ratio > 4.0:
        issues.append("EXTREME_ASPECT_RATIO")
        recommendations.append("Crop closer around the affected leaf so it fills the frame evenly.")

    if std_contrast < min_std_contrast:
        issues.append("LOW_TEXTURE_OR_BLANK")
        recommendations.append("Image appears uniform or blank. Ensure the leaf surface and spots are clearly visible.")

    if blur_variance < min_blur_variance and std_contrast >= min_std_contrast:
        issues.append("IMAGE_TOO_BLURRY")
        recommendations.append("Image is blurry. Hold the camera steady and tap to focus directly on the leaf lesions.")

    if mean_brightness < min_brightness:
        issues.append("TOO_DARK")
        recommendations.append("Image is too dark. Move into natural daylight or enable diffuse lighting.")
    elif mean_brightness > max_brightness:
        issues.append("OVEREXPOSED")
        recommendations.append("Image is washed out / overexposed. Avoid harsh direct glare on the leaf surface.")

    advisories: List[str] = []
    if plant_pixel_ratio < 0.08:
        advisories.append("LOW_FOLIAGE_SIGNAL")
        recommendations.append("Very little leaf/foliage color detected; verify the leaf is centered in frame.")
    if 64 <= min(width, height) < 160:
        advisories.append("SUBOPTIMAL_RESOLUTION")

    passed = len(issues) == 0

    # Normalized quality score (0 to 100)
    score = 100.0
    if "LOW_RESOLUTION" in issues:
        score -= 40
    if "IMAGE_TOO_BLURRY" in issues:
        score -= 35
    if "TOO_DARK" in issues or "OVEREXPOSED" in issues:
        score -= 30
    if "LOW_TEXTURE_OR_BLANK" in issues:
        score -= 50
    if "LOW_FOLIAGE_SIGNAL" in advisories:
        score -= 15
    if "SUBOPTIMAL_RESOLUTION" in advisories:
        score -= 10
    quality_score = round(max(0.0, min(100.0, score)), 1)

    return {
        "passed": passed,
        "quality_score": quality_score,
        "issues": issues,
        "advisories": advisories,
        "recommendations": recommendations,
        "metrics": {
            "width": width,
            "height": height,
            "aspect_ratio": round(aspect_ratio, 2),
            "blur_variance": round(blur_variance, 2),
            "mean_brightness": round(mean_brightness, 2),
            "contrast_std": round(std_contrast, 2),
            "plant_pixel_ratio": round(plant_pixel_ratio, 3),
        },
    }

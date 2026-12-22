import { useState, useRef, useEffect } from 'react';
import api from '../../api/axios';
import {
  FaUpload,
  FaLeaf,
  FaSyncAlt,
  FaCheckCircle,
  FaRobot,
  FaBookOpen,
  FaUserMd,
  FaCamera,
  FaVolumeUp,
  FaHistory,
  FaExclamationTriangle,
  FaShieldAlt,
} from 'react-icons/fa';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useVoiceAssistant } from '../../hooks/useVoiceAssistant';
import TreatmentPanel from '../../components/treatment/TreatmentPanel';

const STANDARD_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function normalizeImageForUpload(inputFile) {
  const mime = (inputFile?.type || '').toLowerCase();
  if (STANDARD_UPLOAD_TYPES.has(mime)) {
    return inputFile;
  }

  // Convert AVIF / JFIF / BMP / GIF / TIFF / etc. to JPEG via browser canvas
  // so it works reliably even against older Pillow/backend builds.
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(inputFile);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob) {
              const baseName = (inputFile.name || 'leaf').replace(/\.[^.]+$/, '');
              resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
            } else {
              resolve(inputFile);
            }
          },
          'image/jpeg',
          0.93
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(inputFile);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(inputFile);
    };
    img.src = objectUrl;
  });
}

export default function AIDiagnosis() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [qualityError, setQualityError] = useState(null);
  const [serviceError, setServiceError] = useState(null);
  const [recentScans, setRecentScans] = useState([]);
  const [cameraOpen, setCameraOpen] = useState(false);

  const fileInputRef = useRef();
  const videoRef = useRef();
  const streamRef = useRef(null);
  const voice = useVoiceAssistant({ initialLang: 'en' });

  const fetchRecentScans = async () => {
    try {
      const { data } = await api.get('/disease-diagnoses?limit=6');
      if (data?.data?.items) {
        setRecentScans(data.data.items);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchRecentScans();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Camera API not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      toast.error('Camera permission denied or no camera available');
    }
  };

  const captureSnapshot = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const capturedFile = new File([blob], `leaf-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
          setFile(capturedFile);
          setPreview(URL.createObjectURL(blob));
          setResult(null);
          setQualityError(null);
          setServiceError(null);
          stopCamera();
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleFileChange = async (e) => {
    const selected = e.target.files[0];
    if (selected) {
      const normalized = await normalizeImageForUpload(selected);
      setFile(normalized);
      setPreview(URL.createObjectURL(normalized));
      setResult(null);
      setQualityError(null);
      setServiceError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error('Please select or capture a leaf photo first');
      return;
    }

    setLoading(true);
    setQualityError(null);
    setServiceError(null);
    const uploadFile = await normalizeImageForUpload(file);
    const formData = new FormData();
    formData.append('file', uploadFile, uploadFile.name || 'leaf.jpg');

    try {
      const { data } = await api.post('/disease/detect', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (data.success) {
        setResult(data.detection);
        toast.success('Calibrated AI vision + Grad-CAM analysis complete!');
        fetchRecentScans();
      } else {
        setServiceError(data.error?.message || 'Unable to diagnose leaf image.');
        toast.error(data.error?.message || 'Failed to analyze leaf image');
      }
    } catch (err) {
      const status = err.response?.status;
      const errData = err.response?.data;
      if (status === 422 && errData?.error?.code === 'IMAGE_QUALITY_REJECTED') {
        setQualityError(errData);
        toast.error('Image failed quality validation — please retake photo');
      } else {
        const msg = errData?.error?.message || errData?.message || 'AI Disease Service is currently unavailable.';
        setServiceError(msg);
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    stopCamera();
    setFile(null);
    setPreview(null);
    setResult(null);
    setQualityError(null);
    setServiceError(null);
  };

  const speakResult = () => {
    if (!result) return;
    const label = result.isUnknown
      ? 'Unknown or uncertain leaf condition. Escalated to an agricultural expert.'
      : `Detected condition: ${result.potentialDisease.replace(/___/g, ' ').replace(/_/g, ' ')}. Calibrated confidence ${result.confidencePercentage}.`;
    const organic = result.recommendedActions?.organic?.join('. ') || '';
    voice.speak(`${label} ${organic}`, 'en');
  };

  return (
    <div className="fade-in max-w-6xl mx-auto">
      <div className="page-header text-center mb-8">
        <h1 className="page-title text-4xl mb-2 flex items-center justify-center gap-3">
          <FaLeaf className="text-primary-light" /> Industry-Grade Plant Disease Diagnostic Scanner
        </h1>
        <p className="page-subtitle text-base">
          Quality validation, YOLO ROI localization, calibrated EfficientNet-B3 classification, OOD rejection, Grad-CAM explainability & ICAR protocols.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start mb-10">
        {/* Upload / Live Camera Box */}
        <div className="card p-8 border-dashed border-2 border-primary/40 flex flex-col items-center justify-center min-h-[400px] relative overflow-hidden bg-bg-card/50">
          {cameraOpen ? (
            <div className="w-full flex flex-col items-center">
              <video ref={videoRef} autoPlay playsInline className="w-full max-h-[300px] rounded-xl bg-black mb-4 object-cover" />
              <div className="flex gap-3">
                <button onClick={stopCamera} className="btn btn-outline btn-sm">
                  Cancel
                </button>
                <button onClick={captureSnapshot} className="btn btn-primary btn-sm px-6 flex items-center gap-2">
                  <FaCamera /> Capture Leaf
                </button>
              </div>
            </div>
          ) : preview ? (
            <div className="w-full h-full flex flex-col items-center">
              <div className={`grid gap-4 w-full mb-4 ${result?.explainability?.overlay_data_url ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <div>
                  <p className="text-[10px] uppercase font-bold text-text-muted mb-1 text-center">Original Input</p>
                  <img src={preview} alt="Crop Leaf Preview" className="max-h-[260px] rounded-xl shadow-2xl object-cover w-full" />
                </div>
                {result?.explainability?.overlay_data_url && (
                  <div>
                    <p className="text-[10px] uppercase font-bold text-gold mb-1 text-center">
                      Grad-CAM Attribution ({result.explainability.activation_focus_area_pct}% Focus)
                    </p>
                    <img
                      src={result.explainability.overlay_data_url}
                      alt="Grad-CAM Attribution Overlay"
                      className="max-h-[260px] rounded-xl shadow-2xl object-cover w-full border border-gold/40"
                    />
                  </div>
                )}
              </div>
              {!result && (
                <div className="flex gap-4">
                  <button onClick={reset} className="btn btn-secondary btn-sm" disabled={loading}>
                    Change Photo
                  </button>
                  <button onClick={handleUpload} className="btn btn-primary btn-sm px-6" disabled={loading}>
                    {loading ? (
                      <>
                        <FaSyncAlt className="animate-spin mr-2" /> Running Calibrated AI...
                      </>
                    ) : (
                      <>
                        <FaLeaf className="mr-2" /> Start Diagnostic Scan
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
              <div
                onClick={() => fileInputRef.current.click()}
                className="cursor-pointer flex flex-col items-center group mb-6"
              >
                <div className="w-20 h-20 rounded-full bg-primary-glow flex items-center justify-center mb-4 group-hover:scale-110 transition-transform text-primary-light">
                  <FaUpload className="text-3xl" />
                </div>
                <h3 className="text-xl font-bold mb-2">Upload Leaf Photo</h3>
                <p className="text-xs text-text-muted max-w-xs">Supports JPG, PNG, WEBP up to 5MB. Ensure clear lighting & focus.</p>
                <input type="file" hidden ref={fileInputRef} onChange={handleFileChange} accept="image/*" />
              </div>

              <button onClick={startCamera} className="btn btn-gold btn-sm flex items-center gap-2">
                <FaCamera /> Open Live Camera Scanner
              </button>
            </div>
          )}

          {loading && (
            <div className="absolute inset-0 bg-bg-base/75 backdrop-blur-sm flex flex-col items-center justify-center z-10">
              <div className="scanner-line"></div>
              <div className="spinner mb-4"></div>
              <p className="font-bold text-primary-light animate-pulse">Validating Quality, Localizing ROI & Computing Grad-CAM...</p>
            </div>
          )}
        </div>

        {/* Results / Errors / Guide Section */}
        <div className="space-y-6">
          {qualityError && (
            <div className="card p-6 border-l-4 border-danger bg-danger/10 fade-in space-y-3">
              <h3 className="text-lg font-bold text-danger-light flex items-center gap-2">
                <FaExclamationTriangle /> Image Quality Check Failed
              </h3>
              <p className="text-xs text-text-secondary">{qualityError.error?.message}</p>
              <div className="flex flex-wrap gap-2">
                {qualityError.error?.issues?.map((iss) => (
                  <span key={iss} className="badge badge-danger !text-[10px]">{iss}</span>
                ))}
              </div>
              <ul className="text-xs text-text-primary space-y-1 list-disc pl-4">
                {qualityError.error?.recommendations?.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
              <button onClick={reset} className="btn btn-primary btn-sm">Retake / Upload Better Photo</button>
            </div>
          )}

          {serviceError && (
            <div className="card p-6 border-l-4 border-gold bg-gold/10 fade-in space-y-3">
              <h3 className="text-lg font-bold text-gold flex items-center gap-2">
                <FaShieldAlt /> Diagnosis Unavailable — Escalated to Expert
              </h3>
              <p className="text-xs text-text-secondary">{serviceError}</p>
              <p className="text-[11px] text-text-muted">
                Farm Fusion never fabricates or simulates disease diagnoses when validated model weights are offline.
              </p>
              <div className="flex gap-3">
                <button onClick={reset} className="btn btn-outline btn-sm">Try Another Image</button>
                <Link to="/farmer/experts" className="btn btn-primary btn-sm">Consult Agricultural Expert</Link>
              </div>
            </div>
          )}

          {!result && !loading && !qualityError && !serviceError && (
            <div className="card p-8 bg-bg-card/40 border border-border h-full flex flex-col justify-center">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gold">
                <FaRobot /> Clinical Diagnostic Pipeline (v3.0)
              </h3>
              <ul className="space-y-4 text-xs text-text-secondary">
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary-light flex items-center justify-center font-bold shrink-0">1</span>
                  <p><strong>Quality Gate:</strong> Rejects blurry, under/overexposed, or low-resolution captures before prediction.</p>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary-light flex items-center justify-center font-bold shrink-0">2</span>
                  <p><strong>Calibrated EfficientNet-B3 + YOLO ROI + OOD Rejection:</strong> Outputs temperature-scaled probabilities and flags unknown/uncertain diseases for expert review.</p>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary-light flex items-center justify-center font-bold shrink-0">3</span>
                  <p><strong>Grad-CAM + Verified ICAR/KVK Guidance:</strong> Highlights lesion focus regions and provides official ICAR/KVK organic and chemical protocols.</p>
                </li>
              </ul>
            </div>
          )}

          {result && (
            <div className={`card p-8 border-t-4 fade-in space-y-5 ${result.isUnknown ? 'border-gold' : 'border-primary'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-2xl font-bold">Diagnostic Results</h3>
                <div className="flex items-center gap-2">
                  <button onClick={speakResult} className="btn btn-outline btn-sm !py-1 !px-3 text-xs flex items-center gap-1">
                    <FaVolumeUp /> Read Aloud
                  </button>
                  <span className="badge badge-gold">v{result.modelVersion || '3.0.0'} • {result.modelArch}</span>
                </div>
              </div>

              {/* Detected / Unknown Header */}
              <div className={`p-4 rounded-2xl border flex items-center gap-4 ${result.isUnknown ? 'bg-gold/10 border-gold/40' : 'bg-primary/10 border-primary/30'}`}>
                <div className={`w-14 h-14 rounded-full flex items-center justify-center text-2xl shrink-0 ${result.isUnknown ? 'bg-gold/20 text-gold' : 'bg-primary-glow text-primary-light'}`}>
                  {result.isUnknown ? <FaExclamationTriangle /> : <FaCheckCircle />}
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                    {result.isUnknown ? 'Unknown / Out-of-Distribution Rejection' : 'Calibrated Classification'}
                  </p>
                  <h4 className="text-xl font-black text-text-primary">
                    {(result.potentialDisease || '').replace(/___/g, ' - ').replace(/_/g, ' ')}
                  </h4>
                  <p className="text-xs text-text-muted mt-0.5">
                    Calibrated Confidence: <strong>{result.confidencePercentage}</strong>
                    {result.qualityReport && ` • Image Quality: ${result.qualityReport.quality_score}/100`}
                  </p>
                </div>
              </div>

              {result.warning && (
                <div className="p-3 rounded-xl bg-gold/10 border border-gold/30 text-xs text-gold">
                  ⚠️ {result.warning}
                </div>
              )}

              {/* Calibration, OOD & Severity Status Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px]">
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-text-muted block">Entropy / Cosine Sim</span>
                  <strong>
                    {result.oodAnalysis?.normalized_entropy ?? '-'} / {result.oodAnalysis?.max_cosine_similarity ?? '-'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-text-muted block">ROI Localization</span>
                  <strong>{result.regionDetection?.detector_mode || 'ROI'}</strong>
                </div>
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-text-muted block">Severity Grading</span>
                  <strong className="text-text-muted">
                    {result.severity?.available ? result.severity.label : 'Not Labelled in Dataset'}
                  </strong>
                </div>
              </div>

              {/* Verified Symptoms */}
              {result.symptoms?.length > 0 && (
                <div>
                  <h5 className="font-bold text-xs uppercase text-text-muted mb-2">Scientific Symptom Indicators:</h5>
                  <ul className="text-xs text-text-secondary space-y-1">
                    {result.symptoms.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-gold">•</span> {s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Management Protocols */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-bg-surface border border-success/30">
                  <h5 className="font-bold text-xs text-success-light mb-2">🌿 Organic & Bio-Control</h5>
                  <ul className="text-xs text-text-secondary space-y-1">
                    {result.recommendedActions?.organic?.map((act, i) => (
                      <li key={i}>✓ {act}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-bg-surface border border-info/30">
                  <h5 className="font-bold text-xs text-info mb-2">🧪 Targeted Chemical Control</h5>
                  <ul className="text-xs text-text-secondary space-y-1">
                    {result.recommendedActions?.chemical?.map((act, i) => (
                      <li key={i}>✓ {act}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="border-t border-border pt-4 space-y-1">
                <p className="text-[11px] text-text-muted flex items-center gap-1">
                  <FaBookOpen className="text-gold" /> Reference Authority: {result.verifiedSource?.authority || 'ICAR / KVK'}
                </p>
                {result.severity?.message && (
                  <p className="text-[10px] text-text-muted">{result.severity.message}</p>
                )}
                {result.disclaimer && <p className="text-[10px] text-text-muted italic">{result.disclaimer}</p>}
              </div>

              <div className="flex gap-4 pt-2">
                <button onClick={reset} className="btn btn-secondary flex-1">
                  Scan Another Leaf
                </button>
                <Link to="/farmer/experts" className="btn btn-primary flex-1 flex items-center justify-center gap-2">
                  <FaUserMd /> {result.escalateToExpert ? 'Escalate to Expert' : 'Consult Expert'}
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Source-Verified Treatment & Management Plan */}
      {result && (
        <div className="mb-10 fade-in">
          <TreatmentPanel
            plan={result.treatmentPlan || null}
            predictedDisease={result.potentialDisease}
            confidence={result.calibratedConfidence}
            isUnknown={result.isUnknown}
          />
        </div>
      )}

      {/* Live Surveillance History */}
      {recentScans.length > 0 && (
        <div className="card p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2 text-primary-light">
              <FaHistory /> Recent Field Disease Surveillance Log
            </h3>
            <Link to="/farmer/monitoring" className="text-xs text-gold hover:underline">
              Open Live Monitoring & Alerts →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recentScans.map((scan) => (
              <div key={scan._id} className="p-4 rounded-xl bg-bg-surface border border-border">
                <div className="flex justify-between items-start mb-1">
                  <span className="text-xs font-bold text-gold">{scan.cropName}</span>
                  <span className="badge badge-primary !text-[9px]">{scan.status}</span>
                </div>
                <p className="text-sm font-bold text-text-primary mb-1">
                  {(scan.diagnosedDisease || '').replace(/___/g, ' - ').replace(/_/g, ' ')}
                </p>
                <p className="text-[11px] text-text-muted">
                  Confidence: {Math.round((scan.confidence || 0) * 100)}% • {new Date(scan.createdAt).toLocaleDateString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <style>{`
        .scanner-line {
          position: absolute;
          width: 100%;
          height: 2px;
          background: var(--primary);
          box-shadow: 0 0 15px var(--primary);
          top: 0;
          animation: scan 2s linear infinite;
          z-index: 20;
        }
        @keyframes scan {
          0% { top: 0%; }
          100% { top: 100%; }
        }
      `}</style>
    </div>
  );
}

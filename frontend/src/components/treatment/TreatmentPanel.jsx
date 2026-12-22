import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FaShieldAlt,
  FaExclamationTriangle,
  FaCheckCircle,
  FaSeedling,
  FaLeaf,
  FaFlask,
  FaBookOpen,
  FaUserMd,
  FaThumbsUp,
  FaThumbsDown,
  FaInfoCircle,
} from 'react-icons/fa';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import './treatment.css';

const STATUS_META = {
  CIBRC_LABEL_VERIFIED: {
    label: 'CIBRC Label Verified',
    tone: 'verified',
    hint: 'Current crop-specific CIBRC label verified directly.',
  },
  ICAR_GUIDANCE_VERIFIED: {
    label: 'ICAR Guidance',
    tone: 'verified',
    hint: 'Supported by ICAR research institute advisory. Confirm printed CIBRC label & PHI before use.',
  },
  UNIVERSITY_GUIDANCE_VERIFIED: {
    label: 'University Guidance',
    tone: 'university',
    hint: 'Supported by agricultural university guidance (TNAU / SAU). Confirm printed CIBRC label & PHI before use.',
  },
  RELATED_CROP_EVIDENCE_ONLY: {
    label: 'Limited Evidence â€” Expert Check',
    tone: 'warn',
    hint: 'Only related-crop evidence is documented. Chemical sprays are withheld.',
  },
  HISTORICAL_RECOMMENDATION: {
    label: 'Historical Only â€” Blocked',
    tone: 'danger',
    hint: 'Legacy recommendation restricted/superseded. Do not spray.',
  },
  NOT_VERIFIED: {
    label: 'Not Verified',
    tone: 'danger',
    hint: 'Chemical treatment not verified. Consult KVK or agricultural officer.',
  },
  DIAGNOSIS_REQUIRED: {
    label: 'Expert Diagnosis Required',
    tone: 'warn',
    hint: 'Confirm species / field scouting & ETL before considering any pesticide.',
  },
  NO_CHEMICAL_CURE: {
    label: 'No Chemical Cure',
    tone: 'danger',
    hint: 'No pesticide can cure an infected plant. Focus on prevention, sanitation & vector control.',
  },
};

const DEFAULT_UNVERIFIED_MESSAGE =
  'Specific chemical treatment has not been verified for this crop and disease. Please consult your nearest KVK or agricultural officer before applying pesticides.';

export default function TreatmentPanel({
  plan: initialPlan = null,
  crop = '',
  predictedDisease = '',
  confidence = null,
  isUnknown = false,
  location = 'Karnataka',
  cropStage = 'Unspecified',
  expertLink = '/farmer/experts',
}) {
  const [plan, setPlan] = useState(initialPlan);
  const [loading, setLoading] = useState(!initialPlan && Boolean(predictedDisease));
  const [loadError, setLoadError] = useState(null);
  const [feedbackSent, setFeedbackSent] = useState(null);
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (initialPlan) {
      setPlan(initialPlan);
      setLoading(false);
      setLoadError(null);
      return;
    }

    if (!predictedDisease) return;

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    api
      .post('/treatments/recommend', {
        crop,
        predicted_disease: predictedDisease,
        confidence,
        is_unknown: isUnknown,
        location,
        crop_stage: cropStage,
      })
      .then(({ data }) => {
        if (!cancelled) {
          setPlan(data?.recommendation || data?.data || null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err?.response?.data?.error?.message ||
              'Could not load verified treatment advisory from server.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialPlan, crop, predictedDisease, confidence, isUnknown, location, cropStage]);

  const submitFeedback = async (helpful) => {
    if (!plan?.disease_id) return;
    try {
      await api.post('/treatments/feedback', {
        audit_id: plan.audit_id,
        disease_id: plan.disease_id,
        helpful,
        comments: comment.trim() || undefined,
        location,
      });
      setFeedbackSent(helpful ? 'up' : 'down');
      toast.success('Thank you for your feedback!');
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Sign in to submit feedback');
    }
  };

  if (loading) {
    return (
      <div className="ff-treatment-panel">
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Loading source-verified treatment &amp; safety guidance...
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="ff-treatment-panel">
        <div className="ff-tp-alert ff-tp-alert--warning">
          <FaExclamationTriangle style={{ marginTop: 2, flexShrink: 0 }} />
          <span>{loadError}</span>
        </div>
      </div>
    );
  }

  if (!plan) return null;

  const statusMeta = STATUS_META[plan.verification_status] || STATUS_META.NOT_VERIFIED;
  const confPct =
    typeof plan.confidence === 'number' ? Math.round(plan.confidence * 100) : null;
  const confColor =
    confPct === null ? '#60a5fa' : confPct >= 85 ? '#22c55e' : confPct >= 72 ? '#f59e0b' : '#ef4444';

  return (
    <section className="ff-treatment-panel" aria-label="Verified Plant Disease Treatment Plan">
      {/* Header: Crop, Disease, Category & Verification Status */}
      <div className="ff-tp-header">
        <div>
          <span className="ff-tp-crop">{plan.crop} â€¢ {plan.category}</span>
          <h4 className="ff-tp-title">{plan.predicted_disease}</h4>
          {plan.scientific_name && (
            <p className="ff-tp-sci">Scientific name: {plan.scientific_name}</p>
          )}
          {confPct !== null && (
            <div style={{ maxWidth: 260, marginTop: '0.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                <span>Model Screening Score</span>
                <strong>{confPct}%</strong>
              </div>
              <div className="ff-tp-conf-bar">
                <div
                  className="ff-tp-conf-fill"
                  style={{ width: `${Math.min(100, Math.max(4, confPct))}%`, background: confColor }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="ff-tp-badges">
          <span className={`ff-tp-badge ff-tp-badge--${statusMeta.tone}`}>
            {statusMeta.tone === 'verified' ? <FaCheckCircle /> : <FaShieldAlt />}
            {statusMeta.label}
          </span>
          {plan.requires_confirmation && (
            <span className="ff-tp-badge ff-tp-badge--warn">
              <FaExclamationTriangle /> Confirmation Advised
            </span>
          )}
          {plan.audit_id && (
            <span className="ff-tp-badge ff-tp-badge--neutral" title="Audit log ID">
              Ref: {plan.audit_id}
            </span>
          )}
        </div>
      </div>

      {/* Reliability / Screening Notice */}
      <div className={`ff-tp-alert ${plan.requires_confirmation ? 'ff-tp-alert--warning' : 'ff-tp-alert--info'}`}>
        <FaInfoCircle style={{ marginTop: 2, flexShrink: 0 }} />
        <div>
          <strong>Important Notice:</strong> A computer-vision result is a screening guide, not a confirmed field diagnosis.{' '}
          {statusMeta.hint}
          {plan.crop_mismatch && (
            <div style={{ marginTop: '0.35rem', color: '#fca5a5', fontWeight: 700 }}>
              Crop mismatch detected â€” cross-crop pesticide recommendations are blocked for your safety.
            </div>
          )}
        </div>
      </div>

      {/* Immediate Actions */}
      {plan.immediate_actions?.length > 0 && (
        <div className="ff-tp-section">
          <h5 className="ff-tp-section-title">
            <FaCheckCircle style={{ color: '#4ade80' }} /> Immediate Recommended Actions
          </h5>
          <ul className="ff-tp-list">
            {plan.immediate_actions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Prevention / Cultural / Biological Grid */}
      <div className="ff-tp-grid">
        {plan.prevention?.length > 0 && (
          <div className="ff-tp-section">
            <h5 className="ff-tp-section-title">
              <FaShieldAlt style={{ color: '#60a5fa' }} /> Prevention
            </h5>
            <ul className="ff-tp-list">
              {plan.prevention.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {plan.cultural_management?.length > 0 && (
          <div className="ff-tp-section">
            <h5 className="ff-tp-section-title">
              <FaSeedling style={{ color: '#fbbf24' }} /> Cultural Management
            </h5>
            <ul className="ff-tp-list">
              {plan.cultural_management.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {plan.biological_management?.length > 0 && (
          <div className="ff-tp-section">
            <h5 className="ff-tp-section-title">
              <FaLeaf style={{ color: '#4ade80' }} /> Biological Management
            </h5>
            <ul className="ff-tp-list">
              {plan.biological_management.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Chemical Management â€” STRICTLY gated */}
      <div className="ff-tp-section">
        <h5 className="ff-tp-section-title">
          <FaFlask style={{ color: '#93c5fd' }} /> Chemical Management (Label-Check Required)
        </h5>

        {plan.chemical_allowed && plan.chemical_management?.length > 0 ? (
          <>
            <p style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              Do not spray solely because a photo matched. Verify disease presence in the field, follow the printed CIBRC bottle label, and wear protective gear (PPE).
            </p>
            {plan.chemical_management.map((chem, idx) => (
              <div key={idx} className="ff-tp-chem-card">
                <div className="ff-tp-chem-head">
                  <span>
                    {chem.active_ingredient}
                    {chem.formulation ? ` (${chem.formulation})` : ''}
                  </span>
                  <span className="ff-tp-badge ff-tp-badge--university">
                    {STATUS_META[chem.verification_status]?.label || chem.verification_status}
                  </span>
                </div>
                <div className="ff-tp-chem-meta">
                  <span><strong>Dose:</strong> {chem.dose || 'Check printed label / KVK'}</span>
                  <span><strong>Method:</strong> {chem.application_method || 'See label'}</span>
                  <span><strong>Timing:</strong> {chem.application_timing || 'Per local advisory'}</span>
                  <span><strong>PHI:</strong> {chem.phi_days ?? 'Check printed label'}</span>
                </div>
                {chem.safety_precautions && (
                  <p style={{ fontSize: '0.72rem', color: '#fde68a', marginTop: '0.25rem' }}>
                    <strong>Safety / PPE:</strong> {chem.safety_precautions}
                  </p>
                )}
                {chem.regulatory_note && (
                  <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    {chem.regulatory_note}
                  </p>
                )}
                <p style={{ fontSize: '0.7rem', marginTop: '0.3rem' }}>
                  Source:{' '}
                  <a
                    href={chem.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="ff-tp-source-link"
                  >
                    {chem.source_institution}
                  </a>
                </p>
              </div>
            ))}
          </>
        ) : plan.category === 'Healthy' ? (
          <p style={{ fontSize: '0.78rem', color: '#4ade80' }}>
            No chemical treatment is needed for a healthy plant. Continue regular scouting.
          </p>
        ) : (
          <div className="ff-tp-alert ff-tp-alert--danger">
            <FaExclamationTriangle style={{ marginTop: 2, flexShrink: 0 }} />
            <span>{plan.chemical_blocked_message || DEFAULT_UNVERIFIED_MESSAGE}</span>
          </div>
        )}
      </div>

      {/* Economic Threshold / Special Notes */}
      {(plan.economic_threshold_level || plan.special_notes?.length > 0) && (
        <div className="ff-tp-section">
          {plan.economic_threshold_level && (
            <p style={{ fontSize: '0.76rem', marginBottom: '0.35rem' }}>
              <strong>Economic Threshold Level (ETL):</strong> {plan.economic_threshold_level}
            </p>
          )}
          {plan.special_notes?.length > 0 && (
            <ul className="ff-tp-list">
              {plan.special_notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Source Verification */}
      {plan.sources?.length > 0 && (
        <div className="ff-tp-section">
          <h5 className="ff-tp-section-title">
            <FaBookOpen style={{ color: '#fbbf24' }} /> Source Verification &amp; References
          </h5>
          <div className="ff-tp-sources">
            {plan.sources.map((src, idx) => (
              <div key={idx} className="ff-tp-source-item">
                <div>
                  <strong>{src.institution}</strong> â€” {src.title}
                  {src.date_checked && (
                    <span style={{ color: 'var(--text-muted)' }}> (Checked: {src.date_checked})</span>
                  )}
                </div>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ff-tp-source-link"
                >
                  Open Source
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Safety Warnings Summary */}
      {plan.safety_warnings?.length > 0 && (
        <div className="ff-tp-section">
          <h5 className="ff-tp-section-title">
            <FaExclamationTriangle style={{ color: '#fbbf24' }} /> Safety Precautions
          </h5>
          <ul className="ff-tp-list">
            {plan.safety_warnings.slice(0, 5).map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Expert Assistance + Farmer Feedback */}
      <div className="ff-tp-actions">
        <div className="ff-tp-feedback-row">
          {feedbackSent ? (
            <span style={{ color: '#4ade80', fontWeight: 600 }}>
              <FaCheckCircle style={{ display: 'inline', marginRight: 4 }} />
              Thanks! Feedback recorded.
            </span>
          ) : (
            <>
              <span style={{ color: 'var(--text-muted)' }}>Was this advice helpful?</span>
              <input
                type="text"
                placeholder="Optional note..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="form-input"
                style={{ maxWidth: 160, padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
              />
              <button
                type="button"
                onClick={() => submitFeedback(true)}
                className="btn btn-outline btn-sm !py-1 !px-2.5 text-xs flex items-center gap-1"
              >
                <FaThumbsUp /> Yes
              </button>
              <button
                type="button"
                onClick={() => submitFeedback(false)}
                className="btn btn-outline btn-sm !py-1 !px-2.5 text-xs flex items-center gap-1"
              >
                <FaThumbsDown /> No
              </button>
            </>
          )}
        </div>

        <Link to={expertLink} className="btn btn-primary btn-sm flex items-center gap-2">
          <FaUserMd /> {plan.expert_consultation_required ? 'Consult KVK / Expert Now' : 'Ask Agricultural Expert'}
        </Link>
      </div>
    </section>
  );
}


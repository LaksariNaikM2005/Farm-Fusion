import { useState, useEffect, useCallback } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaGraduationCap,
  FaUserCheck,
  FaPlus,
  FaUniversity,
  FaMapMarkerAlt,
  FaCrosshairs,
  FaCheckCircle,
  FaExternalLinkAlt,
} from 'react-icons/fa';

export default function TripartiteCases() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [nearbyInstitutions, setNearbyInstitutions] = useState([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyMode, setNearbyMode] = useState('');
  const [selectedInstitution, setSelectedInstitution] = useState(null);
  const [geoCoords, setGeoCoords] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    category: 'Plant Pathology',
    cropOrAnimal: 'Tomato',
    description: '',
    symptoms: '',
    state: 'Karnataka',
    district: 'Mysuru',
  });

  useEffect(() => {
    fetchCases();
    api
      .get('/farmer-profile/me')
      .then(({ data }) => {
        const loc = data?.profile?.location;
        if (loc?.state || loc?.district) {
          setFormData((prev) => ({
            ...prev,
            state: loc.state || prev.state,
            district: loc.district || prev.district,
          }));
        }
      })
      .catch(() => {});
  }, []);

  const fetchCases = async () => {
    try {
      const { data } = await api.get('/cases');
      if (data.success) {
        setCases(data.cases || []);
      }
    } catch (err) {
      console.error('Failed to fetch cases', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchNearbyInstitutions = useCallback(async ({ lat, lng, state, district } = {}) => {
    setNearbyLoading(true);
    try {
      const params = { limit: 12 };
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        params.lat = lat;
        params.lng = lng;
        params.radiusKm = 200;
      } else {
        if (state) params.state = state;
        if (district) params.district = district;
      }
      const { data } = await api.get('/institutions/nearby', { params });
      let list = data?.institutions || data?.data || [];
      // Fallback to state-wide search if district returned 0 matches
      if (list.length === 0 && district && state && !Number.isFinite(lat)) {
        const stateRes = await api.get('/institutions/nearby', { params: { state, limit: 12 } });
        list = stateRes.data?.institutions || stateRes.data?.data || [];
        setNearbyMode('STATE_FALLBACK');
      } else {
        setNearbyMode(data?.mode || 'ADMINISTRATIVE_REGION');
      }
      setNearbyInstitutions(list);
    } catch {
      setNearbyInstitutions([]);
    } finally {
      setNearbyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!showModal) return;
    if (geoCoords) {
      fetchNearbyInstitutions({ lat: geoCoords.lat, lng: geoCoords.lng });
    } else {
      fetchNearbyInstitutions({ state: formData.state, district: formData.district });
    }
  }, [showModal, geoCoords, formData.state, formData.district, fetchNearbyInstitutions]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported in this browser.');
      return;
    }
    toast.loading('Detecting nearby verified institutions...', { id: 'gps' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        toast.success('GPS location detected — showing closest KVKs & institutes.', { id: 'gps' });
        setGeoCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        toast.error('Could not access GPS. Showing institutions by state & district.', { id: 'gps' });
      },
      { timeout: 8000 }
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const targetInstitution = selectedInstitution
        ? {
            institutionId: selectedInstitution._id,
            institutionCode: selectedInstitution.institution_id,
            institutionName: selectedInstitution.institution_name,
            institutionType: selectedInstitution.institution_type,
            state: selectedInstitution.state,
            district: selectedInstitution.district,
            officialWebsite: selectedInstitution.official_website,
            officialEmail: selectedInstitution.official_email,
            officialPhone: selectedInstitution.official_phone,
          }
        : undefined;

      const { data } = await api.post('/cases', {
        title: formData.title,
        category: formData.category,
        cropOrAnimal: formData.cropOrAnimal,
        description: formData.description,
        symptoms: formData.symptoms
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        location: { state: formData.state, district: formData.district },
        targetInstitution,
      });
      if (data.success) {
        toast.success(
          targetInstitution
            ? `Case submitted & linked to ${targetInstitution.institutionName}!`
            : 'Case submitted to academic study & expert validation pool!'
        );
        setShowModal(false);
        setSelectedInstitution(null);
        setFormData((prev) => ({ ...prev, title: '', description: '', symptoms: '' }));
        fetchCases();
      }
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to submit case');
    }
  };

  if (loading) return <div className="spinner-wrap"><div className="spinner"></div></div>;

  return (
    <div className="fade-in max-w-6xl mx-auto">
      <div className="page-header flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="page-title flex items-center gap-3">
            <FaGraduationCap className="text-gold" /> Farmer ↔ Student ↔ Expert Tripartite Hub
          </h1>
          <p className="page-subtitle">
            Submit real farm problems, connect with nearby verified KVKs / agricultural universities, and get scientist validation.
          </p>
        </div>
        <button onClick={() => setShowModal(true)} className="btn btn-primary flex items-center gap-2">
          <FaPlus /> Submit Field Problem for Study
        </button>
      </div>

      <div className="space-y-6">
        {cases.map((c) => (
          <div key={c._id} className="card p-8 border-l-4 border-gold bg-bg-card">
            <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
              <div>
                <span className="badge badge-primary !text-xs mb-2">{c.category} • {c.cropOrAnimal}</span>
                <h3 className="text-xl font-bold text-text-primary">{c.title}</h3>
                <p className="text-xs text-text-muted">
                  Farmer: {c.farmer?.name} ({c.location?.district}, {c.location?.state})
                </p>
              </div>
              <span className={`badge !text-xs font-bold ${c.status === 'Expert Validated' ? 'badge-success' : 'badge-gold'}`}>
                {c.status}
              </span>
            </div>

            {c.targetInstitution?.institutionName && (
              <div className="mb-4 p-3 rounded-xl bg-primary/10 border border-primary/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-primary-light">
                  <FaUniversity />
                  <span>
                    <strong>Assigned Nearby Institution:</strong> {c.targetInstitution.institutionName}
                    {c.targetInstitution.district ? ` (${c.targetInstitution.district}, ${c.targetInstitution.state})` : ''}
                  </span>
                </div>
                {c.targetInstitution.officialWebsite && (
                  <a
                    href={c.targetInstitution.officialWebsite}
                    target="_blank"
                    rel="noreferrer"
                    className="text-gold hover:underline flex items-center gap-1"
                  >
                    Portal <FaExternalLinkAlt size={10} />
                  </a>
                )}
              </div>
            )}

            <p className="text-sm text-text-secondary mb-6 leading-relaxed bg-bg-surface p-4 rounded-xl border border-border">
              {c.description}
            </p>

            {/* Student Analysis Section */}
            {c.studentAnalyses?.length > 0 && (
              <div className="card p-5 bg-info/5 border border-info/20 mb-6">
                <h4 className="font-bold text-sm text-info flex items-center gap-2 mb-2">
                  <FaGraduationCap /> Student Academic Proposal ({c.studentAnalyses[0].student?.name})
                </h4>
                <p className="text-xs text-text-primary mb-2"><strong>Diagnostic Hypothesis:</strong> {c.studentAnalyses[0].hypothesis}</p>
                <p className="text-xs text-text-secondary leading-relaxed"><strong>Recommended Protocol:</strong> {c.studentAnalyses[0].recommendedIntervention}</p>
                <p className="text-[11px] text-text-muted mt-2">Ref: {c.studentAnalyses[0].referencedLiterature}</p>
              </div>
            )}

            {/* Expert Certification Section */}
            {c.expertValidation?.officialDiagnosis && (
              <div className="card p-5 bg-success/5 border border-success-light/30">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="font-bold text-sm text-success-light flex items-center gap-2">
                    <FaUserCheck /> Certified Scientific Validation ({c.expertValidation.expert?.name})
                  </h4>
                  <span className="badge badge-success !text-[10px]">Official Verdict: {c.expertValidation.verdict}</span>
                </div>
                <p className="text-xs text-text-primary mb-1"><strong>Official Diagnosis:</strong> {c.expertValidation.officialDiagnosis}</p>
                <p className="text-xs text-text-secondary leading-relaxed mb-2"><strong>Validated Action Plan:</strong> {c.expertValidation.validatedActionPlan}</p>
                <p className="text-[11px] text-text-muted italic">Expert Feedback: "{c.expertValidation.comments}"</p>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Submit Case Modal with Integrated Nearby Institutions */}
      {showModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card max-w-2xl w-full p-6 md:p-8 bg-bg-card border border-primary/30 relative my-auto max-h-[92vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-6">Submit Field Problem as Case Study</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="form-label">Case Title</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. Severe leaf necrosis following high humidity in Tomato"
                  required
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Category</label>
                  <select
                    className="form-input"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  >
                    <option value="Plant Pathology">Plant Pathology</option>
                    <option value="Agronomy">Agronomy</option>
                    <option value="Soil Health">Soil Health</option>
                    <option value="Veterinary & Livestock">Veterinary & Livestock</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Crop / Animal</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.cropOrAnimal}
                    onChange={(e) => setFormData({ ...formData, cropOrAnimal: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="form-label">State</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.state}
                    onChange={(e) => {
                      setGeoCoords(null);
                      setFormData({ ...formData, state: e.target.value });
                    }}
                    placeholder="e.g. Karnataka"
                  />
                </div>
                <div>
                  <label className="form-label">District</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.district}
                    onChange={(e) => {
                      setGeoCoords(null);
                      setFormData({ ...formData, district: e.target.value });
                    }}
                    placeholder="e.g. Mysuru"
                  />
                </div>
              </div>

              {/* Integrated Nearby Verified Institutions Section */}
              <div className="p-4 rounded-2xl bg-bg-surface border border-primary/30">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h4 className="font-bold text-sm text-primary-light flex items-center gap-2">
                      <FaUniversity /> Nearby Verified Institutions (KVK / ICAR / Universities)
                    </h4>
                    <p className="text-[11px] text-text-muted">
                      Select a nearby institution to route your case study for academic & scientist review.
                      {nearbyMode === 'GEOSPATIAL_2DSPHERE' && ' (Sorted by GPS distance)'}
                      {nearbyMode === 'STATE_FALLBACK' && ' (Showing state-level matches)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="btn btn-outline btn-sm !py-1 !px-3 text-xs flex items-center gap-1.5"
                  >
                    <FaCrosshairs /> Use My GPS
                  </button>
                </div>

                {nearbyLoading ? (
                  <p className="text-xs text-text-muted py-3">Searching verified institutions near you...</p>
                ) : nearbyInstitutions.length === 0 ? (
                  <p className="text-xs text-text-muted py-2">
                    No nearby institutions matched this district yet. Try clearing district or clicking Use My GPS.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                    {nearbyInstitutions.map((inst) => {
                      const isSelected = selectedInstitution?._id === inst._id;
                      return (
                        <button
                          key={inst._id || inst.institution_id}
                          type="button"
                          onClick={() => setSelectedInstitution(isSelected ? null : inst)}
                          className={`text-left p-3 rounded-xl border transition-all ${
                            isSelected
                              ? 'border-primary bg-primary/15 ring-1 ring-primary'
                              : 'border-border bg-bg-card hover:border-gold/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-text-primary line-clamp-2">{inst.institution_name}</p>
                            {isSelected && <FaCheckCircle className="text-primary-light shrink-0 mt-0.5" />}
                          </div>
                          <p className="text-[10px] text-gold font-semibold mt-1">
                            {(inst.institution_type || '').replace(/_/g, ' ')}
                          </p>
                          <p className="text-[10px] text-text-muted flex items-center gap-1 mt-0.5">
                            <FaMapMarkerAlt size={9} /> {inst.district}, {inst.state}
                            {inst.distanceKm !== undefined ? ` • ${inst.distanceKm} km away` : ''}
                          </p>
                          {inst.official_phone && (
                            <p className="text-[10px] text-text-secondary mt-0.5">📞 {inst.official_phone}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="form-label">Field Description & Observations</label>
                <textarea
                  className="form-input h-24 resize-none"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe soil moisture, weather conditions, symptom timeline, and any initial sprays tried..."
                  required
                ></textarea>
              </div>
              <div>
                <label className="form-label">Symptoms (comma separated)</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.symptoms}
                  onChange={(e) => setFormData({ ...formData, symptoms: e.target.value })}
                  placeholder="e.g. Yellow leaf margin, dark brown concentric rings, stem rot"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Submit Case
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

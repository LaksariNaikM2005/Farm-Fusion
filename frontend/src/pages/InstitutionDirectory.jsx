import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import toast from 'react-hot-toast';
import {
  FaUniversity,
  FaSearch,
  FaMapMarkerAlt,
  FaGlobe,
  FaShieldAlt,
  FaCrosshairs,
  FaEnvelope,
  FaPhone,
  FaBuilding,
  FaTimes,
  FaArrowLeft,
} from 'react-icons/fa';

export default function InstitutionDirectory({ standalone = false }) {
  const [institutions, setInstitutions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtersMeta, setFiltersMeta] = useState({
    states: [],
    districts: [],
    categories: [],
    recognitionAuthorities: [],
    recognitionStatuses: [],
    specializations: [],
  });
  const [stats, setStats] = useState({ totalInstitutions: 0, verifiedRecognition: 0, geolocated: 0 });

  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [recognitionFilter, setRecognitionFilter] = useState('');
  const [recognitionStatusFilter, setRecognitionStatusFilter] = useState('');
  const [specializationFilter, setSpecializationFilter] = useState('');
  const [nearbyCoords, setNearbyCoords] = useState(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, pages: 1 });
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadFilters = async (selectedState = '') => {
    try {
      const { data } = await api.get('/institutions/filters', {
        params: selectedState ? { state: selectedState } : {},
      });
      if (data.filters) setFiltersMeta(data.filters);
      if (data.stats) setStats(data.stats);
    } catch {
      // Ignore filter load failures gracefully
    }
  };

  useEffect(() => {
    loadFilters(stateFilter);
  }, [stateFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchInstitutions(page);
    }, 200);
    return () => clearTimeout(timer);
  }, [
    page,
    search,
    stateFilter,
    districtFilter,
    categoryFilter,
    recognitionFilter,
    recognitionStatusFilter,
    specializationFilter,
    nearbyCoords,
  ]);

  const fetchInstitutions = async (targetPage = 1) => {
    setLoading(true);
    try {
      const params = {
        page: targetPage,
        limit: 24,
      };
      if (search.trim()) params.search = search.trim();
      if (stateFilter) params.state = stateFilter;
      if (districtFilter) params.district = districtFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (recognitionFilter) params.recognition_authority = recognitionFilter;
      if (recognitionStatusFilter) params.recognition_status = recognitionStatusFilter;
      if (specializationFilter) params.specialization = specializationFilter;
      if (nearbyCoords) {
        params.lat = nearbyCoords.lat;
        params.lng = nearbyCoords.lng;
        params.radiusKm = 250;
      }

      const { data } = await api.get('/institutions', { params });
      setInstitutions(data.institutions || data.data || []);
      setPagination({ total: data.total || 0, pages: data.pages || 1 });
    } catch {
      toast.error('Failed to load institutional directory');
    } finally {
      setLoading(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported in this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNearbyCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPage(1);
        toast.success('Filtering institutions near your coordinates');
      },
      () => {
        toast.error('Unable to read GPS location; use State & District filters instead.');
      }
    );
  };

  const openProfile = async (inst) => {
    setSelectedProfile(inst);
    setProfileLoading(true);
    try {
      const { data } = await api.get(`/institutions/${inst.institution_id || inst._id}`);
      if (data.data) setSelectedProfile(data.data);
    } catch {
      // Keep summary data if detail lookup fails
    } finally {
      setProfileLoading(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStateFilter('');
    setDistrictFilter('');
    setCategoryFilter('');
    setRecognitionFilter('');
    setRecognitionStatusFilter('');
    setSpecializationFilter('');
    setNearbyCoords(null);
    setPage(1);
  };

  return (
    <div className={`fade-in ${standalone ? 'max-w-7xl mx-auto px-4 py-8 min-h-screen' : ''}`}>
      {standalone && (
        <div className="mb-4">
          <Link to="/" className="text-xs text-primary-light hover:underline inline-flex items-center gap-1.5">
            <FaArrowLeft /> Back to Farm Fusion Home
          </Link>
        </div>
      )}

      <div className="page-header flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 mb-6">
        <div>
          <h1 className="page-title flex items-center gap-2.5">
            <FaUniversity className="text-primary-light" /> National Agricultural Institution Directory
          </h1>
          <p className="page-subtitle">
            Verified Indian agricultural universities, ICAR institutes, KVKs, veterinary, fisheries, horticulture & allied centres.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-primary">Total: {stats.totalInstitutions}</span>
          <span className="badge badge-gold">Verified Recognition: {stats.verifiedRecognition}</span>
          <span className="badge badge-info">Geolocated: {stats.geolocated}</span>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="card p-5 mb-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <div className="search-bar md:col-span-2">
            <FaSearch className="search-icon" />
            <input
              type="text"
              className="form-input"
              placeholder="Search name, abbreviation (e.g. IARI, UASB, NDRI, KVK), city, or specialization..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>

          <select
            className="form-input"
            value={stateFilter}
            onChange={(e) => { setStateFilter(e.target.value); setDistrictFilter(''); setPage(1); }}
          >
            <option value="">All States / UTs</option>
            {filtersMeta.states.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            className="form-input"
            value={districtFilter}
            onChange={(e) => { setDistrictFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Districts</option>
            {filtersMeta.districts.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            className="form-input"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Categories</option>
            {filtersMeta.categories.map((c) => (
              <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
            ))}
          </select>

          <select
            className="form-input"
            value={recognitionFilter}
            onChange={(e) => { setRecognitionFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Recognition Authorities</option>
            {filtersMeta.recognitionAuthorities.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <select
            className="form-input"
            value={recognitionStatusFilter}
            onChange={(e) => { setRecognitionStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Recognition Statuses</option>
            {filtersMeta.recognitionStatuses.map((rs) => (
              <option key={rs} value={rs}>{rs.replace(/_/g, ' ')}</option>
            ))}
          </select>

          <input
            type="text"
            className="form-input"
            placeholder="Specialisation (e.g. Horticulture, Dairy)"
            value={specializationFilter}
            onChange={(e) => { setSpecializationFilter(e.target.value); setPage(1); }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={handleUseMyLocation} className="btn btn-outline btn-sm flex items-center gap-1.5">
              <FaCrosshairs /> {nearbyCoords ? 'Nearby GPS Active (250km)' : 'Find Nearby Institutions'}
            </button>
            <button type="button" onClick={() => { setStateFilter('Karnataka'); setDistrictFilter(''); setPage(1); }} className="btn btn-outline btn-sm">
              Karnataka Priority View
            </button>
            <button type="button" onClick={resetFilters} className="btn btn-outline btn-sm">
              Reset Filters
            </button>
          </div>
          <span className="text-xs text-text-muted">
            Showing {institutions.length} of {pagination.total} matching institutions
          </span>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="spinner-wrap"><div className="spinner"></div></div>
      ) : institutions.length === 0 ? (
        <div className="empty-state">
          <FaUniversity className="empty-icon" />
          <h3>No institutions match your filters</h3>
          <p className="text-xs text-text-muted mt-1">Try broadening state, district, or specialization filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {institutions.map((inst) => (
            <div key={inst.institution_id} className="card p-5 flex flex-col justify-between gap-4 hover:border-primary/50 transition">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-bg-elevated text-text-muted">
                    {inst.institution_id}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      inst.recognition_status === 'VERIFIED'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {inst.recognition_status}
                  </span>
                </div>

                <h3 className="text-base font-bold text-text-primary leading-snug">
                  {inst.institution_name}
                  {inst.abbreviation ? <span className="text-primary-light ml-1.5">({inst.abbreviation})</span> : null}
                </h3>

                <p className="text-xs text-gold font-medium mt-1">
                  {inst.institution_category?.replace(/_/g, ' ')} • {inst.institution_type?.replace(/_/g, ' ')}
                </p>

                <div className="text-xs text-text-secondary mt-3 space-y-1">
                  <p className="flex items-center gap-1.5">
                    <FaMapMarkerAlt className="text-text-muted shrink-0" />
                    <span>
                      {[inst.city, inst.district, inst.state].filter(Boolean).join(', ') || 'Location pending'}
                      {inst.distanceKm !== undefined ? ` (${inst.distanceKm} km away)` : ''}
                    </span>
                  </p>
                  {inst.recognition_authority && (
                    <p className="flex items-center gap-1.5">
                      <FaShieldAlt className="text-text-muted shrink-0" />
                      <span>Recognition: {inst.recognition_authority}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                {inst.official_website ? (
                  <a
                    href={inst.official_website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary-light hover:underline inline-flex items-center gap-1"
                  >
                    <FaGlobe /> Official Site
                  </a>
                ) : (
                  <span className="text-xs text-text-muted">No URL listed</span>
                )}
                <button
                  type="button"
                  onClick={() => openProfile(inst)}
                  className="btn btn-primary btn-sm text-xs"
                >
                  View Profile
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.pages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-8">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="btn btn-outline btn-sm"
          >
            Previous
          </button>
          <span className="text-xs text-text-muted">
            Page {page} of {pagination.pages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.pages}
            onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
            className="btn btn-outline btn-sm"
          >
            Next
          </button>
        </div>
      )}

      {/* Institution Profile Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-bg-card border border-border rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
              <div>
                <p className="text-xs font-mono text-primary-light">{selectedProfile.institution_id}</p>
                <h2 className="text-xl font-bold text-text-primary mt-0.5">
                  {selectedProfile.institution_name}
                  {selectedProfile.abbreviation ? ` (${selectedProfile.abbreviation})` : ''}
                </h2>
                <p className="text-xs text-gold mt-1">
                  {selectedProfile.institution_category?.replace(/_/g, ' ')} • {selectedProfile.ownership_type}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="text-text-muted hover:text-white p-1"
              >
                <FaTimes size={18} />
              </button>
            </div>

            <div className="py-4 space-y-4 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-bg-elevated/60 border border-border">
                  <p className="text-[11px] uppercase text-text-muted font-bold">Recognition & Governance</p>
                  <p className="mt-1"><strong>Status:</strong> {selectedProfile.recognition_status}</p>
                  <p><strong>Authority:</strong> {selectedProfile.recognition_authority || 'Not specified'}</p>
                  {selectedProfile.recognition_reference && (
                    <p><strong>Reference:</strong> {selectedProfile.recognition_reference}</p>
                  )}
                  {selectedProfile.parent_organization && (
                    <p><strong>Parent Org:</strong> {selectedProfile.parent_organization}</p>
                  )}
                  {selectedProfile.affiliated_university && (
                    <p><strong>Affiliated Univ:</strong> {selectedProfile.affiliated_university}</p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-bg-elevated/60 border border-border">
                  <p className="text-[11px] uppercase text-text-muted font-bold">Location & Contact</p>
                  <p className="mt-1 flex items-start gap-1.5">
                    <FaMapMarkerAlt className="mt-1 text-text-muted shrink-0" />
                    <span>
                      {[selectedProfile.address, selectedProfile.city, selectedProfile.district, selectedProfile.state, selectedProfile.pincode]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </p>
                  {selectedProfile.official_email && (
                    <p className="flex items-center gap-1.5 mt-1"><FaEnvelope className="text-text-muted" /> {selectedProfile.official_email}</p>
                  )}
                  {selectedProfile.official_phone && (
                    <p className="flex items-center gap-1.5 mt-1"><FaPhone className="text-text-muted" /> {selectedProfile.official_phone}</p>
                  )}
                  {selectedProfile.official_website && (
                    <p className="flex items-center gap-1.5 mt-1">
                      <FaGlobe className="text-text-muted" />
                      <a href={selectedProfile.official_website} target="_blank" rel="noreferrer" className="text-primary-light hover:underline break-all">
                        {selectedProfile.official_website}
                      </a>
                    </p>
                  )}
                </div>
              </div>

              {selectedProfile.specializations?.length > 0 && (
                <div>
                  <p className="text-xs uppercase font-bold text-text-muted mb-1.5">Specializations & Research Areas</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProfile.specializations.map((sp) => (
                      <span key={sp} className="badge badge-primary text-xs">{sp}</span>
                    ))}
                  </div>
                </div>
              )}

              {profileLoading ? (
                <p className="text-xs text-text-muted">Loading linked campuses and verified faculty...</p>
              ) : (
                <>
                  {selectedProfile.campuses?.length > 0 && (
                    <div>
                      <p className="text-xs uppercase font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <FaBuilding /> Campuses & Constituent Units ({selectedProfile.campuses.length})
                      </p>
                      <div className="space-y-2">
                        {selectedProfile.campuses.map((c) => (
                          <div key={c.campus_id} className="p-2.5 rounded-lg bg-bg-base/50 border border-border text-xs">
                            <p className="font-semibold text-text-primary">{c.campus_name}</p>
                            <p className="text-text-muted">{[c.campus_type, c.city, c.district, c.state].filter(Boolean).join(' • ')}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedProfile.verifiedMembers?.length > 0 && (
                    <div>
                      <p className="text-xs uppercase font-bold text-text-muted mb-1.5">
                        Verified Institutional Researchers & Experts ({selectedProfile.verifiedMembers.length})
                      </p>
                      <div className="space-y-1.5">
                        {selectedProfile.verifiedMembers.map((m) => (
                          <div key={m._id} className="p-2 rounded-lg bg-bg-base/50 border border-border text-xs flex justify-between">
                            <span className="font-semibold">{m.fullName} ({m.role})</span>
                            <span className="text-text-muted">{m.specialization}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="p-3 rounded-xl bg-bg-base/40 border border-border text-xs text-text-muted">
                <p><strong>Official Source:</strong> {selectedProfile.source_name} • <strong>Verified:</strong> {selectedProfile.verification_date}</p>
                <p className="break-all mt-0.5">
                  <strong>Source URL:</strong>{' '}
                  <a href={selectedProfile.source_url} target="_blank" rel="noreferrer" className="text-primary-light hover:underline">
                    {selectedProfile.source_url}
                  </a>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

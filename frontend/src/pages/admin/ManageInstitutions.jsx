import { useState, useEffect } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import InstitutionDirectory from '../InstitutionDirectory';
import { FaUniversity, FaCheck, FaTimes, FaPlus } from 'react-icons/fa';

export default function ManageInstitutions() {
  const [activeTab, setActiveTab] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newInst, setNewInst] = useState({
    institution_id: '',
    institution_name: '',
    abbreviation: '',
    institution_category: 'AGRICULTURAL_UNIVERSITY',
    institution_type: 'STATE_AGRICULTURAL_UNIVERSITY',
    ownership_type: 'PUBLIC_STATE_GOVERNMENT',
    recognition_authority: 'ICAR',
    recognition_status: 'VERIFIED',
    state: 'Karnataka',
    district: '',
    city: '',
    official_website: '',
    source_name: '',
    source_url: '',
  });

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/institutions/admin/verification-requests', {
        params: statusFilter ? { status: statusFilter } : {},
      });
      setRequests(data.requests || data.data || []);
    } catch {
      toast.error('Failed to load institution verification requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'requests') {
      fetchRequests();
    }
  }, [activeTab, statusFilter]);

  const handleReview = async (requestId, decision) => {
    try {
      await api.patch(`/institutions/admin/verification-requests/${requestId}/review`, {
        decision,
        notes: decision === 'VERIFIED' ? 'Verified against official institutional directory' : 'Insufficient institutional proof',
      });
      toast.success(`Request ${decision.toLowerCase()}`);
      fetchRequests();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Review action failed');
    }
  };

  const handleCreateInstitution = async (e) => {
    e.preventDefault();
    try {
      await api.post('/institutions', newInst);
      toast.success('Institution record created');
      setShowCreateModal(false);
      setActiveTab('directory');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to add institution');
    }
  };

  return (
    <div className="fade-in">
      <div className="page-header flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <FaUniversity className="text-primary-light" /> Institution Governance & Verification
          </h1>
          <p className="page-subtitle">
            Review student, professor, scientist, and expert institution affiliations and browse the national directory.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`btn btn-sm ${activeTab === 'requests' ? 'btn-primary' : 'btn-outline'}`}
          >
            Verification Requests
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`btn btn-sm ${activeTab === 'directory' ? 'btn-primary' : 'btn-outline'}`}
          >
            National Directory
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="btn btn-outline btn-sm flex items-center gap-1"
          >
            <FaPlus /> Add Institution
          </button>
        </div>
      </div>

      {activeTab === 'requests' ? (
        <div className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-lg font-bold">Institutional Affiliation Verification Queue</h3>
            <select
              className="form-input w-44"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="PENDING">Pending Review</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
              <option value="">All Statuses</option>
            </select>
          </div>

          {loading ? (
            <div className="spinner-wrap"><div className="spinner"></div></div>
          ) : requests.length === 0 ? (
            <p className="text-sm text-text-muted py-8 text-center">No institution verification requests in this queue.</p>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => (
                <div key={req._id} className="p-4 rounded-xl bg-bg-elevated/60 border border-border flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-text-primary">{req.userId?.fullName || 'Applicant'}</span>
                      <span className="badge badge-primary text-[10px]">{req.requestedRole}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          req.status === 'VERIFIED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : req.status === 'REJECTED'
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary mt-1">
                      Submitted Institution: <strong>{req.submittedInstitutionName}</strong>
                      {req.institution_id ? ` (${req.institution_id})` : ''}
                    </p>
                    <p className="text-xs text-text-muted mt-0.5">
                      Email: {req.userId?.email || req.institutionalEmail || 'N/A'}
                      {req.enrollmentOrEmployeeId ? ` • ID: ${req.enrollmentOrEmployeeId}` : ''}
                      {req.credentialProof ? ` • Proof: ${req.credentialProof}` : ''}
                    </p>
                  </div>

                  {req.status === 'PENDING' && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReview(req._id, 'VERIFIED')}
                        className="btn btn-primary btn-sm flex items-center gap-1 text-xs"
                      >
                        <FaCheck /> Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReview(req._id, 'REJECTED')}
                        className="btn btn-danger btn-sm flex items-center gap-1 text-xs"
                      >
                        <FaTimes /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <InstitutionDirectory />
      )}

      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold">Add Source-Backed Institution</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-text-muted hover:text-white">&times;</button>
            </div>
            <form onSubmit={handleCreateInstitution} className="space-y-3 text-sm">
              <input className="form-input" placeholder="Unique Institution ID (e.g. FF-INST-MANUAL-001)" required value={newInst.institution_id} onChange={(e) => setNewInst({ ...newInst, institution_id: e.target.value })} />
              <input className="form-input" placeholder="Official Institution Name" required value={newInst.institution_name} onChange={(e) => setNewInst({ ...newInst, institution_name: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <input className="form-input" placeholder="Abbreviation (optional)" value={newInst.abbreviation} onChange={(e) => setNewInst({ ...newInst, abbreviation: e.target.value })} />
                <input className="form-input" placeholder="State" required value={newInst.state} onChange={(e) => setNewInst({ ...newInst, state: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input className="form-input" placeholder="District" value={newInst.district} onChange={(e) => setNewInst({ ...newInst, district: e.target.value })} />
                <input className="form-input" placeholder="City" value={newInst.city} onChange={(e) => setNewInst({ ...newInst, city: e.target.value })} />
              </div>
              <input className="form-input" placeholder="Official Website URL" value={newInst.official_website} onChange={(e) => setNewInst({ ...newInst, official_website: e.target.value })} />
              <input className="form-input" placeholder="Official Source Name (required)" required value={newInst.source_name} onChange={(e) => setNewInst({ ...newInst, source_name: e.target.value })} />
              <input className="form-input" placeholder="Official Source URL (required)" required value={newInst.source_url} onChange={(e) => setNewInst({ ...newInst, source_url: e.target.value })} />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm">Save Institution</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

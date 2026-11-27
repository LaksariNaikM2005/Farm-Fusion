import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { 
  FaSearch, 
  FaCheck, 
  FaTimes, 
  FaUserShield, 
  FaArrowRight, 
  FaEnvelope, 
  FaPhone, 
  FaMapMarkerAlt, 
  FaCalendarAlt,
  FaShieldAlt,
  FaExclamationTriangle,
  FaUserCog
} from 'react-icons/fa';
import { format } from 'date-fns';

export default function ManageUsers() {
  const authUser = useSelector((s) => s.auth?.user);
  const currentRole = (authUser?.role || '').toUpperCase();
  const isBuilderAdmin = currentRole === 'BUILDER_ADMIN';

  const [users, setUsers] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showInvitesDrawer, setShowInvitesDrawer] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('FARMER');
  const [inviteOrgId, setInviteOrgId] = useState('');
  const [inviteTtl, setInviteTtl] = useState('24h');
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgType, setNewOrgType] = useState('FPO');
  const [generatedInvite, setGeneratedInvite] = useState(null);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetTtl, setResetTtl] = useState('30m');
  const [generatedReset, setGeneratedReset] = useState(null);
  const [generatingReset, setGeneratingReset] = useState(false);

  useEffect(() => {
    fetchUsers();
  }, [role]);

  useEffect(() => {
    fetchOrganizations();
    fetchInvitations();
  }, []);

  const fetchOrganizations = async () => {
    try {
      const { data } = await api.get('/admin/organizations');
      setOrganizations(data.organizations || []);
    } catch {
      // Ignore if org endpoint unavailable
    }
  };

  const fetchInvitations = async () => {
    try {
      const { data } = await api.get('/admin/invitations');
      setInvitations(data.invitations || []);
    } catch {
      // Ignore
    }
  };

  const fetchUsers = async (searchQuery = search) => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/users', { params: { search: searchQuery, role } });
      setUsers(data.users);
      if (data.users.length > 0 && !selectedUser) {
        setSelectedUser(data.users[0]);
      }
    } catch (err) {
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickCreateOrg = async () => {
    if (!newOrgName.trim()) return;
    try {
      const { data } = await api.post('/admin/organizations', { name: newOrgName.trim(), type: newOrgType });
      const created = data.organization;
      setOrganizations([created, ...organizations]);
      setInviteOrgId(created._id);
      setNewOrgName('');
      toast.success(`Organization '${created.name}' created`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to create organization');
    }
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail) {
      toast.error('Please enter an email address');
      return;
    }
    setGeneratingInvite(true);
    try {
      const payload = {
        invitedEmail: inviteEmail.trim(),
        invitedRole: inviteRole,
        expiresIn: inviteTtl,
      };
      if (inviteOrgId) payload.organizationId = inviteOrgId;
      const { data } = await api.post('/auth/invitations/generate', payload);
      setGeneratedInvite(data.data);
      fetchInvitations();
      toast.success('Invitation generated successfully!');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to generate invitation');
    } finally {
      setGeneratingInvite(false);
    }
  };

  const handleCreateResetCode = async (e) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      toast.error('Please enter the admin email address');
      return;
    }
    setGeneratingReset(true);
    try {
      const { data } = await api.post('/auth/admin/password-reset/generate', {
        targetEmail: resetEmail.trim(),
        expiresIn: resetTtl,
      });
      setGeneratedReset(data.data);
      fetchInvitations();
      toast.success('Admin password reset code generated!');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to generate reset code');
    } finally {
      setGeneratingReset(false);
    }
  };

  const handleRevokeInvite = async (invitationId) => {
    try {
      await api.patch(`/admin/invitations/${invitationId}/revoke`);
      toast.success('Invitation revoked');
      fetchInvitations();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to revoke invitation');
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    fetchUsers();
  };

  const toggleStatus = async (user) => {
    setSubmitting(true);
    try {
      const { data } = await api.put(`/admin/users/${user._id}`, { isActive: !user.isActive });
      setUsers(users.map(u => u._id === user._id ? data.user : u));
      setSelectedUser(data.user);
      toast.success(`User ${!user.isActive ? 'activated' : 'deactivated'}`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const isExpertRole = (r) => ['expert', 'professor', 'scientist'].includes((r || '').toLowerCase());
  const isAdminRole = (r) => ['admin', 'builder_admin', 'client_admin'].includes((r || '').toLowerCase());

  const reviewVerification = async (user, decision) => {
    if (!isExpertRole(user.role)) return;
    setSubmitting(true);
    try {
      const { data } = await api.patch(`/admin/users/${user._id}/verify`, { decision });
      setUsers(users.map(u => u._id === user._id ? data.user : u));
      setSelectedUser(data.user);
      toast.success(`Specialist ${decision.toLowerCase()}`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Verification action failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && users.length === 0) return <div className="spinner-wrap"><div className="spinner"></div></div>;

  return (
    <div className="fade-in">
      <div className="page-header flex flex-col md:flex-row md:justify-between md:items-end gap-4 mb-6">
        <div>
          <h1 className="page-title flex items-center gap-2"><FaUserShield className="text-blue-400" /> User Ecosystem</h1>
          <p className="page-subtitle">Manage account security, roles, invitations, and specialist verifications.</p>
        </div>
        
        <div className="flex gap-2 w-full md:w-auto items-center flex-wrap">
          <button 
            type="button" 
            className="btn btn-outline text-xs flex items-center gap-1.5 whitespace-nowrap"
            onClick={() => { fetchInvitations(); setShowInvitesDrawer(true); }}
          >
            Invitations ({invitations.filter(i => i.status === 'PENDING').length})
          </button>
          <button 
            type="button" 
            className="btn btn-primary text-xs flex items-center gap-1.5 whitespace-nowrap"
            onClick={() => { setShowInviteModal(true); setGeneratedInvite(null); }}
          >
            <FaUserShield /> + Invite Member
          </button>
          {isBuilderAdmin && (
            <button
              type="button"
              className="btn btn-outline text-xs flex items-center gap-1.5 whitespace-nowrap"
              onClick={() => { setShowResetModal(true); setGeneratedReset(null); }}
            >
              <FaShieldAlt /> Reset Admin Password
            </button>
          )}
          <select className="form-input md:w-36" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All Roles</option>
            <option value="FARMER">Farmers</option>
            <option value="EXPERT">Experts</option>
            <option value="STUDENT">Students</option>
            <option value="PROFESSOR">Professors</option>
            <option value="SCIENTIST">Scientists</option>
            <option value="CLIENT_ADMIN">Client Admins</option>
            <option value="BUILDER_ADMIN">Builder Admins</option>
          </select>
          <form onSubmit={handleSearch} className="search-bar flex-1 md:w-56">
            <FaSearch className="search-icon" />
            <input type="text" className="form-input" placeholder="Search name/email..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
        </div>
      </div>

      <div className="master-detail-container h-[calc(100vh-220px)]">
        {/* Master List */}
        <div className="master-list overflow-y-auto">
          {users.map(user => (
            <div 
              key={user._id} 
              className={`scheme-item ${selectedUser?._id === user._id ? 'active' : ''}`}
              onClick={() => setSelectedUser(user)}
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${user.role === 'expert' || user.role === 'EXPERT' ? 'bg-gold-glow text-gold' : user.role === 'admin' || user.role === 'BUILDER_ADMIN' || user.role === 'CLIENT_ADMIN' ? 'bg-info/10 text-blue-400' : 'bg-primary-glow text-primary-light'}`}>
                {(user.name || user.fullName || 'User')[0]}
              </div>
              <div className="flex-1 overflow-hidden">
                <h3 className="text-sm font-bold truncate">{user.name || user.fullName || 'User'}</h3>
                <div className="flex items-center gap-2">
                  <span className={`text-[9px] uppercase font-bold ${user.isActive ? 'text-success-light' : 'text-danger-light'}`}>
                    {user.isActive ? 'Active' : 'Suspended'}
                  </span>
                  <span className="text-[9px] text-text-muted">•</span>
                  <span className="text-[9px] text-text-muted capitalize">{user.role}</span>
                </div>
              </div>
              <FaArrowRight className="text-xs text-text-muted opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          ))}
        </div>

        {/* Detail Pane */}
        <div className="detail-pane flex flex-col slide-in">
          {selectedUser ? (() => {
            const selectedName = selectedUser.name || selectedUser.fullName || 'User';
            const expertUser = isExpertRole(selectedUser.role);
            const adminUser = isAdminRole(selectedUser.role);
            const verificationState = selectedUser.expertVerificationStatus || (selectedUser.isVerified ? 'VERIFIED' : 'PENDING');
            return (
            <>
              <div className={`detail-header ${expertUser ? '!bg-gold/5' : adminUser ? '!bg-info/5' : '!bg-primary/5'}`}>
                <div className="flex justify-between items-start mb-6">
                  <div className="flex gap-2">
                    <span className={`badge ${expertUser ? 'badge-gold' : adminUser ? 'badge-blue' : 'badge-green'} uppercase tracking-widest`}>
                      {selectedUser.role}
                    </span>
                    <span className={`badge ${selectedUser.isActive ? 'badge-green' : 'badge-red'} uppercase tracking-widest`}>
                      {selectedUser.isActive ? 'Active' : 'Suspended'}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {expertUser && (
                      <>
                        {verificationState !== 'VERIFIED' && (
                          <button 
                            className="btn btn-sm btn-primary"
                            onClick={() => reviewVerification(selectedUser, 'VERIFIED')}
                            disabled={submitting}
                          >
                            <FaCheck /> Verify Specialist
                          </button>
                        )}
                        {verificationState !== 'REJECTED' && (
                          <button 
                            className="btn btn-sm btn-outline border-warning text-warning"
                            onClick={() => reviewVerification(selectedUser, 'REJECTED')}
                            disabled={submitting}
                          >
                            <FaTimes /> Reject
                          </button>
                        )}
                      </>
                    )}
                    <button 
                      className={`btn btn-sm ${selectedUser.isActive ? 'btn-danger' : 'btn-primary'}`}
                      onClick={() => toggleStatus(selectedUser)}
                      disabled={submitting}
                    >
                      {selectedUser.isActive ? <><FaShieldAlt /> Suspend Account</> : <><FaCheck /> Activate Account</>}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className={`w-24 h-24 rounded-2xl flex items-center justify-center text-4xl font-black shrink-0 shadow-xl ${expertUser ? 'bg-gold-glow text-gold' : adminUser ? 'bg-info/10 text-blue-400' : 'bg-primary-glow text-primary-light'}`}>
                    {selectedName[0]?.toUpperCase() || 'U'}
                  </div>
                  <div>
                    <h2 className="text-4xl font-black text-text-primary mb-1">{selectedName}</h2>
                    <p className="text-lg text-text-secondary flex items-center gap-2"><FaEnvelope className="text-text-muted" /> {selectedUser.email || selectedUser.phone || 'No email'}</p>
                    {selectedUser.organizationId?.name && (
                      <p className="text-xs text-text-muted mt-1">Organization: {selectedUser.organizationId.name} ({selectedUser.organizationId.type})</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="detail-content flex-1 overflow-y-auto">
                <div className="grid md:grid-cols-2 gap-8">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-widest text-text-muted mb-6">Contact Information</h4>
                    <div className="space-y-6">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-bg-elevated flex items-center justify-center text-gold"><FaPhone /></div>
                        <div><p className="text-[10px] uppercase font-bold text-text-muted">Phone Number</p><p className="font-bold">{selectedUser.phone || 'Not provided'}</p></div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-bg-elevated flex items-center justify-center text-blue-400"><FaMapMarkerAlt /></div>
                        <div><p className="text-[10px] uppercase font-bold text-text-muted">Location</p><p className="font-bold">{selectedUser.location || 'Not provided'}</p></div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-bg-elevated flex items-center justify-center text-primary-light"><FaCalendarAlt /></div>
                        <div><p className="text-[10px] uppercase font-bold text-text-muted">Member Since</p><p className="font-bold">{format(new Date(selectedUser.createdAt), 'MMMM dd, yyyy')}</p></div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-widest text-text-muted mb-6">Account Metadata</h4>
                    <div className="p-6 rounded-2xl bg-bg-base/30 border border-border">
                      <div className="flex items-center gap-3 mb-4">
                        <FaUserCog className="text-gold" />
                        <span className="font-bold">System Permissions</span>
                      </div>
                      <ul className="space-y-3">
                        <li className="flex items-center gap-2 text-sm text-text-secondary"><FaCheck className="text-success" /> Authorized login access</li>
                        <li className="flex items-center gap-2 text-sm text-text-secondary"><FaCheck className="text-success" /> API interaction enabled</li>
                        {selectedUser.isActive ? (
                          <li className="flex items-center gap-2 text-sm text-text-secondary"><FaCheck className="text-success" /> Marketplace permissions active</li>
                        ) : (
                          <li className="flex items-center gap-2 text-sm text-danger-light"><FaTimes /> Account currently restricted</li>
                        )}
                      </ul>
                    </div>
                    
                    {expertUser && (
                      <div className="mt-6 p-6 rounded-2xl bg-gold/5 border border-gold/20">
                        <h4 className="text-sm font-bold mb-3 flex items-center gap-2"><FaShieldAlt className="text-gold" /> Verification Status</h4>
                        <p className="text-xs text-text-secondary leading-relaxed mb-2">
                          Specialists must be verified before accepting consultations, publishing courses, or validating cases.
                        </p>
                        {(selectedUser.degreeProof || selectedUser.licenseProof) && (
                          <p className="text-xs text-text-muted mb-3">
                            Credential Proof: <span className="text-text-primary font-mono">{selectedUser.degreeProof || selectedUser.licenseProof}</span>
                          </p>
                        )}
                        <div className={`p-3 rounded-lg text-center font-bold text-xs uppercase tracking-widest ${verificationState === 'VERIFIED' ? 'bg-success/10 text-success' : verificationState === 'REJECTED' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning'}`}>
                          {verificationState}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {!selectedUser.isActive && (
                  <div className="mt-10 p-6 rounded-2xl bg-danger/5 border border-danger/20 flex items-center gap-6">
                    <div className="w-12 h-12 rounded-full bg-danger/10 text-danger flex items-center justify-center shrink-0"><FaExclamationTriangle size={24} /></div>
                    <div>
                      <h4 className="font-bold text-danger">Account Suspended</h4>
                      <p className="text-sm text-text-secondary">This user is currently prohibited from accessing the platform. Re-activate to restore permissions.</p>
                    </div>
                  </div>
                )}
              </div>
            </>
            );
          })() : (
            <div className="flex-1 flex flex-col items-center justify-center text-text-muted p-10 text-center opacity-30">
              <FaUserShield className="text-8xl mb-6" />
              <h3 className="text-2xl font-bold">User Management</h3>
              <p className="max-w-xs mt-2">Select a user from the ecosystem list to manage their profile and permissions.</p>
            </div>
          )}
        </div>
      </div>

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-bg-card border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold flex items-center gap-2 text-primary-light">
                <FaUserShield /> Generate Cryptographic Invite
              </h3>
              <button 
                onClick={() => setShowInviteModal(false)} 
                className="text-text-muted hover:text-white text-lg p-1"
              >
                &times;
              </button>
            </div>

            {generatedInvite ? (
              <div className="space-y-4">
                <div className="p-4 bg-success/10 border border-success/30 rounded-xl text-center">
                  <p className="text-xs text-success-light uppercase font-bold tracking-wider mb-1">Invitation Created</p>
                  <p className="text-2xl font-mono font-black text-white tracking-widest my-2 select-all">
                    {generatedInvite.code}
                  </p>
                  <p className="text-xs text-text-muted">
                    Invited Role: <span className="font-bold text-gold">{generatedInvite.invitedRole}</span>
                  </p>
                  <p className="text-xs text-text-muted">
                    Recipient: <span className="font-bold text-white">{generatedInvite.invitedEmail}</span>
                  </p>
                  {generatedInvite.expiresAt && (
                    <p className="text-xs text-text-muted mt-1">
                      Expires: <span className="font-semibold text-white">{new Date(generatedInvite.expiresAt).toLocaleString()}</span>
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button 
                    className="btn btn-outline flex-1 text-xs"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedInvite.code);
                      toast.success('Code copied to clipboard!');
                    }}
                  >
                    Copy Code
                  </button>
                  <button 
                    className="btn btn-primary flex-1 text-xs"
                    onClick={() => {
                      setGeneratedInvite(null);
                      setInviteEmail('');
                    }}
                  >
                    Invite Another
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateInvite} className="space-y-4">
                <div>
                  <label className="form-label text-xs">Invited Email Address</label>
                  <input 
                    type="email" 
                    required 
                    className="form-input text-sm" 
                    placeholder="user@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label text-xs">Role Assignment</label>
                  <select 
                    className="form-input text-sm"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                  >
                    <option value="FARMER">Farmer</option>
                    <option value="EXPERT">Expert</option>
                    <option value="STUDENT">Student</option>
                    <option value="PROFESSOR">Professor</option>
                    <option value="SCIENTIST">Scientist</option>
                    {isBuilderAdmin && <option value="CLIENT_ADMIN">Client Admin</option>}
                    {isBuilderAdmin && <option value="BUILDER_ADMIN">Builder Admin</option>}
                  </select>
                </div>
                <div>
                  <label className="form-label text-xs">Time Limit to Join</label>
                  <select
                    className="form-input text-sm"
                    value={inviteTtl}
                    onChange={(e) => setInviteTtl(e.target.value)}
                  >
                    <option value="15m">15 minutes</option>
                    <option value="1h">1 hour</option>
                    <option value="24h">24 hours</option>
                    <option value="7d">7 days</option>
                  </select>
                </div>
                {isBuilderAdmin && (
                  <div className="space-y-2">
                    <label className="form-label text-xs">Organization Binding {inviteRole === 'CLIENT_ADMIN' ? '(Required)' : '(Optional)'}</label>
                    <select
                      className="form-input text-sm"
                      value={inviteOrgId}
                      onChange={(e) => setInviteOrgId(e.target.value)}
                      required={inviteRole === 'CLIENT_ADMIN'}
                    >
                      <option value="">-- No Organization --</option>
                      {organizations.filter(o => o.status === 'ACTIVE').map(org => (
                        <option key={org._id} value={org._id}>{org.name} ({org.type})</option>
                      ))}
                    </select>
                    <div className="flex gap-1.5 pt-1">
                      <input
                        type="text"
                        className="form-input text-xs flex-1"
                        placeholder="Quick create org name..."
                        value={newOrgName}
                        onChange={(e) => setNewOrgName(e.target.value)}
                      />
                      <select className="form-input text-xs w-28" value={newOrgType} onChange={(e) => setNewOrgType(e.target.value)}>
                        <option value="FPO">FPO</option>
                        <option value="UNIVERSITY">UNIVERSITY</option>
                        <option value="RESEARCH_INSTITUTE">RESEARCH</option>
                        <option value="AGRI_BUSINESS">AGRI_BIZ</option>
                      </select>
                      <button type="button" className="btn btn-outline text-xs" onClick={handleQuickCreateOrg}>Add</button>
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button 
                    type="button" 
                    className="btn btn-outline text-xs" 
                    onClick={() => setShowInviteModal(false)}
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    disabled={generatingInvite} 
                    className="btn btn-primary text-xs"
                  >
                    {generatingInvite ? 'Generating...' : 'Create Invite Code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Super Admin Only: Reset Admin Password Code Modal */}
      {showResetModal && isBuilderAdmin && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-bg-card border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold flex items-center gap-2 text-primary-light">
                <FaShieldAlt /> Admin Password Reset Code
              </h3>
              <button
                onClick={() => setShowResetModal(false)}
                className="text-text-muted hover:text-white text-lg p-1"
              >
                &times;
              </button>
            </div>

            {generatedReset ? (
              <div className="space-y-4">
                <div className="p-4 bg-success/10 border border-success/30 rounded-xl text-center">
                  <p className="text-xs text-success-light uppercase font-bold tracking-wider mb-1">Reset Code Created</p>
                  <p className="text-2xl font-mono font-black text-white tracking-widest my-2 select-all">
                    {generatedReset.code}
                  </p>
                  <p className="text-xs text-text-muted">
                    Admin Role: <span className="font-bold text-gold">{generatedReset.targetRole}</span>
                  </p>
                  <p className="text-xs text-text-muted">
                    Admin Email: <span className="font-bold text-white">{generatedReset.targetEmail}</span>
                  </p>
                  {generatedReset.expiresAt && (
                    <p className="text-xs text-text-muted mt-1">
                      Expires: <span className="font-semibold text-white">{new Date(generatedReset.expiresAt).toLocaleString()}</span>
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    className="btn btn-outline flex-1 text-xs"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedReset.code);
                      toast.success('Reset code copied to clipboard!');
                    }}
                  >
                    Copy Code
                  </button>
                  <button
                    className="btn btn-primary flex-1 text-xs"
                    onClick={() => {
                      setGeneratedReset(null);
                      setResetEmail('');
                    }}
                  >
                    Generate Another
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateResetCode} className="space-y-4">
                <div>
                  <label className="form-label text-xs">Target Admin Email</label>
                  <input
                    type="email"
                    required
                    className="form-input text-sm"
                    placeholder="admin@farmfusion.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label text-xs">Time Limit to Reset Password</label>
                  <select
                    className="form-input text-sm"
                    value={resetTtl}
                    onChange={(e) => setResetTtl(e.target.value)}
                  >
                    <option value="15m">15 minutes</option>
                    <option value="30m">30 minutes</option>
                    <option value="1h">1 hour</option>
                    <option value="24h">24 hours</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    className="btn btn-outline text-xs"
                    onClick={() => setShowResetModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={generatingReset}
                    className="btn btn-primary text-xs"
                  >
                    {generatingReset ? 'Generating...' : 'Generate Reset Code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Pending Invitations Modal */}
      {showInvitesDrawer && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-bg-card border border-border rounded-2xl max-w-xl w-full p-6 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-primary-light">Invitation Ledger</h3>
              <button onClick={() => setShowInvitesDrawer(false)} className="text-text-muted hover:text-white text-lg p-1">&times;</button>
            </div>
            <div className="overflow-y-auto space-y-2 flex-1">
              {invitations.length === 0 ? (
                <p className="text-sm text-text-muted text-center py-6">No invitations generated yet.</p>
              ) : invitations.map((inv) => (
                <div key={inv._id} className="p-3 rounded-xl bg-bg-base/40 border border-border flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">{inv.invitedEmail}</p>
                    <p className="text-xs text-text-muted">
                      {inv.purpose === 'ADMIN_PASSWORD_RESET' ? 'Reset' : 'Invite'} • Role: <span className="text-gold">{inv.invitedRole}</span> • Status: <span className="font-semibold">{inv.status}</span>
                      {inv.organizationId?.name ? ` • Org: ${inv.organizationId.name}` : ''}
                      {inv.expiresAt ? ` • Expires: ${new Date(inv.expiresAt).toLocaleString()}` : ''}
                    </p>
                  </div>
                  {inv.status === 'PENDING' && (
                    <button type="button" onClick={() => handleRevokeInvite(inv._id)} className="btn btn-danger btn-sm text-xs">
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

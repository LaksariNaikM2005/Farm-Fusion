import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { updateUser } from '../../store/slices/authSlice';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FaUser, FaPhone, FaMapMarkerAlt, FaBriefcase, FaGraduationCap, FaWallet, FaSave, FaCamera, FaUniversity } from 'react-icons/fa';
import InstitutionSelector from '../../components/InstitutionSelector';

export default function Profile() {
  const { user } = useSelector((s) => s.auth);
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const displayName = user?.name || user?.fullName || '';
  const isSpecialist = ['expert', 'professor', 'scientist'].includes((user?.role || '').toLowerCase());
  const isStudent = (user?.role || '').toLowerCase() === 'student';
  const isInstitutionalRole = isStudent || isSpecialist;
  const [avatarPreview, setAvatarPreview] = useState(user?.profileImage || '');
  const [formData, setFormData] = useState({
    name: displayName,
    phone: user?.phone || '',
    location: user?.location || '',
    bio: user?.bio || '',
    specialization: user?.specialization || '',
    experience: user?.experience || '',
    consultationFee: user?.consultationFee || '',
    profileImage: user?.profileImage || '',
  });

  useEffect(() => {
    if (!user) return;
    setFormData((prev) => ({
      ...prev,
      name: user.name || user.fullName || prev.name,
      phone: user.phone ?? prev.phone,
      location: user.location ?? prev.location,
      bio: user.bio ?? prev.bio,
      specialization: user.specialization ?? prev.specialization,
      experience: user.experience ?? prev.experience,
      consultationFee: user.consultationFee ?? prev.consultationFee,
      profileImage: user.profileImage ?? prev.profileImage,
    }));
    if (user.profileImage) setAvatarPreview(user.profileImage);
  }, [user]);
  const [selectedInstitution, setSelectedInstitution] = useState(
    user?.institutionId
      ? { _id: user.institutionId, institution_id: user.institutionCode, institution_name: user.institutionName || '' }
      : null
  );
  const [instForm, setInstForm] = useState({
    submittedInstitutionName: user?.institutionName || '',
    campusName: '',
    department: '',
    enrollmentOrEmployeeId: '',
    credentialProof: typeof user?.institutionProof === 'string' ? user.institutionProof : '',
    institutionalEmail: '',
  });
  const [latestRequest, setLatestRequest] = useState(null);
  const [instSubmitting, setInstSubmitting] = useState(false);

  useEffect(() => {
    if (!isInstitutionalRole) return;
    api
      .get('/institutions/verification-requests/me')
      .then(({ data }) => {
        if (data?.requests?.length > 0) {
          const latest = data.requests[0];
          setLatestRequest(latest);
          setInstForm((prev) => ({
            ...prev,
            submittedInstitutionName: prev.submittedInstitutionName || latest.submittedInstitutionName || '',
            campusName: prev.campusName || latest.campusName || '',
            department: prev.department || latest.department || '',
            enrollmentOrEmployeeId: prev.enrollmentOrEmployeeId || latest.enrollmentOrEmployeeId || '',
            credentialProof: prev.credentialProof || latest.credentialProof || '',
            institutionalEmail: prev.institutionalEmail || latest.institutionalEmail || '',
          }));
        }
      })
      .catch(() => {});
  }, [isInstitutionalRole]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Profile photo must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setAvatarPreview(dataUrl);
      setFormData((prev) => ({ ...prev, profileImage: dataUrl }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.put('/auth/update-profile', formData);
      if (data?.user) {
        dispatch(updateUser(data.user));
      }
      toast.success('Profile updated successfully!');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to update profile');
    } finally { 
      setLoading(false);
    }
  };

  const handleInstitutionSubmit = async (e) => {
    e.preventDefault();
    if (!selectedInstitution?._id && !instForm.submittedInstitutionName?.trim()) {
      toast.error('Please select or enter an official institution name.');
      return;
    }
    setInstSubmitting(true);
    try {
      const { data } = await api.post('/institutions/verification-requests', {
        institutionId: selectedInstitution?._id || undefined,
        institution_id: selectedInstitution?.institution_id || undefined,
        submittedInstitutionName: selectedInstitution?.institution_name || instForm.submittedInstitutionName.trim(),
        campusName: instForm.campusName.trim() || undefined,
        department: instForm.department.trim() || undefined,
        enrollmentOrEmployeeId: instForm.enrollmentOrEmployeeId.trim() || undefined,
        credentialProof: instForm.credentialProof.trim() || undefined,
        institutionalEmail: instForm.institutionalEmail.trim() || undefined,
      });
      setLatestRequest(data.request || data.data || null);
      dispatch(
        updateUser({
          ...user,
          institutionName: selectedInstitution?.institution_name || instForm.submittedInstitutionName.trim(),
          institutionVerificationStatus: 'PENDING',
        })
      );
      toast.success('Institution verification request submitted (PENDING administrator review).');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit institution verification request');
    } finally {
      setInstSubmitting(false);
    }
  };

  return (
    <div className="fade-in max-w-4xl mx-auto">
      <div className="page-header mb-8">
        <h1 className="page-title flex items-center gap-2"><FaUser className="text-primary-light" /> My Profile</h1>
        <p className="page-subtitle">Manage your personal information and preferences.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Avatar & Summary */}
        <div className="lg:col-span-1">
          <div className="card text-center sticky top-24">
            <div className="relative w-32 h-32 mx-auto mb-6 group">
              <div className="w-full h-full rounded-full bg-primary-glow border-4 border-primary/20 flex items-center justify-center text-5xl font-black text-primary-light overflow-hidden">
                {avatarPreview || user?.profileImage ? (
                  <img src={avatarPreview || user.profileImage} alt={displayName} className="w-full h-full object-cover" />
                ) : (
                  (displayName || 'U')[0]?.toUpperCase()
                )}
              </div>
              <label className="absolute bottom-0 right-0 w-10 h-10 bg-gold rounded-full flex items-center justify-center text-white cursor-pointer hover:scale-110 transition shadow-lg" title="Upload profile photo (max 2 MB)">
                <FaCamera size={16} />
                <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
              </label>
            </div>
            
            <h3 className="text-xl font-bold mb-1">{displayName}</h3>
            <p className="text-xs text-gold font-bold uppercase tracking-widest mb-4">{user?.role}</p>
            <div className="badge badge-primary px-4 py-1 mb-6">{user?.email}</div>
            
            <div className="border-t border-border pt-6 text-left">
              <h4 className="text-xs font-bold text-text-muted uppercase mb-4">Account Status</h4>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-text-secondary">Member since</span>
                <span className="font-bold">{new Date(user?.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-secondary">Verified</span>
                <span className={user?.isVerified ? 'text-success-light font-bold' : 'text-danger-light font-bold'}>
                  {user?.isVerified ? 'Yes' : 'Pending'}
                </span>
              </div>
              {isInstitutionalRole && (
                <>
                  <div className="flex justify-between text-sm mt-2 gap-2">
                    <span className="text-text-secondary">Institution</span>
                    <span className="font-semibold text-right truncate max-w-[160px]" title={user?.institutionName || 'Not linked'}>
                      {user?.institutionName || 'Not linked'}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm mt-2">
                    <span className="text-text-secondary">Inst. Verification</span>
                    <span
                      className={
                        user?.institutionVerificationStatus === 'VERIFIED'
                          ? 'text-success-light font-bold'
                          : user?.institutionVerificationStatus === 'PENDING'
                          ? 'text-gold font-bold'
                          : 'text-danger-light font-bold'
                      }
                    >
                      {user?.institutionVerificationStatus || 'UNVERIFIED'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Edit Form */}
        <div className="lg:col-span-2 space-y-6">
          <form onSubmit={handleSubmit} className="card p-8">
            <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
              <FaUser size={16} className="text-gold" /> Personal Information
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="form-group md:col-span-2">
                <label className="form-label">Full Name</label>
                <div className="input-with-icon">
                  <FaUser className="input-icon" />
                  <input type="text" name="name" className="form-input pl-10" value={formData.name} onChange={handleChange} required />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <div className="input-with-icon">
                  <FaPhone className="input-icon" />
                  <input type="tel" name="phone" className="form-input pl-10" value={formData.phone} onChange={handleChange} placeholder="+91 XXXXX XXXXX" />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Location / Address</label>
                <div className="input-with-icon">
                  <FaMapMarkerAlt className="input-icon" />
                  <input type="text" name="location" className="form-input pl-10" value={formData.location} onChange={handleChange} placeholder="City, State" />
                </div>
              </div>

              <div className="form-group md:col-span-2">
                <label className="form-label">Short Bio</label>
                <textarea name="bio" className="form-input h-24" value={formData.bio} onChange={handleChange} placeholder="Tell us about yourself..."></textarea>
              </div>

              {isSpecialist && (
                <>
                  <div className="col-span-full border-t border-border mt-4 pt-6">
                    <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                      <FaBriefcase size={16} className="text-gold" /> Expert Details
                    </h3>
                  </div>
                  
                  <div className="form-group md:col-span-2">
                    <label className="form-label">Specialization</label>
                    <div className="input-with-icon">
                      <FaGraduationCap className="input-icon" />
                      <input type="text" name="specialization" className="form-input pl-10" value={formData.specialization} onChange={handleChange} required />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Experience (Years)</label>
                    <input type="number" name="experience" className="form-input" value={formData.experience} onChange={handleChange} required />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Consultation Fee (₹)</label>
                    <div className="input-with-icon">
                      <FaWallet className="input-icon" />
                      <input type="number" name="consultationFee" className="form-input pl-10" value={formData.consultationFee} onChange={handleChange} required />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end mt-10">
              <button type="submit" className="btn btn-primary btn-lg px-12 gap-2" disabled={loading}>
                {loading ? 'Saving...' : <><FaSave /> Save Changes</>}
              </button>
            </div>
          </form>

          {isInstitutionalRole && (
            <form onSubmit={handleInstitutionSubmit} className="card p-8">
              <h3 className="text-lg font-bold mb-2 flex items-center gap-2">
                <FaUniversity size={16} className="text-primary-light" /> Institutional Affiliation & Verification
              </h3>
              <p className="text-xs text-text-muted mb-6">
                Link your verified Indian agricultural or allied institution. Selecting or submitting an institution sets your affiliation status to <strong>PENDING</strong> until an administrator reviews your ID/proof.
              </p>

              {latestRequest && (
                <div className="mb-5 p-3 rounded-lg border border-border bg-bg-elevated text-xs flex flex-wrap justify-between gap-2">
                  <span>
                    Latest Request: <strong>{latestRequest.submittedInstitutionName}</strong>
                  </span>
                  <span className="font-bold text-gold">Status: {latestRequest.status}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <InstitutionSelector
                    selectedInstitution={selectedInstitution}
                    manualName={instForm.submittedInstitutionName}
                    onSelect={(inst) => {
                      setSelectedInstitution(inst);
                      setInstForm((prev) => ({ ...prev, submittedInstitutionName: inst?.institution_name || '' }));
                    }}
                    onManualChange={(name) => {
                      setSelectedInstitution(null);
                      setInstForm((prev) => ({ ...prev, submittedInstitutionName: name }));
                    }}
                    label="Official Institution / University / KVK"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Campus / Constituent College</label>
                  <input
                    type="text"
                    className="form-input"
                    value={instForm.campusName}
                    onChange={(e) => setInstForm({ ...instForm, campusName: e.target.value })}
                    placeholder="e.g. College of Agriculture, GKVK"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <input
                    type="text"
                    className="form-input"
                    value={instForm.department}
                    onChange={(e) => setInstForm({ ...instForm, department: e.target.value })}
                    placeholder="e.g. Agronomy / Soil Science"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{isStudent ? 'Enrollment / Roll ID' : 'Faculty / Scientist / Employee ID'}</label>
                  <input
                    type="text"
                    className="form-input"
                    value={instForm.enrollmentOrEmployeeId}
                    onChange={(e) => setInstForm({ ...instForm, enrollmentOrEmployeeId: e.target.value })}
                    placeholder="Official institutional ID"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Institutional Email</label>
                  <input
                    type="email"
                    className="form-input"
                    value={instForm.institutionalEmail}
                    onChange={(e) => setInstForm({ ...instForm, institutionalEmail: e.target.value })}
                    placeholder="name@university.edu.in"
                  />
                </div>
                <div className="form-group md:col-span-2">
                  <label className="form-label">Verification Document / Credential URL</label>
                  <input
                    type="text"
                    className="form-input"
                    value={instForm.credentialProof}
                    onChange={(e) => setInstForm({ ...instForm, credentialProof: e.target.value })}
                    placeholder="Link to ID card, bonafide certificate, or appointment order"
                  />
                </div>
              </div>

              <div className="flex justify-end mt-6">
                <button type="submit" className="btn btn-outline gap-2" disabled={instSubmitting}>
                  {instSubmitting ? 'Submitting...' : 'Submit Institution Verification'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

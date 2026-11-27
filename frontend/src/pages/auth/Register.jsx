import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { setCredentials } from '../../store/slices/authSlice';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FaLeaf, FaUser, FaEnvelope, FaLock, FaMapMarkerAlt, FaBriefcase, FaArrowRight, FaIdCard, FaPhone } from 'react-icons/fa';
import InstitutionSelector from '../../components/InstitutionSelector';
import './Auth.css';

export default function Register() {
  const [role, setRole] = useState('FARMER');
  const [specialistRole, setSpecialistRole] = useState('EXPERT');
  const [selectedInstitution, setSelectedInstitution] = useState(null);
  const [formData, setFormData] = useState({
    name: '', email: '', password: '', phone: '', location: '',
    specialization: '', experience: '', consultationFee: '',
    degreeProof: '', institutionName: '', department: '', enrollmentOrEmployeeId: ''
  });
  const [pendingNotice, setPendingNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const isFarmer = role === 'FARMER';
  const isStudent = role === 'STUDENT';
  const isSpecialist = role === 'SPECIALIST';

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    setPendingNotice('');
    try {
      const institutionPayload = {
        institutionId: selectedInstitution?._id || undefined,
        institutionCode: selectedInstitution?.institution_id || undefined,
        institutionName: selectedInstitution?.institution_name || formData.institutionName?.trim() || undefined,
        department: formData.department?.trim() || undefined,
        enrollmentOrEmployeeId: formData.enrollmentOrEmployeeId?.trim() || undefined,
      };
      if (isSpecialist) {
        await api.post('/auth/specialist-apply', {
          fullName: formData.name,
          email: formData.email,
          password: formData.password,
          location: formData.location,
          phone: formData.phone,
          role: specialistRole,
          specialization: formData.specialization,
          experience: formData.experience,
          consultationFee: formData.consultationFee,
          degreeProof: formData.degreeProof,
          ...institutionPayload,
        });
        toast.success('Specialist application submitted for administrator approval.');
        setPendingNotice('Your application is in PENDING verification status. An administrator must approve your credentials before you can accept consultations, publish courses, or validate cases.');
      } else {
        const payload = { ...formData, role, ...(isStudent ? institutionPayload : {}) };
        if (isFarmer && !payload.email?.trim()) {
          delete payload.email;
        }
        const { data } = await api.post('/auth/register', payload);
        dispatch(setCredentials({ user: data.user, token: data.token }));
        toast.success('Registration successful!');
        navigate(role === 'STUDENT' ? '/student' : '/farmer');
      }
    } catch (error) {
      toast.error(error.response?.data?.error?.message || error.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card card-glass wide-card">
        <div className="auth-header">
          <Link to="/" className="topbar-brand" style={{ justifyContent: 'center' }}>
            <FaLeaf className="brand-icon" />
            <span>Farm <span className="brand-accent">Fusion</span></span>
          </Link>
          <p className="auth-subtitle">Join the agricultural community</p>
        </div>

        <div className="role-selector mb-6">
          <button type="button" className={`role-btn ${role === 'FARMER' ? 'active' : ''}`} onClick={() => { setRole('FARMER'); setPendingNotice(''); }}>Farmer</button>
          <button type="button" className={`role-btn ${role === 'STUDENT' ? 'active' : ''}`} onClick={() => { setRole('STUDENT'); setPendingNotice(''); }}>Student</button>
          <button type="button" className={`role-btn ${role === 'SPECIALIST' ? 'active' : ''}`} onClick={() => { setRole('SPECIALIST'); setPendingNotice(''); }}>Specialist Apply</button>
        </div>

        {isFarmer ? (
          <div className="p-3 mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-sm">
            No invitation required for Farmers. Register directly with your phone number (email is optional).
          </div>
        ) : (
          <div className="p-3 mb-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
            Both email and phone number are required. Have an institutional or admin invite code? <Link to="/invite" className="underline font-semibold text-amber-200">Redeem Invitation (FF-XXXX-XXXX-XX)</Link>.
          </div>
        )}

        {pendingNotice && (
          <div className="p-4 mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-sm">
            {pendingNotice} <Link to="/login" className="underline font-semibold ml-1">Go to Sign In</Link>
          </div>
        )}

        <form onSubmit={handleRegister} className="auth-form two-cols">
          <div className="form-group relative">
            <label className="form-label">Full Name</label>
            <div className="input-with-icon">
              <FaUser className="input-icon" />
              <input type="text" name="name" className="form-input pl-10" value={formData.name} onChange={handleChange} required />
            </div>
          </div>

          <div className="form-group relative">
            <label className="form-label">Phone Number (Required)</label>
            <div className="input-with-icon">
              <FaPhone className="input-icon" />
              <input type="tel" name="phone" className="form-input pl-10" placeholder="e.g. +91 98450 12345" value={formData.phone} onChange={handleChange} required />
            </div>
          </div>

          <div className="form-group relative">
            <label className="form-label">{isFarmer ? 'Email Address (Optional)' : 'Email Address (Required)'}</label>
            <div className="input-with-icon">
              <FaEnvelope className="input-icon" />
              <input type="email" name="email" className="form-input pl-10" value={formData.email} onChange={handleChange} required={!isFarmer} />
            </div>
          </div>

          <div className="form-group relative">
            <label className="form-label">Password (min 10 chars)</label>
            <div className="input-with-icon">
              <FaLock className="input-icon" />
              <input type="password" name="password" minLength={10} maxLength={64} className="form-input pl-10" value={formData.password} onChange={handleChange} required />
            </div>
          </div>

          <div className="form-group relative">
            <label className="form-label">Location</label>
            <div className="input-with-icon">
              <FaMapMarkerAlt className="input-icon" />
              <input type="text" name="location" className="form-input pl-10" placeholder="City, State" value={formData.location} onChange={handleChange} required />
            </div>
          </div>

          {(isStudent || isSpecialist) && (
            <>
              <div className="col-span-full">
                <InstitutionSelector
                  selectedInstitution={selectedInstitution}
                  manualName={formData.institutionName}
                  onSelect={(inst) => {
                    setSelectedInstitution(inst);
                    setFormData((prev) => ({ ...prev, institutionName: inst?.institution_name || '' }));
                  }}
                  onManualChange={(name) => {
                    setSelectedInstitution(null);
                    setFormData((prev) => ({ ...prev, institutionName: name }));
                  }}
                  label={isSpecialist ? 'Affiliated Institution / University / KVK' : 'Agricultural University / College / Institution'}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Department / Faculty</label>
                <input
                  type="text"
                  name="department"
                  className="form-input"
                  placeholder="e.g. Agronomy, Horticulture, Veterinary"
                  value={formData.department}
                  onChange={handleChange}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{isStudent ? 'Student Enrollment / Roll ID' : 'Faculty / Employee ID'}</label>
                <input
                  type="text"
                  name="enrollmentOrEmployeeId"
                  className="form-input"
                  placeholder={isStudent ? 'University ID / Reg. No.' : 'Official Staff / ICAR ID'}
                  value={formData.enrollmentOrEmployeeId}
                  onChange={handleChange}
                />
              </div>
            </>
          )}

          {isSpecialist && (
            <>
              <div className="form-group">
                <label className="form-label">Specialist Tier</label>
                <select className="form-input" value={specialistRole} onChange={(e) => setSpecialistRole(e.target.value)}>
                  <option value="EXPERT">Agricultural Expert</option>
                  <option value="PROFESSOR">Professor / Educator</option>
                  <option value="SCIENTIST">Scientist / Researcher</option>
                </select>
              </div>
              <div className="form-group relative">
                <label className="form-label">Specialization</label>
                <div className="input-with-icon">
                  <FaBriefcase className="input-icon" />
                  <input type="text" name="specialization" className="form-input pl-10" placeholder="e.g. Plant Pathology, Soil Science" value={formData.specialization} onChange={handleChange} required />
                </div>
              </div>
              <div className="form-group relative">
                <label className="form-label">Degree / License Proof (Reg. ID or Document URL)</label>
                <div className="input-with-icon">
                  <FaIdCard className="input-icon" />
                  <input type="text" name="degreeProof" className="form-input pl-10" placeholder="ICAR Reg. No. or credential link" value={formData.degreeProof} onChange={handleChange} required />
                </div>
              </div>
              <div className="form-group flex gap-4">
                <div className="w-1/2">
                  <label className="form-label">Years of Exp.</label>
                  <input type="number" name="experience" min={0} className="form-input" value={formData.experience} onChange={handleChange} required />
                </div>
                <div className="w-1/2">
                  <label className="form-label">Fee (₹)</label>
                  <input type="number" name="consultationFee" min={0} className="form-input" value={formData.consultationFee} onChange={handleChange} />
                </div>
              </div>
            </>
          )}

          <div className="col-span-full">
            <button type="submit" className="btn btn-primary btn-full btn-lg mt-4" disabled={loading}>
              {loading ? 'Submitting...' : isSpecialist ? 'Submit Specialist Application' : 'Create Account'} <FaArrowRight />
            </button>
          </div>
        </form>

        <div className="auth-footer mt-6">
          <p>Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </div>
    </div>
  );
}

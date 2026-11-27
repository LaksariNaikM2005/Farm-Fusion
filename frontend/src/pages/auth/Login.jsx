import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { setCredentials } from '../../store/slices/authSlice';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { FaLeaf, FaEnvelope, FaLock, FaArrowRight } from 'react-icons/fa';
import './Auth.css';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Please enter your email or phone number and password');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { 
        identifier: email.trim(),
        email: email.trim(), 
        password 
      });
      dispatch(setCredentials({ user: data.user, token: data.token }));
      toast.success('Welcome back!');
      
      const role = (data.user?.role || '').toLowerCase();
      if (role === 'admin' || role === 'builder_admin' || role === 'client_admin') {
        navigate('/admin');
      } else if (role === 'expert' || role === 'professor' || role === 'scientist') {
        navigate('/expert');
      } else if (role === 'student') {
        navigate('/student');
      } else {
        navigate('/farmer');
      }
    } catch (error) {
      const message =
        error.response?.data?.error?.message ||
        error.response?.data?.message || 
        (error.code === 'ECONNABORTED' ? 'Request timed out. Please verify the backend server is running.' : null) ||
        (error.message === 'Network Error' ? 'Cannot reach server. Please check your network connection.' : null) ||
        'Login failed';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card card-glass">
        <div className="auth-header">
          <Link to="/" className="topbar-brand" style={{ justifyContent: 'center' }}>
            <FaLeaf className="brand-icon" />
            <span>Farm <span className="brand-accent">Fusion</span></span>
          </Link>
          <p className="auth-subtitle">Sign in to your account</p>
        </div>

        <form onSubmit={handleLogin} className="auth-form">
          <div className="form-group relative">
            <label className="form-label">Email or Phone Number</label>
            <div className="input-with-icon">
              <FaEnvelope className="input-icon" />
              <input
                type="text"
                className="form-input pl-10"
                placeholder="Enter your email or phone number"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group relative">
            <label className="form-label">Password</label>
            <div className="input-with-icon">
              <FaLock className="input-icon" />
              <input
                type="password"
                className="form-input pl-10"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full btn-lg mt-4" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'} <FaArrowRight />
          </button>
        </form>

        <div className="auth-footer">
          <p>Don't have an account? <Link to="/register">Create one</Link></p>
          <p className="mt-2 text-xs">
            <Link to="/invite">Redeem Invite Code</Link> &middot; <Link to="/reset-password">Reset Admin Password</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

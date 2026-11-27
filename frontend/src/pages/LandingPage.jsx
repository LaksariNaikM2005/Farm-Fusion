import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { 
  FaLeaf, 
  FaShoppingBasket, 
  FaUserMd, 
  FaArrowRight, 
  FaRobot, 
  FaGraduationCap, 
  FaShieldAlt, 
  FaCheckCircle, 
  FaChartLine,
  FaTractor,
  FaHeartbeat,
  FaAward
} from 'react-icons/fa';

export default function LandingPage() {
  const { isAuthenticated, user } = useSelector(s => s.auth);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('farmers');

  const handleCTA = () => {
    if (isAuthenticated) {
      const r = (user?.role || '').toLowerCase();
      if (r === 'admin' || r === 'builder_admin' || r === 'client_admin') navigate('/admin');
      else if (r === 'expert' || r === 'professor' || r === 'scientist') navigate('/expert');
      else if (r === 'student') navigate('/student');
      else navigate('/farmer');
    } else {
      navigate('/register');
    }
  };

  const featureTabs = {
    farmers: [
      {
        icon: <FaRobot className="text-primary-light text-2xl" />,
        title: 'AI Copilot & Crop Advisory',
        desc: 'Instant voice-enabled diagnosis of leaf diseases, fertilizer dosages, and government scheme eligibility.',
      },
      {
        icon: <FaShoppingBasket className="text-gold text-2xl" />,
        title: 'Direct Agri-Marketplace',
        desc: 'Buy certified seeds, organic fertilizers, and farm equipment without middleman commission.',
      },
      {
        icon: <FaUserMd className="text-blue-400 text-2xl" />,
        title: '1-on-1 Agronomist Consultations',
        desc: 'Book instant HD video consultations with university-certified crop disease specialists.',
      },
      {
        icon: <FaTractor className="text-emerald-400 text-2xl" />,
        title: 'Equipment Sharing & Logistics',
        desc: 'Rent modern harvesters, seeders, and drones per acre directly from neighboring farmer clusters.',
      }
    ],
    students: [
      {
        icon: <FaGraduationCap className="text-primary-light text-2xl" />,
        title: 'ICAR-Aligned Courseware',
        desc: 'Access structured multimedia courses in agronomy, horticulture, soil sciences, and plant pathology.',
      },
      {
        icon: <FaAward className="text-gold text-2xl" />,
        title: 'Competitive MCQ Arena',
        desc: 'Timed practice tests for ICAR JRF/SRF, state agri exams, and academic certifications.',
      },
      {
        icon: <FaHeartbeat className="text-blue-400 text-2xl" />,
        title: 'Real-World Case Studies',
        desc: 'Analyze live field reports submitted by farmers and participate in tripartite diagnosis reviews.',
      },
      {
        icon: <FaChartLine className="text-emerald-400 text-2xl" />,
        title: 'Performance & Leaderboards',
        desc: 'Track mastery levels, earn verification badges, and get recommended for agritech internships.',
      }
    ],
    experts: [
      {
        icon: <FaUserMd className="text-primary-light text-2xl" />,
        title: 'Telemetry & Session Manager',
        desc: 'Manage scheduled teleconsultations, review farmer soil reports, and issue digital prescriptions.',
      },
      {
        icon: <FaShieldAlt className="text-gold text-2xl" />,
        title: 'Verified Digital Credentialing',
        desc: 'Display university credentials, publish agronomic advisories, and build institutional reputation.',
      },
      {
        icon: <FaChartLine className="text-blue-400 text-2xl" />,
        title: 'Earnings & Direct Payouts',
        desc: 'Transparent consultation fee tracking with automated Stripe and UPI bank transfers.',
      },
      {
        icon: <FaCheckCircle className="text-emerald-400 text-2xl" />,
        title: 'Tripartite Diagnostic Sign-off',
        desc: 'Review and validate AI-assisted student diagnoses before dispatching advice to field farmers.',
      }
    ]
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)', overflowX: 'hidden' }}>
      {/* Navigation */}
      <nav style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        padding: '1.25rem 2rem', 
        maxWidth: '1280px', 
        margin: '0 auto', 
        position: 'relative', 
        zIndex: 10 
      }}>
        <div className="topbar-brand" style={{ fontSize: '1.5rem', fontWeight: 800 }}>
          <FaLeaf className="brand-icon" style={{ fontSize: '1.75rem', color: 'var(--primary-light)' }} />
          <span>Farm <span className="brand-accent" style={{ color: 'var(--gold)' }}>Fusion</span></span>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <Link to="/institutions" className="btn btn-outline btn-sm">Institutions Directory</Link>
          <Link to="/login" className="btn btn-outline btn-sm">Log in</Link>
          <Link to="/register" className="btn btn-primary btn-sm">Get Started</Link>
        </div>
      </nav>

      {/* Hero Section */}
      <div style={{ 
        position: 'relative', 
        padding: '5rem 1.5rem 6rem', 
        textAlign: 'center', 
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        justifyContent: 'center' 
      }}>
        {/* Ambient Gradient Glow */}
        <div style={{
          position: 'absolute',
          top: '10%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '600px',
          height: '350px',
          background: 'radial-gradient(ellipse at center, rgba(22, 163, 74, 0.18), rgba(245, 158, 11, 0.08), transparent 70%)',
          zIndex: 0,
          pointerEvents: 'none',
          filter: 'blur(50px)'
        }} />

        <div style={{ position: 'relative', zIndex: 1, maxWidth: '880px', margin: '0 auto' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
            <span className="badge badge-gold" style={{ fontSize: '0.8rem', padding: '0.35rem 1rem' }}>
              ✨ India's Next-Generation Digital Agritech Platform
            </span>
          </div>

          <h1 style={{ 
            fontSize: 'clamp(2.4rem, 5vw, 4.2rem)', 
            fontWeight: 800, 
            lineHeight: 1.15, 
            letterSpacing: '-0.03em', 
            marginBottom: '1.5rem' 
          }}>
            Empowering Farmers. <br />
            Connecting <span style={{ color: 'var(--primary-light)' }}>Agronomists</span> & <span style={{ color: 'var(--gold)' }}>Students</span>.
          </h1>

          <p style={{ 
            fontSize: 'clamp(1rem, 2vw, 1.25rem)', 
            color: 'var(--text-secondary)', 
            maxWidth: '680px', 
            margin: '0 auto 2.5rem', 
            lineHeight: 1.6 
          }}>
            A unified smart ecosystem combining AI disease diagnostics, real-time marketplace, verified video teleconsultations, ICAR student learning, and farm lifecycle intelligence.
          </p>

          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button 
              onClick={handleCTA} 
              className="btn btn-primary btn-lg" 
              style={{ padding: '0.875rem 2rem', fontSize: '1.05rem', boxShadow: '0 0 25px rgba(22, 163, 74, 0.35)' }}
            >
              Explore Farm Fusion 2.0 <FaArrowRight style={{ marginLeft: '0.5rem' }} />
            </button>
            <Link to="/login" className="btn btn-outline btn-lg" style={{ padding: '0.875rem 1.75rem', fontSize: '1.05rem' }}>
              Sign In
            </Link>
          </div>

          {/* Social Proof / Stats Strip */}
          <div style={{ 
            marginTop: '4rem', 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', 
            gap: '1.5rem', 
            background: 'var(--bg-card)', 
            border: '1px solid var(--border)', 
            borderRadius: 'var(--radius-lg)', 
            padding: '1.5rem 2rem' 
          }}>
            <div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--primary-light)' }}>98.4%</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>AI Diagnosis Accuracy</div>
            </div>
            <div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--gold)' }}>12,500+</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Active Indian Farmers</div>
            </div>
            <div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: '#3b82f6' }}>450+</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Certified Agronomists</div>
            </div>
            <div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: '#10b981' }}>₹2.4 Cr+</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Input Savings Generated</div>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Showcase Tabs */}
      <div style={{ background: 'var(--bg-surface)', padding: '5rem 1.5rem', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
            <span className="badge badge-primary" style={{ marginBottom: '0.75rem' }}>Ecosystem Architecture</span>
            <h2 style={{ fontSize: '2.25rem', fontWeight: 800, marginBottom: '0.75rem' }}>
              Built for Every Pillar of Agriculture
            </h2>
            <p style={{ color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto' }}>
              Explore how Farm Fusion connects producers, academic institutions, and agronomic science into one seamless platform.
            </p>

            {/* Role Tabs */}
            <div style={{ display: 'inline-flex', gap: '0.5rem', marginTop: '2rem', background: 'var(--bg-card)', padding: '0.35rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <button 
                onClick={() => setActiveTab('farmers')} 
                className={`btn btn-sm ${activeTab === 'farmers' ? 'btn-primary' : 'btn-ghost'}`}
              >
                🌾 For Farmers
              </button>
              <button 
                onClick={() => setActiveTab('students')} 
                className={`btn btn-sm ${activeTab === 'students' ? 'btn-primary' : 'btn-ghost'}`}
              >
                🎓 For Agri Students
              </button>
              <button 
                onClick={() => setActiveTab('experts')} 
                className={`btn btn-sm ${activeTab === 'experts' ? 'btn-primary' : 'btn-ghost'}`}
              >
                👨‍⚕️ For Certified Experts
              </button>
            </div>
          </div>

          {/* Tab Content Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem' }}>
            {featureTabs[activeTab].map((item, idx) => (
              <div 
                key={idx} 
                className="card card-interactive" 
                style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1rem', background: 'var(--bg-card)' }}
              >
                <div style={{ 
                  width: '52px', 
                  height: '52px', 
                  borderRadius: 'var(--radius-md)', 
                  background: 'var(--bg-surface)', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  border: '1px solid var(--border-light)' 
                }}>
                  {item.icon}
                </div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{item.title}</h3>
                <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Security & Verification Assurance Banner */}
      <div style={{ padding: '4rem 1.5rem', maxWidth: '1000px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ 
          background: 'linear-gradient(135deg, rgba(22, 163, 74, 0.1), rgba(15, 23, 42, 0.8))', 
          border: '1px solid rgba(22, 163, 74, 0.3)', 
          borderRadius: 'var(--radius-xl)', 
          padding: '3rem 2rem' 
        }}>
          <h2 style={{ fontSize: '1.85rem', fontWeight: 800, marginBottom: '1rem' }}>
            Ready to experience next-generation agriculture?
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '540px', margin: '0 auto 2rem' }}>
            Sign up in under 60 seconds. Free access to AI Copilot, community discussion forum, and government scheme finder.
          </p>
          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/register" className="btn btn-primary btn-lg">
              Create Free Account <FaArrowRight style={{ marginLeft: '0.5rem' }} />
            </Link>
            <Link to="/login" className="btn btn-outline btn-lg">
              Sign In to Existing Account
            </Link>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer style={{ 
        borderTop: '1px solid var(--border)', 
        padding: '2.5rem 1.5rem', 
        textAlign: 'center', 
        color: 'var(--text-muted)', 
        fontSize: '0.875rem' 
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FaLeaf style={{ color: 'var(--primary-light)' }} />
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Farm Fusion 2.0</span>
            <span>— The Agriculture Ecosystem</span>
          </div>
          <div>
            &copy; {new Date().getFullYear()} Farm Fusion Technologies Inc. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

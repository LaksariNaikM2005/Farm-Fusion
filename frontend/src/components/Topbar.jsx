import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logout } from '../store/slices/authSlice';
import { FaLeaf, FaShoppingCart, FaBell, FaSignOutAlt, FaTimes, FaBars, FaMicrophone, FaBroadcastTower } from 'react-icons/fa';
import { selectCartCount } from '../store/slices/cartSlice';
import { markAllRead } from '../store/slices/notificationSlice';
import api from '../api/axios';
import { useState } from 'react';
import VoiceAssistantModal from './VoiceAssistantModal';
import './Topbar.css';

export default function Topbar({ toggleSidebar, sidebarOpen }) {
  const dispatch = useDispatch();
  const { user } = useSelector((s) => s.auth);
  const cartCount = useSelector(selectCartCount);
  const unread = useSelector((s) => s.notifications.unreadCount);
  const [notifOpen, setNotifOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const notifications = useSelector((s) => s.notifications.items);

  const role = (user?.role || '').toLowerCase();
  const rolePath = role === 'admin' || role === 'builder_admin' || role === 'client_admin' ? 'admin'
    : role === 'expert' || role === 'professor' || role === 'scientist' ? 'expert'
    : role === 'student' ? 'student'
    : 'farmer';

  const handleMarkAllRead = async () => {
    dispatch(markAllRead());
    try {
      await api.patch('/notifications/read-all');
    } catch {
      // non-fatal
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <button className="topbar-menu-btn" onClick={toggleSidebar} aria-label="Toggle menu">
            {sidebarOpen ? <FaTimes /> : <FaBars />}
          </button>
          <Link to="/" className="topbar-brand">
            <FaLeaf className="brand-icon" />
            <span>Farm <span className="brand-accent">Fusion</span></span>
            <span className="brand-version">2.0</span>
          </Link>
        </div>
        <div className="topbar-right">
          {rolePath === 'farmer' && (
            <Link
              to="/farmer/monitoring"
              className="topbar-theme-btn"
              title="Live Monitoring & Automation"
            >
              <FaBroadcastTower className="text-primary-light animate-pulse" />
              <span className="theme-label">Live Monitor</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            className="topbar-theme-btn"
            style={{ borderColor: 'rgba(217, 119, 6, 0.45)' }}
            title="AI Voice & Microphone Assistant"
          >
            <FaMicrophone className="theme-icon" />
            <span className="theme-label">Voice AI</span>
          </button>
          {rolePath === 'farmer' && (
            <Link to="/farmer/cart" className="topbar-icon-btn" aria-label="Cart">
              <FaShoppingCart />
              {cartCount > 0 && <span className="notif-count">{cartCount}</span>}
            </Link>
          )}
          <div className="notif-wrapper">
            <button className="topbar-icon-btn" onClick={() => setNotifOpen(!notifOpen)} aria-label="Notifications">
              <FaBell />
              {unread > 0 && <span className="notif-count">{unread > 9 ? '9+' : unread}</span>}
            </button>
            {notifOpen && (
              <div className="notif-dropdown">
                <div className="notif-header">
                  <h4>Notifications</h4>
                  <button onClick={handleMarkAllRead} className="notif-mark-read">
                    {unread > 0 ? `Mark ${unread} read` : 'All read'}
                  </button>
                </div>
                <div className="notif-list">
                  {notifications.length === 0 ? (
                    <p className="notif-empty">No notifications yet</p>
                  ) : (
                    notifications.slice(0, 10).map((n, i) => (
                      <div key={n._id || i} className={`notif-item ${!n.read && !n.isRead ? 'unread' : ''}`}>
                        <span className="notif-title">{n.title}</span>
                        <span className="notif-msg">{n.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          <Link to={`/${rolePath}/profile`} className="topbar-user">
            <div className="avatar avatar-sm avatar-placeholder">{(user?.name || user?.fullName || 'U')[0]?.toUpperCase()}</div>
            <span className="topbar-username">{(user?.name || user?.fullName || 'User').split(' ')[0]}</span>
          </Link>
          <button className="topbar-icon-btn logout-btn" onClick={() => dispatch(logout())} title="Logout">
            <FaSignOutAlt />
          </button>
        </div>
      </header>
      <VoiceAssistantModal isOpen={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </>
  );
}

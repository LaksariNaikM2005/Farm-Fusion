import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import axios from "axios";

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    if (!user) return;
    const fetchNotifications = async () => {
      try {
        const token = localStorage.getItem("token");
        const res = await axios.get("http://localhost:4000/api/v1/notifications", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data?.success) {
          setUnreadCount(res.data.data.unreadCount || 0);
          setNotifications(res.data.data.notifications || []);
        }
      } catch (err) {
        // Fallback silently if offline
      }
    };

    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [user]);

  const handleMarkAllRead = async () => {
    try {
      const token = localStorage.getItem("token");
      await axios.patch("http://localhost:4000/api/v1/notifications/read-all", {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      console.error(err);
    }
  };

  const navLinks = [
    { label: "Dashboard", path: "/dashboard", roles: ["FARMER", "STUDENT", "EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"] },
    { label: "Livestock", path: "/livestock", roles: ["FARMER", "EXPERT", "SCIENTIST", "BUILDER_ADMIN"] },
    { label: "Marketplace", path: "/marketplace", roles: ["FARMER", "STUDENT", "EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"] },
    { label: "Equipment", path: "/equipment", roles: ["FARMER", "EXPERT", "BUILDER_ADMIN", "CLIENT_ADMIN"] },
    { label: "Consultations", path: "/consultations", roles: ["FARMER", "EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN"] },
    { label: "Education", path: "/education", roles: ["STUDENT", "PROFESSOR", "SCIENTIST", "FARMER", "BUILDER_ADMIN"] },
    { label: "Community", path: "/forum", roles: ["FARMER", "STUDENT", "EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"] },
    { label: "Admin", path: "/admin", roles: ["BUILDER_ADMIN", "CLIENT_ADMIN"] },
  ];

  const filteredLinks = navLinks.filter(
    (link) => !user || link.roles.includes(user.role)
  );

  return (
    <header className="bg-emerald-900 text-white shadow-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <Link to="/dashboard" className="flex items-center gap-2 text-xl font-bold tracking-tight text-white hover:text-emerald-200">
              <span className="text-2xl">🌱</span>
              <span>Farm Fusion</span>
            </Link>
            <span className="hidden md:inline-block px-2 py-0.5 text-xs font-semibold bg-emerald-800 text-emerald-200 rounded-full border border-emerald-700">
              v2.0
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-1">
            {filteredLinks.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-emerald-800 text-white shadow-inner font-semibold"
                      : "text-emerald-100 hover:bg-emerald-800/60 hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* User Profile & Actions */}
          <div className="flex items-center gap-3">
            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative p-2 rounded-full text-emerald-200 hover:text-white hover:bg-emerald-800 focus:outline-none"
                title="Notifications"
              >
                <span className="text-xl">🔔</span>
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Dropdown */}
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-lg shadow-2xl py-2 z-50 text-gray-800 border border-gray-200">
                  <div className="px-4 py-2 border-b border-gray-100 flex items-center justify-between">
                    <span className="font-semibold text-sm text-gray-700">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-xs text-emerald-600 hover:underline font-medium"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-gray-400">
                        No notifications yet
                      </div>
                    ) : (
                      notifications.slice(0, 5).map((n) => (
                        <div
                          key={n._id}
                          className={`px-4 py-3 border-b border-gray-50 text-xs hover:bg-gray-50 ${
                            !n.isRead ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-semibold text-gray-800 mb-0.5">{n.title}</div>
                          <div className="text-gray-600 line-clamp-2">{n.message}</div>
                          <div className="text-[10px] text-gray-400 mt-1">
                            {new Date(n.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User pill */}
            {user && (
              <div className="hidden sm:flex flex-col text-right">
                <span className="text-xs font-semibold text-white leading-tight">{user.fullName || user.email}</span>
                <span className="text-[10px] text-emerald-300 font-mono font-medium">{user.role}</span>
              </div>
            )}

            <button
              onClick={() => {
                logout();
                navigate("/login");
              }}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-800 hover:bg-red-700 hover:text-white text-emerald-100 transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Navbar;

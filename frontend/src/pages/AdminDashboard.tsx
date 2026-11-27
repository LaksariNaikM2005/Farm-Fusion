import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

const AdminDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Invite generator state
  const [invitedEmail, setInvitedEmail] = useState("");
  const [invitedRole, setInvitedRole] = useState("EXPERT");
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Health state
  const [health, setHealth] = useState<any>(null);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
        const res = await fetch(`${baseUrl}/health`);
        if (res.ok) {
          const data = await res.json();
          setHealth(data);
        }
      } catch (e) {
        console.warn("Could not fetch backend health", e);
      }
    };
    fetchHealth();
  }, []);

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGeneratedCode(null);
    setCopied(false);
    setLoading(true);

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const res = await fetch(`${baseUrl}/auth/invitations/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invitedEmail: invitedEmail.trim(), invitedRole }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to generate invitation");
      }

      setGeneratedCode(data.data?.code);
      setInvitedEmail("");
    } catch (err: any) {
      setError(err.message || "Failed to generate invite");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (generatedCode) {
      navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      {/* Top Navbar */}
      <header className="border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 sticky top-0 z-10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <span className="text-xl font-bold text-primary">🌱 Farm Fusion</span>
          <span className="px-2 py-0.5 text-xs font-semibold rounded bg-primary/10 text-primary border border-primary/20">
            Command Center
          </span>
        </div>

        <div className="flex items-center space-x-4">
          <div className="text-right text-sm">
            <p className="font-medium">{user?.fullName || "Administrator"}</p>
            <p className="text-xs text-gray-500 font-mono">{user?.role || "BUILDER_ADMIN"}</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {/* Status / Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
              System Service
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-2xl font-bold">{health?.service || "backend"}</span>
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">
                {health?.status || "online"}
              </span>
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Database</p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-2xl font-bold">MongoDB</span>
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                {health?.database?.status || "connected"}
              </span>
            </div>
          </div>

          <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
              Role Authority
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-2xl font-bold">{user?.role || "BUILDER_ADMIN"}</span>
              <span className="text-xs text-gray-400">Scoped</span>
            </div>
          </div>
        </div>

        {/* Cryptographic Invitation Generator */}
        <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-bold">Generate Cryptographic Invitation Code</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Generate a single-use token (Format: <code>FF-XXXX-XXXX-XX</code>) for verified specialists,
              scientists, or institutional administrators.
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {generatedCode && (
            <div className="mb-6 p-4 bg-primary/5 dark:bg-primary/10 border border-primary/20 rounded-xl">
              <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-1">
                Single-Use Token Generated:
              </p>
              <div className="flex items-center space-x-3 mt-1">
                <span className="font-mono text-xl font-bold tracking-widest">{generatedCode}</span>
                <button
                  onClick={handleCopy}
                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-primary/90 transition"
                >
                  {copied ? "Copied!" : "Copy Code"}
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Share this code with the invitee. They can redeem it at <code>/invite</code> with their invited email.
              </p>
            </div>
          )}

          <form onSubmit={handleGenerateInvite} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-400">
                Invited Email
              </label>
              <input
                type="email"
                required
                value={invitedEmail}
                onChange={(e) => setInvitedEmail(e.target.value)}
                placeholder="specialist@icar.gov.in"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 text-gray-600 dark:text-gray-400">
                Assigned Role
              </label>
              <select
                value={invitedRole}
                onChange={(e) => setInvitedRole(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="EXPERT">Agricultural Expert / Extension Officer</option>
                <option value="SCIENTIST">ICAR / Agri Research Scientist</option>
                <option value="PROFESSOR">University Professor</option>
                <option value="CLIENT_ADMIN">Client / FPO Organization Admin</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 px-4 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition disabled:opacity-50"
              >
                {loading ? "Generating..." : "Generate Code"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};

export default AdminDashboard;

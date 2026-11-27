import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { io } from 'socket.io-client';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaBroadcastTower,
  FaCloudSunRain,
  FaVirus,
  FaChartLine,
  FaRobot,
  FaSyncAlt,
  FaPlay,
  FaPlus,
  FaTrash,
  FaTint,
  FaWind,
  FaSeedling,
  FaCheckCircle,
  FaExclamationTriangle,
  FaBell,
  FaToggleOn,
  FaToggleOff,
  FaHeartbeat,
} from 'react-icons/fa';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';

const CITIES = ['Mysuru', 'Bengaluru', 'Mandya', 'Hassan', 'Dharwad', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi'];

const METRIC_OPTIONS = [
  { value: 'SOIL_MOISTURE_PCT', label: 'Estimated Soil Moisture (%)', unit: '%', defaultCategory: 'IRRIGATION' },
  { value: 'BLIGHT_RISK_SCORE', label: 'Fungal Blight Risk (%)', unit: '%', defaultCategory: 'DISEASE_ALERT' },
  { value: 'MARKET_PRICE_INR', label: 'APMC Market Modal Price (₹/Qtl)', unit: '₹/Qtl', defaultCategory: 'MARKET_PRICE' },
  { value: 'TEMPERATURE_C', label: 'Ambient Temperature (°C)', unit: '°C', defaultCategory: 'WEATHER_ALERT' },
  { value: 'HUMIDITY_PCT', label: 'Relative Humidity (%)', unit: '%', defaultCategory: 'DISEASE_ALERT' },
  { value: 'PRECIPITATION_MM', label: 'Rainfall (mm)', unit: 'mm', defaultCategory: 'WEATHER_ALERT' },
  { value: 'WIND_SPEED_KMH', label: 'Wind Speed (km/h)', unit: 'km/h', defaultCategory: 'WEATHER_ALERT' },
  { value: 'DISEASE_DETECTED', label: 'Detected Disease Scans (count)', unit: 'cases', defaultCategory: 'DISEASE_ALERT' },
];

export default function LiveMonitoring() {
  const { user } = useSelector((s) => s.auth);
  const [city, setCity] = useState('Mysuru');
  const [refreshSec, setRefreshSec] = useState(30);
  const [snapshot, setSnapshot] = useState(null);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runningAuto, setRunningAuto] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [showNewRule, setShowNewRule] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');

  const [newRule, setNewRule] = useState({
    name: '',
    description: '',
    category: 'MARKET_PRICE',
    metric: 'MARKET_PRICE_INR',
    operator: 'GTE',
    threshold: 2500,
    targetEntity: 'Tomato',
    unit: '₹/Qtl',
    actionType: 'SEND_ALERT',
    messageTemplate: '',
    cooldownMinutes: 30,
  });

  const fetchAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [liveRes, rulesRes] = await Promise.all([
          api.get(`/monitoring/live?city=${encodeURIComponent(city)}`),
          api.get('/automation/rules'),
        ]);
        if (liveRes.data?.data) setSnapshot(liveRes.data.data);
        if (rulesRes.data?.rules) setRules(rulesRes.data.rules);
      } catch (err) {
        if (!silent) toast.error('Failed to load live monitoring telemetry');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [city]
  );

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  // Real-time Socket.IO stream + periodic polling fallback
  useEffect(() => {
    const token = localStorage.getItem('ff_token');
    const socket = io(import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000', {
      auth: { token },
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      if (user?._id || user?.id) {
        socket.emit('register', user._id || user.id);
      }
    });

    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('monitoring:update', (data) => {
      if (data) setSnapshot(data);
    });

    socket.on('monitoring:disease_scan', () => {
      fetchAll(true);
    });

    socket.on('automation:triggered', (evt) => {
      toast.success(`Automation Executed: ${evt.ruleName}`, { icon: '🤖' });
      fetchAll(true);
    });

    const interval = setInterval(() => {
      fetchAll(true);
    }, refreshSec * 1000);

    return () => {
      clearInterval(interval);
      socket.disconnect();
    };
  }, [user, refreshSec, fetchAll]);

  const handleRunAutomationNow = async () => {
    setRunningAuto(true);
    try {
      const { data } = await api.post('/automation/run', { force: true, city });
      if (data.success) {
        if (data.rules) setRules(data.rules);
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.triggeredCount > 0) {
          toast.success(`Evaluated ${data.evaluated} rules — ${data.triggeredCount} automation action(s) triggered!`);
        } else {
          toast.success(`Evaluated ${data.evaluated} active rules — all thresholds currently normal.`);
        }
      }
    } catch (err) {
      toast.error('Failed to run automation evaluation');
    } finally {
      setRunningAuto(false);
    }
  };

  const handleToggleRule = async (ruleId) => {
    try {
      const { data } = await api.patch(`/automation/rules/${ruleId}/toggle`);
      if (data.success) {
        setRules((prev) => prev.map((r) => (r._id === ruleId ? data.rule : r)));
        toast.success(data.message);
      }
    } catch {
      toast.error('Failed to toggle automation rule');
    }
  };

  const handleDeleteRule = async (ruleId) => {
    try {
      const { data } = await api.delete(`/automation/rules/${ruleId}`);
      if (data.success) {
        setRules((prev) => prev.filter((r) => r._id !== ruleId));
        toast.success('Automation rule deleted');
      }
    } catch {
      toast.error('Failed to delete rule');
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!newRule.name.trim()) {
      toast.error('Please enter a rule name');
      return;
    }
    try {
      const { data } = await api.post('/automation/rules', {
        name: newRule.name,
        description: newRule.description,
        category: newRule.category,
        trigger: {
          metric: newRule.metric,
          operator: newRule.operator,
          threshold: Number(newRule.threshold),
          targetEntity: newRule.targetEntity,
          unit: newRule.unit,
        },
        action: {
          type: newRule.actionType,
          messageTemplate:
            newRule.messageTemplate ||
            `${newRule.name}: observed {value}${newRule.unit} (threshold ${newRule.operator} ${newRule.threshold}${newRule.unit})`,
        },
        cooldownMinutes: Number(newRule.cooldownMinutes) || 30,
      });
      if (data.success) {
        setRules((prev) => [data.rule, ...prev]);
        setShowNewRule(false);
        setNewRule({
          ...newRule,
          name: '',
          description: '',
          messageTemplate: '',
        });
        toast.success('Automation rule created and enabled!');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create rule');
    }
  };

  if (loading && !snapshot) {
    return (
      <div className="spinner-wrap">
        <div className="spinner"></div>
      </div>
    );
  }

  const weather = snapshot?.weather || {};
  const disease = snapshot?.diseaseSurveillance || {};
  const market = snapshot?.market || {};
  const soil = snapshot?.soilAndCrop || {};
  const allLogs = rules
    .flatMap((r) => (r.executionLogs || []).map((l) => ({ ...l, ruleName: r.name, category: r.category })))
    .sort((a, b) => new Date(b.triggeredAt) - new Date(a.triggeredAt))
    .slice(0, 12);

  return (
    <div className="fade-in max-w-7xl mx-auto">
      {/* Header & Real-Time Controls */}
      <div className="page-header flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="page-title flex items-center gap-2">
              <FaBroadcastTower className="text-primary-light animate-pulse" />
              Real-Time Farm Monitoring & Automation
            </h1>
            <span className={`badge ${socketConnected ? 'badge-primary' : 'badge-gold'} !text-[10px]`}>
              {socketConnected ? '● LIVE SOCKET' : '● AUTO SYNC'}
            </span>
          </div>
          <p className="page-subtitle">
            Live weather forecast, disease surveillance radar, APMC market prices, soil telemetry & automated rule actions.
            {snapshot?.timestamp && ` Last sync: ${new Date(snapshot.timestamp).toLocaleTimeString()}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className="form-input !py-1.5 !px-3 text-xs w-auto"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="Monitoring city"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                📍 {c}
              </option>
            ))}
          </select>

          <select
            className="form-input !py-1.5 !px-3 text-xs w-auto"
            value={refreshSec}
            onChange={(e) => setRefreshSec(Number(e.target.value))}
            aria-label="Auto refresh interval"
          >
            <option value={15}>Refresh: 15s</option>
            <option value={30}>Refresh: 30s</option>
            <option value={60}>Refresh: 60s</option>
          </select>

          <button onClick={() => fetchAll(false)} className="btn btn-outline btn-sm flex items-center gap-1.5">
            <FaSyncAlt /> Sync
          </button>

          <button
            onClick={handleRunAutomationNow}
            disabled={runningAuto}
            className="btn btn-gold btn-sm flex items-center gap-1.5 shadow-lg"
          >
            <FaPlay /> {runningAuto ? 'Evaluating...' : 'Run Automation Now'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-border mb-6 overflow-x-auto">
        {[
          { id: 'overview', label: '1. Live Telemetry Overview' },
          { id: 'automation', label: `2. Automation Rules (${rules.filter((r) => r.isEnabled).length}/${rules.length} Active)` },
          { id: 'logs', label: `3. Execution Logs (${allLogs.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 px-2 text-sm font-bold border-b-2 whitespace-nowrap ${
              activeTab === tab.id ? 'border-primary text-primary-light' : 'border-transparent text-text-muted hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Top 4 Live KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="card p-5 border-l-4 border-primary">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] uppercase font-bold text-text-muted">Live Microclimate ({snapshot?.city})</span>
                  <h3 className="text-3xl font-black text-gold mt-1">{Math.round(weather.temperatureC ?? 28)}°C</h3>
                  <p className="text-xs text-text-secondary mt-1">
                    {weather.condition} • Humidity {weather.humidityPct ?? 62}%
                  </p>
                </div>
                <FaCloudSunRain className="text-3xl text-primary-light" />
              </div>
              <div className="mt-3 flex gap-2">
                <span className={`badge !text-[9px] ${weather.sprayWindowStatus === 'OPTIMAL' ? 'badge-primary' : 'badge-danger'}`}>
                  Spray: {weather.sprayWindowStatus || 'OPTIMAL'}
                </span>
                <span className="badge badge-gold !text-[9px]">{weather.dataFreshness || 'LIVE'}</span>
              </div>
            </div>

            <div className="card p-5 border-l-4 border-danger">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] uppercase font-bold text-text-muted">Disease & Blight Risk</span>
                  <h3 className="text-3xl font-black text-danger-light mt-1">{disease.blightRiskScore ?? 0}%</h3>
                  <p className="text-xs text-text-secondary mt-1">
                    Pest Risk: {disease.pestRiskScore ?? 0}% • Scans: {disease.totalRecentScans ?? 0}
                  </p>
                </div>
                <FaVirus className="text-3xl text-danger-light" />
              </div>
              <div className="mt-3">
                <Link to="/farmer/diagnosis" className="text-xs text-gold font-bold hover:underline">
                  Scan Leaf with Camera →
                </Link>
              </div>
            </div>

            <div className="card p-5 border-l-4 border-gold">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] uppercase font-bold text-text-muted">
                    APMC {market.watchlist?.[0]?.commodity || 'Tomato'} Rate
                  </span>
                  <h3 className="text-3xl font-black text-primary-light mt-1">
                    ₹{(market.watchlist?.[0]?.modalPrice || 0).toLocaleString()}
                  </h3>
                  <p className="text-xs text-text-secondary mt-1">
                    per Quintal • {market.totalRecordsIndexed?.toLocaleString() || 0} live quotes
                  </p>
                </div>
                <FaChartLine className="text-3xl text-gold" />
              </div>
              <div className="mt-3">
                <Link to="/farmer/market-intelligence" className="text-xs text-gold font-bold hover:underline">
                  Full Mandi Feed →
                </Link>
              </div>
            </div>

            <div className="card p-5 border-l-4 border-info">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] uppercase font-bold text-text-muted">Plot Moisture & Automation</span>
                  <h3 className="text-3xl font-black text-blue-400 mt-1">{soil.estimatedSoilMoisturePct ?? 55}%</h3>
                  <p className="text-xs text-text-secondary mt-1">
                    Irrigation: {weather.irrigationStatus || 'SUFFICIENT'} • pH {soil.soilPh ?? 6.5}
                  </p>
                </div>
                <FaRobot className="text-3xl text-blue-400" />
              </div>
              <div className="mt-3">
                <button
                  onClick={() => setActiveTab('automation')}
                  className="text-xs text-primary-light font-bold hover:underline"
                >
                  {rules.filter((r) => r.isEnabled).length} Active Rules →
                </button>
              </div>
            </div>
          </div>

          {/* 7-Day Weather Forecast + Live Agronomy Advisories */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="card p-6 lg:col-span-2">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-primary-light">
                <FaCloudSunRain /> 7-Day Weather Forecast & Precipitation ({snapshot?.city})
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={weather.forecastDays || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
                    <XAxis dataKey="date" stroke="#8b949e" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#8b949e" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#1c2333', borderColor: '#22c55e' }} />
                    <Legend />
                    <Area type="monotone" dataKey="tempMax" name="Max Temp (°C)" stroke="#f0b429" fill="#f0b429" fillOpacity={0.2} />
                    <Area type="monotone" dataKey="tempMin" name="Min Temp (°C)" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.15} />
                    <Area type="monotone" dataKey="precipitationMm" name="Rain (mm)" stroke="#22c55e" fill="#22c55e" fillOpacity={0.25} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gold">
                  <FaSeedling /> Real-Time Microclimate Advisories
                </h3>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-bg-surface border border-border">
                    <span className="text-[10px] uppercase text-text-muted">Humidity</span>
                    <p className="font-bold flex items-center gap-1.5 mt-1">
                      <FaTint className="text-blue-400" /> {weather.humidityPct}%
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-bg-surface border border-border">
                    <span className="text-[10px] uppercase text-text-muted">Wind Speed</span>
                    <p className="font-bold flex items-center gap-1.5 mt-1">
                      <FaWind className="text-gold" /> {weather.windSpeedKmh} km/h
                    </p>
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {(weather.advisories || []).map((adv, idx) => (
                    <li key={idx} className="p-3 rounded-xl bg-bg-surface border border-border text-xs text-text-secondary leading-relaxed">
                      💡 {adv}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Live APMC Market Watchlist + Disease Surveillance Stream */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold flex items-center gap-2 text-gold">
                  <FaChartLine /> Live APMC Market Watchlist (₹ / Quintal)
                </h3>
                <Link to="/farmer/market-intelligence" className="text-xs text-primary-light hover:underline">
                  Explore All Mandis
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-[11px] uppercase text-text-muted">
                      <th className="py-2.5">Commodity</th>
                      <th className="py-2.5">Avg Modal</th>
                      <th className="py-2.5">Range</th>
                      <th className="py-2.5">Top Market</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(market.watchlist || []).map((m, idx) => (
                      <tr key={idx} className="border-b border-border/50 text-xs">
                        <td className="py-3 font-bold text-text-primary">{m.commodity}</td>
                        <td className="py-3 font-black text-gold">
                          {m.modalPrice > 0 ? `₹${m.modalPrice.toLocaleString()}` : 'N/A'}
                        </td>
                        <td className="py-3 text-text-muted">
                          {m.modalPrice > 0 ? `₹${m.minPrice} - ₹${m.maxPrice}` : '-'}
                        </td>
                        <td className="py-3 text-text-secondary truncate max-w-[180px]">{m.topMarket}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold flex items-center gap-2 text-danger-light">
                  <FaVirus /> Live Disease Surveillance Feed
                </h3>
                <Link to="/farmer/diagnosis" className="btn btn-primary btn-sm">
                  + New Leaf Scan
                </Link>
              </div>

              {disease.recentScans?.length > 0 ? (
                <div className="space-y-3">
                  {disease.recentScans.map((scan) => {
                    const isHealthy = (scan.diagnosedDisease || '').toLowerCase().includes('healthy');
                    return (
                      <div
                        key={scan._id}
                        className="p-3 rounded-xl bg-bg-surface border border-border flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-text-primary">
                            {scan.cropName}:{' '}
                            <span className={isHealthy ? 'text-success-light' : 'text-danger-light'}>
                              {(scan.diagnosedDisease || '').replace(/___/g, ' - ').replace(/_/g, ' ')}
                            </span>
                          </p>
                          <p className="text-[10px] text-text-muted">
                            {new Date(scan.createdAt).toLocaleString()} • Confidence: {Math.round((scan.confidence || 0) * 100)}%
                          </p>
                        </div>
                        <span className={`badge !text-[9px] ${isHealthy ? 'badge-primary' : 'badge-gold'}`}>
                          {scan.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 text-center rounded-xl bg-bg-surface border border-border">
                  <p className="text-xs text-text-muted mb-3">No recent leaf scans recorded yet.</p>
                  <Link to="/farmer/diagnosis" className="btn btn-outline btn-sm">
                    Run First Disease Scan
                  </Link>
                </div>
              )}

              {snapshot?.livestockAlerts?.length > 0 && (
                <div className="mt-4 pt-4 border-t border-border">
                  <h4 className="text-xs font-bold text-gold mb-2 flex items-center gap-1.5">
                    <FaHeartbeat /> Upcoming Livestock Vaccination Alerts
                  </h4>
                  {snapshot.livestockAlerts.map((l) => (
                    <div key={l._id} className="text-xs text-text-secondary flex justify-between py-1">
                      <span>{l.title}</span>
                      <span className="text-gold">{new Date(l.nextDueDate).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'automation' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2">
                <FaRobot className="text-primary-light" /> Automated Farm Rules & Thresholds
              </h2>
              <p className="text-xs text-text-muted">
                Rules evaluate automatically every 45 seconds in real time and log alerts/actions to your farm timeline.
              </p>
            </div>
            <button onClick={() => setShowNewRule(!showNewRule)} className="btn btn-primary btn-sm flex items-center gap-2">
              <FaPlus /> {showNewRule ? 'Cancel' : 'Add Custom Rule'}
            </button>
          </div>

          {showNewRule && (
            <form onSubmit={handleCreateRule} className="card p-6 border border-primary/40 space-y-4 fade-in">
              <h3 className="font-bold text-base text-gold">Create New Automation Rule</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="form-label">Rule Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Onion Price Alert"
                    value={newRule.name}
                    onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Monitored Metric</label>
                  <select
                    className="form-input"
                    value={newRule.metric}
                    onChange={(e) => {
                      const opt = METRIC_OPTIONS.find((m) => m.value === e.target.value);
                      setNewRule({
                        ...newRule,
                        metric: e.target.value,
                        unit: opt?.unit || '',
                        category: opt?.defaultCategory || newRule.category,
                      });
                    }}
                  >
                    {METRIC_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Target Crop / Commodity</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newRule.targetEntity}
                    onChange={(e) => setNewRule({ ...newRule, targetEntity: e.target.value })}
                    placeholder="e.g. Tomato, Onion, Plot 1"
                  />
                </div>
                <div>
                  <label className="form-label">Condition</label>
                  <select
                    className="form-input"
                    value={newRule.operator}
                    onChange={(e) => setNewRule({ ...newRule, operator: e.target.value })}
                  >
                    <option value="GTE">Greater than or equal (&gt;=)</option>
                    <option value="GT">Greater than (&gt;)</option>
                    <option value="LTE">Less than or equal (&lt;=)</option>
                    <option value="LT">Less than (&lt;)</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Threshold ({newRule.unit})</label>
                  <input
                    type="number"
                    step="any"
                    className="form-input"
                    value={newRule.threshold}
                    onChange={(e) => setNewRule({ ...newRule, threshold: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Automated Action</label>
                  <select
                    className="form-input"
                    value={newRule.actionType}
                    onChange={(e) => setNewRule({ ...newRule, actionType: e.target.value })}
                  >
                    <option value="SEND_ALERT">Send Real-Time Notification</option>
                    <option value="SCHEDULE_IRRIGATION">Trigger Drip Irrigation & Log Activity</option>
                    <option value="SCHEDULE_SPRAY">Schedule Preventive Spray & Log Activity</option>
                    <option value="ESCALATE_EXPERT">Escalate to Agricultural Expert</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <button type="submit" className="btn btn-primary btn-sm px-6">
                  Save & Enable Rule
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {rules.map((rule) => (
              <div
                key={rule._id}
                className={`card p-5 border-l-4 transition-all ${
                  rule.isEnabled ? 'border-primary' : 'border-border opacity-70'
                }`}
              >
                <div className="flex justify-between items-start gap-3 mb-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="badge badge-gold !text-[9px]">{rule.category}</span>
                      <span className={`badge !text-[9px] ${rule.isEnabled ? 'badge-primary' : 'badge-gray'}`}>
                        {rule.isEnabled ? 'ACTIVE' : 'PAUSED'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-text-primary">{rule.name}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleToggleRule(rule._id)}
                      className="text-2xl text-primary-light hover:scale-110 transition-transform"
                      title={rule.isEnabled ? 'Pause rule' : 'Enable rule'}
                    >
                      {rule.isEnabled ? <FaToggleOn /> : <FaToggleOff className="text-text-muted" />}
                    </button>
                    <button
                      onClick={() => handleDeleteRule(rule._id)}
                      className="text-text-muted hover:text-danger-light text-sm p-1"
                      title="Delete rule"
                    >
                      <FaTrash />
                    </button>
                  </div>
                </div>

                {rule.description && <p className="text-xs text-text-muted mb-3">{rule.description}</p>}

                <div className="p-3 rounded-xl bg-bg-surface border border-border text-xs space-y-1">
                  <p>
                    <strong className="text-text-secondary">Trigger:</strong> {rule.trigger?.metric} {rule.trigger?.operator}{' '}
                    <span className="text-gold font-bold">
                      {rule.trigger?.threshold}
                      {rule.trigger?.unit}
                    </span>{' '}
                    ({rule.trigger?.targetEntity})
                  </p>
                  <p>
                    <strong className="text-text-secondary">Action:</strong> {rule.action?.type}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    Triggered {rule.triggerCount || 0} time(s)
                    {rule.lastTriggeredAt ? ` • Last: ${new Date(rule.lastTriggeredAt).toLocaleString()}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="card p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2 text-primary-light">
              <FaBell /> Real-Time Automation Execution Logs
            </h3>
            <button onClick={handleRunAutomationNow} disabled={runningAuto} className="btn btn-gold btn-sm">
              <FaPlay className="mr-1" /> Trigger Evaluation Now
            </button>
          </div>
          {allLogs.length === 0 ? (
            <p className="text-sm text-text-muted py-8 text-center">
              No automation executions recorded yet. Click "Run Automation Now" to evaluate all rules against live data.
            </p>
          ) : (
            <div className="space-y-3">
              {allLogs.map((log, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-bg-surface border border-border flex flex-col md:flex-row justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <FaCheckCircle className="text-primary-light text-xs" />
                      <span className="font-bold text-sm text-text-primary">{log.ruleName}</span>
                      <span className="badge badge-gold !text-[9px]">{log.category}</span>
                      <span className="badge badge-primary !text-[9px]">{log.actionTaken}</span>
                    </div>
                    <p className="text-xs text-text-secondary">{log.details}</p>
                  </div>
                  <div className="text-right text-[11px] text-text-muted shrink-0">
                    <p>Observed: <strong className="text-gold">{log.observedValue}</strong></p>
                    <p>{new Date(log.triggeredAt).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

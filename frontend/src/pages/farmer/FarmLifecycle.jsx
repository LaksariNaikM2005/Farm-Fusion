import { useState, useEffect } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaSeedling,
  FaCalendarAlt,
  FaCheckCircle,
  FaArrowRight,
  FaPlus,
  FaTools,
  FaChartLine,
  FaShieldAlt,
  FaSms,
  FaPaperPlane,
  FaSave,
  FaClock,
  FaBell,
} from 'react-icons/fa';
import { Link } from 'react-router-dom';

const LIFECYCLE_STAGES = [
  { id: 'PLAN', label: '1. Plan', desc: 'Crop selection, soil NPK analysis, budget estimation', icon: <FaSeedling />, color: 'primary' },
  { id: 'PREPARE', label: '2. Prepare', desc: 'Tillage, equipment rental, basal manure application', icon: <FaTools />, color: 'gold' },
  { id: 'PLANT', label: '3. Plant', desc: 'Seed treatment, sowing / transplanting, drip setup', icon: <FaSeedling />, color: 'primary' },
  { id: 'GROW', label: '4. Grow', desc: 'Fertigation, growth monitoring, weather-based irrigation', icon: <FaTintIcon />, color: 'info' },
  { id: 'MONITOR', label: '5. Monitor', desc: 'AI disease scouting, pest trap alerts, crop health', icon: <FaShieldAlt />, color: 'danger' },
  { id: 'HARVEST', label: '6. Harvest', desc: 'Harvest timing, yield recording, grade classification', icon: <FaCalendarAlt />, color: 'gold' },
  { id: 'SELL', label: '7. Sell', desc: 'Mandi price intelligence, direct marketplace listing', icon: <FaChartLine />, color: 'primary' },
  { id: 'ANALYZE', label: '8. Analyze', desc: 'Net margin calculation, ROI, profitability assessment', icon: <FaCheckCircle />, color: 'gold' },
];

function FaTintIcon() {
  return <span>💧</span>;
}

const STATUS_BADGE = {
  PENDING: 'badge-gold',
  SENT: 'badge-success',
  LOGGED_NO_PROVIDER: 'badge-primary',
  FAILED: 'badge-danger',
  CANCELLED: 'badge-gray',
};

export default function FarmLifecycle() {
  const [cycles, setCycles] = useState([]);
  const [activeCycle, setActiveCycle] = useState(null);
  const [smsProvider, setSmsProvider] = useState('PREVIEW_LOG');
  const [smsPhone, setSmsPhone] = useState('');
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [savingSms, setSavingSms] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [loading, setLoading] = useState(true);

  const [showNewModal, setShowNewModal] = useState(false);
  const [newCycle, setNewCycle] = useState({
    cropName: 'Tomato',
    variety: 'Arka Rakshak',
    season: 'KHARIF',
    allocatedArea: 2.5,
    startDate: new Date().toISOString().split('T')[0],
    targetYieldTonnes: 22,
    smsPhone: '',
    smsEnabled: true,
  });

  const [customReminder, setCustomReminder] = useState({
    stage: 'GROW',
    scheduledFor: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    message: '',
  });

  useEffect(() => {
    fetchCycles();
  }, []);

  const fetchCycles = async (selectId = null) => {
    try {
      const { data } = await api.get('/lifecycle');
      if (data.cycles) {
        setCycles(data.cycles);
        setSmsProvider(data.smsProvider || 'PREVIEW_LOG');
        const chosen = (selectId && data.cycles.find((c) => c._id === selectId)) || data.cycles[0] || null;
        setActiveCycle(chosen);
        setSmsPhone(chosen?.smsPhone || data.farmerPhone || '');
        setSmsEnabled(chosen?.smsEnabled !== false);
        setNewCycle((prev) => ({ ...prev, smsPhone: prev.smsPhone || data.farmerPhone || '' }));
      }
    } catch (err) {
      console.error('Failed to fetch crop cycles', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectCycle = (c) => {
    setActiveCycle(c);
    setSmsPhone(c.smsPhone || '');
    setSmsEnabled(c.smsEnabled !== false);
  };

  const handleCreateCycle = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/lifecycle', newCycle);
      if (data.success) {
        toast.success(`Started ${newCycle.cropName} cycle with 8 auto-scheduled SMS reminders!`);
        setShowNewModal(false);
        fetchCycles(data.cycle?._id || data.data?._id);
      }
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to create crop cycle');
    }
  };

  const handleAdvanceStage = async (nextStage) => {
    if (!activeCycle) return;
    try {
      const { data } = await api.put(`/lifecycle/${activeCycle._id}/stage`, {
        stage: nextStage,
        notes: `Advanced to ${nextStage} stage via Farm Lifecycle Navigator`,
      });
      if (data.success) {
        const smsNote =
          data.smsDispatch?.status === 'SENT'
            ? ' SMS sent!'
            : data.smsDispatch?.status === 'LOGGED_NO_PROVIDER'
            ? ' SMS logged (preview mode — add Twilio/MSG91 keys for live telecom delivery).'
            : '';
        toast.success(`Transitioned to ${nextStage}!${smsNote}`);
        fetchCycles(activeCycle._id);
      }
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to transition stage');
    }
  };

  const handleSaveSmsSettings = async () => {
    if (!activeCycle) return;
    setSavingSms(true);
    try {
      const { data } = await api.patch(`/lifecycle/${activeCycle._id}/sms-settings`, {
        smsEnabled,
        smsPhone,
      });
      if (data.success) {
        setSmsProvider(data.smsProvider || smsProvider);
        toast.success('SMS reminder settings saved!');
        fetchCycles(activeCycle._id);
      }
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to save SMS settings');
    } finally {
      setSavingSms(false);
    }
  };

  const handleSendReminderNow = async (reminderId) => {
    if (!activeCycle) return;
    setSendingId(reminderId);
    try {
      const { data } = await api.post(`/lifecycle/${activeCycle._id}/reminders/${reminderId}/send-now`, {
        phone: smsPhone,
      });
      const status = data?.dispatch?.status;
      if (status === 'SENT') toast.success(`Live SMS sent via ${data.dispatch.provider}!`);
      else if (status === 'LOGGED_NO_PROVIDER') toast('SMS logged in preview mode (configure Twilio/MSG91 for live delivery).', { icon: '📲' });
      else toast.error(data?.dispatch?.error || 'Could not send SMS — verify phone number.');
      fetchCycles(activeCycle._id);
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to send SMS');
    } finally {
      setSendingId(null);
    }
  };

  const handleAddCustomReminder = async (e) => {
    e.preventDefault();
    if (!activeCycle || !customReminder.message.trim()) return;
    try {
      const { data } = await api.post(`/lifecycle/${activeCycle._id}/reminders`, customReminder);
      if (data.success) {
        toast.success('Custom SMS reminder scheduled!');
        setCustomReminder((prev) => ({ ...prev, message: '' }));
        fetchCycles(activeCycle._id);
      }
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to schedule reminder');
    }
  };

  const handleDispatchDue = async () => {
    try {
      const { data } = await api.post('/lifecycle/reminders/dispatch-due');
      toast.success(`Checked ${data.checked} cycles — processed ${data.processed} due reminder(s).`);
      fetchCycles(activeCycle?._id);
    } catch {
      toast.error('Failed to process due reminders');
    }
  };

  if (loading) return <div className="spinner-wrap"><div className="spinner"></div></div>;

  const currentStageIndex = LIFECYCLE_STAGES.findIndex((s) => s.id === activeCycle?.stage);

  return (
    <div className="fade-in max-w-6xl mx-auto">
      <div className="page-header flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h1 className="page-title flex items-center gap-3">
            <FaSeedling className="text-primary-light" /> Complete Farm Lifecycle Engine & SMS Alerts
          </h1>
          <p className="page-subtitle">
            Plan → Prepare → Plant → Grow → Monitor → Harvest → Sell → Analyze with automated stage SMS reminders.
          </p>
        </div>
        <button onClick={() => setShowNewModal(true)} className="btn btn-primary btn-sm flex items-center gap-2">
          <FaPlus /> Plan New Crop Cycle
        </button>
      </div>

      {/* Cycle switcher */}
      {cycles.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
          {cycles.map((c) => (
            <button
              key={c._id}
              onClick={() => handleSelectCycle(c)}
              className={`btn btn-sm whitespace-nowrap ${activeCycle?._id === c._id ? 'btn-primary' : 'btn-outline'}`}
            >
              {c.cropName} ({c.season}) — {c.stage}
            </button>
          ))}
        </div>
      )}

      {!activeCycle ? (
        <div className="card p-10 text-center">
          <FaSeedling className="text-5xl text-primary-light mx-auto mb-3" />
          <h3 className="text-xl font-bold mb-2">No Active Crop Cycle Yet</h3>
          <p className="text-sm text-text-muted mb-5">Start your first crop cycle to auto-schedule SMS alerts for every farming stage.</p>
          <button onClick={() => setShowNewModal(true)} className="btn btn-primary">
            <FaPlus /> Plan First Crop Cycle
          </button>
        </div>
      ) : (
        <>
          <div className="card p-6 md:p-8 mb-8 bg-gradient-to-r from-bg-card to-bg-elevated border-primary/30">
            <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
              <div>
                <span className="badge badge-primary mb-2">Active Cycle — {activeCycle.season}</span>
                <h2 className="text-2xl font-bold text-text-primary">{activeCycle.cropName}</h2>
                <p className="text-sm text-text-muted">
                  Plot: {activeCycle.plotName} ({activeCycle.allocatedArea} Acres) • Variety: {activeCycle.variety || 'Standard'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase font-bold text-text-muted">Target Yield</p>
                <p className="text-xl font-bold text-gold">{activeCycle.targetYieldKg?.toLocaleString()} kg</p>
              </div>
            </div>

            {/* 8-Stage Interactive Timeline */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 my-6">
              {LIFECYCLE_STAGES.map((s, idx) => {
                const isPast = idx < currentStageIndex;
                const isCurrent = idx === currentStageIndex;
                const isNext = idx === currentStageIndex + 1;
                return (
                  <div
                    key={s.id}
                    onClick={() => handleAdvanceStage(s.id)}
                    title={isNext ? `Click to advance to ${s.id} & trigger SMS` : s.desc}
                    className={`card p-4 text-center cursor-pointer transition-all border ${
                      isCurrent
                        ? 'border-primary bg-primary-glow/20 ring-2 ring-primary scale-105'
                        : isPast
                        ? 'border-success-light/40 bg-success/10'
                        : isNext
                        ? 'border-gold/70 hover:border-primary'
                        : 'border-border opacity-60 hover:opacity-100'
                    }`}
                  >
                    <div className="text-2xl mb-2 flex justify-center">{s.icon}</div>
                    <h4 className="text-xs font-bold mb-1">{s.label}</h4>
                    <span className={`badge !text-[8px] ${isCurrent ? 'badge-primary' : isPast ? 'badge-success' : isNext ? 'badge-gold' : 'badge-gray'}`}>
                      {isCurrent ? 'Current' : isPast ? 'Done' : isNext ? 'Advance →' : 'Upcoming'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Quick Stage Action Links */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
              <Link to="/farmer/expenses" className="p-4 rounded-xl bg-white/5 hover:bg-white/10 transition flex items-center justify-between">
                <div>
                  <h5 className="font-bold text-sm">Log Stage Input Costs</h5>
                  <p className="text-xs text-text-muted">Record seed, labor, fertilizer expenses</p>
                </div>
                <FaArrowRight className="text-primary-light" />
              </Link>
              <Link to="/farmer/diagnosis" className="p-4 rounded-xl bg-white/5 hover:bg-white/10 transition flex items-center justify-between">
                <div>
                  <h5 className="font-bold text-sm">AI Health & Disease Check</h5>
                  <p className="text-xs text-text-muted">Scan leaves with calibrated EfficientNet-B3</p>
                </div>
                <FaArrowRight className="text-primary-light" />
              </Link>
              <Link to="/farmer/crops" className="p-4 rounded-xl bg-white/5 hover:bg-white/10 transition flex items-center justify-between">
                <div>
                  <h5 className="font-bold text-sm">Profitability & Sensitivity</h5>
                  <p className="text-xs text-text-muted">Break-even & Bear/Base/Bull forecast</p>
                </div>
                <FaArrowRight className="text-primary-light" />
              </Link>
            </div>
          </div>

          {/* Automated SMS Reminder Scheduler Panel */}
          <div className="card p-6 md:p-8 border border-gold/30 mb-8">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-2 text-gold">
                  <FaSms /> Automated Stage SMS Alert Scheduler
                </h3>
                <p className="text-xs text-text-muted mt-1">
                  Background scheduler checks due reminders every 60 seconds and alerts you via SMS + in-app notification.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`badge ${smsProvider === 'PREVIEW_LOG' ? 'badge-gold' : 'badge-success'}`}>
                  Gateway: {smsProvider === 'PREVIEW_LOG' ? 'Preview Log Mode (No Telecom Keys)' : smsProvider}
                </span>
                <button onClick={handleDispatchDue} className="btn btn-outline btn-sm flex items-center gap-1">
                  <FaBell size={11} /> Check Due Now
                </button>
              </div>
            </div>

            {/* SMS Phone & Toggle */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-bg-surface border border-border mb-6 items-end">
              <div>
                <label className="form-label">Farmer Mobile Number (for SMS)</label>
                <input
                  type="tel"
                  className="form-input"
                  value={smsPhone}
                  onChange={(e) => setSmsPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={smsEnabled}
                  onChange={(e) => setSmsEnabled(e.target.checked)}
                  className="accent-primary w-4 h-4"
                />
                Enable Automatic Lifecycle SMS
              </label>
              <button onClick={handleSaveSmsSettings} disabled={savingSms} className="btn btn-primary flex items-center justify-center gap-2">
                <FaSave /> {savingSms ? 'Saving...' : 'Save SMS Settings'}
              </button>
            </div>

            {/* Scheduled Reminders List */}
            <div className="space-y-2.5 mb-6 max-h-96 overflow-y-auto pr-1">
              {(activeCycle.smsReminders || []).map((r) => (
                <div
                  key={r._id}
                  className="p-4 rounded-xl bg-bg-elevated border border-border flex flex-col md:flex-row justify-between items-start md:items-center gap-3"
                >
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="badge badge-primary !text-[10px]">{r.stage}</span>
                      <span className={`badge !text-[10px] ${STATUS_BADGE[r.status] || 'badge-gray'}`}>{r.status}</span>
                      <span className="text-[11px] text-text-muted flex items-center gap-1">
                        <FaClock size={10} /> {new Date(r.scheduledFor).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>
                    <p className="text-xs text-text-primary leading-relaxed">{r.message}</p>
                    {r.error && <p className="text-[10px] text-danger-light mt-1">Error: {r.error}</p>}
                  </div>
                  <button
                    onClick={() => handleSendReminderNow(r._id)}
                    disabled={sendingId === r._id}
                    className="btn btn-outline btn-sm shrink-0 flex items-center gap-1.5"
                  >
                    <FaPaperPlane size={10} /> {sendingId === r._id ? 'Sending...' : 'Send Now'}
                  </button>
                </div>
              ))}
            </div>

            {/* Add Custom Reminder */}
            <form onSubmit={handleAddCustomReminder} className="p-4 rounded-xl bg-bg-surface border border-border">
              <h4 className="font-bold text-sm mb-3 text-primary-light">+ Schedule Custom SMS Reminder</h4>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select
                  className="form-input"
                  value={customReminder.stage}
                  onChange={(e) => setCustomReminder({ ...customReminder, stage: e.target.value })}
                >
                  {LIFECYCLE_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>{s.id}</option>
                  ))}
                </select>
                <input
                  type="datetime-local"
                  className="form-input"
                  value={customReminder.scheduledFor}
                  onChange={(e) => setCustomReminder({ ...customReminder, scheduledFor: e.target.value })}
                  required
                />
                <input
                  type="text"
                  className="form-input md:col-span-2"
                  value={customReminder.message}
                  onChange={(e) => setCustomReminder({ ...customReminder, message: e.target.value })}
                  placeholder="e.g. Apply Trichoderma drench at root zone tomorrow morning"
                  required
                />
              </div>
              <div className="flex justify-end mt-3">
                <button type="submit" className="btn btn-gold btn-sm flex items-center gap-2">
                  <FaPlus size={11} /> Schedule SMS Reminder
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {/* New Crop Cycle Modal */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="card max-w-lg w-full p-8 bg-bg-card border border-primary/30 relative">
            <h3 className="text-xl font-bold mb-6">Plan New Crop Cycle (Auto-Schedules SMS)</h3>
            <form onSubmit={handleCreateCycle} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Crop Name</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newCycle.cropName}
                    onChange={(e) => setNewCycle({ ...newCycle, cropName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Variety</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newCycle.variety}
                    onChange={(e) => setNewCycle({ ...newCycle, variety: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="form-label">Season</label>
                  <select
                    className="form-input"
                    value={newCycle.season}
                    onChange={(e) => setNewCycle({ ...newCycle, season: e.target.value })}
                  >
                    <option value="KHARIF">Kharif</option>
                    <option value="RABI">Rabi</option>
                    <option value="ZAID">Zaid</option>
                    <option value="WHOLE_YEAR">Whole Year</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Area (Acres)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="form-input"
                    value={newCycle.allocatedArea}
                    onChange={(e) => setNewCycle({ ...newCycle, allocatedArea: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="form-label">Start Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={newCycle.startDate}
                    onChange={(e) => setNewCycle({ ...newCycle, startDate: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="form-label">SMS Mobile Number</label>
                <input
                  type="tel"
                  className="form-input"
                  value={newCycle.smsPhone}
                  onChange={(e) => setNewCycle({ ...newCycle, smsPhone: e.target.value })}
                  placeholder="+91 98765 43210"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCycle.smsEnabled}
                  onChange={(e) => setNewCycle({ ...newCycle, smsEnabled: e.target.checked })}
                  className="accent-primary"
                />
                Automatically generate 8 stage-wise SMS reminders for this crop
              </label>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowNewModal(false)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Create Cycle & Schedule SMS
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import {
  FaChartLine,
  FaStore,
  FaMapMarkerAlt,
  FaSearch,
  FaSyncAlt,
  FaBell,
} from 'react-icons/fa';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import api from '../../api/axios';
import toast from 'react-hot-toast';

export default function MarketIntelligence() {
  const [selectedCommodity, setSelectedCommodity] = useState('Tomato');
  const [selectedState, setSelectedState] = useState('');
  const [marketQuery, setMarketQuery] = useState('');
  const [commodities, setCommodities] = useState(['Tomato', 'Potato', 'Onion', 'Green Chilli', 'Apple', 'Brinjal']);
  const [states, setStates] = useState([]);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alertPrice, setAlertPrice] = useState(2500);

  const fetchMarketPrices = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({ limit: '40', page: '1' });
        if (selectedCommodity) params.set('commodity', selectedCommodity);
        if (selectedState) params.set('state', selectedState);
        if (marketQuery.trim()) params.set('market', marketQuery.trim());

        const { data } = await api.get(`/external/market-prices?${params.toString()}`);
        if (data.success) {
          setRecords(data.data || []);
          setSummary(data.summary || null);
          setLastUpdated(data.lastUpdated);
          if (data.filterOptions?.availableCommodities?.length) {
            setCommodities(data.filterOptions.availableCommodities);
          }
          if (data.filterOptions?.availableStates?.length) {
            setStates(data.filterOptions.availableStates);
          }
        }
      } catch (err) {
        if (!silent) toast.error('Unable to load live APMC market prices');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedCommodity, selectedState, marketQuery]
  );

  useEffect(() => {
    fetchMarketPrices(false);
    const timer = setInterval(() => fetchMarketPrices(true), 60000);
    return () => clearInterval(timer);
  }, [fetchMarketPrices]);

  const handleCreatePriceAlert = async () => {
    try {
      const { data } = await api.post('/automation/rules', {
        name: `APMC ${selectedCommodity} Alert (>= ₹${alertPrice}/Qtl)`,
        description: `Automated market price alert for ${selectedCommodity}`,
        category: 'MARKET_PRICE',
        trigger: {
          metric: 'MARKET_PRICE_INR',
          operator: 'GTE',
          threshold: Number(alertPrice),
          targetEntity: selectedCommodity,
          unit: '₹/Qtl',
        },
        action: {
          type: 'SEND_ALERT',
          messageTemplate: `APMC ${selectedCommodity} price reached ₹{value}/Qtl (above your target ₹${alertPrice}/Qtl)!`,
        },
      });
      if (data.success) {
        toast.success(`Live price alert automation active for ${selectedCommodity} >= ₹${alertPrice}/Qtl`);
      }
    } catch {
      toast.error('Please login as farmer to create price alerts');
    }
  };

  const chartData = records.slice(0, 10).map((r) => ({
    mandi: r.market?.slice(0, 16) || r.district,
    modalPrice: r.modalPrice,
    maxPrice: r.maxPrice,
  }));

  const topMandi = records.length
    ? records.reduce((best, r) => (r.modalPrice > best.modalPrice ? r : best), records[0])
    : null;

  return (
    <div className="fade-in max-w-6xl mx-auto">
      <div className="page-header flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <h1 className="page-title flex items-center gap-3">
            <FaChartLine className="text-gold" /> Real-Time APMC Market Intelligence & Mandi Feed
          </h1>
          <p className="page-subtitle">
            Live AGMARKNET commodity rates across Indian mandis • Auto-refreshes every 60s
            {lastUpdated && ` • Synced: ${new Date(lastUpdated).toLocaleTimeString()}`}
          </p>
        </div>
        <button onClick={() => fetchMarketPrices(false)} className="btn btn-outline btn-sm flex items-center gap-2">
          <FaSyncAlt className={loading ? 'animate-spin' : ''} /> Refresh Live Rates
        </button>
      </div>

      {/* Filters & Live Price Alert Bar */}
      <div className="card p-4 mb-6 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="form-label">Commodity</label>
          <select
            className="form-input"
            value={selectedCommodity}
            onChange={(e) => setSelectedCommodity(e.target.value)}
          >
            <option value="">All Commodities</option>
            {commodities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="form-label">State</label>
          <select
            className="form-input"
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
          >
            <option value="">All States</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="form-label">Search Mandi / Market</label>
          <div className="relative">
            <FaSearch className="absolute left-3 top-3 text-text-muted text-xs" />
            <input
              type="text"
              className="form-input pl-8"
              placeholder="e.g. Mysuru, Mukkom..."
              value={marketQuery}
              onChange={(e) => setMarketQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="form-label">Alert Target (₹/Qtl)</label>
            <input
              type="number"
              className="form-input"
              value={alertPrice}
              onChange={(e) => setAlertPrice(e.target.value)}
            />
          </div>
          <button onClick={handleCreatePriceAlert} className="btn btn-gold btn-sm h-10 flex items-center gap-1.5">
            <FaBell /> Set Alert
          </button>
        </div>
      </div>

      {/* Quick Commodity Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-3 mb-6">
        {['Tomato', 'Potato', 'Onion', 'Green Chilli', 'Apple', 'Brinjal', 'Cauliflower', 'Soyabean'].map((crop) => (
          <button
            key={crop}
            onClick={() => setSelectedCommodity(crop)}
            className={`btn btn-sm whitespace-nowrap ${selectedCommodity === crop ? 'btn-primary' : 'btn-outline'}`}
          >
            {crop}
          </button>
        ))}
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="card p-6 bg-gradient-to-br from-bg-card to-bg-elevated border-gold/40 text-center">
          <span className="text-xs uppercase text-text-muted font-bold">Average Modal Price</span>
          <h3 className="text-3xl font-black text-gold mt-2">
            ₹{(summary?.averageModalPrice || 0).toLocaleString()}
          </h3>
          <p className="text-xs text-text-muted mt-1">
            ₹{((summary?.averageModalPrice || 0) / 100).toFixed(1)} / kg • per Quintal
          </p>
        </div>
        <div className="card p-6 bg-gradient-to-br from-bg-card to-bg-elevated border-border text-center">
          <span className="text-xs uppercase text-text-muted font-bold">Highest Paying Mandi</span>
          <h3 className="text-base font-bold text-text-primary mt-2">
            {topMandi ? `${topMandi.market} (${topMandi.state})` : 'N/A'}
          </h3>
          <p className="text-xs text-primary-light mt-1">
            {topMandi ? `₹${topMandi.modalPrice.toLocaleString()} / Qtl` : '-'}
          </p>
        </div>
        <div className="card p-6 bg-gradient-to-br from-bg-card to-bg-elevated border-success-light/30 text-center">
          <span className="text-xs uppercase text-text-muted font-bold">Market Price Band</span>
          <h3 className="text-xl font-bold text-success-light mt-2">
            ₹{(summary?.minPriceInSample || 0).toLocaleString()} – ₹{(summary?.maxPriceInSample || 0).toLocaleString()}
          </h3>
          <p className="text-xs text-text-muted mt-1">Min – Max Quintal Rate</p>
        </div>
        <div className="card p-6 bg-gradient-to-br from-bg-card to-bg-elevated border-info/30 text-center">
          <span className="text-xs uppercase text-text-muted font-bold">Live Reporting Mandis</span>
          <h3 className="text-3xl font-black text-blue-400 mt-2">{(summary?.totalRecords || 0).toLocaleString()}</h3>
          <span className="badge badge-primary !text-[9px] mt-1">LIVE APMC FEED</span>
        </div>
      </div>

      {/* Chart & Table Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        <div className="card p-6">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2 text-primary-light">
            <FaChartLine /> Top Mandi Modal vs Max Rates (₹/Quintal)
          </h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
                <XAxis dataKey="mandi" stroke="#8b949e" tick={{ fontSize: 10 }} />
                <YAxis stroke="#8b949e" />
                <Tooltip contentStyle={{ backgroundColor: '#1c2333', borderColor: '#f0b429' }} />
                <Bar dataKey="modalPrice" name="Modal Price" fill="#f0b429" radius={[4, 4, 0, 0]} />
                <Bar dataKey="maxPrice" name="Max Price" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gold">
            <FaStore /> Live Regional APMC Mandi Quotes
          </h3>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-bg-surface text-xs uppercase text-text-muted sticky top-0">
                  <th className="p-3">APMC Market</th>
                  <th className="p-3">Commodity</th>
                  <th className="p-3">Modal (₹/Qtl)</th>
                  <th className="p-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-xs text-text-muted">
                      No mandi quotes match current filter. Try clearing State or Market search.
                    </td>
                  </tr>
                ) : (
                  records.map((m, idx) => (
                    <tr key={idx} className="border-b border-border hover:bg-bg-elevated transition">
                      <td className="p-3 text-xs font-bold text-text-primary">
                        <div className="flex items-center gap-1.5">
                          <FaMapMarkerAlt className="text-gold shrink-0" />
                          <span>
                            {m.market}, {m.district}
                          </span>
                        </div>
                        <span className="text-[10px] text-text-muted">{m.state}</span>
                      </td>
                      <td className="p-3 text-xs text-text-secondary">
                        {m.commodity} {m.variety ? `(${m.variety})` : ''}
                      </td>
                      <td className="p-3 text-sm font-black text-primary-light">₹{m.modalPrice?.toLocaleString()}</td>
                      <td className="p-3 text-xs text-text-muted">{m.arrivalDate}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-bg-surface border border-border text-center text-xs text-text-muted">
        Data Source: AGMARKNET (Directorate of Marketing & Inspection, GoI) Daily Market Dataset. Live price alert rules integrate directly with Farm Automation.
      </div>
    </div>
  );
}

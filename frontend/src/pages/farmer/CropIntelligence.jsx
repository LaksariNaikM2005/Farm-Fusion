import { useState, useEffect } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaSeedling,
  FaCalculator,
  FaCoins,
  FaInfoCircle,
  FaSyncAlt,
  FaBalanceScale,
  FaFlask,
  FaChartBar,
} from 'react-icons/fa';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

const PIE_COLORS = ['#10B981', '#F59E0B', '#EF4444', '#3B82F6', '#8B5CF6', '#06B6D4', '#EC4899', '#64748B', '#14B8A6'];

export default function CropIntelligence() {
  const [activeTab, setActiveTab] = useState('recommendation');
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState([]);
  const [comparison, setComparison] = useState([]);
  const [phStatus, setPhStatus] = useState(null);

  const [recInputs, setRecInputs] = useState({
    soilType: 'Red',
    soilPh: 6.8,
    nitrogen: 160,
    phosphorus: 45,
    potassium: 190,
    irrigationType: 'Drip',
    season: 'KHARIF',
    temperatureC: 27,
    rainfallMm: 750,
  });

  const [profitInputs, setProfitInputs] = useState({
    cropName: 'Tomato',
    landArea: 1.5,
    seedCost: 9000,
    fertilizerCost: 14250,
    pesticideCost: 6750,
    laborCost: 16500,
    machineryCost: 6750,
    irrigationCost: 5250,
    transportCost: 5250,
    landMiscCost: 3750,
    insuranceRatePct: 2,
    expectedYieldKg: 33000,
    marketPricePerKg: 22,
  });
  const [profitResult, setProfitResult] = useState(null);

  useEffect(() => {
    handleGetRecommendations();
    handleCalculateProfit();
  }, []);

  const handleGetRecommendations = async () => {
    setLoading(true);
    try {
      const { data } = await api.post('/crops/recommend', recInputs);
      if (data.success) {
        setRecommendations(data.topRecommendations || []);
        setComparison(data.comparisonMatrix || []);
        setPhStatus(data.phStatus || null);
      }
    } catch {
      toast.error('Failed to compute crop recommendations');
    } finally {
      setLoading(false);
    }
  };

  const handleCalculateProfit = async (override = null) => {
    const payload = override || profitInputs;
    try {
      const { data } = await api.post('/crops/profit-estimate', payload);
      if (data.success) {
        setProfitResult(data);
      }
    } catch {
      toast.error('Failed to calculate profit estimates');
    }
  };

  const loadCropIntoProfit = (crop) => {
    const area = profitInputs.landArea || 1.5;
    const cb = crop.costBreakdownPerAcre || {};
    const next = {
      cropName: crop.crop,
      landArea: area,
      seedCost: Math.round((cb.seed || 4000) * area),
      fertilizerCost: Math.round((cb.fertilizer || 6000) * area),
      pesticideCost: Math.round((cb.pesticide || 3000) * area),
      laborCost: Math.round((cb.labor || 7000) * area),
      machineryCost: Math.round((cb.machinery || 3500) * area),
      irrigationCost: Math.round((cb.irrigation || 2000) * area),
      transportCost: Math.round((cb.transport || 2000) * area),
      landMiscCost: Math.round((cb.landMisc || 1500) * area),
      insuranceRatePct: 2,
      expectedYieldKg: Math.round((crop.avgYieldPerAcreKg || 2000) * area),
      marketPricePerKg: crop.avgMarketPricePerKg || 22,
    };
    setProfitInputs(next);
    setActiveTab('profit');
    handleCalculateProfit(next);
    toast.success(`Loaded ${crop.crop} benchmarks (${area} acres) into Profitability Studio!`);
  };

  return (
    <div className="fade-in max-w-7xl mx-auto">
      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-3">
          <FaSeedling className="text-primary-light" /> Advanced Crop Intelligence & Profitability Engine
        </h1>
        <p className="page-subtitle">
          Dynamic 18-crop ICAR/UAS suitability scoring, NPK fertilizer bag advisory, live APMC prices, Bear/Base/Bull scenarios & 5×5 sensitivity matrix.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-border mb-6 overflow-x-auto">
        <button
          onClick={() => setActiveTab('recommendation')}
          className={`pb-3 px-2 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'recommendation' ? 'border-primary text-primary-light' : 'border-transparent text-text-muted hover:text-white'
          }`}
        >
          <FaSeedling /> 1. Dynamic Suitability & NPK Plan
        </button>
        <button
          onClick={() => setActiveTab('profit')}
          className={`pb-3 px-2 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'profit' ? 'border-gold text-gold' : 'border-transparent text-text-muted hover:text-white'
          }`}
        >
          <FaCalculator /> 2. Profitability & Sensitivity Studio
        </button>
        <button
          onClick={() => setActiveTab('compare')}
          className={`pb-3 px-2 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'compare' ? 'border-info text-info' : 'border-transparent text-text-muted hover:text-white'
          }`}
        >
          <FaBalanceScale /> 3. Multi-Crop Comparison Matrix
        </button>
      </div>

      {/* TAB 1: DYNAMIC RECOMMENDATION */}
      {activeTab === 'recommendation' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="card p-6 lg:col-span-1 h-fit sticky top-20">
            <h3 className="text-lg font-bold mb-4 text-primary-light">Soil, Climate & Season Inputs</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Soil Type</label>
                  <select className="form-input" value={recInputs.soilType} onChange={(e) => setRecInputs({ ...recInputs, soilType: e.target.value })}>
                    <option value="Red">Red Soil</option>
                    <option value="Black">Black Cotton</option>
                    <option value="Alluvial">Alluvial</option>
                    <option value="Loamy">Loamy</option>
                    <option value="Laterite">Laterite</option>
                    <option value="Sandy">Sandy</option>
                    <option value="Clay">Clay</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Season</label>
                  <select className="form-input" value={recInputs.season} onChange={(e) => setRecInputs({ ...recInputs, season: e.target.value })}>
                    <option value="KHARIF">Kharif</option>
                    <option value="RABI">Rabi</option>
                    <option value="ZAID">Zaid</option>
                    <option value="WHOLE_YEAR">Whole Year</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="form-label">Soil pH ({recInputs.soilPh})</label>
                <input type="range" min="4.5" max="9.0" step="0.1" className="w-full" value={recInputs.soilPh} onChange={(e) => setRecInputs({ ...recInputs, soilPh: Number(e.target.value) })} />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="form-label text-[11px]">N (kg/ha)</label>
                  <input type="number" className="form-input text-xs" value={recInputs.nitrogen} onChange={(e) => setRecInputs({ ...recInputs, nitrogen: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label text-[11px]">P (kg/ha)</label>
                  <input type="number" className="form-input text-xs" value={recInputs.phosphorus} onChange={(e) => setRecInputs({ ...recInputs, phosphorus: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label text-[11px]">K (kg/ha)</label>
                  <input type="number" className="form-input text-xs" value={recInputs.potassium} onChange={(e) => setRecInputs({ ...recInputs, potassium: Number(e.target.value) })} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label text-[11px]">Temp (°C)</label>
                  <input type="number" className="form-input text-xs" value={recInputs.temperatureC} onChange={(e) => setRecInputs({ ...recInputs, temperatureC: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label text-[11px]">Rainfall (mm)</label>
                  <input type="number" className="form-input text-xs" value={recInputs.rainfallMm} onChange={(e) => setRecInputs({ ...recInputs, rainfallMm: Number(e.target.value) })} />
                </div>
              </div>

              <div>
                <label className="form-label">Irrigation System</label>
                <select className="form-input" value={recInputs.irrigationType} onChange={(e) => setRecInputs({ ...recInputs, irrigationType: e.target.value })}>
                  <option value="Drip">Drip Irrigation</option>
                  <option value="Borewell / Tube Well">Borewell / Tube Well</option>
                  <option value="Sprinkler">Sprinkler System</option>
                  <option value="Canal">Canal Irrigation</option>
                  <option value="Rainfed">Rainfed (Dryland)</option>
                </select>
              </div>

              <button onClick={handleGetRecommendations} disabled={loading} className="btn btn-primary w-full mt-2 flex items-center justify-center gap-2">
                {loading ? <><FaSyncAlt className="animate-spin" /> Scoring 18 Crops...</> : <><FaSeedling /> Run Suitability Engine</>}
              </button>

              {phStatus && (
                <div className={`p-3 rounded-xl text-xs border ${phStatus.level === 'OPTIMAL' ? 'bg-success/10 border-success/30 text-success-light' : 'bg-warning/10 border-gold/40 text-gold'}`}>
                  <strong>pH Status ({phStatus.level}):</strong> {phStatus.advice}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-5">
            {recommendations.map((crop, i) => (
              <div key={crop.crop} className="card p-6 border-l-4 border-primary hover:border-primary-light transition-all">
                <div className="flex flex-wrap justify-between items-start gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="badge badge-gray !text-[10px]">#{i + 1}</span>
                      <h4 className="text-xl font-bold">{crop.crop}</h4>
                      <span className={`badge !text-[10px] ${crop.riskLevel === 'LOW' ? 'badge-success' : crop.riskLevel === 'MODERATE' ? 'badge-gold' : 'badge-danger'}`}>
                        {crop.riskLevel} RISK
                      </span>
                    </div>
                    <p className="text-xs text-text-muted italic">
                      {crop.botanicalName} • Duration: {crop.growthDurationDays} • Water: {crop.waterRequirement}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="badge badge-primary !text-sm px-3 py-1 font-bold">{crop.recommendationScore}% Match</span>
                    <p className="text-[10px] text-text-muted mt-1">{crop.priceSource}</p>
                  </div>
                </div>

                {/* Factor breakdown bars */}
                <div className="grid grid-cols-3 md:grid-cols-6 gap-2 my-3">
                  {Object.entries(crop.scoreBreakdown || {}).map(([k, v]) => (
                    <div key={k} className="bg-bg-surface p-2 rounded-lg text-center border border-border">
                      <p className="text-[9px] uppercase text-text-muted">{k.replace('Match', '')}</p>
                      <p className="text-xs font-bold text-primary-light">{v}%</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 my-3 bg-bg-surface p-3 rounded-xl">
                  <div>
                    <span className="text-[10px] text-text-muted uppercase">Est. Cost / Acre</span>
                    <p className="text-xs font-bold">₹{crop.costPerAcreEstimate?.toLocaleString()}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted uppercase">Price / kg</span>
                    <p className="text-xs font-bold text-gold">₹{crop.avgMarketPricePerKg}/kg</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted uppercase">Est. Profit / Acre</span>
                    <p className={`text-xs font-bold ${crop.estimatedProfitPerAcre >= 0 ? 'text-success-light' : 'text-danger-light'}`}>
                      ₹{crop.estimatedProfitPerAcre?.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted uppercase">B:C Ratio</span>
                    <p className="text-xs font-bold text-info">{crop.bcRatio}×</p>
                  </div>
                </div>

                {/* Fertilizer / NPK Gap Plan */}
                {crop.fertilizerPlan && (
                  <div className="p-3 rounded-xl bg-info/5 border border-info/20 text-[11px] flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="flex items-center gap-1.5 text-info font-semibold">
                      <FaFlask /> Suggested Basal Top-Up / Acre:
                      Urea <strong>{crop.fertilizerPlan.perAcreDosageEstimate.ureaBags45kg} bags</strong>,
                      DAP <strong>{crop.fertilizerPlan.perAcreDosageEstimate.dapBags50kg} bags</strong>,
                      MOP <strong>{crop.fertilizerPlan.perAcreDosageEstimate.mopBags50kg} bags</strong>
                      (~₹{crop.fertilizerPlan.estimatedFertilizerCostPerAcre?.toLocaleString()})
                    </span>
                    <button onClick={() => loadCropIntoProfit(crop)} className="btn btn-gold btn-sm !py-1 !px-3 text-[11px]">
                      Simulate Profit →
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap justify-between items-center gap-2 text-[11px] text-text-muted border-t border-border pt-2">
                  <span className="flex items-center gap-1"><FaInfoCircle className="text-primary-light" /> {crop.academicSource}</span>
                  <span>Varieties: <strong>{crop.bestVarieties?.join(', ')}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: PROFITABILITY & SENSITIVITY STUDIO */}
      {activeTab === 'profit' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="card p-6 lg:col-span-1 h-fit">
            <h3 className="text-lg font-bold mb-4 text-gold">Itemized Cost & Yield Inputs</h3>
            <div className="space-y-3">
              <div>
                <label className="form-label">Crop Name</label>
                <input type="text" className="form-input" value={profitInputs.cropName} onChange={(e) => setProfitInputs({ ...profitInputs, cropName: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Land (Acres)</label>
                  <input type="number" step="0.5" className="form-input" value={profitInputs.landArea} onChange={(e) => setProfitInputs({ ...profitInputs, landArea: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label">Yield (kg total)</label>
                  <input type="number" className="form-input" value={profitInputs.expectedYieldKg} onChange={(e) => setProfitInputs({ ...profitInputs, expectedYieldKg: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Market Price (₹/kg)</label>
                  <input type="number" step="0.5" className="form-input" value={profitInputs.marketPricePerKg} onChange={(e) => setProfitInputs({ ...profitInputs, marketPricePerKg: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label">PMFBY Ins. (%)</label>
                  <input type="number" step="0.5" className="form-input" value={profitInputs.insuranceRatePct} onChange={(e) => setProfitInputs({ ...profitInputs, insuranceRatePct: Number(e.target.value) })} />
                </div>
              </div>

              {profitResult?.economics?.liveMandiPricePerKg && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...profitInputs, marketPricePerKg: profitResult.economics.liveMandiPricePerKg };
                    setProfitInputs(next);
                    handleCalculateProfit(next);
                  }}
                  className="btn btn-outline btn-sm w-full text-xs"
                >
                  Use Live APMC Rate: ₹{profitResult.economics.liveMandiPricePerKg}/kg ({profitResult.economics.liveMandiCount} mandis)
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                {[
                  ['seedCost', 'Seeds (₹)'],
                  ['fertilizerCost', 'Fertilizer (₹)'],
                  ['pesticideCost', 'Crop Prot. (₹)'],
                  ['laborCost', 'Labor (₹)'],
                  ['machineryCost', 'Machinery (₹)'],
                  ['irrigationCost', 'Irrigation (₹)'],
                  ['transportCost', 'Transport (₹)'],
                  ['landMiscCost', 'Lease/Misc (₹)'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label className="form-label text-[11px]">{label}</label>
                    <input
                      type="number"
                      className="form-input text-xs"
                      value={profitInputs[key]}
                      onChange={(e) => setProfitInputs({ ...profitInputs, [key]: Number(e.target.value) })}
                    />
                  </div>
                ))}
              </div>

              <button onClick={() => handleCalculateProfit()} className="btn btn-gold w-full mt-2 flex items-center justify-center gap-2">
                <FaCoins /> Recalculate Economics
              </button>
            </div>
          </div>

          {profitResult && (
            <div className="lg:col-span-2 space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="card p-4 text-center border-gold/30">
                  <span className="text-[10px] uppercase text-text-muted font-bold">Total Revenue</span>
                  <h3 className="text-2xl font-black text-gold mt-1">₹{profitResult.economics.totalRevenue.toLocaleString()}</h3>
                  <p className="text-[10px] text-text-muted">₹{profitResult.economics.revenuePerAcre.toLocaleString()}/ac</p>
                </div>
                <div className="card p-4 text-center border-danger/30">
                  <span className="text-[10px] uppercase text-text-muted font-bold">Total Cost</span>
                  <h3 className="text-2xl font-black text-danger-light mt-1">₹{profitResult.economics.totalCost.toLocaleString()}</h3>
                  <p className="text-[10px] text-text-muted">₹{profitResult.economics.costPerKg}/kg prod. cost</p>
                </div>
                <div className="card p-4 text-center border-primary/40">
                  <span className="text-[10px] uppercase text-text-muted font-bold">Net Margin</span>
                  <h3 className={`text-2xl font-black mt-1 ${profitResult.economics.netMargin >= 0 ? 'text-success-light' : 'text-danger-light'}`}>
                    ₹{profitResult.economics.netMargin.toLocaleString()}
                  </h3>
                  <span className="badge badge-primary !text-[10px] mt-1">ROI: {profitResult.economics.returnOnInvestmentPercent}%</span>
                </div>
                <div className="card p-4 text-center border-info/40">
                  <span className="text-[10px] uppercase text-text-muted font-bold">B:C Ratio</span>
                  <h3 className="text-2xl font-black text-info mt-1">{profitResult.economics.benefitCostRatio}×</h3>
                  <p className="text-[10px] text-text-muted">Safety: {profitResult.economics.safetyMarginPercent}%</p>
                </div>
              </div>

              {/* Break-Even */}
              <div className="card p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-[10px] text-text-muted uppercase">Break-Even Price</span>
                  <p className="text-lg font-bold text-primary-light">₹{profitResult.economics.breakEvenPricePerKg} / kg</p>
                </div>
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-[10px] text-text-muted uppercase">Break-Even Yield</span>
                  <p className="text-lg font-bold text-gold">{profitResult.economics.breakEvenYieldKg.toLocaleString()} kg</p>
                </div>
                <div className="p-3 rounded-xl bg-bg-surface border border-border">
                  <span className="text-[10px] text-text-muted uppercase">Est. PMFBY Premium</span>
                  <p className="text-lg font-bold text-info">₹{profitResult.economics.pmfbyPremiumEstimate.toLocaleString()}</p>
                </div>
              </div>

              {/* Charts: Cost Breakdown + Bear/Base/Bull */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="card p-5">
                  <h4 className="font-bold text-sm mb-3 flex items-center gap-2"><FaChartBar className="text-gold" /> Cost Structure Breakdown</h4>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={profitResult.costBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={72} label={({ percent }) => `${Math.round(percent * 100)}%`}>
                          {profitResult.costBreakdown.map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val) => `₹${Number(val).toLocaleString()}`} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card p-5">
                  <h4 className="font-bold text-sm mb-3 flex items-center gap-2"><FaCoins className="text-primary-light" /> Bear / Base / Bull Scenarios</h4>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={profitResult.scenarios}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                        <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                        <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                        <Tooltip formatter={(val) => `₹${Number(val).toLocaleString()}`} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="revenue" name="Revenue" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="netProfit" name="Net Profit" fill="#10B981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* 5x5 Sensitivity Matrix */}
              {profitResult.sensitivityMatrix && (
                <div className="card p-5 overflow-x-auto">
                  <h4 className="font-bold text-sm mb-2">📊 5×5 Price × Yield Sensitivity Matrix (Net Profit in ₹)</h4>
                  <p className="text-[11px] text-text-muted mb-3">Shows how your net profit changes if market price or harvest yield shifts by ±12% or ±25%.</p>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-bg-surface">
                        <th className="p-2 border border-border text-left">Yield \ Price</th>
                        {profitResult.sensitivityMatrix.priceHeaders.map((p, idx) => (
                          <th key={idx} className="p-2 border border-border text-center text-gold">₹{p}/kg</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {profitResult.sensitivityMatrix.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="p-2 border border-border font-semibold whitespace-nowrap">{row.yieldLabel}</td>
                          {row.cells.map((cell, cIdx) => {
                            const isBase = rIdx === 2 && cIdx === 2;
                            return (
                              <td
                                key={cIdx}
                                className={`p-2 border border-border text-center font-bold ${
                                  isBase ? 'ring-2 ring-gold' : ''
                                } ${cell.profit >= 0 ? 'bg-success/15 text-success-light' : 'bg-danger/15 text-danger-light'}`}
                              >
                                ₹{cell.profit.toLocaleString()}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-[10px] text-text-muted italic mt-3">{profitResult.disclaimer}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MULTI-CROP COMPARISON */}
      {activeTab === 'compare' && (
        <div className="card overflow-x-auto p-6">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-info">
            <FaBalanceScale /> Top 4 Recommended Crops — Side-by-Side Comparison (Per Acre)
          </h3>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-bg-surface text-xs uppercase text-text-muted">
                <th className="p-3 border border-border">Metric</th>
                {comparison.map((c) => (
                  <th key={c.crop} className="p-3 border border-border text-primary-light">{c.crop}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ['Suitability Score', (c) => `${c.recommendationScore}% (${c.riskLevel})`],
                ['Duration', (c) => c.growthDurationDays],
                ['Water Need', (c) => c.waterRequirement],
                ['Avg Yield / Acre', (c) => `${c.avgYieldPerAcreKg?.toLocaleString()} kg`],
                ['Market Price / kg', (c) => `₹${c.avgMarketPricePerKg}`],
                ['Est. Cost / Acre', (c) => `₹${c.costPerAcreEstimate?.toLocaleString()}`],
                ['Est. Revenue / Acre', (c) => `₹${c.estimatedRevenuePerAcre?.toLocaleString()}`],
                ['Est. Profit / Acre', (c) => `₹${c.estimatedProfitPerAcre?.toLocaleString()}`],
                ['B:C Ratio', (c) => `${c.bcRatio}×`],
                ['Top Varieties', (c) => c.bestVarieties?.slice(0, 2).join(', ')],
              ].map(([label, fn]) => (
                <tr key={label} className="hover:bg-bg-elevated">
                  <td className="p-3 border border-border font-semibold text-text-secondary">{label}</td>
                  {comparison.map((c) => (
                    <td key={c.crop} className="p-3 border border-border">{fn(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

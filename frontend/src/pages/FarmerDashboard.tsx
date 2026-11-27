import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

const CROP_STAGES = [
  "PLAN",
  "PREPARE",
  "PLANT",
  "GROW",
  "MONITOR",
  "HARVEST",
  "SELL",
  "ANALYZE",
];

const FarmerDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<
    "overview" | "farms" | "diagnosis" | "copilot" | "soil" | "lifecycle" | "finance" | "market" | "schemes"
  >("overview");

  // Core Data
  const [farms, setFarms] = useState<any[]>([]);
  const [weather, setWeather] = useState<any>(null);
  const [marketPrices, setMarketPrices] = useState<any[]>([]);
  const [schemes, setSchemes] = useState<any[]>([]);

  // Disease Diagnosis State
  const [selectedCrop, setSelectedCrop] = useState("Tomato");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [diagnosisResult, setDiagnosisResult] = useState<any>(null);
  const [loadingDiagnosis, setLoadingDiagnosis] = useState(false);
  const [diagnosisHistory, setDiagnosisHistory] = useState<any[]>([]);

  // Copilot Chat State
  const [copilotQuery, setCopilotQuery] = useState("");
  const [copilotResponse, setCopilotResponse] = useState<any>(null);
  const [loadingCopilot, setLoadingCopilot] = useState(false);

  // Soil State
  const [selectedPlotId, setSelectedPlotId] = useState("");
  const [latestSoil, setLatestSoil] = useState<any>(null);
  const [nitrogenInput, setNitrogenInput] = useState("240");
  const [phosphorusInput, setPhosphorusInput] = useState("32");
  const [potassiumInput, setPotassiumInput] = useState("180");
  const [phInput, setPhInput] = useState("6.8");

  // Lifecycle State
  const [cropCycles, setCropCycles] = useState<any[]>([]);
  const [newCropName, setNewCropName] = useState("");
  const [newCropSeason, setNewCropSeason] = useState("KHARIF");

  // Finance State
  const [financeSummary, setFinanceSummary] = useState<any>(null);
  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("SEEDS");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [harvestYield, setHarvestYield] = useState("");
  const [harvestRevenue, setHarvestRevenue] = useState("");

  // New farm modal / form
  const [farmName, setFarmName] = useState("");
  const [farmAcreage, setFarmAcreage] = useState("");

  // Eco-Index Sustainability State
  const [ecoIndex, setEcoIndex] = useState<any>(null);

  // Margin & Break-Even Calculator State
  const [calcArea, setCalcArea] = useState<number>(2.5);
  const [calcYield, setCalcYield] = useState<number>(20); // quintals/acre
  const [calcPrice, setCalcPrice] = useState<number>(3200); // ₹/quintal
  const [calcSeeds, setCalcSeeds] = useState<number>(4500);
  const [calcFertilizer, setCalcFertilizer] = useState<number>(8000);
  const [calcLabor, setCalcLabor] = useState<number>(12000);
  const [calcMachinery, setCalcMachinery] = useState<number>(5500);

  // Multimodal Voice State
  const [voiceLang, setVoiceLang] = useState<string>("en-IN");
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  const handleStartListening = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.");
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setCopilotQuery(transcript);
    };
    recognition.start();
  };

  const handleSpeakAnswer = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voiceLang;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    const token = localStorage.getItem("ff_token");
    const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

    fetch(`${baseUrl}/farms`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setFarms(data.data || []);
      })
      .catch((e) => console.warn("Could not load farms", e));

    fetch(`${baseUrl}/external/weather?lat=12.9716&lon=77.5946`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setWeather(data.weather);
      })
      .catch((e) => console.warn("Could not load weather", e));

    fetch(`${baseUrl}/external/market-prices?limit=5`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setMarketPrices(data.data || []);
      })
      .catch((e) => console.warn("Could not load market data", e));

    fetch(`${baseUrl}/external/schemes?landAcreage=3&category=SMALL_FARMER`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setSchemes(data.data || []);
      })
      .catch((e) => console.warn("Could not load schemes", e));

    fetch(`${baseUrl}/crop-cycles`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setCropCycles(data.data || []);
      })
      .catch((e) => console.warn("Could not load crop cycles", e));

    fetch(`${baseUrl}/finance/summary`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setFinanceSummary(data.data);
      })
      .catch((e) => console.warn("Could not load finance summary", e));

    fetch(`${baseUrl}/disease-diagnoses`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setDiagnosisHistory(data.data?.items || []);
      })
      .catch((e) => console.warn("Could not load diagnoses", e));

    fetch(`${baseUrl}/farmer-profile/eco-index`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setEcoIndex(data.ecoScore);
      })
      .catch((e) => console.warn("Could not load eco-index", e));
  }, []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmitDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imagePreview) return;
    setLoadingDiagnosis(true);
    setDiagnosisResult(null);

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

      const res = await fetch(`${baseUrl}/disease-diagnoses/upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cropName: selectedCrop,
          imageBase64: imagePreview,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setDiagnosisResult(data.data);
        setDiagnosisHistory((prev) => [data.data, ...prev]);
      }
    } catch (err) {
      console.error("Diagnosis submission error", err);
    } finally {
      setLoadingDiagnosis(false);
    }
  };

  const handleCopilotAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copilotQuery.trim()) return;
    setLoadingCopilot(true);
    setCopilotResponse(null);

    try {
      const aiUrl = import.meta.env.VITE_AI_SERVICE_URL || "http://localhost:2025/api/v1";
      const res = await fetch(`${aiUrl}/copilot/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: copilotQuery.trim(),
          farmer_context: { active_crop: selectedCrop },
        }),
      });

      const data = await res.json();
      setCopilotResponse(data);
    } catch (err) {
      console.error("Copilot search error", err);
    } finally {
      setLoadingCopilot(false);
    }
  };

  const handleCreateFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmName || !farmAcreage) return;

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const res = await fetch(`${baseUrl}/farms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: farmName,
          acreage: Number(farmAcreage),
          location: { type: "Point", coordinates: [77.5946, 12.9716] },
        }),
      });

      const data = await res.json();
      if (data.success) {
        setFarms((prev) => [data.data, ...prev]);
        setFarmName("");
        setFarmAcreage("");
      }
    } catch (e) {
      console.error("Failed to create farm", e);
    }
  };

  const handleCreateSoilTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farms.length) return;

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const farm = farms[0];

      let plotId = selectedPlotId;
      if (!plotId) {
        const plotRes = await fetch(`${baseUrl}/farms/${farm._id}/plots`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: "Main Cultivation Plot",
            acreage: farm.acreage || 2.0,
            gps: { type: "Point", coordinates: [77.5946, 12.9716] },
          }),
        });
        const plotData = await plotRes.json();
        plotId = plotData.data?._id;
        setSelectedPlotId(plotId);
      }

      const res = await fetch(`${baseUrl}/soil-tests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          farmId: farm._id,
          plotId,
          nitrogen: Number(nitrogenInput),
          phosphorus: Number(phosphorusInput),
          potassium: Number(potassiumInput),
          ph: Number(phInput),
          soilTexture: "LOAMY",
        }),
      });

      const data = await res.json();
      if (data.success) {
        setLatestSoil(data.data);
      }
    } catch (e) {
      console.error("Failed to record soil test", e);
    }
  };

  const handleStartCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farms.length || !newCropName) return;

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const farm = farms[0];

      let plotId = selectedPlotId;
      if (!plotId) {
        const plotRes = await fetch(`${baseUrl}/farms/${farm._id}/plots`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: "Plot 1",
            acreage: 2.0,
            gps: { type: "Point", coordinates: [77.5946, 12.9716] },
          }),
        });
        const plotData = await plotRes.json();
        plotId = plotData.data?._id;
        setSelectedPlotId(plotId);
      }

      const res = await fetch(`${baseUrl}/crop-cycles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          farmId: farm._id,
          plotId,
          cropName: newCropName,
          season: newCropSeason,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setCropCycles((prev) => [data.data, ...prev]);
        setNewCropName("");
      }
    } catch (e) {
      console.error("Failed to create crop cycle", e);
    }
  };

  const handleTransitionStage = async (cycleId: string, currentStage: string) => {
    const currentIdx = CROP_STAGES.indexOf(currentStage);
    if (currentIdx >= CROP_STAGES.length - 1) return;
    const nextStage = CROP_STAGES[currentIdx + 1];

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const res = await fetch(`${baseUrl}/crop-cycles/${cycleId}/transition`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nextStage }),
      });

      const data = await res.json();
      if (data.success) {
        setCropCycles((prev) =>
          prev.map((c) => (c._id === cycleId ? { ...c, currentStage: nextStage } : c))
        );
      }
    } catch (e) {
      console.error("Failed to transition stage", e);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farms.length || !expenseTitle || !expenseAmount) return;

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const farm = farms[0];
      const cycle = cropCycles[0];

      const res = await fetch(`${baseUrl}/finance/expenses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          farmId: farm._id,
          cropCycleId: cycle?._id,
          category: expenseCategory,
          title: expenseTitle,
          amountCents: Math.round(Number(expenseAmount) * 100),
        }),
      });

      const data = await res.json();
      if (data.success) {
        setExpenseTitle("");
        setExpenseAmount("");
        const summaryRes = await fetch(`${baseUrl}/finance/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const summaryData = await summaryRes.json();
        if (summaryData.success) setFinanceSummary(summaryData.data);
      }
    } catch (e) {
      console.error("Failed to record expense", e);
    }
  };

  const handleRecordHarvest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cropCycles.length || !harvestYield || !harvestRevenue) return;

    try {
      const token = localStorage.getItem("ff_token");
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";
      const cycle = cropCycles[0];

      const res = await fetch(`${baseUrl}/finance/harvests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cropCycleId: cycle._id,
          totalYieldTonnes: Number(harvestYield),
          totalRevenueCents: Math.round(Number(harvestRevenue) * 100),
          saleChannel: "APMC_MANDI",
        }),
      });

      const data = await res.json();
      if (data.success) {
        setHarvestYield("");
        setHarvestRevenue("");
        const summaryRes = await fetch(`${baseUrl}/finance/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const summaryData = await summaryRes.json();
        if (summaryData.success) setFinanceSummary(summaryData.data);
      }
    } catch (e) {
      console.error("Failed to record harvest", e);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      <header className="border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 sticky top-0 z-10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <span className="text-xl font-bold text-primary">🌱 Farm Fusion</span>
          <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">
            Farmer Portal
          </span>
        </div>

        <div className="flex items-center space-x-4">
          <div className="text-right text-sm">
            <p className="font-semibold">{user?.fullName || "Farmer"}</p>
            <p className="text-xs text-gray-500">{user?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        <div className="flex space-x-2 border-b border-gray-200 dark:border-gray-800 pb-2 overflow-x-auto">
          {(["overview", "diagnosis", "copilot", "farms", "soil", "lifecycle", "finance", "market", "schemes"] as const).map(
            (tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-sm font-medium rounded-lg capitalize whitespace-nowrap transition ${
                  activeTab === tab
                    ? "bg-primary text-white"
                    : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                {tab === "diagnosis"
                  ? "Leaf AI Diagnosis"
                  : tab === "copilot"
                  ? "Agri Copilot"
                  : tab === "soil"
                  ? "Soil Passport"
                  : tab === "lifecycle"
                  ? "Crop Lifecycle"
                  : tab === "finance"
                  ? "Expenses & ROI"
                  : tab}
              </button>
            )
          )}
        </div>

        {/* Tab 1: Overview */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Live Agricultural Weather
                </p>
                <div className="mt-3 flex items-baseline justify-between">
                  <div>
                    <span className="text-3xl font-extrabold">
                      {weather?.current?.temperatureCelsius ?? "--"}°C
                    </span>
                    <p className="text-sm text-gray-500 mt-1">
                      {weather?.current?.condition || "Partly Cloudy"}
                    </p>
                  </div>
                  <div className="text-right text-xs text-gray-500 space-y-0.5">
                    <p>Humidity: {weather?.current?.relativeHumidityPercent ?? "--"}%</p>
                    <p>Wind: {weather?.current?.windSpeedKmh ?? "--"} km/h</p>
                    <p>Rain: {weather?.current?.precipitationMm ?? "0"} mm</p>
                  </div>
                </div>
              </div>

              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                  My Active Farms
                </p>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold">{farms.length}</span>
                  <span className="text-sm text-gray-500">
                    {farms.reduce((acc, f) => acc + (f.acreage || 0), 0)} Total Acres
                  </span>
                </div>
              </div>

              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Net Profit & ROI
                </p>
                <div className="mt-3 flex items-baseline justify-between">
                  <div>
                    <span className="text-2xl font-bold">
                      ₹{financeSummary ? (financeSummary.netProfitCents / 100).toLocaleString() : "0"}
                    </span>
                    <p className="text-xs text-gray-500 mt-1">
                      ROI: {financeSummary?.roiPercent ?? 0}%
                    </p>
                  </div>
                  <span className="px-2 py-0.5 text-xs font-semibold rounded bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">
                    Calculated
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <h2 className="text-lg font-bold mb-4">Precision Farming Operations</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  onClick={() => setActiveTab("diagnosis")}
                  className="p-4 rounded-xl text-left border border-dashed border-gray-300 dark:border-gray-700 hover:border-primary transition"
                >
                  <h3 className="font-semibold text-sm">📸 AI Leaf Disease Diagnosis</h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Upload a leaf photograph for YOLOv8 disease classification and treatment plans.
                  </p>
                </button>
                <button
                  onClick={() => setActiveTab("copilot")}
                  className="p-4 rounded-xl text-left border border-dashed border-gray-300 dark:border-gray-700 hover:border-primary transition"
                >
                  <h3 className="font-semibold text-sm">🤖 Grounded Agri Copilot</h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Ask questions grounded in verified ICAR manuals and government guidelines.
                  </p>
                </button>
                <button
                  onClick={() => setActiveTab("soil")}
                  className="p-4 rounded-xl text-left border border-dashed border-gray-300 dark:border-gray-700 hover:border-primary transition"
                >
                  <h3 className="font-semibold text-sm">🧪 Digital Soil Passport</h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Track NPK, pH, and soil health ratings with calibrated remediation steps.
                  </p>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Leaf AI Disease Diagnosis */}
        {activeTab === "diagnosis" && (
          <div className="space-y-6">
            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <h2 className="text-lg font-bold mb-1">📸 Plant Pathology & Leaf Disease Diagnostics</h2>
              <p className="text-xs text-gray-500 mb-4">
                Powered by YOLOv8 deep learning vision. Enforces zero fake fallbacks: if model weights are offline,
                your diagnosis is immediately queued for a human Agricultural Extension Specialist.
              </p>

              <form onSubmit={handleSubmitDiagnosis} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Crop Variety
                    </label>
                    <select
                      value={selectedCrop}
                      onChange={(e) => setSelectedCrop(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    >
                      <option value="Tomato">Tomato</option>
                      <option value="Corn (Maize)">Corn (Maize)</option>
                      <option value="Potato">Potato</option>
                      <option value="Wheat">Wheat</option>
                      <option value="Rice (Paddy)">Rice (Paddy)</option>
                      <option value="Cotton">Cotton</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Upload Leaf Image (JPEG / PNG / WEBP)
                    </label>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm file:mr-3 file:py-1 file:px-2 file:rounded file:border-0 file:bg-primary/10 file:text-primary file:font-semibold"
                    />
                  </div>
                </div>

                {imagePreview && (
                  <div className="flex items-center space-x-4 p-3 bg-gray-50 dark:bg-gray-800/40 rounded-xl">
                    <img
                      src={imagePreview}
                      alt="Crop Leaf Preview"
                      className="w-24 h-24 object-cover rounded-lg border border-gray-200 dark:border-gray-700"
                    />
                    <div>
                      <p className="text-sm font-semibold">{selectedCrop} Leaf Sample</p>
                      <p className="text-xs text-gray-500">Ready for automated inspection.</p>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!imagePreview || loadingDiagnosis}
                  className="px-6 py-2.5 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition disabled:opacity-50"
                >
                  {loadingDiagnosis ? "Running Vision Inference..." : "Diagnose Leaf Disease"}
                </button>
              </form>
            </div>

            {/* Diagnostic Result */}
            {diagnosisResult && (
              <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Diagnosis Result ({diagnosisResult.cropName})
                    </span>
                    <h3 className="text-xl font-extrabold text-primary mt-1">
                      {diagnosisResult.diagnosedDisease.replace(/_/g, " ")}
                    </h3>
                  </div>

                  <span
                    className={`px-3 py-1 text-xs font-bold rounded-full ${
                      diagnosisResult.aiModelAvailable
                        ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {diagnosisResult.aiModelAvailable
                      ? `Confidence: ${(diagnosisResult.confidence * 100).toFixed(1)}%`
                      : "Awaiting Expert Review"}
                  </span>
                </div>

                {diagnosisResult.warning && (
                  <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-300">
                    <p className="font-bold">⚠️ Clinical Notice:</p>
                    <p className="mt-0.5">{diagnosisResult.warning}</p>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-bold uppercase text-gray-500 tracking-wider mb-2">
                    ICAR Recommended Treatment Protocols:
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {diagnosisResult.treatmentRecommendations?.map((t: any, i: number) => (
                      <div key={i} className="p-3.5 bg-gray-50 dark:bg-gray-800/40 rounded-xl space-y-1">
                        <p className="font-bold text-sm text-primary">{t.title}</p>
                        <p className="text-xs text-gray-600 dark:text-gray-300">{t.description}</p>
                        {t.organicAlternative && (
                          <p className="text-xs text-green-700 dark:text-green-400 font-medium">
                            🌱 Organic: {t.organicAlternative}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Grounded Agri Copilot */}
        {activeTab === "copilot" && (
          <div className="space-y-6">
            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2">
                <div>
                  <h2 className="text-lg font-bold mb-0.5">🤖 Grounded Agricultural Copilot</h2>
                  <p className="text-xs text-gray-500">
                    Grounds all answers in verified ICAR manuals, NMNF Natural Farming guidelines, and government schemes.
                    Strictly returns <code>INSUFFICIENT_EVIDENCE</code> instead of hallucinating ungrounded agronomic advice.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value)}
                    className="text-xs px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="kn-IN">ಕನ್ನಡ (Kannada)</option>
                    <option value="hi-IN">हिंदी (Hindi)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleStartListening}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center space-x-1 transition ${
                      isListening ? "bg-red-500 text-white animate-pulse" : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200"
                    }`}
                  >
                    <span>{isListening ? "🔴 Listening..." : "🎤 Speak"}</span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleCopilotAsk} className="space-y-3">
                <input
                  type="text"
                  required
                  value={copilotQuery}
                  onChange={(e) => setCopilotQuery(e.target.value)}
                  placeholder="e.g., How to prepare Jeevamrit for 1 acre? Or tomato early blight control?"
                  className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-xl bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
                />
                <div className="flex justify-between items-center">
                  <div className="flex space-x-2 text-xs text-gray-400">
                    <span>Try: "Beejamrit seed treatment"</span>
                    <span>•</span>
                    <span>"Soil acidity remediation"</span>
                    <span>•</span>
                    <span>"PMFBY 72 hours"</span>
                  </div>
                  <button
                    type="submit"
                    disabled={loadingCopilot}
                    className="px-5 py-2 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition disabled:opacity-50"
                  >
                    {loadingCopilot ? "Searching Knowledge Corpus..." : "Ask Copilot"}
                  </button>
                </div>
              </form>
            </div>

            {copilotResponse && (
              <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <span
                    className={`px-3 py-1 text-xs font-bold rounded-full ${
                      copilotResponse.status === "GROUNDED_ANSWER"
                        ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
                        : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                    }`}
                  >
                    {copilotResponse.status === "GROUNDED_ANSWER" ? "Source Verified" : "Insufficient Evidence"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSpeakAnswer(copilotResponse.answer)}
                    className="px-3 py-1 text-xs font-semibold rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-gray-700 dark:text-gray-300 flex items-center space-x-1"
                  >
                    <span>{isSpeaking ? "⏹️ Stop" : "🔊 Listen"}</span>
                  </button>
                </div>

                <div className="text-sm leading-relaxed whitespace-pre-line text-gray-800 dark:text-gray-200">
                  {copilotResponse.answer}
                </div>

                {copilotResponse.citations?.length > 0 && (
                  <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
                    <p className="text-xs font-bold uppercase text-gray-400 tracking-wider mb-2">
                      Verified Source Citations:
                    </p>
                    <div className="space-y-2">
                      {copilotResponse.citations.map((c: any, i: number) => (
                        <div key={i} className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg text-xs">
                          <p className="font-semibold text-primary">{c.title}</p>
                          <p className="text-gray-500">
                            {c.section} — {c.source} (Relevance: {(c.relevance_score * 100).toFixed(0)}%)
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Farms Management */}
        {activeTab === "farms" && (
          <div className="space-y-6">
            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <h2 className="text-lg font-bold mb-2">Register New Farm Plot</h2>
              <form onSubmit={handleCreateFarm} className="flex gap-4 items-end">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Farm Name
                  </label>
                  <input
                    type="text"
                    required
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    placeholder="Green Valley East Plot"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="w-40">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Acreage
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={farmAcreage}
                    onChange={(e) => setFarmAcreage(e.target.value)}
                    placeholder="4.5"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition"
                >
                  Add Farm
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {farms.map((f) => (
                <div
                  key={f._id}
                  className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm"
                >
                  <h3 className="font-bold text-base">{f.name}</h3>
                  <p className="text-xs text-gray-500 mt-1">Total Acreage: {f.acreage} acres</p>
                  <p className="text-xs text-gray-500">
                    Coordinates: {f.location?.coordinates?.join(", ") || "12.9716, 77.5946"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 5: Digital Soil Passport */}
        {activeTab === "soil" && (
          <div className="space-y-6">
            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <h2 className="text-lg font-bold mb-2">Digital Soil Passport & Lab Diagnostic</h2>
              <form onSubmit={handleCreateSoilTest} className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Nitrogen (N) kg/ha
                  </label>
                  <input
                    type="number"
                    value={nitrogenInput}
                    onChange={(e) => setNitrogenInput(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Phosphorus (P) kg/ha
                  </label>
                  <input
                    type="number"
                    value={phosphorusInput}
                    onChange={(e) => setPhosphorusInput(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Potassium (K) kg/ha
                  </label>
                  <input
                    type="number"
                    value={potassiumInput}
                    onChange={(e) => setPotassiumInput(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Soil pH
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={phInput}
                    onChange={(e) => setPhInput(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                  />
                </div>
                <div className="md:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    className="px-5 py-2 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition"
                  >
                    Evaluate & Record Soil Test
                  </button>
                </div>
              </form>
            </div>

            {latestSoil && (
              <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">Latest Soil Diagnostic Result</h3>
                  <span className="px-3 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">
                    Health Index: {latestSoil.ratings?.healthIndexScore}/100
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                    <p className="text-xs text-gray-500">Nitrogen Status</p>
                    <p className="font-bold text-primary">{latestSoil.ratings?.nitrogenRating}</p>
                    <p className="text-xs text-gray-400">{latestSoil.nitrogen} kg/ha</p>
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                    <p className="text-xs text-gray-500">Phosphorus Status</p>
                    <p className="font-bold text-primary">{latestSoil.ratings?.phosphorusRating}</p>
                    <p className="text-xs text-gray-400">{latestSoil.phosphorus} kg/ha</p>
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                    <p className="text-xs text-gray-500">Potassium Status</p>
                    <p className="font-bold text-primary">{latestSoil.ratings?.potassiumRating}</p>
                    <p className="text-xs text-gray-400">{latestSoil.potassium} kg/ha</p>
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
                    <p className="text-xs text-gray-500">pH Category</p>
                    <p className="font-bold text-primary">{latestSoil.ratings?.phCategory}</p>
                    <p className="text-xs text-gray-400">pH {latestSoil.ph}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 6: 8-Stage Crop Lifecycle */}
        {activeTab === "lifecycle" && (
          <div className="space-y-6">
            <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
              <h2 className="text-lg font-bold mb-2">Initiate 8-Stage Crop Cycle</h2>
              <form onSubmit={handleStartCycle} className="flex gap-4 items-end">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Crop Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newCropName}
                    onChange={(e) => setNewCropName(e.target.value)}
                    placeholder="Wheat / Rice / Soybean"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="w-40">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Season
                  </label>
                  <select
                    value={newCropSeason}
                    onChange={(e) => setNewCropSeason(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                  >
                    <option value="KHARIF">Kharif</option>
                    <option value="RABI">Rabi</option>
                    <option value="ZAID">Zaid</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-5 py-2 bg-primary text-white font-medium text-sm rounded-lg hover:bg-primary/90 transition"
                >
                  Start Cycle
                </button>
              </form>
            </div>

            {cropCycles.map((c) => (
              <div
                key={c._id}
                className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-base">{c.cropName}</h3>
                    <p className="text-xs text-gray-500">
                      Season: {c.season} | Status: {c.status}
                    </p>
                  </div>
                  {c.currentStage !== "ANALYZE" && (
                    <button
                      onClick={() => handleTransitionStage(c._id, c.currentStage)}
                      className="px-3 py-1.5 text-xs font-semibold bg-primary text-white rounded-lg hover:bg-primary/90 transition"
                    >
                      Advance to Next Stage ➔
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 md:grid-cols-8 gap-2 pt-2">
                  {CROP_STAGES.map((st, idx) => {
                    const currentIdx = CROP_STAGES.indexOf(c.currentStage);
                    const isDone = idx < currentIdx;
                    const isCurrent = idx === currentIdx;

                    return (
                      <div
                        key={st}
                        className={`p-2.5 rounded-xl border text-center transition ${
                          isCurrent
                            ? "border-primary bg-primary/10 font-bold text-primary"
                            : isDone
                            ? "border-green-300 bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300"
                            : "border-gray-200 dark:border-gray-800 text-gray-400 opacity-60"
                        }`}
                      >
                        <p className="text-[10px] tracking-wider uppercase">{st}</p>
                        <p className="text-xs mt-0.5">{isDone ? "✓" : isCurrent ? "●" : "○"}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 7: Farm Expenses & ROI Analytics */}
        {activeTab === "finance" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
                <p className="text-xs text-gray-500 uppercase font-medium">Total Expenses</p>
                <p className="text-2xl font-bold mt-2 text-red-600 dark:text-red-400">
                  ₹{financeSummary ? (financeSummary.totalExpenseCents / 100).toLocaleString() : 0}
                </p>
              </div>
              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
                <p className="text-xs text-gray-500 uppercase font-medium">Total Harvest Revenue</p>
                <p className="text-2xl font-bold mt-2 text-green-600 dark:text-green-400">
                  ₹{financeSummary ? (financeSummary.totalRevenueCents / 100).toLocaleString() : 0}
                </p>
              </div>
              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
                <p className="text-xs text-gray-500 uppercase font-medium">Net Profit (P = R - E)</p>
                <p className="text-2xl font-bold mt-2 text-primary">
                  ₹{financeSummary ? (financeSummary.netProfitCents / 100).toLocaleString() : 0}
                </p>
              </div>
              <div className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm">
                <p className="text-xs text-gray-500 uppercase font-medium">ROI (Return on Investment)</p>
                <p className="text-2xl font-bold mt-2 text-primary">
                  {financeSummary?.roiPercent ?? 0}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
                <h3 className="font-bold text-base mb-3">Record Crop Expense</h3>
                <form onSubmit={handleRecordExpense} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Expense Title
                    </label>
                    <input
                      type="text"
                      required
                      value={expenseTitle}
                      onChange={(e) => setExpenseTitle(e.target.value)}
                      placeholder="Bio-fertilizers or Sowing Labour"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Category
                    </label>
                    <select
                      value={expenseCategory}
                      onChange={(e) => setExpenseCategory(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    >
                      <option value="SEEDS">Seeds</option>
                      <option value="FERTILIZER">Fertilizers & Nutrients</option>
                      <option value="PESTICIDES">Pesticides / Bio-inputs</option>
                      <option value="LABOUR">Field Labour</option>
                      <option value="MACHINERY">Machinery & Fuel</option>
                      <option value="IRRIGATION">Irrigation / Electricity</option>
                      <option value="TRANSPORT">Market Transport</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Amount (₹ INR)
                    </label>
                    <input
                      type="number"
                      required
                      value={expenseAmount}
                      onChange={(e) => setExpenseAmount(e.target.value)}
                      placeholder="2500"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 bg-red-600 text-white font-medium text-sm rounded-lg hover:bg-red-700 transition"
                  >
                    Log Expense
                  </button>
                </form>
              </div>

              <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm">
                <h3 className="font-bold text-base mb-3">Record Harvest & Sale Revenue</h3>
                <form onSubmit={handleRecordHarvest} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Harvest Yield (Tonnes)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={harvestYield}
                      onChange={(e) => setHarvestYield(e.target.value)}
                      placeholder="3.5"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                      Total Sale Revenue (₹ INR)
                    </label>
                    <input
                      type="number"
                      required
                      value={harvestRevenue}
                      onChange={(e) => setHarvestRevenue(e.target.value)}
                      placeholder="45000"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-transparent text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 bg-green-600 text-white font-medium text-sm rounded-lg hover:bg-green-700 transition"
                  >
                    Log Harvest Revenue
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Tab 8: APMC Market Prices */}
        {activeTab === "market" && (
          <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm space-y-4">
            <h2 className="text-lg font-bold">APMC Mandi Daily Market Prices</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-gray-200 dark:border-gray-800 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="py-2">Commodity</th>
                    <th className="py-2">State & Market</th>
                    <th className="py-2">Min Price</th>
                    <th className="py-2">Max Price</th>
                    <th className="py-2">Modal Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {marketPrices.map((m, idx) => (
                    <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="py-3 font-medium">{m.commodity}</td>
                      <td className="py-3 text-gray-500">
                        {m.market}, {m.state}
                      </td>
                      <td className="py-3 text-gray-600 dark:text-gray-400">₹{m.minPrice}</td>
                      <td className="py-3 text-gray-600 dark:text-gray-400">₹{m.maxPrice}</td>
                      <td className="py-3 font-bold text-primary">₹{m.modalPrice}/Q</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 9: Government Schemes */}
        {activeTab === "schemes" && (
          <div className="space-y-4">
            {schemes.map((s) => (
              <div
                key={s.id}
                className="p-5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-base">{s.name}</h3>
                    <p className="text-xs text-gray-500">{s.ministry}</p>
                    <p className="text-sm mt-2 text-gray-700 dark:text-gray-300">{s.benefits}</p>
                  </div>
                  <a
                    href={s.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-primary/90 transition"
                  >
                    Apply on Portal
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default FarmerDashboard;

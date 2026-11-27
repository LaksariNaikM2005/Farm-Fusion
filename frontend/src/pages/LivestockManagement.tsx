import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import axios from "axios";

interface Animal {
  _id: string;
  tagNumber: string;
  name?: string;
  species: string;
  breed?: string;
  gender: string;
  lactationStage: string;
  healthStatus: string;
  dailyMilkYieldLiters: number;
  weightKg?: number;
  farmId?: { name: string };
}

const LivestockManagement: React.FC = () => {
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [farms, setFarms] = useState<any[]>([]);

  // Register Animal Form
  const [showAddModal, setShowAddModal] = useState(false);
  const [farmId, setFarmId] = useState("");
  const [tagNumber, setTagNumber] = useState("");
  const [name, setName] = useState("");
  const [species, setSpecies] = useState("CATTLE");
  const [breed, setBreed] = useState("Gir");
  const [gender, setGender] = useState("FEMALE");
  const [weightKg, setWeightKg] = useState("380");
  const [lactationStage, setLactationStage] = useState("MID");
  const [dailyMilkYield, setDailyMilkYield] = useState("12");

  // Health Record Modal
  const [selectedAnimalForHealth, setSelectedAnimalForHealth] = useState<Animal | null>(null);
  const [recordType, setRecordType] = useState("VACCINATION");
  const [recordTitle, setRecordTitle] = useState("FMD Booster Vaccine");
  const [nextDueDate, setNextDueDate] = useState("");
  const [costCents, setCostCents] = useState("1500");
  const [administeredBy, setAdministeredBy] = useState("Dr. Hegde, BVSc");
  const [healthStatusUpdate, setHealthStatusUpdate] = useState("HEALTHY");

  const [notice, setNotice] = useState<string | null>(null);

  const fetchLivestockData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");

      const [animalsRes, summaryRes, alertsRes, farmsRes] = await Promise.all([
        axios.get("http://localhost:4000/api/v1/livestock", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get("http://localhost:4000/api/v1/livestock/summary", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get("http://localhost:4000/api/v1/livestock/alerts", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get("http://localhost:4000/api/v1/farms", {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (animalsRes.data?.success) setAnimals(animalsRes.data.data.animals || []);
      if (summaryRes.data?.success) setSummary(summaryRes.data.data || null);
      if (alertsRes.data?.success) setAlerts(alertsRes.data.data.schedule || []);
      if (farmsRes.data?.success) {
        setFarms(farmsRes.data.data.farms || []);
        if (farmsRes.data.data.farms?.length > 0) {
          setFarmId(farmsRes.data.data.farms[0]._id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLivestockData();
  }, []);

  const handleRegisterAnimal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || !tagNumber || !species || !gender) return;

    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        "http://localhost:4000/api/v1/livestock",
        {
          farmId,
          tagNumber,
          name,
          species,
          breed,
          gender,
          weightKg: Number(weightKg) || undefined,
          lactationStage,
          dailyMilkYieldLiters: Number(dailyMilkYield) || 0,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice(`✅ Livestock animal #${tagNumber} registered successfully!`);
        setShowAddModal(false);
        setTagNumber("");
        setName("");
        fetchLivestockData();
      }
    } catch (err: any) {
      setNotice(`❌ Registration failed: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleAddHealthRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnimalForHealth || !recordTitle) return;

    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        `http://localhost:4000/api/v1/livestock/${selectedAnimalForHealth._id}/health-records`,
        {
          recordType,
          title: recordTitle,
          nextDueDate: nextDueDate || undefined,
          costCents: Number(costCents) || 0,
          administeredBy,
          updateAnimalHealthStatus: healthStatusUpdate,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice(`✅ Health record added for Tag #${selectedAnimalForHealth.tagNumber}!`);
        setSelectedAnimalForHealth(null);
        fetchLivestockData();
      }
    } catch (err: any) {
      setNotice(`❌ Failed to add record: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>🐄</span> Livestock & Dairy Management
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Individual tag tracking, daily milk yields, vaccination schedules, and synchronized veterinary expenses.
            </p>
          </div>

          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-2 self-start md:self-auto"
          >
            <span>➕ Register Animal</span>
          </button>
        </div>

        {notice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {/* Metric Summary Cards */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs text-gray-400 font-semibold uppercase">Total Head</span>
              <div className="text-2xl font-black text-gray-900 mt-1">{summary.totalAnimals}</div>
              <span className="text-[11px] text-emerald-600 font-medium">Registered in Herd</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs text-gray-400 font-semibold uppercase">Daily Milk Output</span>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                {summary.totalDailyMilkYieldLiters} <span className="text-sm font-normal text-gray-500">L/day</span>
              </div>
              <span className="text-[11px] text-gray-500">Recorded yield</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs text-gray-400 font-semibold uppercase">Health Attention</span>
              <div className="text-2xl font-black text-amber-600 mt-1">{summary.sickOrQuarantined}</div>
              <span className="text-[11px] text-gray-500">Sick or quarantined</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs text-gray-400 font-semibold uppercase">Vaccine Alerts</span>
              <div className="text-2xl font-black text-rose-600 mt-1">{summary.overdueVaccinations}</div>
              <span className="text-[11px] text-gray-500">Overdue or due soon</span>
            </div>
          </div>
        )}

        {/* Schedule & Alerts Banner */}
        {alerts.length > 0 && (
          <div className="mb-8 p-4 bg-amber-50 rounded-xl border border-amber-200">
            <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span>⚠️</span> Upcoming & Overdue Veterinary Reminders
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {alerts.map((al) => (
                <div key={al._id} className="p-3 bg-white rounded-lg border border-amber-100 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-gray-800">{al.title}</span>
                    <div className="text-[11px] text-gray-500">
                      Tag #{al.animal?.tagNumber} ({al.animal?.species}) • Due: {new Date(al.nextDueDate).toLocaleDateString()}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    al.isOverdue ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"
                  }`}>
                    {al.isOverdue ? "OVERDUE" : "DUE SOON"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Herd Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
            <h2 className="font-bold text-gray-800 text-sm">Livestock Herd Register</h2>
            <span className="text-xs text-gray-500">{animals.length} animal(s)</span>
          </div>

          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">Loading animals...</div>
          ) : animals.length === 0 ? (
            <div className="p-12 text-center text-gray-400 text-sm">
              <span className="text-3xl">🐄</span>
              <p className="mt-2">No livestock animals registered yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-600">
                <thead className="bg-gray-50 text-[11px] font-semibold text-gray-500 uppercase border-b border-gray-100">
                  <tr>
                    <th className="px-6 py-3">Tag / Name</th>
                    <th className="px-6 py-3">Species & Breed</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Lactation</th>
                    <th className="px-6 py-3">Milk Yield</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {animals.map((a) => (
                    <tr key={a._id} className="hover:bg-gray-50">
                      <td className="px-6 py-3 font-medium text-gray-900">
                        <span className="font-mono font-bold text-emerald-800">#{a.tagNumber}</span>
                        {a.name && <span className="block text-gray-500 text-[11px]">{a.name}</span>}
                      </td>
                      <td className="px-6 py-3">
                        {a.species} {a.breed ? `(${a.breed})` : ""}
                        <span className="block text-gray-400 text-[10px]">{a.gender}</span>
                      </td>
                      <td className="px-6 py-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          a.healthStatus === "HEALTHY"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}>
                          {a.healthStatus}
                        </span>
                      </td>
                      <td className="px-6 py-3">{a.lactationStage}</td>
                      <td className="px-6 py-3 font-semibold text-gray-800">
                        {a.dailyMilkYieldLiters > 0 ? `${a.dailyMilkYieldLiters} L/day` : "—"}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button
                          onClick={() => setSelectedAnimalForHealth(a)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-100"
                        >
                          + Log Health / Vaccine
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Register Animal Modal */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100">
              <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
                <h3 className="font-bold text-base">Register Livestock Animal</h3>
                <button onClick={() => setShowAddModal(false)} className="text-emerald-200 hover:text-white font-bold">
                  ✕
                </button>
              </div>

              <form onSubmit={handleRegisterAnimal} className="p-6 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Farm</label>
                  <select
                    value={farmId}
                    onChange={(e) => setFarmId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {farms.map((f) => (
                      <option key={f._id} value={f._id}>{f.name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tag Number</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. FF-COW-042"
                      value={tagNumber}
                      onChange={(e) => setTagNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Name (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Ganga"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Species</label>
                    <select
                      value={species}
                      onChange={(e) => setSpecies(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="CATTLE">Cattle</option>
                      <option value="BUFFALO">Buffalo</option>
                      <option value="SHEEP">Sheep</option>
                      <option value="GOAT">Goat</option>
                      <option value="POULTRY">Poultry</option>
                      <option value="SWINE">Swine</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Gender</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="FEMALE">Female</option>
                      <option value="MALE">Male</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Breed</label>
                    <input
                      type="text"
                      value={breed}
                      onChange={(e) => setBreed(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Milk Yield (L/day)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={dailyMilkYield}
                      onChange={(e) => setDailyMilkYield(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow"
                  >
                    Save Animal
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Health Record Modal */}
        {selectedAnimalForHealth && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100">
              <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">Log Health Record</h3>
                  <span className="text-xs text-emerald-200">
                    Tag #{selectedAnimalForHealth.tagNumber} ({selectedAnimalForHealth.species})
                  </span>
                </div>
                <button onClick={() => setSelectedAnimalForHealth(null)} className="text-emerald-200 hover:text-white font-bold">
                  ✕
                </button>
              </div>

              <form onSubmit={handleAddHealthRecord} className="p-6 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Record Type</label>
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="VACCINATION">Vaccination</option>
                    <option value="DEWORMING">Deworming</option>
                    <option value="TREATMENT">Clinical Treatment</option>
                    <option value="CHECKUP">Routine Veterinary Checkup</option>
                    <option value="ARTIFICIAL_INSEMINATION">Artificial Insemination</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Title / Vaccine Name</label>
                  <input
                    type="text"
                    required
                    value={recordTitle}
                    onChange={(e) => setRecordTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Next Due Date</label>
                    <input
                      type="date"
                      value={nextDueDate}
                      onChange={(e) => setNextDueDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Cost ($ in cents)</label>
                    <input
                      type="number"
                      value={costCents}
                      onChange={(e) => setCostCents(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Administered By</label>
                  <input
                    type="text"
                    value={administeredBy}
                    onChange={(e) => setAdministeredBy(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedAnimalForHealth(null)}
                    className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow"
                  >
                    Save Health Record
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default LivestockManagement;

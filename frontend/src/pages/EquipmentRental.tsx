import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import axios from "axios";

interface Equipment {
  _id: string;
  name: string;
  category: string;
  description: string;
  dailyRateCents: number;
  specs?: any;
  location?: { state?: string; district?: string };
  isAvailable: boolean;
  images?: string[];
  ownerId?: { fullName: string; email: string };
}

const EquipmentRental: React.FC = () => {
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [selectedItem, setSelectedItem] = useState<Equipment | null>(null);

  // Booking Form State
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [bookingNotice, setBookingNotice] = useState<string | null>(null);
  const [isBooking, setIsBooking] = useState(false);

  // Bookings Tab
  const [activeTab, setActiveTab] = useState<"catalog" | "my-bookings">("catalog");
  const [myBookings, setMyBookings] = useState<any[]>([]);

  const fetchEquipment = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const params: any = {};
      if (categoryFilter !== "ALL") params.category = categoryFilter;

      const res = await axios.get("http://localhost:4000/api/v1/equipment", {
        headers: { Authorization: `Bearer ${token}` },
        params,
      });

      if (res.data?.success) {
        setEquipmentList(res.data.data.equipment || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMyBookings = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await axios.get("http://localhost:4000/api/v1/equipment/bookings/my", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        setMyBookings(res.data.data || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchEquipment();
  }, [categoryFilter]);

  useEffect(() => {
    if (activeTab === "my-bookings") {
      fetchMyBookings();
    }
  }, [activeTab]);

  const calculateDays = () => {
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end.getTime() - start.getTime();
    if (diffTime <= 0) return 0;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || !startDate || !endDate) return;

    try {
      setIsBooking(true);
      setBookingNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        "http://localhost:4000/api/v1/equipment/bookings",
        {
          equipmentId: selectedItem._id,
          startDate,
          endDate,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setBookingNotice(`✅ Equipment rental requested successfully for ${selectedItem.name}!`);
        setSelectedItem(null);
        setStartDate("");
        setEndDate("");
        setActiveTab("my-bookings");
      }
    } catch (err: any) {
      setBookingNotice(`❌ Booking failed: ${err.response?.data?.error?.message || err.message}`);
    } finally {
      setIsBooking(false);
    }
  };

  const rentalDays = calculateDays();
  const estimatedCost = selectedItem ? (rentalDays * selectedItem.dailyRateCents) / 100 : 0;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>🚜</span> Farm Machinery & Equipment Sharing
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Affordable mechanization: Rent tractors, combine harvesters, power tillers, and drone sprayers.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveTab(activeTab === "catalog" ? "my-bookings" : "catalog")}
              className="px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg bg-white hover:bg-gray-50 text-gray-700 shadow-sm"
            >
              {activeTab === "catalog" ? "📋 My Rental Bookings" : "🚜 Browse Machinery"}
            </button>
          </div>
        </div>

        {bookingNotice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{bookingNotice}</span>
            <button onClick={() => setBookingNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {activeTab === "catalog" ? (
          <div>
            {/* Filter Bar */}
            <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6">
              {["ALL", "TRACTOR", "HARVESTER", "TILLER", "DRONE", "PUMP", "OTHER"].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    categoryFilter === cat
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="text-center py-20 text-gray-400">Loading equipment inventory...</div>
            ) : equipmentList.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
                <span className="text-4xl">🚜</span>
                <p className="mt-3 text-sm text-gray-500">No equipment currently available in this category.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {equipmentList.map((eq) => (
                  <div
                    key={eq._id}
                    className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="h-44 bg-slate-100 flex items-center justify-center text-5xl">
                      {eq.category === "TRACTOR" ? "🚜" : eq.category === "DRONE" ? "🚁" : eq.category === "HARVESTER" ? "🌾" : "⚙️"}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 mb-1">
                          <span className="bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                            {eq.category}
                          </span>
                          <span className="text-gray-400">
                            {eq.location?.district ? `${eq.location.district}, ${eq.location.state}` : "Local Hub"}
                          </span>
                        </div>
                        <h3 className="font-bold text-gray-900 text-base mt-2">{eq.name}</h3>
                        <p className="text-xs text-gray-500 mt-1 line-clamp-2">{eq.description}</p>
                      </div>

                      <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between">
                        <div>
                          <span className="text-xl font-black text-gray-900">
                            ${(eq.dailyRateCents / 100).toFixed(0)}
                          </span>
                          <span className="text-xs text-gray-400"> / day</span>
                        </div>

                        <button
                          onClick={() => setSelectedItem(eq)}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-sm"
                        >
                          Book Dates
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Bookings Tab */
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h2 className="font-bold text-gray-800 text-sm">Your Equipment Bookings</h2>
            </div>
            {myBookings.length === 0 ? (
              <div className="p-12 text-center text-gray-400 text-sm">No bookings made yet.</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {myBookings.map((b) => (
                  <div key={b._id} className="p-6 flex flex-col md:flex-row justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-sm text-gray-900">
                          {b.equipmentId?.name || "Machinery Item"}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {b.status}
                        </span>
                      </div>
                      <div className="mt-2 text-xs text-gray-500">
                        <span>Period: {new Date(b.startDate).toLocaleDateString()} to {new Date(b.endDate).toLocaleDateString()}</span>
                        <span className="ml-3 font-semibold text-gray-700">({b.totalDays} days)</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-bold text-emerald-700">
                        ${(b.totalCostCents / 100).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Booking Modal */}
        {selectedItem && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100">
              <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">Reserve {selectedItem.name}</h3>
                  <span className="text-xs text-emerald-200">
                    Daily Rate: ${(selectedItem.dailyRateCents / 100).toFixed(2)} / day
                  </span>
                </div>
                <button onClick={() => setSelectedItem(null)} className="text-emerald-200 hover:text-white font-bold">
                  ✕
                </button>
              </div>

              <form onSubmit={handleBookSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {rentalDays > 0 && (
                  <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-100 flex items-center justify-between text-xs font-semibold text-emerald-900">
                    <span>Duration: {rentalDays} day(s)</span>
                    <span className="text-sm font-bold text-emerald-700">Total: ${estimatedCost.toFixed(2)}</span>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isBooking || rentalDays <= 0}
                    className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow disabled:bg-gray-300"
                  >
                    {isBooking ? "Confirming..." : "Confirm Reservation"}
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

export default EquipmentRental;

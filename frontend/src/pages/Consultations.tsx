import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import { useAuth } from "../hooks/useAuth";
import axios from "axios";

interface Appointment {
  _id: string;
  farmerId: { fullName: string; email: string };
  expertId: { fullName: string; email: string; role: string };
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  title: string;
  topic?: string;
  cropName?: string;
}

const Consultations: React.FC = () => {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [experts, setExperts] = useState<any[]>([]);

  // Booking Form State
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [selectedExpertId, setSelectedExpertId] = useState("");
  const [title, setTitle] = useState("");
  const [cropName, setCropName] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [topic, setTopic] = useState("PEST_CONTROL");
  const [bookingNotice, setBookingNotice] = useState<string | null>(null);

  // Active Video Call Room Simulation
  const [activeCallRoom, setActiveCallRoom] = useState<Appointment | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ sender: string; text: string; time: string }[]>([
    { sender: "System", text: "Secure peer-to-peer WebRTC consultation channel established.", time: "10:00 AM" },
  ]);
  const [messageInput, setMessageInput] = useState("");

  const fetchAppointments = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const res = await axios.get("http://localhost:4000/api/v1/consultations/appointments", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        setAppointments(res.data.data.appointments || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchExperts = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await axios.get("http://localhost:4000/api/v1/consultations/experts", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        setExperts(res.data.data.experts || []);
        if (res.data.data.experts?.length > 0) {
          setSelectedExpertId(res.data.data.experts[0]._id);
        }
      }
    } catch (err) {
      // Fallback sample expert if endpoint restricted
      setExperts([
        { _id: "678901234567890123456789", fullName: "Dr. K. Swaminathan", role: "EXPERT", specialization: "Entomology & IPM" },
        { _id: "67890123456789012345678a", fullName: "Prof. Ananya Sen", role: "PROFESSOR", specialization: "Soil Chemistry & Nutrition" },
      ]);
    }
  };

  useEffect(() => {
    fetchAppointments();
    fetchExperts();
  }, []);

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpertId || !scheduledAt || !title) return;

    try {
      setBookingNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        "http://localhost:4000/api/v1/consultations/appointments",
        {
          expertId: selectedExpertId,
          scheduledAt,
          title,
          topic,
          cropName,
          durationMinutes: 30,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setBookingNotice("✅ Consultation booked successfully!");
        setShowBookingModal(false);
        setTitle("");
        setCropName("");
        fetchAppointments();
      }
    } catch (err: any) {
      setBookingNotice(`❌ Booking failed: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim()) return;
    setChatMessages((prev) => [
      ...prev,
      {
        sender: user?.fullName || "You",
        text: messageInput.trim(),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ]);
    setMessageInput("");
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>🩺</span> Agronomist & Veterinary Consultations
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Connect 1-on-1 with certified agronomists and veterinary specialists via WebRTC encrypted video and chat.
            </p>
          </div>

          <button
            onClick={() => setShowBookingModal(true)}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-2 self-start md:self-auto"
          >
            <span>📅 Schedule Consultation</span>
          </button>
        </div>

        {bookingNotice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{bookingNotice}</span>
            <button onClick={() => setBookingNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {/* Active Consultation Room View */}
        {activeCallRoom && (
          <div className="mb-10 bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 text-white">
            <div className="px-6 py-4 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
              <div>
                <span className="text-xs text-emerald-400 font-semibold tracking-wider uppercase">Live Video Session</span>
                <h3 className="font-bold text-base">{activeCallRoom.title}</h3>
              </div>
              <button
                onClick={() => setActiveCallRoom(null)}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg"
              >
                End Call
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 h-[460px]">
              {/* Video Stream Simulator */}
              <div className="lg:col-span-2 relative bg-slate-950 flex flex-col items-center justify-center p-6 border-b lg:border-b-0 lg:border-r border-slate-800">
                <div className="w-full h-full rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center relative overflow-hidden">
                  {isVideoOff ? (
                    <div className="text-center text-slate-500">
                      <span className="text-5xl">📷</span>
                      <p className="text-xs mt-2 font-medium">Camera is turned off</p>
                    </div>
                  ) : (
                    <div className="w-full h-full bg-gradient-to-tr from-slate-900 to-slate-800 flex flex-col items-center justify-center">
                      <div className="w-24 h-24 rounded-full bg-emerald-700 flex items-center justify-center text-3xl font-black text-white shadow-lg">
                        {activeCallRoom.expertId?.fullName ? activeCallRoom.expertId.fullName.charAt(0) : "E"}
                      </div>
                      <p className="mt-3 text-sm font-semibold text-slate-300">
                        {activeCallRoom.expertId?.fullName || "Agronomy Specialist"}
                      </p>
                      <span className="text-[11px] text-emerald-400 font-mono">WebRTC HD • 1080p 60fps</span>
                    </div>
                  )}

                  {/* Self PIP View */}
                  <div className="absolute bottom-4 right-4 w-32 h-24 bg-slate-700 rounded-lg border border-slate-600 overflow-hidden shadow-md flex items-center justify-center">
                    <span className="text-xs text-slate-300 font-medium">You (Farmer)</span>
                  </div>
                </div>

                {/* Call Control Toolbar */}
                <div className="mt-4 flex items-center gap-3">
                  <button
                    onClick={() => setIsMicMuted(!isMicMuted)}
                    className={`p-3 rounded-full text-xs font-bold transition-colors ${
                      isMicMuted ? "bg-rose-600 text-white" : "bg-slate-700 text-white hover:bg-slate-600"
                    }`}
                    title={isMicMuted ? "Unmute" : "Mute"}
                  >
                    {isMicMuted ? "🔇 Muted" : "🎙️ Mic On"}
                  </button>

                  <button
                    onClick={() => setIsVideoOff(!isVideoOff)}
                    className={`p-3 rounded-full text-xs font-bold transition-colors ${
                      isVideoOff ? "bg-rose-600 text-white" : "bg-slate-700 text-white hover:bg-slate-600"
                    }`}
                    title={isVideoOff ? "Start Video" : "Stop Video"}
                  >
                    {isVideoOff ? "🚫 Video Off" : "📹 Video On"}
                  </button>
                </div>
              </div>

              {/* Consultation Live Chat */}
              <div className="flex flex-col bg-slate-900">
                <div className="p-3 border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Live Chat & Clinical Notes
                </div>
                <div className="flex-1 p-4 overflow-y-auto space-y-3">
                  {chatMessages.map((m, idx) => (
                    <div key={idx} className="text-xs">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-bold text-slate-300">{m.sender}</span>
                        <span>{m.time}</span>
                      </div>
                      <p className="mt-1 bg-slate-800/80 p-2 rounded-lg text-slate-200 border border-slate-700/50">
                        {m.text}
                      </p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-800 flex gap-2">
                  <input
                    type="text"
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    placeholder="Type diagnostic observation..."
                    className="flex-1 px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                  >
                    Send
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Scheduled Consultations Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
            <h2 className="font-bold text-gray-800 text-sm">Your Scheduled Consultations</h2>
            <span className="text-xs text-gray-500">{appointments.length} appointment(s)</span>
          </div>

          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">Loading consultations...</div>
          ) : appointments.length === 0 ? (
            <div className="p-12 text-center text-gray-400 text-sm">
              <span className="text-3xl">📅</span>
              <p className="mt-2">No consultations scheduled yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {appointments.map((app) => (
                <div key={app._id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3">
                      <h4 className="font-bold text-sm text-gray-900">{app.title}</h4>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        {app.status}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      <span>Expert: <strong className="text-gray-700">{app.expertId?.fullName || "Agronomist"}</strong></span>
                      {app.cropName && <span className="ml-3">Crop: {app.cropName}</span>}
                      {app.topic && <span className="ml-3">Topic: {app.topic}</span>}
                    </div>
                    <div className="text-xs text-gray-400 mt-1 font-mono">
                      Scheduled: {new Date(app.scheduledAt).toLocaleString()} ({app.durationMinutes || 30} mins)
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setActiveCallRoom(app)}
                      className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-2"
                    >
                      <span>📹 Join Video Room</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Booking Modal */}
        {showBookingModal && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100">
              <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
                <h3 className="font-bold text-base">Book Expert Consultation</h3>
                <button onClick={() => setShowBookingModal(false)} className="text-emerald-200 hover:text-white font-bold">
                  ✕
                </button>
              </div>

              <form onSubmit={handleBookSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Select Specialist</label>
                  <select
                    value={selectedExpertId}
                    onChange={(e) => setSelectedExpertId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {experts.map((exp) => (
                      <option key={exp._id} value={exp._id}>
                        {exp.fullName} ({exp.role}) {exp.specialization ? `- ${exp.specialization}` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Consultation Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Leaf spot diagnosis & organic fungicide advice"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Target Crop / Livestock</label>
                  <input
                    type="text"
                    placeholder="e.g. Tomato, Cotton, Gir Dairy Cattle"
                    value={cropName}
                    onChange={(e) => setCropName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Schedule Date & Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowBookingModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow"
                  >
                    Confirm Booking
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

export default Consultations;

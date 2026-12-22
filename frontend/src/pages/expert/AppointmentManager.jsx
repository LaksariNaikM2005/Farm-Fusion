import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaCheck,
  FaTimes,
  FaVideo,
  FaCalendarCheck,
  FaClock,
  FaInfoCircle,
  FaComments,
  FaFileAlt,
  FaGoogle,
  FaWhatsapp,
  FaSave,
  FaExternalLinkAlt,
} from 'react-icons/fa';
import { format } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

export default function AppointmentManager() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedApt, setSelectedApt] = useState(null);
  const [actionLoading, setActionLoading] = useState(null);
  const [meetInput, setMeetInput] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    fetchAppointments();
  }, []);

  useEffect(() => {
    setMeetInput(selectedApt?.googleMeetUrl || '');
  }, [selectedApt]);

  const safeFormatDate = (dateVal, pattern = 'MMM dd') => {
    try {
      if (!dateVal) return 'Upcoming';
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? 'Upcoming' : format(d, pattern);
    } catch {
      return 'Upcoming';
    }
  };

  const isPendingStatus = (s) => ['REQUESTED', 'PENDING'].includes((s || '').toUpperCase());
  const isActiveStatus = (s) => ['REQUESTED', 'PENDING', 'CONFIRMED', 'ACCEPTED', 'IN_PROGRESS'].includes((s || '').toUpperCase());

  const fetchAppointments = async () => {
    try {
      const { data } = await api.get('/appointments?limit=50');
      const rawList = data.appointments || data.data || [];
      const active = Array.isArray(rawList) ? rawList.filter((a) => isActiveStatus(a.status)) : [];
      setAppointments(active);
      if (active.length > 0 && !selectedApt) {
        setSelectedApt(active[0]);
      }
    } catch {
      toast.error('Failed to load appointments');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (id, status) => {
    setActionLoading(id);
    try {
      let meetLink = '';
      if (status === 'CONFIRMED' || status === 'accepted') {
        const appointment = appointments.find((a) => a._id === id);
        if ((appointment?.type || 'video') === 'video') {
          meetLink = appointment?.googleMeetUrl || `/expert/video/${id}?room=${appointment?.meetingRoomId || uuidv4()}`;
        }
      }

      const { data } = await api.put(`/appointments/${id}/status`, {
        status,
        meetLink,
        googleMeetUrl: meetInput.trim() || undefined,
      });
      const nextStatus = data.appointment?.status || data.data?.status || status;
      toast.success(`Appointment ${nextStatus.toLowerCase()}`);

      const bundle = data.meetingLinks || {};
      const isTerminal = ['CANCELLED', 'REJECTED', 'COMPLETED'].includes(nextStatus.toUpperCase());
      const updated = appointments.map((a) =>
        a._id === id
          ? {
              ...a,
              status: nextStatus,
              meetLink: bundle.googleMeetUrl || meetLink || a.meetLink,
              googleMeetUrl: bundle.googleMeetUrl ?? a.googleMeetUrl,
              googleCalendarUrl: bundle.googleCalendarUrl || a.googleCalendarUrl,
              whatsappUrl: bundle.whatsappUrl || a.whatsappUrl,
            }
          : a
      );
      setAppointments(isTerminal ? updated.filter((a) => a._id !== id) : updated);

      if (selectedApt?._id === id) {
        if (isTerminal) {
          const remaining = updated.filter((a) => a._id !== id);
          setSelectedApt(remaining.length > 0 ? remaining[0] : null);
        } else {
          setSelectedApt(updated.find((a) => a._id === id) || null);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to update appointment');
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveMeetLink = async () => {
    if (!selectedApt) return;
    if (!meetInput.trim()) return toast.error('Paste a Google Meet link first.');
    setActionLoading(selectedApt._id);
    try {
      const { data } = await api.patch(`/appointments/${selectedApt._id}/status`, {
        googleMeetUrl: meetInput.trim(),
        meetingPlatform: 'GOOGLE_MEET',
      });
      const bundle = data.meetingLinks || {};
      const updatedApt = {
        ...selectedApt,
        googleMeetUrl: bundle.googleMeetUrl || meetInput.trim(),
        googleCalendarUrl: bundle.googleCalendarUrl || selectedApt.googleCalendarUrl,
        whatsappUrl: bundle.whatsappUrl || selectedApt.whatsappUrl,
        meetingPlatform: 'GOOGLE_MEET',
      };
      setSelectedApt(updatedApt);
      setAppointments((prev) => prev.map((a) => (a._id === selectedApt._id ? updatedApt : a)));
      toast.success('Google Meet link saved! Calendar & WhatsApp invites updated.');
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Invalid Google Meet URL');
    } finally {
      setActionLoading(null);
    }
  };

  const handleSendWhatsApp = async (apt) => {
    try {
      const { data } = await api.post(`/appointments/${apt._id}/share-whatsapp`, {
        phone: apt.whatsappPhone || apt.farmer?.phone || '',
      });
      if (data.sent) toast.success('WhatsApp invite sent via Cloud API!');
      else if (data.whatsappUrl) window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
    } catch {
      if (apt.whatsappUrl) window.open(apt.whatsappUrl, '_blank', 'noopener,noreferrer');
    }
  };

  if (loading && appointments.length === 0) return <div className="spinner-wrap"><div className="spinner"></div></div>;

  return (
    <div className="fade-in">
      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-2"><FaCalendarCheck className="text-primary-light" /> Practice Management</h1>
        <p className="page-subtitle">Coordinate consultations with Google Meet, Google Calendar & WhatsApp invites.</p>
      </div>

      <div className="master-detail-container h-[calc(100vh-200px)]">
        {/* Master List */}
        <div className="master-list overflow-y-auto">
          {appointments.length === 0 ? (
            <div className="p-10 text-center opacity-40"><p>No active consultations.</p></div>
          ) : (
            appointments.map((apt) => (
              <div
                key={apt._id}
                className={`scheme-item flex-col items-start gap-1 ${selectedApt?._id === apt._id ? 'active' : ''}`}
                onClick={() => setSelectedApt(apt)}
              >
                <div className="flex justify-between items-center w-full mb-1">
                  <span className={`text-[9px] font-black uppercase tracking-widest ${isPendingStatus(apt.status) ? 'text-warning' : 'text-success'}`}>
                    {apt.status}
                  </span>
                  <span className="text-[9px] text-text-muted">{safeFormatDate(apt.date, 'MMM dd')}</span>
                </div>
                <h3 className="text-sm font-bold truncate w-full">{apt.farmer?.name || apt.farmerId?.fullName || 'Farmer'}</h3>
                <p className="text-[10px] text-text-muted truncate w-full">{apt.title || apt.topic}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="badge badge-gray text-[8px]">{(apt.meetingPlatform || apt.type || 'video').replace('_', ' ')}</span>
                  <span className="text-[10px] text-gold font-bold">{apt.timeSlot}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Detail Pane */}
        <div className="detail-pane flex flex-col slide-in">
          {selectedApt ? (
            <>
              <div className={`detail-header ${isPendingStatus(selectedApt.status) ? '!bg-warning/5' : '!bg-success/5'}`}>
                <div className="flex flex-wrap justify-between items-start gap-3 mb-6">
                  <div className="flex gap-2">
                    <span className={`badge ${isPendingStatus(selectedApt.status) ? 'badge-gold' : 'badge-green'} uppercase tracking-widest`}>
                      {selectedApt.status}
                    </span>
                    <span className="badge badge-gray uppercase tracking-widest">{(selectedApt.meetingPlatform || selectedApt.type || 'video').replace('_', ' ')}</span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {isPendingStatus(selectedApt.status) ? (
                      <>
                        <button className="btn btn-primary btn-sm px-6" onClick={() => handleStatusUpdate(selectedApt._id, 'CONFIRMED')} disabled={actionLoading}>
                          <FaCheck /> Confirm Session
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleStatusUpdate(selectedApt._id, 'CANCELLED')} disabled={actionLoading}>
                          <FaTimes /> Decline
                        </button>
                      </>
                    ) : (
                      <>
                        {selectedApt.googleMeetUrl ? (
                          <a href={selectedApt.googleMeetUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm px-5 flex items-center gap-1.5">
                            <FaGoogle /> Join Google Meet <FaExternalLinkAlt size={10} />
                          </a>
                        ) : (selectedApt.type || 'video') === 'video' ? (
                          <button className="btn btn-primary btn-sm px-5 glow-green" onClick={() => navigate(`/expert/video/${selectedApt._id}?room=${selectedApt.meetingRoomId}`)}>
                            <FaVideo /> Start Built-in Call
                          </button>
                        ) : (
                          <button className="btn btn-primary btn-sm px-5" onClick={() => navigate('/expert/chat')}>
                            <FaComments /> Open Messenger
                          </button>
                        )}
                        <button className="btn btn-outline btn-sm text-success border-success" onClick={() => handleStatusUpdate(selectedApt._id, 'COMPLETED')} disabled={actionLoading}>
                          <FaCheck /> Mark Completed
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className="w-16 h-16 rounded-2xl bg-primary-glow text-primary-light font-black text-3xl flex items-center justify-center shadow-xl border-2 border-white/10">
                    {(selectedApt.farmer?.name || 'F')[0]?.toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-text-primary mb-1">{selectedApt.farmer?.name || selectedApt.farmerId?.fullName || 'Farmer'}</h2>
                    <p className="text-sm text-gold font-bold flex items-center gap-2">
                      <FaClock /> {safeFormatDate(selectedApt.date, 'EEEE, MMMM dd')} @ {selectedApt.timeSlot || 'Scheduled Time'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="detail-content flex-1 overflow-y-auto">
                <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-6">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-widest text-text-muted mb-3 flex items-center gap-2">
                        <FaFileAlt className="text-primary-light" /> Consultation Subject
                      </h4>
                      <div className="p-5 rounded-2xl bg-bg-elevated border border-border">
                        <h3 className="font-bold text-lg mb-2">{selectedApt.title || selectedApt.topic}</h3>
                        <p className="text-text-secondary text-sm leading-relaxed">{selectedApt.description || 'No additional notes provided.'}</p>
                      </div>
                    </div>

                    <div className="info-grid !mt-0">
                      <div className="info-box">
                        <p className="info-box-label">Farmer Phone / WhatsApp</p>
                        <p className="font-bold text-sm">{selectedApt.whatsappPhone || selectedApt.farmer?.phone || 'Not shared'}</p>
                      </div>
                      <div className="info-box">
                        <p className="info-box-label">Booking Reference</p>
                        <p className="font-bold text-sm text-text-muted">#{selectedApt._id.slice(-8).toUpperCase()}</p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="p-5 rounded-2xl bg-bg-elevated border border-primary/30 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-primary-light flex items-center gap-2">
                        <FaGoogle /> Google Meet & WhatsApp Integration
                      </h4>

                      <div className="flex flex-wrap gap-2">
                        <a
                          href="https://meet.google.com/new"
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-outline btn-sm flex items-center gap-1.5"
                        >
                          <FaVideo /> Create New Google Meet
                        </a>
                        {selectedApt.googleCalendarUrl && (
                          <a
                            href={selectedApt.googleCalendarUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-primary btn-sm flex items-center gap-1.5"
                          >
                            <FaGoogle /> Google Calendar
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(selectedApt)}
                          className="btn btn-gold btn-sm flex items-center gap-1.5"
                        >
                          <FaWhatsapp /> Send WhatsApp Invite
                        </button>
                      </div>

                      <div>
                        <label className="form-label text-xs">Attach / Update Google Meet URL</label>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            className="form-input flex-1 text-xs"
                            placeholder="https://meet.google.com/abc-defg-hij"
                            value={meetInput}
                            onChange={(e) => setMeetInput(e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={handleSaveMeetLink}
                            disabled={actionLoading === selectedApt._id}
                            className="btn btn-primary btn-sm flex items-center gap-1"
                          >
                            <FaSave /> Save
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-bg-base/30 border border-border text-xs leading-relaxed text-text-secondary flex items-start gap-2">
                      <FaInfoCircle className="text-gold shrink-0 mt-0.5" />
                      <span>
                        Saving a Google Meet link automatically updates the farmer's Google Calendar invite and pre-filled WhatsApp reminder message.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-text-muted p-10 text-center opacity-30">
              <FaCalendarCheck className="text-8xl mb-6" />
              <h3 className="text-2xl font-bold">No Consultation Selected</h3>
              <p className="max-w-xs mt-2">Pick an appointment from the left panel to manage status, share Meet links, or notify via WhatsApp.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaCalendarAlt,
  FaVideo,
  FaComments,
  FaCheckCircle,
  FaTimesCircle,
  FaClock,
  FaStar,
  FaWhatsapp,
  FaGoogle,
  FaExternalLinkAlt,
} from 'react-icons/fa';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import { format } from 'date-fns';

export default function Appointments() {
  const [searchParams] = useSearchParams();
  const bookExpertId = searchParams.get('book');

  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expert, setExpert] = useState(null);
  const [lastBookedLinks, setLastBookedLinks] = useState(null);

  // Booking Form State
  const [date, setDate] = useState(new Date());
  const [timeSlot, setTimeSlot] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState('video');
  const [meetingPlatform, setMeetingPlatform] = useState('GOOGLE_MEET');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);

  const timeSlots = ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM'];

  useEffect(() => {
    fetchAppointments();
    if (bookExpertId) {
      api
        .get('/external/experts')
        .then(({ data }) => {
          const found = (data?.users || []).find((e) => e._id === bookExpertId);
          setExpert(found || { _id: bookExpertId, name: 'Selected Expert', consultationFee: 0 });
        })
        .catch(() => setExpert({ _id: bookExpertId, name: 'Selected Expert', consultationFee: 350 }));
    }
  }, [bookExpertId]);

  const safeFormatDate = (dateVal, pattern = 'MMM dd, yyyy') => {
    try {
      if (!dateVal) return 'Scheduled';
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? 'Scheduled' : format(d, pattern);
    } catch {
      return 'Scheduled';
    }
  };

  const fetchAppointments = async () => {
    try {
      const { data } = await api.get('/appointments');
      const rawList = data.appointments || data.data || [];
      setAppointments(Array.isArray(rawList) ? rawList : []);
    } catch {
      toast.error('Failed to load appointments');
    } finally {
      setLoading(false);
    }
  };

  const handleBook = async (e) => {
    e.preventDefault();
    if (!timeSlot) return toast.error('Please select a time slot');
    setBookingLoading(true);
    try {
      const { data } = await api.post('/appointments', {
        expertId: expert._id,
        date: date.toISOString(),
        timeSlot,
        title: topic,
        topic: 'GENERAL',
        description,
        type,
        meetingPlatform,
        whatsappPhone,
      });
      toast.success('Appointment requested! Google Calendar & WhatsApp links are ready.');
      setLastBookedLinks(data.meetingLinks || data.data?.meetingLinks || null);
      setExpert(null);
      fetchAppointments();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || 'Booking failed');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleShareWhatsApp = async (apt) => {
    try {
      const { data } = await api.post(`/appointments/${apt._id}/share-whatsapp`, {
        phone: apt.whatsappPhone || apt.expert?.phone || '',
      });
      if (data.sent) {
        toast.success('WhatsApp meeting invite sent automatically!');
      } else if (data.whatsappUrl) {
        window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      if (apt.whatsappUrl) window.open(apt.whatsappUrl, '_blank', 'noopener,noreferrer');
      else toast.error('Could not prepare WhatsApp link.');
    }
  };

  const getStatusBadge = (status) => {
    switch ((status || '').toUpperCase()) {
      case 'CONFIRMED':
      case 'ACCEPTED':
      case 'IN_PROGRESS':
        return <span className="badge badge-green"><FaCheckCircle /> Confirmed</span>;
      case 'REJECTED':
        return <span className="badge badge-red"><FaTimesCircle /> Declined</span>;
      case 'COMPLETED':
        return <span className="badge badge-blue"><FaCheckCircle /> Completed</span>;
      case 'CANCELLED':
        return <span className="badge badge-gray">Cancelled</span>;
      default:
        return <span className="badge badge-gold"><FaClock /> Pending</span>;
    }
  };

  return (
    <div className="fade-in max-w-6xl mx-auto">
      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-2"><FaCalendarAlt /> My Appointments & Video Scheduling</h1>
        <p className="page-subtitle">Schedule expert sessions via Google Meet, Google Calendar, WhatsApp, or built-in video.</p>
      </div>

      {/* Just-booked quick share banner */}
      {lastBookedLinks && (
        <div className="card p-5 mb-6 bg-primary/10 border border-primary/40 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-primary-light text-sm">Meeting Scheduled — Share & Add to Calendar</h3>
            <p className="text-xs text-text-muted">Create your Google Meet link inside Calendar or send the invite straight to WhatsApp.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={lastBookedLinks.googleCalendarUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm flex items-center gap-1.5">
              <FaGoogle /> Add to Google Calendar
            </a>
            <a href={lastBookedLinks.googleMeetCreateUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm flex items-center gap-1.5">
              <FaVideo /> Start Google Meet
            </a>
            <a href={lastBookedLinks.whatsappUrl} target="_blank" rel="noreferrer" className="btn btn-gold btn-sm flex items-center gap-1.5">
              <FaWhatsapp /> Share on WhatsApp
            </a>
          </div>
        </div>
      )}

      {expert && (
        <div className="card mb-8 border-primary glow-green relative overflow-hidden p-6">
          <div className="absolute top-0 right-0 p-4">
            <button className="text-text-muted hover:text-text-primary" onClick={() => setExpert(null)}>Close</button>
          </div>
          <h2 className="text-xl font-bold mb-6 text-primary-light">Book Consultation — {expert.name}</h2>
          <form onSubmit={handleBook} className="grid md:grid-cols-2 gap-8">
            <div>
              <div className="form-group">
                <label className="form-label">Select Date</label>
                <div className="calendar-wrapper bg-bg-elevated rounded-lg p-2 border border-border">
                  <Calendar
                    onChange={setDate}
                    value={date}
                    minDate={new Date()}
                    className="custom-calendar w-full bg-transparent border-none text-text-primary"
                  />
                </div>
              </div>
              <div className="form-group mt-4">
                <label className="form-label">Select Time</label>
                <div className="grid grid-cols-3 gap-2">
                  {timeSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`py-2 px-1 text-xs rounded border ${timeSlot === slot ? 'bg-primary border-primary text-white font-bold' : 'bg-bg-elevated border-border text-text-secondary hover:border-primary-light'}`}
                      onClick={() => setTimeSlot(slot)}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="form-group">
                <label className="form-label">Meeting Platform</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'GOOGLE_MEET', label: 'Google Meet', icon: <FaGoogle /> },
                    { id: 'WHATSAPP_CALL', label: 'WhatsApp', icon: <FaWhatsapp /> },
                    { id: 'INTERNAL_WEBRTC', label: 'Built-in Video', icon: <FaVideo /> },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setMeetingPlatform(p.id);
                        setType(p.id === 'WHATSAPP_CALL' ? 'chat' : 'video');
                      }}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs rounded border font-semibold ${
                        meetingPlatform === p.id
                          ? 'bg-primary-glow border-primary text-primary-light'
                          : 'border-border text-text-muted hover:text-white'
                      }`}
                    >
                      {p.icon} {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">WhatsApp Number (for meeting invite)</label>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="+91 98765 43210"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Topic / Issue</label>
                <input type="text" className="form-input" placeholder="e.g. Early blight control for tomato" value={topic} onChange={(e) => setTopic(e.target.value)} required />
              </div>

              <div className="form-group flex-1">
                <label className="form-label">Details</label>
                <textarea className="form-input h-full min-h-[85px]" placeholder="Provide crop stage & symptoms..." value={description} onChange={(e) => setDescription(e.target.value)}></textarea>
              </div>

              <div className="p-4 bg-bg-elevated rounded border border-border mt-auto flex justify-between items-center">
                <span className="text-text-secondary">Consultation Fee</span>
                <span className="text-xl font-bold text-gold">₹{expert.consultationFee ?? 0}</span>
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={bookingLoading}>
                {bookingLoading ? 'Requesting...' : 'Request Appointment & Generate Links'}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="spinner-wrap"><div className="spinner"></div></div>
      ) : appointments.length === 0 ? (
        <div className="empty-state">
          <FaCalendarAlt className="empty-icon" />
          <h3>No appointments yet</h3>
          <p>Book a consultation with a verified ICAR-KVK advisory desk or agricultural specialist.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {appointments.map((apt) => (
            <div key={apt._id} className="card flex flex-col md:flex-row md:items-center justify-between gap-6 hover:border-primary transition p-5">
              <div className="flex items-start md:items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary-glow text-primary-light font-black text-xl flex items-center justify-center shrink-0">
                  {(apt.expert?.name || 'E')[0]?.toUpperCase()}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="font-bold text-lg">{apt.expert?.name || apt.expertId?.fullName || 'Expert'}</h3>
                    {getStatusBadge(apt.status)}
                    <span className="badge badge-primary !text-[9px]">
                      {(apt.meetingPlatform || 'GOOGLE_MEET').replace('_', ' ')}
                    </span>
                  </div>
                  <p className="font-medium text-text-secondary mb-2">{apt.title || apt.topic}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
                    <span className="flex items-center gap-1"><FaCalendarAlt className="text-primary" /> {safeFormatDate(apt.date, 'MMM dd, yyyy')}</span>
                    <span className="flex items-center gap-1"><FaClock className="text-gold" /> {apt.timeSlot}</span>
                    <span className="flex items-center gap-1 capitalize">
                      {apt.type === 'video' ? <FaVideo className="text-blue-400" /> : <FaComments className="text-green-400" />} {apt.type}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 md:items-end">
                <span className="font-bold text-gold text-lg">₹{apt.fee ?? 0}</span>
                <div className="flex flex-wrap gap-2 justify-end">
                  {apt.googleMeetUrl ? (
                    <a href={apt.googleMeetUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm flex items-center gap-1.5">
                      <FaGoogle /> Join Google Meet <FaExternalLinkAlt size={10} />
                    </a>
                  ) : (
                    ['CONFIRMED', 'ACCEPTED', 'IN_PROGRESS'].includes((apt.status || '').toUpperCase()) && (
                      <a href={`/farmer/video/${apt._id}?room=${apt.meetingRoomId || ''}`} className="btn btn-primary btn-sm flex items-center gap-1.5">
                        <FaVideo /> Join Video
                      </a>
                    )
                  )}
                  {apt.googleCalendarUrl && (
                    <a href={apt.googleCalendarUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm flex items-center gap-1.5">
                      <FaCalendarAlt /> Calendar
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp(apt)}
                    className="btn btn-gold btn-sm flex items-center gap-1.5"
                  >
                    <FaWhatsapp /> WhatsApp
                  </button>
                </div>
                {(apt.status || '').toUpperCase() === 'COMPLETED' && !apt.rating && (
                  <button className="btn btn-outline btn-sm text-gold border-gold flex items-center gap-2">
                    <FaStar /> Rate Session
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import { useState, useEffect } from 'react';
import api from '../../api/axios';
import { FaHistory, FaStar } from 'react-icons/fa';
import { format } from 'date-fns';

export default function ConsultationHistory() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const { data } = await api.get('/appointments?status=completed');
        const list = data.appointments || data.data || [];
        setHistory(Array.isArray(list) ? list : []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, []);

  if (loading) return <div className="spinner-wrap"><div className="spinner"></div></div>;

  const validHistory = Array.isArray(history) ? history : [];

  return (
    <div className="fade-in max-w-5xl mx-auto">
      <h1 className="page-title mb-6 flex items-center gap-2"><FaHistory /> Consultation History</h1>

      {validHistory.length === 0 ? (
        <div className="empty-state">
          <FaHistory className="empty-icon" />
          <h3>No past consultations</h3>
        </div>
      ) : (
        <div className="grid gap-4">
          {validHistory.map(apt => {
            const aptDate = apt.date || apt.scheduledAt;
            let dateDisplay = 'Recent';
            try {
              dateDisplay = aptDate ? format(new Date(aptDate), 'MMMM dd, yyyy') : 'Recent';
            } catch {
              dateDisplay = 'Recent';
            }
            const farmerName = apt.farmer?.name || apt.farmerId?.fullName || apt.farmerId?.name || 'Farmer';
            const feedbackText = apt.feedback || apt.review || '';
            const slotText = apt.timeSlot || `${apt.durationMinutes || 30} mins`;

            return (
              <div key={apt._id} className="card">
                <div className="flex flex-col md:flex-row justify-between gap-4">
                  <div className="flex gap-4">
                    <img src={apt.farmer?.profileImage || apt.farmerId?.profileImage || 'https://via.placeholder.com/50'} alt="" className="avatar" />
                    <div>
                      <h3 className="font-bold text-lg">{farmerName}</h3>
                      <p className="text-sm text-text-secondary">{apt.topic}</p>
                      <p className="text-xs text-text-muted mt-1">{dateDisplay} • {slotText}</p>
                    </div>
                  </div>
                  
                  <div className="md:text-right bg-bg-elevated p-3 rounded border border-border md:w-64">
                    <p className="text-xs text-text-muted uppercase mb-1">Session Feedback</p>
                    {apt.rating ? (
                      <>
                        <div className="flex items-center md:justify-end gap-1 text-gold mb-1">
                          {[...Array(5)].map((_, i) => <FaStar key={i} className={i < apt.rating ? '' : 'empty'} />)}
                        </div>
                        {feedbackText ? <p className="text-sm italic text-text-secondary">"{feedbackText}"</p> : null}
                      </>
                    ) : (
                      <p className="text-sm italic text-text-muted">Pending review from farmer.</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

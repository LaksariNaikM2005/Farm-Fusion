import { useState, useEffect, useRef } from 'react';
import api from '../api/axios';
import { FaUniversity, FaSearch, FaCheckCircle, FaTimes } from 'react-icons/fa';

export default function InstitutionSelector({
  selectedInstitution,
  manualName = '',
  onSelect,
  onManualChange,
  label = 'Affiliated Institution / University',
  placeholder = 'Search official Indian agricultural/allied institutions (e.g. UAS Bangalore, IARI, KVK...)',
  required = false,
}) {
  const [query, setQuery] = useState(selectedInstitution?.institution_name || manualName || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (selectedInstitution?.institution_name) {
      setQuery(selectedInstitution.institution_name);
    }
  }, [selectedInstitution]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (!open && term.length < 2) return;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get('/institutions', {
          params: { search: term || undefined, limit: 12 },
        });
        setResults(data.institutions || data.data || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  const handleInputChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    setOpen(true);
    if (selectedInstitution) {
      onSelect(null);
    }
    onManualChange?.(val);
  };

  const handlePick = (inst) => {
    setQuery(inst.institution_name);
    setOpen(false);
    onSelect(inst);
    onManualChange?.(inst.institution_name);
  };

  const handleClear = () => {
    setQuery('');
    setResults([]);
    onSelect(null);
    onManualChange?.('');
    setOpen(true);
  };

  return (
    <div className="form-group relative" ref={containerRef}>
      <label className="form-label flex items-center justify-between">
        <span>{label}</span>
        {selectedInstitution && (
          <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
            <FaCheckCircle /> Linked ({selectedInstitution.institution_id}) — Pending Admin Approval
          </span>
        )}
      </label>

      <div className="input-with-icon relative">
        <FaUniversity className="input-icon" />
        <input
          type="text"
          className="form-input pl-10 pr-8"
          placeholder={placeholder}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={handleInputChange}
          required={required}
          autoComplete="off"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-white"
            aria-label="Clear institution selection"
          >
            <FaTimes size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-xl bg-bg-elevated border border-border shadow-2xl z-50">
          {loading ? (
            <div className="p-3 text-xs text-text-muted flex items-center gap-2">
              <FaSearch /> Searching official institutional directory...
            </div>
          ) : results.length === 0 ? (
            <div className="p-3 text-xs text-text-muted">
              No matching verified institution found. You can continue with the entered name (subject to manual admin verification).
            </div>
          ) : (
            results.map((inst) => (
              <button
                key={inst._id || inst.institution_id}
                type="button"
                onClick={() => handlePick(inst)}
                className="w-full text-left px-3 py-2.5 hover:bg-primary/10 border-b border-border/50 last:border-b-0 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-text-primary">
                    {inst.institution_name} {inst.abbreviation ? `(${inst.abbreviation})` : ''}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      inst.recognition_status === 'VERIFIED'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {inst.recognition_status}
                  </span>
                </div>
                <div className="text-xs text-text-muted mt-0.5">
                  {[inst.institution_category?.replace(/_/g, ' '), inst.district, inst.state]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              </button>
            ))
          )}
        </div>
      )}
      <p className="text-[11px] text-text-muted mt-1">
        Institutional affiliation is never auto-verified; an administrator reviews your enrollment/employee credentials.
      </p>
    </div>
  );
}

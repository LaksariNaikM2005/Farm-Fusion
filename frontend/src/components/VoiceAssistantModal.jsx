import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaMicrophone,
  FaMicrophoneSlash,
  FaVolumeUp,
  FaVolumeMute,
  FaTimes,
  FaRobot,
  FaCheckCircle,
  FaBookOpen,
  FaArrowRight,
  FaStopCircle,
  FaRedo,
  FaExclamationTriangle,
} from 'react-icons/fa';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';

export default function VoiceAssistantModal({ isOpen, onClose, initialLang = 'en' }) {
  const navigate = useNavigate();
  const [response, setResponse] = useState(null);
  const [queryError, setQueryError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [autoSendVoice, setAutoSendVoice] = useState(true);

  const autoSendRef = useRef(autoSendVoice);
  const langRef = useRef(initialLang);
  const autoSpeakRef = useRef(true);
  const runQueryRef = useRef(null);

  useEffect(() => {
    autoSendRef.current = autoSendVoice;
  }, [autoSendVoice]);

  const voice = useVoiceAssistant({
    initialLang,
    onFinalTranscript: (finalText, activeLang) => {
      if (autoSendRef.current && finalText.trim() && runQueryRef.current) {
        runQueryRef.current(finalText, activeLang);
      }
    },
  });

  useEffect(() => {
    langRef.current = voice.lang;
  }, [voice.lang]);

  useEffect(() => {
    autoSpeakRef.current = voice.autoSpeak;
  }, [voice.autoSpeak]);

  const runVoiceQuery = async (queryText, overrideLang) => {
    const q = (queryText || '').trim();
    if (!q) {
      toast.error('Please speak or type a query first');
      return;
    }

    const activeLang = overrideLang || langRef.current || 'en';
    setLoading(true);
    setQueryError(null);
    try {
      const { data } = await api.post('/ai/copilot', {
        query: q,
        language: activeLang,
      });

      if (data.success) {
        const resPayload = data.response || data;
        setResponse(resPayload);
        if (autoSpeakRef.current && resPayload?.answer) {
          voice.speak(resPayload.answer, activeLang);
        }
      } else {
        const msg = data?.error?.message || data?.message || 'AI Copilot returned an unexpected response';
        setQueryError(msg);
        toast.error(msg);
      }
    } catch (err) {
      console.error('Voice copilot error:', err);
      const status = err?.response?.status;
      const msg =
        status === 401
          ? 'Please sign in again to use Voice Copilot.'
          : err?.response?.data?.error?.message ||
            err?.response?.data?.message ||
            'Could not reach the backend AI Copilot service. Ensure the backend server is running.';
      setQueryError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  runQueryRef.current = runVoiceQuery;

  const { cancelListening, stopSpeaking } = voice;

  useEffect(() => {
    if (!isOpen) {
      cancelListening();
      stopSpeaking();
      setQueryError(null);
      return;
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        cancelListening();
        stopSpeaking();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, cancelListening, stopSpeaking, onClose]);

  if (!isOpen) return null;

  const quickVoicePrompts = [
    'Show available tractors and equipment for rent',
    'Check live weather and blight risk',
    'What is today Tomato mandi price?',
    'Run farm automation rules now',
    'My tomato leaves have yellow spots',
  ];

  const handleClose = () => {
    cancelListening();
    stopSpeaking();
    onClose();
  };

  const statusLabel = () => {
    if (voice.status === 'hearing') {
      return (
        <span className="text-primary-light animate-pulse">
          ● Hearing speech ({voice.lang.toUpperCase()})...
        </span>
      );
    }
    if (voice.isListening) {
      return (
        <span className="text-danger-light animate-pulse">
          ● Listening ({voice.lang.toUpperCase()})... Speak clearly into your microphone
        </span>
      );
    }
    if (!voice.speechSupported) {
      return (
        <span className="text-gold">
          Browser speech-to-text unavailable — use Chrome/Edge or type below
        </span>
      );
    }
    return (
      <span className="text-text-secondary">
        Tap the microphone to speak or type your command below
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="card max-w-2xl w-full p-6 md:p-8 border border-primary/40 relative shadow-2xl bg-bg-card my-auto">
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 text-text-muted hover:text-white text-xl"
          aria-label="Close voice copilot"
        >
          <FaTimes />
        </button>

        <div className="flex items-center justify-between gap-3 mb-5 pr-8">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-primary-glow text-primary-light flex items-center justify-center text-2xl">
              <FaRobot />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-bold">Multimodal Voice Copilot</h2>
              <p className="text-xs text-text-muted">
                Speak or type in English, Kannada, or Hindi • Live telemetry & equipment ready
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {voice.isSpeaking ? (
              <button onClick={voice.stopSpeaking} className="btn btn-danger btn-sm flex items-center gap-1.5">
                <FaStopCircle /> Stop Audio
              </button>
            ) : (
              <button
                onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                className={`btn btn-sm flex items-center gap-1.5 ${voice.autoSpeak ? 'btn-primary' : 'btn-outline'}`}
                title="Toggle automatic voice reply"
              >
                {voice.autoSpeak ? <FaVolumeUp /> : <FaVolumeMute />}
                {voice.autoSpeak ? 'Voice On' : 'Muted'}
              </button>
            )}
          </div>
        </div>

        {/* Language selector + Auto-Send toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div className="flex gap-2">
            {[
              { id: 'en', label: 'English' },
              { id: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
              { id: 'hi', label: 'हिंदी (Hindi)' },
            ].map((l) => (
              <button
                key={l.id}
                onClick={() => voice.setLang(l.id)}
                className={`btn btn-sm ${voice.lang === l.id ? 'btn-primary' : 'btn-outline'}`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendVoice}
              onChange={(e) => setAutoSendVoice(e.target.checked)}
              className="accent-primary"
            />
            Auto-ask after speaking
          </label>
        </div>

        {/* Mic toggle & live audio activity bar */}
        <div className="flex flex-col items-center justify-center py-4 mb-4 rounded-2xl bg-bg-surface/60 border border-border">
          <button
            type="button"
            onClick={voice.toggleListening}
            className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl shadow-xl transition-all ${
              voice.isListening
                ? 'bg-danger text-white animate-pulse ring-8 ring-danger/30'
                : voice.speechSupported
                ? 'bg-primary text-white hover:scale-105 ring-4 ring-primary-glow'
                : 'bg-bg-elevated text-text-muted border border-border'
            }`}
            aria-label={voice.isListening ? 'Stop listening' : 'Start microphone'}
          >
            {voice.isListening ? <FaMicrophone /> : <FaMicrophoneSlash />}
          </button>

          {/* Live Mic Activity Meter */}
          {voice.isListening && (
            <div className="w-48 h-2 bg-bg-elevated rounded-full overflow-hidden mt-3 border border-border">
              <div
                className="h-full bg-gradient-to-r from-primary to-gold transition-all duration-100"
                style={{ width: `${Math.max(10, voice.micLevel)}%` }}
              />
            </div>
          )}

          <p className="text-xs font-bold mt-3 text-center px-4">{statusLabel()}</p>

          {voice.lang !== 'en' && !voice.hasVoiceForLang && voice.ttsSupported && (
            <p className="text-[10px] text-gold mt-1 px-4 text-center">
              Note: Your device may not have a local {voice.lang === 'kn' ? 'Kannada' : 'Hindi'} voice pack installed for read-aloud.
            </p>
          )}

          {voice.micError && (
            <div className="mt-2 px-4 flex flex-col items-center gap-2">
              <p className="text-[11px] text-danger-light text-center flex items-center gap-1.5">
                <FaExclamationTriangle className="shrink-0" /> {voice.micError}
              </p>
              {voice.speechSupported && (
                <button
                  type="button"
                  onClick={() => {
                    voice.clearError();
                    voice.startListening();
                  }}
                  className="btn btn-outline btn-sm !py-1 !px-3 text-[11px] flex items-center gap-1"
                >
                  <FaRedo size={10} /> Retry Microphone
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quick Voice/Text Command Chips */}
        <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
          {quickVoicePrompts.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                voice.setTranscript(p);
                runVoiceQuery(p);
              }}
              className="text-[11px] px-3 py-1 rounded-full bg-bg-surface border border-border hover:border-primary text-text-secondary hover:text-white whitespace-nowrap transition"
            >
              {p}
            </button>
          ))}
        </div>

        {/* Query Input */}
        <div className="mb-4">
          <textarea
            value={voice.isListening && voice.interimTranscript ? voice.transcript || voice.interimTranscript : voice.transcript}
            onChange={(e) => voice.setTranscript(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!loading && voice.transcript.trim()) {
                  runVoiceQuery(voice.transcript);
                }
              }
            }}
            placeholder="e.g. Show tractors for rent, Check live weather, What is Tomato mandi price... (Press Enter to ask)"
            className="form-input w-full h-24 resize-none"
          />
        </div>

        {queryError && (
          <div className="mb-4 p-3 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger-light flex items-center gap-2">
            <FaExclamationTriangle className="shrink-0" />
            <span>{queryError}</span>
          </div>
        )}

        <div className="flex justify-between items-center mb-4">
          <button
            type="button"
            onClick={() => {
              voice.setTranscript('');
              setResponse(null);
              setQueryError(null);
            }}
            className="text-xs text-text-muted hover:text-white"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => runVoiceQuery(voice.transcript)}
            disabled={loading || !voice.transcript.trim()}
            className="btn btn-primary px-8"
          >
            {loading ? 'Consulting Live AI...' : 'Ask AI Copilot'}
          </button>
        </div>

        {/* Response display */}
        {response && (
          <div className="card p-5 bg-bg-surface border-t-2 border-gold fade-in">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-bold flex items-center gap-2 text-primary-light">
                <FaCheckCircle /> Grounded Advisory
              </h4>
              <div className="flex items-center gap-2">
                {voice.ttsSupported && (
                  <button
                    type="button"
                    onClick={() => (voice.isSpeaking ? voice.stopSpeaking() : voice.speak(response.answer, voice.lang))}
                    className="badge badge-primary !text-[10px] cursor-pointer flex items-center gap-1"
                  >
                    {voice.isSpeaking ? <FaStopCircle /> : <FaVolumeUp />}
                    {voice.isSpeaking ? 'Stop' : 'Read Aloud'}
                  </button>
                )}
                <span className="badge badge-gold !text-[10px]">Verified ICAR/Live</span>
              </div>
            </div>

            <p className="text-sm text-text-primary whitespace-pre-line leading-relaxed mb-4">{response.answer}</p>

            {response.suggestedRoute && (
              <div className="mb-3">
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    navigate(response.suggestedRoute);
                  }}
                  className="btn btn-gold btn-sm flex items-center gap-2"
                >
                  Open Live Module <FaArrowRight />
                </button>
              </div>
            )}

            {response.recommendedActions?.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {response.recommendedActions.map((act, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      voice.setTranscript(act);
                      runVoiceQuery(act);
                    }}
                    className="text-[10px] px-2.5 py-1 rounded-full bg-bg-elevated border border-border hover:border-gold text-gold transition"
                  >
                    → {act}
                  </button>
                ))}
              </div>
            )}

            {response.groundingSources?.length > 0 && (
              <div className="border-t border-border pt-3">
                <p className="text-[11px] text-text-muted font-bold mb-2 flex items-center gap-1">
                  <FaBookOpen className="text-gold" /> Reference Source:
                </p>
                {response.groundingSources.map((s, idx) => (
                  <div key={idx} className="text-xs text-gold flex items-center justify-between gap-2">
                    <span>{s.title}</span>
                    <span className="badge badge-primary !text-[9px] shrink-0">{s.verificationLevel}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

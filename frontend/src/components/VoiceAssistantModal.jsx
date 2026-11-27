import { useState, useEffect } from 'react';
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
} from 'react-icons/fa';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';

export default function VoiceAssistantModal({ isOpen, onClose, initialLang = 'en' }) {
  const navigate = useNavigate();
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);
  const [autoSendVoice, setAutoSendVoice] = useState(true);

  const runVoiceQuery = async (queryText) => {
    const q = (queryText || '').trim();
    if (!q) {
      toast.error('Please speak or type a query first');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/ai/copilot', {
        query: q,
        language: voice.lang,
      });

      if (data.success) {
        setResponse(data.response);
        if (voice.autoSpeak) {
          voice.speak(data.response.answer, voice.lang);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to connect to AI Copilot service');
    } finally {
      setLoading(false);
    }
  };

  const voice = useVoiceAssistant({
    initialLang,
    onFinalTranscript: (finalText) => {
      if (autoSendVoice && finalText.trim()) {
        runVoiceQuery(finalText);
      }
    },
  });

  useEffect(() => {
    if (!isOpen) {
      voice.stopListening();
      voice.stopSpeaking();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const quickVoicePrompts = [
    'Check live weather and blight risk',
    'What is today Tomato mandi price?',
    'Run farm automation rules now',
    'My tomato leaves have yellow spots',
  ];

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="card max-w-2xl w-full p-6 md:p-8 border border-primary/40 relative shadow-2xl bg-bg-card my-auto">
        <button
          onClick={() => {
            voice.stopListening();
            voice.stopSpeaking();
            onClose();
          }}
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
              <p className="text-xs text-text-muted">Speak or type in English, Kannada, or Hindi • Real-time telemetry ready</p>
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

        {/* Mic toggle & live audio level bar */}
        <div className="flex flex-col items-center justify-center py-4 mb-4 rounded-2xl bg-bg-surface/60 border border-border">
          <button
            onClick={voice.toggleListening}
            className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl shadow-xl transition-all ${
              voice.isListening
                ? 'bg-danger text-white animate-pulse ring-8 ring-danger/30'
                : 'bg-primary text-white hover:scale-105 ring-4 ring-primary-glow'
            }`}
            aria-label={voice.isListening ? 'Stop listening' : 'Start microphone'}
          >
            {voice.isListening ? <FaMicrophone /> : <FaMicrophoneSlash />}
          </button>

          {/* Live Mic Audio Meter */}
          {voice.isListening && (
            <div className="w-48 h-2 bg-bg-elevated rounded-full overflow-hidden mt-3 border border-border">
              <div
                className="h-full bg-gradient-to-r from-primary to-gold transition-all duration-75"
                style={{ width: `${Math.max(8, voice.micLevel)}%` }}
              />
            </div>
          )}

          <p className="text-xs font-bold mt-3 text-center px-4">
            {voice.isListening ? (
              <span className="text-danger-light animate-pulse">
                ● Listening ({voice.lang.toUpperCase()})... Speak clearly into your microphone
              </span>
            ) : (
              <span className="text-text-secondary">Click microphone to speak or type your command below</span>
            )}
          </p>

          {voice.micError && (
            <p className="text-[11px] text-danger-light mt-2 px-4 text-center">{voice.micError}</p>
          )}
        </div>

        {/* Quick Voice/Text Command Chips */}
        <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
          {quickVoicePrompts.map((p, idx) => (
            <button
              key={idx}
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
            value={voice.transcript}
            onChange={(e) => voice.setTranscript(e.target.value)}
            placeholder="e.g. Check live weather, What is Tomato mandi price, or My tomato leaves have yellow spots..."
            className="form-input w-full h-24 resize-none"
          />
        </div>

        <div className="flex justify-between items-center mb-4">
          <button
            onClick={() => {
              voice.setTranscript('');
              setResponse(null);
            }}
            className="text-xs text-text-muted hover:text-white"
          >
            Clear
          </button>
          <button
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
                <button
                  onClick={() => (voice.isSpeaking ? voice.stopSpeaking() : voice.speak(response.answer, voice.lang))}
                  className="badge badge-primary !text-[10px] cursor-pointer flex items-center gap-1"
                >
                  {voice.isSpeaking ? <FaStopCircle /> : <FaVolumeUp />}
                  {voice.isSpeaking ? 'Stop' : 'Read Aloud'}
                </button>
                <span className="badge badge-gold !text-[10px]">Verified ICAR/Live</span>
              </div>
            </div>

            <p className="text-sm text-text-primary whitespace-pre-line leading-relaxed mb-4">{response.answer}</p>

            {response.suggestedRoute && (
              <div className="mb-3">
                <button
                  onClick={() => {
                    onClose();
                    navigate(response.suggestedRoute);
                  }}
                  className="btn btn-gold btn-sm flex items-center gap-2"
                >
                  Open Live Module <FaArrowRight />
                </button>
              </div>
            )}

            {response.groundingSources?.length > 0 && (
              <div className="border-t border-border pt-3">
                <p className="text-[11px] text-text-muted font-bold mb-2 flex items-center gap-1">
                  <FaBookOpen className="text-gold" /> Reference Source:
                </p>
                {response.groundingSources.map((s, idx) => (
                  <div key={idx} className="text-xs text-gold flex items-center justify-between">
                    <span>{s.title}</span>
                    <span className="badge badge-primary !text-[9px]">{s.verificationLevel}</span>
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

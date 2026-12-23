import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import {
  FaRobot,
  FaPaperPlane,
  FaMicrophone,
  FaMicrophoneSlash,
  FaBookOpen,
  FaUserMd,
  FaVolumeUp,
  FaVolumeMute,
  FaStopCircle,
  FaArrowRight,
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import { useVoiceAssistant } from '../../hooks/useVoiceAssistant';

export default function AICopilot() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: `Hello! I am your **Farm Fusion 2.0 AI Copilot** 🌾.\n\nI have live access to your weather forecast, APMC mandi prices, disease risk radar, and farm automation rules. Speak with the microphone or ask anything below!`,
      groundingSources: [
        {
          title: 'Farm Fusion Agronomy Knowledge Base & Live Telemetry',
          source: 'ICAR & UAS Bangalore Certified Repositories',
          verificationLevel: 'ICAR / LIVE TELEMETRY',
        },
      ],
      recommendedActions: [
        'Check live weather and blight risk',
        'What is today Tomato mandi price?',
        'Run farm automation rules now',
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const handleSendRef = useRef(null);
  const langRef = useRef('en');
  const autoSpeakRef = useRef(true);

  const voice = useVoiceAssistant({
    initialLang: 'en',
    onFinalTranscript: (finalText, activeLang) => {
      if (finalText.trim() && handleSendRef.current) {
        setInput(finalText);
        handleSendRef.current(finalText, activeLang);
      }
    },
  });

  useEffect(() => {
    langRef.current = voice.lang;
  }, [voice.lang]);

  useEffect(() => {
    autoSpeakRef.current = voice.autoSpeak;
  }, [voice.autoSpeak]);

  const handleSend = async (userQuery, overrideLang) => {
    const q = (userQuery ?? input).trim();
    if (!q) return;

    const activeLang = overrideLang || langRef.current || 'en';
    const userMsg = { role: 'user', content: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const { data } = await api.post('/ai/copilot', {
        query: q,
        language: activeLang,
        history,
      });
      if (data.success) {
        const answerText = data.response?.answer || data.answer;
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: answerText,
            groundingSources: data.response?.groundingSources || data.groundingSources,
            recommendedActions: data.response?.recommendedActions || data.recommendedActions,
            escalatedToExpert: data.response?.escalatedToExpert || data.escalatedToExpert,
            suggestedRoute: data.response?.suggestedRoute || data.suggestedRoute,
            engine: data.response?.engine || data.engine,
            llmModel: data.response?.llmModel || data.llmModel,
            retrievalMode: data.response?.retrievalMode || data.retrievalMode,
            ollamaAvailable: data.response?.ollamaAvailable ?? data.ollamaAvailable,
            latencyMs: data.response?.latencyMs ?? data.latencyMs,
            disclaimer: data.response?.disclaimer,
          },
        ]);

        if (autoSpeakRef.current && answerText) {
          voice.speak(answerText, activeLang);
        }
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        'Failed to get answer from AI Copilot';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  handleSendRef.current = handleSend;

  useEffect(() => {
    if (voice.isListening) {
      const liveText = voice.interimTranscript || voice.transcript;
      if (liveText) setInput(liveText);
    }
  }, [voice.transcript, voice.interimTranscript, voice.isListening]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const samplePrompts = [
    'Check live weather and blight risk',
    'What is today Tomato mandi price?',
    'Run farm automation rules now',
    'My tomato leaves have yellow halos and brown spots.',
    'Which government schemes match my 2.5 acre farm?',
    'How should I vaccinate my dairy cows before the monsoon?',
  ];

  return (
    <div className="fade-in max-w-5xl mx-auto flex flex-col h-[calc(100vh-140px)]">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FaRobot className="text-primary-light" /> AI Farmer Copilot (Voice & Live Telemetry)
          </h1>
          <p className="text-xs text-text-muted">Grounded in ICAR/KVK manuals + live weather, APMC prices & farm automation.</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-bg-surface border border-border rounded-xl p-1">
            {[
              { id: 'en', label: 'EN' },
              { id: 'kn', label: 'ಕನ್ನಡ' },
              { id: 'hi', label: 'हिंदी' },
            ].map((l) => (
              <button
                key={l.id}
                onClick={() => voice.setLang(l.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  voice.lang === l.id ? 'bg-primary text-white' : 'text-text-muted hover:text-white'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          {voice.isSpeaking ? (
            <button onClick={voice.stopSpeaking} className="btn btn-danger btn-sm flex items-center gap-1.5">
              <FaStopCircle /> Stop Voice
            </button>
          ) : (
            <button
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              className={`btn btn-sm flex items-center gap-1.5 ${voice.autoSpeak ? 'btn-primary' : 'btn-outline'}`}
            >
              {voice.autoSpeak ? <FaVolumeUp /> : <FaVolumeMute />}
              {voice.autoSpeak ? 'Auto-Voice On' : 'Voice Muted'}
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Body */}
      <div className="flex-1 overflow-y-auto card p-6 space-y-6 mb-4 bg-bg-surface border-border">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl p-5 shadow-lg ${
                m.role === 'user'
                  ? 'bg-primary text-white rounded-tr-none'
                  : 'bg-bg-card border border-border text-text-primary rounded-tl-none'
              }`}
            >
              <div className="flex justify-between items-start gap-3">
                <div className="flex-1">
                  {m.role === 'assistant' && m.engine && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      <span className={`badge !text-[9px] ${m.ollamaAvailable ? 'badge-success' : 'badge-gold'}`}>
                        {m.ollamaAvailable ? `Ollama • ${m.llmModel}` : 'Verified Extractive RAG'}
                      </span>
                      {m.retrievalMode && (
                        <span className="badge badge-primary !text-[9px]">
                          {m.retrievalMode === 'hybrid_vector_bm25' ? 'Hybrid Vector + BM25' : 'BM25-IDF'}
                        </span>
                      )}
                      {typeof m.latencyMs === 'number' && (
                        <span className="text-[9px] text-text-muted self-center">{m.latencyMs} ms</span>
                      )}
                    </div>
                  )}
                  <p className="text-sm whitespace-pre-line leading-relaxed">{m.content}</p>
                </div>
                {m.role === 'assistant' && voice.ttsSupported && (
                  <button
                    onClick={() => (voice.isSpeaking ? voice.stopSpeaking() : voice.speak(m.content, voice.lang))}
                    className="text-text-muted hover:text-primary-light p-1 shrink-0"
                    title="Read response aloud"
                  >
                    <FaVolumeUp />
                  </button>
                )}
              </div>

              {m.suggestedRoute && (
                <div className="mt-3">
                  <button
                    onClick={() => navigate(m.suggestedRoute)}
                    className="btn btn-gold btn-sm flex items-center gap-1.5"
                  >
                    Open Live Dashboard <FaArrowRight />
                  </button>
                </div>
              )}

              {/* Grounding Source Badge */}
              {m.groundingSources?.length > 0 && (
                <div className="border-t border-border mt-3 pt-3">
                  <p className="text-[11px] font-bold text-gold flex items-center gap-1 mb-1">
                    <FaBookOpen /> Grounded Official Sources:
                  </p>
                  {m.groundingSources.map((src, sIdx) => (
                    <div key={sIdx} className="text-xs text-text-muted flex justify-between items-center mt-1">
                      <span>• {src.title}</span>
                      <span className="badge badge-primary !text-[8px]">{src.verificationLevel}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Recommended Action Pills */}
              {m.recommendedActions?.length > 0 && (
                <div className="mt-3 pt-2 flex flex-wrap gap-2">
                  {m.recommendedActions.map((act, aIdx) => (
                    <button
                      key={aIdx}
                      onClick={() => handleSend(act)}
                      className="badge badge-gold hover:scale-105 transition-transform !text-[10px] cursor-pointer"
                    >
                      → {act}
                    </button>
                  ))}
                </div>
              )}

              {/* Expert Escalation */}
              {m.escalatedToExpert && (
                <div className="mt-3 p-3 rounded-lg bg-info/10 border border-info/30 flex justify-between items-center">
                  <span className="text-xs text-info flex items-center gap-1 font-bold">
                    <FaUserMd /> Complex field condition detected
                  </span>
                  <a href="/farmer/experts" className="btn btn-outline btn-sm !py-1 !px-3 text-xs">
                    Consult Expert
                  </a>
                </div>
              )}

              {m.disclaimer && (
                <p className="text-[9px] text-text-muted italic mt-2">{m.disclaimer}</p>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-text-muted animate-pulse">
            <FaRobot className="text-primary-light" /> Copilot is consulting verified agronomy & live telemetry...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Live Voice Status Bar */}
      {(voice.isListening || voice.micError) && (
        <div className="mb-2 px-4 py-2 rounded-xl bg-bg-card border border-primary/40 flex items-center justify-between gap-4">
          {voice.isListening ? (
            <>
              <span className="text-xs text-danger-light font-bold animate-pulse">
                ● {voice.status === 'hearing' ? 'Hearing speech' : 'Listening'} ({voice.lang.toUpperCase()})... Speak now
              </span>
              <div className="w-40 h-2 bg-bg-surface rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary to-gold transition-all duration-75"
                  style={{ width: `${Math.max(10, voice.micLevel)}%` }}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between w-full gap-3">
              <span className="text-xs text-danger-light">{voice.micError}</span>
              {voice.speechSupported && (
                <button
                  type="button"
                  onClick={() => {
                    voice.clearError();
                    voice.startListening();
                  }}
                  className="btn btn-outline btn-sm !py-1 !px-3 text-[11px] shrink-0"
                >
                  Retry Mic
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Suggested quick queries */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-2">
        {samplePrompts.map((prompt, pIdx) => (
          <button
            key={pIdx}
            onClick={() => handleSend(prompt)}
            className="text-xs bg-bg-card hover:bg-bg-elevated border border-border px-3 py-1.5 rounded-full whitespace-nowrap text-text-secondary hover:text-white transition"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex gap-3 items-center"
      >
        <button
          type="button"
          onClick={voice.toggleListening}
          className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg transition-all ${
            voice.isListening
              ? 'bg-danger text-white animate-pulse ring-4 ring-danger/30'
              : 'bg-bg-card border border-border text-gold hover:bg-bg-elevated'
          }`}
          title={voice.isListening ? 'Stop microphone' : 'Start voice input'}
        >
          {voice.isListening ? <FaMicrophone /> : <FaMicrophoneSlash />}
        </button>
        <input
          type="text"
          className="form-input flex-1 h-12 text-sm"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Speak or type about weather, mandi prices, disease, automation, or schemes..."
        />
        <button type="submit" disabled={loading || !input.trim()} className="btn btn-primary h-12 px-6 flex items-center gap-2">
          <FaPaperPlane /> Send
        </button>
      </form>
    </div>
  );
}

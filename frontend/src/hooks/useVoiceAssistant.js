import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';

const LANG_MAP = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

const LANG_FALLBACK = {
  'en-IN': 'en-US',
  'kn-IN': 'en-IN',
  'hi-IN': 'en-IN',
};

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function splitIntoSpeechChunks(text, maxLen = 180) {
  const sentences = text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return [text];

  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const parts = sentence.split(/(?<=[,;:\n])\s+/);
      let sub = '';
      for (const part of parts) {
        if ((sub + ' ' + part).trim().length > maxLen && sub) {
          chunks.push(sub.trim());
          sub = part;
        } else {
          sub = (sub + ' ' + part).trim();
        }
      }
      if (sub) chunks.push(sub.trim());
    } else if ((current + ' ' + sentence).trim().length > maxLen && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = (current + ' ' + sentence).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

function findBestVoice(allVoices, targetLocale) {
  if (!Array.isArray(allVoices) || allVoices.length === 0) return null;
  const lowerLocale = targetLocale.toLowerCase();
  const baseLang = lowerLocale.split('-')[0];

  const exact = allVoices.find((v) => v.lang.toLowerCase() === lowerLocale);
  if (exact) return exact;

  const sameLang = allVoices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
  if (sameLang) return sameLang;

  if (baseLang === 'en') {
    return (
      allVoices.find((v) => v.lang.toLowerCase() === 'en-gb') ||
      allVoices.find((v) => v.lang.toLowerCase() === 'en-us') ||
      allVoices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }
  return null;
}

export function useVoiceAssistant({ initialLang = 'en', onFinalTranscript } = {}) {
  const [lang, setLangState] = useState(initialLang);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | starting | listening | hearing | unsupported | error
  const [speechSupported, setSpeechSupported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported, setTtsSupported] = useState(() =>
    typeof window !== 'undefined' ? 'speechSynthesis' in window : false
  );
  const [voices, setVoices] = useState([]);

  const recognitionRef = useRef(null);
  const finalSegmentsRef = useRef([]);
  const interimTextRef = useRef('');
  const shouldDeliverRef = useRef(true);
  const intentionallyStoppedRef = useRef(false);
  const retriedFallbackRef = useRef(false);
  const isHearingRef = useRef(false);
  const meterTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const rafRef = useRef(null);
  const speakTimerRef = useRef(null);
  const speakSessionRef = useRef(0);
  const onFinalRef = useRef(onFinalTranscript);
  const langRef = useRef(initialLang);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    setLangState(initialLang);
    langRef.current = initialLang;
  }, [initialLang]);

  const stopMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (meterTimerRef.current) {
      clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      mediaStreamRef.current = null;
    }
    isHearingRef.current = false;
    setMicLevel(0);
  }, []);

  const startPulseFallback = useCallback(() => {
    if (meterTimerRef.current) clearInterval(meterTimerRef.current);
    meterTimerRef.current = setInterval(() => {
      if (isHearingRef.current) {
        setMicLevel(58 + Math.round(Math.random() * 38));
      } else {
        setMicLevel(14 + Math.round(Math.random() * 14));
      }
    }, 110);
  }, []);

  const startRealMeter = useCallback(async () => {
    startPulseFallback();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!recognitionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      if (meterTimerRef.current) {
        clearInterval(meterTimerRef.current);
        meterTimerRef.current = null;
      }

      const tick = () => {
        if (!recognitionRef.current || !audioCtxRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const pct = Math.min(100, Math.round((avg / 90) * 100));
        setMicLevel(Math.max(8, pct));
        if (pct > 18) isHearingRef.current = true;
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fall back quietly to pulse meter so SpeechRecognition itself is never blocked
    }
  }, [startPulseFallback]);

  // Load TTS voices cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setTtsSupported(false);
      return;
    }
    setTtsSupported(true);

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices() || [];
      setVoices(available);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  useEffect(() => {
    const supported = Boolean(getSpeechRecognitionCtor());
    setSpeechSupported(supported);
    if (!supported) setStatus('unsupported');
  }, []);

  const cancelListening = useCallback(() => {
    shouldDeliverRef.current = false;
    intentionallyStoppedRef.current = true;
    finalSegmentsRef.current = [];
    interimTextRef.current = '';
    stopMeter();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
    setInterimTranscript('');
    setStatus(getSpeechRecognitionCtor() ? 'idle' : 'unsupported');
  }, [stopMeter]);

  const stopListening = useCallback(() => {
    shouldDeliverRef.current = true;
    intentionallyStoppedRef.current = true;
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        stopMeter();
        setIsListening(false);
        setStatus('idle');
      }
    } else {
      stopMeter();
      setIsListening(false);
      setStatus(getSpeechRecognitionCtor() ? 'idle' : 'unsupported');
    }
  }, [stopMeter]);

  const setLang = useCallback(
    (nextLang) => {
      if (nextLang !== langRef.current && isListening) {
        cancelListening();
      }
      setLangState(nextLang);
      langRef.current = nextLang;
      setMicError(null);
    },
    [isListening, cancelListening]
  );

  const stopSpeaking = useCallback(() => {
    speakSessionRef.current += 1;
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      shouldDeliverRef.current = false;
      intentionallyStoppedRef.current = true;
      stopMeter();
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopMeter]);

  const clearError = useCallback(() => {
    setMicError(null);
    setStatus(getSpeechRecognitionCtor() ? 'idle' : 'unsupported');
  }, []);

  const launchRecognition = useCallback(
    (activeLang, localeOverride) => {
      const SpeechRec = getSpeechRecognitionCtor();
      if (!SpeechRec) return;

      const recognition = new SpeechRec();
      const targetLocale = localeOverride || LANG_MAP[activeLang] || 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = targetLocale;

      finalSegmentsRef.current = [];
      interimTextRef.current = '';
      shouldDeliverRef.current = true;
      intentionallyStoppedRef.current = false;
      isHearingRef.current = false;
      setInterimTranscript('');
      setStatus('starting');

      recognition.onstart = () => {
        setIsListening(true);
        setStatus('listening');
      };

      recognition.onaudiostart = () => {
        setIsListening(true);
        setStatus('listening');
        startRealMeter();
      };

      recognition.onsoundstart = () => {
        isHearingRef.current = true;
        setStatus('hearing');
      };

      recognition.onspeechstart = () => {
        isHearingRef.current = true;
        setStatus('hearing');
      };

      recognition.onspeechend = () => {
        isHearingRef.current = false;
        setStatus('listening');
      };

      recognition.onresult = (event) => {
        const startIdx = typeof event.resultIndex === 'number' ? event.resultIndex : 0;
        let interimChunk = '';

        for (let i = startIdx; i < event.results.length; i++) {
          const res = event.results[i];
          const phrase = (res?.[0]?.transcript || '').trim();
          if (!phrase) continue;
          if (res.isFinal) {
            finalSegmentsRef.current[i] = phrase;
          } else {
            interimChunk += (interimChunk ? ' ' : '') + phrase;
          }
        }

        const cleanFinal = finalSegmentsRef.current.filter(Boolean).join(' ').trim();
        const cleanInterim = interimChunk.trim();
        interimTextRef.current = cleanInterim;

        const combined = [cleanFinal, cleanInterim].filter(Boolean).join(' ').trim();
        if (combined) {
          isHearingRef.current = true;
          setStatus('hearing');
          setTranscript(combined);
        }
        setInterimTranscript(cleanInterim);
      };

      recognition.onerror = (event) => {
        const code = event?.error;
        if (code === 'aborted' && intentionallyStoppedRef.current) return;

        // Auto-fallback locale (e.g. en-IN -> en-US) once on language-not-supported
        if (code === 'language-not-supported' && !retriedFallbackRef.current) {
          const fallback = LANG_FALLBACK[targetLocale];
          if (fallback && fallback !== targetLocale) {
            retriedFallbackRef.current = true;
            try {
              recognition.abort();
            } catch {
              // ignore
            }
            recognitionRef.current = null;
            stopMeter();
            launchRecognition(activeLang, fallback);
            return;
          }
        }

        // If we already captured words before no-speech, allow onend to submit them
        const hasCaptured =
          finalSegmentsRef.current.filter(Boolean).length > 0 || Boolean(interimTextRef.current);
        if (code === 'no-speech' && hasCaptured) {
          return;
        }

        let readable = null;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          readable =
            'Microphone permission denied. Click the lock/mic icon in your browser address bar, allow Microphone access, then tap Retry.';
        } else if (code === 'audio-capture') {
          readable =
            'No microphone detected or another app is holding the microphone. Check Windows Sound Settings and try again.';
        } else if (code === 'no-speech') {
          readable = 'No speech detected. Speak clearly closer to your microphone and try again.';
        } else if (code === 'network') {
          readable =
            'Browser speech recognition could not connect (common on Brave/offline). Use Chrome or Edge with internet, or type your question below.';
        } else if (code === 'language-not-supported') {
          readable = `Speech language (${targetLocale}) is not supported in this browser. Switch to English or Chrome/Edge.`;
        } else if (code && code !== 'aborted') {
          readable = `Voice recognition error (${code}). Please try again or type your question.`;
        }

        stopMeter();
        setIsListening(false);
        if (readable) {
          shouldDeliverRef.current = false;
          setStatus('error');
          setMicError(readable);
          toast.error(readable);
        }
      };

      recognition.onend = () => {
        const delivered = shouldDeliverRef.current;
        const cleanFinal = finalSegmentsRef.current.filter(Boolean).join(' ').trim();
        const cleanInterim = (interimTextRef.current || '').trim();
        const textToSend = cleanFinal
          ? cleanInterim && !cleanFinal.endsWith(cleanInterim)
            ? `${cleanFinal} ${cleanInterim}`.trim()
            : cleanFinal
          : cleanInterim;

        recognitionRef.current = null;
        stopMeter();
        setIsListening(false);
        setInterimTranscript('');
        setStatus((prev) => (prev === 'error' || prev === 'unsupported' ? prev : 'idle'));

        if (delivered && textToSend) {
          setTranscript(textToSend);
          if (onFinalRef.current) {
            onFinalRef.current(textToSend, activeLang);
          }
        }
      };

      recognitionRef.current = recognition;

      // Start synchronously inside user click gesture
      try {
        recognition.start();
        setIsListening(true);
        setStatus('listening');
        startPulseFallback();
      } catch (startErr) {
        recognitionRef.current = null;
        stopMeter();
        setIsListening(false);
        setStatus('error');
        const msg = `Could not start voice capture: ${startErr?.message || 'Try again'}`;
        setMicError(msg);
        toast.error(msg);
      }
    },
    [startRealMeter, startPulseFallback, stopMeter]
  );

  const startListening = useCallback(() => {
    setMicError(null);
    retriedFallbackRef.current = false;
    if (typeof window === 'undefined') return;

    stopSpeaking();

    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setSpeechSupported(false);
      setStatus('unsupported');
      const msg =
        'Voice input requires Google Chrome, Microsoft Edge, or Safari. Please switch browsers or type your question below.';
      setMicError(msg);
      toast.error(msg);
      return;
    }

    if (
      window.isSecureContext === false &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      const msg = 'Microphone access requires HTTPS or http://localhost.';
      setStatus('error');
      setMicError(msg);
      toast.error(msg);
      return;
    }

    if (recognitionRef.current) {
      try {
        const old = recognitionRef.current;
        old.onresult = null;
        old.onerror = null;
        old.onend = null;
        old.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      stopMeter();
    }

    launchRecognition(langRef.current || 'en');
  }, [stopSpeaking, stopMeter, launchRecognition]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const speak = useCallback(
    (text, overrideLang) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;

      const cleanText = String(text)
        .replace(/[#*`_~>|•]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanText) return;

      const sessionId = ++speakSessionRef.current;
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }

      const wasActive = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      window.speechSynthesis.cancel();
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }

      const targetLocale = LANG_MAP[overrideLang || langRef.current] || 'en-IN';
      const chunks = splitIntoSpeechChunks(cleanText, 180);

      const startSpeakingChunks = () => {
        if (speakSessionRef.current !== sessionId) return;
        const allVoices = voices.length ? voices : window.speechSynthesis.getVoices();
        const matchedVoice = findBestVoice(allVoices, targetLocale);
        let idx = 0;

        const speakNext = () => {
          if (speakSessionRef.current !== sessionId) return;
          if (idx >= chunks.length) {
            setIsSpeaking(false);
            return;
          }

          const utterance = new SpeechSynthesisUtterance(chunks[idx]);
          idx += 1;
          utterance.lang = targetLocale;
          utterance.rate = 0.98;
          utterance.pitch = 1.0;
          if (matchedVoice) utterance.voice = matchedVoice;

          utterance.onstart = () => {
            if (speakSessionRef.current === sessionId) setIsSpeaking(true);
          };
          utterance.onend = () => {
            if (speakSessionRef.current === sessionId) speakNext();
          };
          utterance.onerror = (err) => {
            if (err?.error === 'canceled' || err?.error === 'interrupted') return;
            if (speakSessionRef.current === sessionId) setIsSpeaking(false);
          };

          window.speechSynthesis.speak(utterance);
        };

        speakNext();
      };

      if (wasActive) {
        speakTimerRef.current = setTimeout(startSpeakingChunks, 65);
      } else {
        startSpeakingChunks();
      }
    },
    [voices]
  );

  const hasVoiceForLang = Boolean(findBestVoice(voices, LANG_MAP[lang] || 'en-IN'));

  return {
    lang,
    setLang,
    status,
    isListening,
    isSpeaking,
    autoSpeak,
    setAutoSpeak,
    transcript,
    setTranscript,
    interimTranscript,
    micLevel,
    micError,
    clearError,
    speechSupported,
    ttsSupported,
    hasVoiceForLang,
    startListening,
    stopListening,
    cancelListening,
    toggleListening,
    speak,
    stopSpeaking,
  };
}

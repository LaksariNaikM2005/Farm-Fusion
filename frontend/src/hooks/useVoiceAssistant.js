import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';

const LANG_MAP = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

export function useVoiceAssistant({ initialLang = 'en', onFinalTranscript } = {}) {
  const [lang, setLang] = useState(initialLang);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState(null);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [voices, setVoices] = useState([]);

  const recognitionRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const finalTextRef = useRef('');
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    setLang(initialLang);
  }, [initialLang]);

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
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.cancel();
      if (window.speechSynthesis.onvoiceschanged === loadVoices) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Initialize SpeechRecognition check
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    setSpeechSupported(Boolean(SpeechRec));
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    stopAudioMeter();
    setIsListening(false);
  }, [stopAudioMeter]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      stopAudioMeter();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAudioMeter]);

  const startAudioMeter = useCallback((stream) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Audio meter optional
    }
  }, []);

  const startListening = useCallback(async () => {
    setMicError(null);
    if (typeof window === 'undefined') return;

    // 1. Verify / request microphone hardware permission first
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Microphone API unavailable. Use localhost or HTTPS in a modern browser.';
      setMicError(msg);
      toast.error(msg);
      return;
    }

    let micStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = micStream;
      startAudioMeter(micStream);
    } catch (permErr) {
      const errMsg =
        permErr?.name === 'NotAllowedError' || permErr?.name === 'PermissionDeniedError'
          ? 'Microphone permission denied. Please allow microphone access in your browser address bar.'
          : permErr?.name === 'NotFoundError'
          ? 'No microphone device found. Connect a microphone and try again.'
          : `Unable to access microphone: ${permErr?.message || 'Unknown error'}`;
      setMicError(errMsg);
      toast.error(errMsg);
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechSupported(false);
      const msg = 'Live browser speech-to-text requires Chrome, Edge, or Safari. Mic level is active — please type your query below.';
      setMicError(msg);
      toast(msg, { icon: '🎙️' });
      setIsListening(true);
      return;
    }

    // Abort any dangling previous instance
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = LANG_MAP[lang] || 'en-IN';
    finalTextRef.current = '';
    setInterimTranscript('');

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript + ' ';
        } else {
          interimChunk += res[0].transcript;
        }
      }
      const cleanFinal = finalChunk.trim();
      const cleanInterim = interimChunk.trim();
      if (cleanFinal) {
        finalTextRef.current = cleanFinal;
        setTranscript(cleanFinal);
      } else if (cleanInterim) {
        setTranscript(cleanInterim);
      }
      setInterimTranscript(cleanInterim);
    };

    recognition.onerror = (event) => {
      const code = event?.error;
      let readable = null;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        readable = 'Microphone access blocked. Allow mic permissions in your browser settings.';
      } else if (code === 'audio-capture') {
        readable = 'No microphone detected or mic is in use by another app.';
      } else if (code === 'no-speech') {
        readable = 'No speech detected. Click the mic and speak clearly.';
      } else if (code === 'network') {
        readable = 'Speech recognition service requires internet connectivity (or use text input).';
      } else if (code && code !== 'aborted') {
        readable = `Voice recognition error: ${code}`;
      }
      if (readable) {
        setMicError(readable);
        toast.error(readable);
      }
      stopAudioMeter();
      setIsListening(false);
    };

    recognition.onend = () => {
      stopAudioMeter();
      setIsListening(false);
      setInterimTranscript('');
      if (finalTextRef.current && onFinalRef.current) {
        onFinalRef.current(finalTextRef.current);
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
      setIsListening(true);
    } catch (startErr) {
      stopAudioMeter();
      setIsListening(false);
      setMicError(`Could not start voice capture: ${startErr.message}`);
    }
  }, [lang, startAudioMeter, stopAudioMeter]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text, overrideLang) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;

      window.speechSynthesis.cancel();

      const cleanText = String(text)
        .replace(/[#*`_~>|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanText) return;

      const targetLocale = LANG_MAP[overrideLang || lang] || 'en-IN';
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = targetLocale;
      utterance.rate = 0.98;
      utterance.pitch = 1.0;

      const allVoices = voices.length ? voices : window.speechSynthesis.getVoices();
      const matchedVoice =
        allVoices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
        allVoices.find((v) => v.lang.toLowerCase().startsWith(targetLocale.split('-')[0])) ||
        allVoices.find((v) => v.lang.toLowerCase().startsWith('en'));

      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [lang, voices]
  );

  return {
    lang,
    setLang,
    isListening,
    isSpeaking,
    autoSpeak,
    setAutoSpeak,
    transcript,
    setTranscript,
    interimTranscript,
    micLevel,
    micError,
    speechSupported,
    ttsSupported,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
  };
}

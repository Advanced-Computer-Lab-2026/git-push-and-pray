import { useCallback, useEffect, useRef, useState } from 'react';

/*
  Voice control with the browser's built-in Web Speech API: nothing to install.
  Speech recognition works in Chrome, Edge and Safari (Firefox has none, so the mic button is hidden).
  Recognition uses the browser's speech service, so it needs an internet connection; reading
  replies aloud (speech synthesis) works everywhere.
*/


/**
 * Live microphone loudness (0..1) while `active`, for the voice wave. Uses a separate audio stream
 * next to speech recognition; if the browser refuses it, the level simply stays at 0.
 */
function useMicLevel(active) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return undefined;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return undefined;
    let cancelled = false;
    let stream;
    let context;
    let frame;
    navigator.mediaDevices.getUserMedia({ audio: true }).then((media) => {
      if (cancelled) { media.getTracks().forEach((t) => t.stop()); return; }
      stream = media;
      context = new AudioCtx();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let last = 0;
      let smooth = 0;
      const tick = (now) => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i += 1) { const v = (samples[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / samples.length);
        smooth = smooth * 0.55 + Math.min(1, rms * 6) * 0.45;
        if (now - last > 33) { last = now; setLevel(smooth < 0.02 ? 0 : smooth); } // ~30 fps is plenty
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }).catch(() => {});
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      context?.close().catch(() => {});
      setLevel(0);
    };
  }, [active]);
  return level;
}

export function useVoice({ onFinal, onUnclear, lang = 'en-US' } = {}) {
  const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  const [listening, setListening] = useState(false);
  const [speechActive, setSpeechActive] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const level = useMicLevel(listening);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const stopped = useRef(false);
  const mounted = useRef(true);
  const recognitionRef = useRef(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const unclearRef = useRef(onUnclear);
  unclearRef.current = onUnclear;

  const canListen = Boolean(Recognition);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stop = useCallback(() => {
    stopped.current = true;
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!mounted.current || !Recognition || recognitionRef.current) return;
    if (canSpeak) window.speechSynthesis.cancel(); // do not record our own voice
    stopped.current = false;
    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let finalText = '';
    let uncertain = false;
    let failed = false;
    recognition.onspeechstart = () => setSpeechActive(true);
    recognition.onspeechend = () => setSpeechActive(false);
    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      uncertain = results.some((result) => result.isFinal && result[0].confidence > 0 && result[0].confidence < 0.65);
      finalText = results.filter((result) => result.isFinal).map((result) => result[0].transcript.trim()).join(' ');
      setInterim(results.map((result) => result[0].transcript.trim()).join(' '));
    };
    recognition.onnomatch = () => { uncertain = true; };
    recognition.onerror = (event) => {
      finalText = '';
      failed = event.error !== 'no-speech';
      const messages = {
        'not-allowed': 'Microphone access is blocked. Allow it in the browser address bar to use voice.',
        'service-not-allowed': 'Microphone access is blocked. Allow it in the browser address bar to use voice.',
        'no-speech': 'I did not hear anything. Tap the microphone and try again.',
        network: 'Voice recognition needs an internet connection.',
        'audio-capture': 'No microphone was found.',
      };
      if (failed && event.error !== 'aborted') setError(messages[event.error] || 'Voice recognition stopped. Please try again.');
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setSpeechActive(false);
      setListening(false);
      setInterim('');
      if (!mounted.current || failed || (stopped.current && !finalText)) return;
      if (uncertain || !finalText) unclearRef.current?.(finalText);
      else onFinalRef.current?.(finalText);
    };

    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError('The microphone could not start. Try again or type your command.');
    }
  }, [Recognition, canSpeak, lang]);

  /** Reads `text` aloud; calls onEnd when finished (used to keep a hands-free conversation going). */
  const speak = useCallback((text, { onEnd } = {}) => {
    if (!mounted.current) return;
    if (!canSpeak || !text) {
      onEnd?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(String(text).replace(/\n+/g, '. '));
    utterance.lang = lang;
    utterance.rate = 1.05;
    utterance.onstart = () => { if (mounted.current) setSpeaking(true); };
    utterance.onerror = () => { if (mounted.current) setSpeaking(false); };
    utterance.onend = () => {
      if (mounted.current) setSpeaking(false);
      onEnd?.();
    };
    window.speechSynthesis.speak(utterance);
  }, [canSpeak, lang]);

  const stopSpeaking = useCallback(() => {
    if (canSpeak) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [canSpeak]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onspeechstart = recognition.onspeechend = recognition.onend = recognition.onresult = recognition.onerror = null;
        recognition.abort();
        recognitionRef.current = null;
      }
      if (canSpeak) window.speechSynthesis.cancel();
    };
  }, [canSpeak]);

  return { canListen, canSpeak, listening, speechActive, speaking, level, interim, error, start, stop, speak, stopSpeaking };
}

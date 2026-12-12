import { useCallback, useEffect, useRef, useState } from 'react';

/*
  Voice control with the browser's built-in Web Speech API: nothing to install.
  Speech recognition works in Chrome, Edge and Safari (Firefox has none, so the mic button is hidden).
  Recognition uses the browser's speech service, so it needs an internet connection; reading
  replies aloud (speech synthesis) works everywhere.
*/


export function useVoice({ onFinal, onUnclear, lang = 'en-US' } = {}) {
  const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  const [listening, setListening] = useState(false);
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
    utterance.onend = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
  }, [canSpeak, lang]);

  const stopSpeaking = useCallback(() => {
    if (canSpeak) window.speechSynthesis.cancel();
  }, [canSpeak]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onend = recognition.onresult = recognition.onerror = null;
        recognition.abort();
        recognitionRef.current = null;
      }
      if (canSpeak) window.speechSynthesis.cancel();
    };
  }, [canSpeak]);

  return { canListen, canSpeak, listening, interim, error, start, stop, speak, stopSpeaking };
}

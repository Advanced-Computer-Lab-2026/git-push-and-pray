import { useCallback, useEffect, useRef, useState } from 'react';

/*
  Voice control with the browser's built-in Web Speech API: nothing to install.
  Speech recognition works in Chrome, Edge and Safari (Firefox has none, so the mic button is hidden).
  Recognition uses the browser's speech service, so it needs an internet connection; reading
  replies aloud (speech synthesis) works everywhere.
*/
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export function useVoice({ onFinal, lang = 'en-US' } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const canListen = Boolean(Recognition);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!Recognition || recognitionRef.current) return;
    if (canSpeak) window.speechSynthesis.cancel(); // do not record our own voice
    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let finalText = '';
      let partial = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
        else partial += result[0].transcript;
      }
      setInterim(partial);
      if (finalText.trim()) {
        setInterim('');
        onFinalRef.current?.(finalText.trim());
      }
    };
    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': 'Microphone access is blocked. Allow it in the browser address bar to use voice.',
        'service-not-allowed': 'Microphone access is blocked. Allow it in the browser address bar to use voice.',
        'no-speech': 'I did not hear anything. Tap the microphone and try again.',
        network: 'Voice recognition needs an internet connection.',
        'audio-capture': 'No microphone was found.',
      };
      if (event.error !== 'aborted') setError(messages[event.error] || 'Voice recognition stopped. Please try again.');
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
      setInterim('');
    };

    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
    }
  }, [canSpeak, lang]);

  /** Reads `text` aloud; calls onEnd when finished (used to keep a hands-free conversation going). */
  const speak = useCallback((text, { onEnd } = {}) => {
    if (!canSpeak || !text) {
      onEnd?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(String(text).replace(/\n+/g, '. '));
    utterance.lang = lang;
    utterance.rate = 1.05;
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
  }, [canSpeak, lang]);

  const stopSpeaking = useCallback(() => {
    if (canSpeak) window.speechSynthesis.cancel();
  }, [canSpeak]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if (canSpeak) window.speechSynthesis.cancel();
  }, [canSpeak]);

  return { canListen, canSpeak, listening, interim, error, start, stop, speak, stopSpeaking };
}

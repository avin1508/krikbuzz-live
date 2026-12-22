import { useEffect, useRef, useState } from 'react';

// Voice input with the browser's built-in Speech Recognition (Chrome, Edge, Safari).
// `supported` is false in browsers without it, so the UI can hide the mic button.
export default function useSpeechInput(onResult) {
  const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => () => recognitionRef.current?.abort(), []);

  function start() {
    if (!Recognition || listening) return;
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => onResultRef.current(event.results[0][0].transcript);
    recognition.onerror = (event) => setError(event.error === 'not-allowed' ? 'Microphone permission was denied.' : 'Could not hear that. Try again.');
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setError(null);
    setListening(true);
    recognition.start();
  }

  function stop() {
    recognitionRef.current?.stop();
  }

  return { supported: Boolean(Recognition), listening, error, start, stop };
}

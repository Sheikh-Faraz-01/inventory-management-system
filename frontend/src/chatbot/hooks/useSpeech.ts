import { useCallback, useEffect, useRef, useState } from "react";

type SpeechResultAlternative = {
  transcript: string;
};

type SpeechResult = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechResultAlternative;
};

type SpeechResultList = {
  length: number;
  [index: number]: SpeechResult;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: SpeechResultList;
};

type SpeechRecognitionErrorLike = {
  error: string;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export type UseSpeechOptions = {
  enabled: boolean;
  language?: string;
  onTranscript: (text: string) => void;
  onError: (error: string) => void;
};

export function useSpeech(options: UseSpeechOptions) {
  const { enabled, language, onTranscript, onError } = options;
  const [supported] = useState(() => Boolean(getSpeechRecognition()));
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onErrorRef.current = onError;
  }, [onError, onTranscript]);

  const start = useCallback(() => {
    if (!enabled || recognitionRef.current) return;
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      onErrorRef.current("unsupported");
      return;
    }

    const recognition = new Recognition();
    recognition.lang = language || (typeof navigator !== "undefined" ? navigator.language : "en-US");
    recognition.continuous = false;
    recognition.interimResults = true;

    let finalText = "";
    recognition.onresult = (event) => {
      let interimText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result?.[0]?.transcript ?? "";
        if (result.isFinal) finalText += transcript;
        else interimText += transcript;
      }
      onTranscriptRef.current(`${finalText}${interimText}`.trim());
    };
    recognition.onerror = (event) => {
      onErrorRef.current(event.error || "unknown");
      setListening(false);
      recognitionRef.current = null;
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setListening(true);
    } catch {
      onErrorRef.current("unknown");
      recognitionRef.current = null;
      setListening(false);
    }
  }, [enabled, language]);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore browsers that throw when recognition is already stopped.
    }
    recognitionRef.current = null;
    setListening(false);
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore.
      }
      recognitionRef.current = null;
    };
  }, []);

  return {
    supported: enabled && supported,
    listening,
    start,
    stop,
  };
}

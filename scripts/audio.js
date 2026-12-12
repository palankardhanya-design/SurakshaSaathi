// SurakshaSaathi - Audio & TTS Synthesis Controller
// Uses Web Speech API with fallback synthetic sound tones via Web Audio API

const RISK_LABEL_PRONUNCIATIONS = {
  te: {
    'అధిక ప్రమాదం.': 'Adhika pramadam.',
    'అనిశ్చిత ప్రమాదం.': 'Anischita pramadam.',
    'తక్కువ ప్రమాదం.': 'Takkuva pramadam.'
  },
  kn: {
    'ಹೆಚ್ಚಿನ ಅಪಾಯ.': 'Heccina apaya.',
    'ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ': 'Anumanaspada. Jagarookaragiri.',
    'ಕಡಿಮೆ ಅಪಾಯ.': 'Kadime apaya.'
  }
};

class AudioController {
  constructor() {
    this.synth = window.speechSynthesis || null;
    this.isSpeaking = false;
    this.currentUtterance = null;
    this.pendingSpeechTimer = null;
    this.currentAudioSource = null;
    this.currentAudioRequest = null;
    this.audioGeneration = 0;
    this.audioCtx = null;
  }

  getAudioContext() {
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(error => {
        console.warn('[AudioController] Could not resume audio:', error);
      });
    }
    return this.audioCtx;
  }

  // Synthesize pleasant sound effects without external MP3 files (100% offline!)
  playFeedbackSound(isSuccess) {
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;
      if (isSuccess) {
        // Cheerful two-tone chime (C5 -> G5)
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.15);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.45);
      } else {
        // Warning buzz (low sawtooth tone)
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(140, now + 0.3);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.4);
      }
    } catch (e) {
      console.warn('[AudioController] Web Audio error:', e);
    }
  }

  // Speak text in vernacular language (Telugu, Kannada, or English)
  speak(text, lang = 'en', onStart = null, onEnd = null, onError = null) {
    if (lang === 'te' || lang === 'kn') {
      const deviceSpeech = this.getDeviceSpeech(text, lang);
      if (deviceSpeech && (deviceSpeech.nativeVoice || !deviceSpeech.voicesAvailable)) {
        this.speakWithDevice(deviceSpeech, onStart, onEnd, onError);
        return true;
      }
      this.speakWithAzure(text, lang, onStart, onEnd, onError, deviceSpeech);
      return true;
    }

    this.speakWithDevice({ text, langTag: 'en-IN' }, onStart, onEnd, onError);
    return true;
  }

  getDeviceSpeech(text, lang) {
    if (!this.synth) {
      return null;
    }

    const langTag = lang === 'te' ? 'te-IN' : 'kn-IN';
    const voices = this.synth.getVoices();
    const nativeVoice = voices.find(voice =>
      voice.lang.toLowerCase() === langTag.toLowerCase()
      || voice.lang.toLowerCase().startsWith(`${lang}-`)
    );
    if (nativeVoice) {
      return { text, langTag, voice: nativeVoice, nativeVoice: true, voicesAvailable: true };
    }

    const pronunciation = RISK_LABEL_PRONUNCIATIONS[lang][text];
    return {
      text: pronunciation || text,
      langTag: pronunciation ? 'en-IN' : langTag,
      voice: pronunciation
        ? voices.find(voice => voice.lang.toLowerCase() === 'en-in')
          || voices.find(voice => voice.lang.toLowerCase().startsWith('en-'))
        : undefined,
      nativeVoice: false,
      voicesAvailable: voices.length > 0
    };
  }

  speakWithDevice({ text, langTag, voice }, onStart, onEnd, onError) {
    if (!this.synth) {
      const error = new Error('Browser speech synthesis is not supported.');
      console.warn('[AudioController]', error.message);
      if (onError) onError(error);
      if (onEnd) onEnd();
      return false;
    }

    this.stop();

    const utterance = new SpeechSynthesisUtterance(text);
    this.currentUtterance = utterance;
    this.isSpeaking = true;

    utterance.lang = langTag;
    // Slower pacing keeps short alerts easier to understand.
    utterance.rate = 0.85;
    utterance.pitch = 1.0;

    if (voice) utterance.voice = voice;

    utterance.onstart = () => {
      if (this.currentUtterance !== utterance) return;
      this.isSpeaking = true;
      if (onStart) onStart();
    };

    utterance.onend = () => {
      this.finishUtterance(utterance, onEnd);
    };

    utterance.onerror = (err) => {
      console.warn('[AudioController] Speech error:', err);
      if (onError) onError(err);
      this.finishUtterance(utterance, onEnd);
    };

    this.pendingSpeechTimer = window.setTimeout(() => {
      this.pendingSpeechTimer = null;
      if (this.currentUtterance !== utterance) return;

      try {
        if (this.synth.paused) this.synth.resume();
        this.synth.speak(utterance);
      } catch (error) {
        console.error('[AudioController] Could not start speech:', error);
        if (onError) onError(error);
        this.finishUtterance(utterance, onEnd);
      }
    }, 100);
    return true;
  }

  speakWithAzure(text, lang, onStart, onEnd, onError, deviceFallback = null) {
    this.stop();
    const generation = this.audioGeneration;
    const audioContext = this.getAudioContext();
    if (!audioContext) {
      const error = new Error('Web Audio is not supported by this browser.');
      this.handleAzureSpeechError(error, generation, onStart, onEnd, onError, deviceFallback);
      return;
    }

    this.isSpeaking = true;
    const controller = new AbortController();
    this.currentAudioRequest = controller;
    let resumePromise;
    try {
      resumePromise = audioContext.state === 'suspended'
        ? audioContext.resume()
        : Promise.resolve();
    } catch (error) {
      this.handleAzureSpeechError(error, generation, onStart, onEnd, onError, deviceFallback);
      return;
    }

    this.requestAzureSpeech(text, lang, audioContext, resumePromise, controller, generation, onStart, onEnd, onError, deviceFallback);
  }

  async requestAzureSpeech(text, lang, audioContext, resumePromise, controller, generation, onStart, onEnd, onError, deviceFallback) {
    try {
      const response = await fetch('/api/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang }),
        signal: controller.signal
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `Speech service returned HTTP ${response.status}.`);
      }

      const audioData = await response.arrayBuffer();
      await resumePromise;
      if (generation !== this.audioGeneration) return;

      const audioBuffer = await audioContext.decodeAudioData(audioData);
      if (generation !== this.audioGeneration) return;

      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);
      source.onended = () => this.finishAzureSpeech(generation, onEnd);
      this.currentAudioSource = source;
      source.start();
      if (onStart) onStart();
    } catch (error) {
      if (controller.signal.aborted || generation !== this.audioGeneration) return;
      this.handleAzureSpeechError(error, generation, onStart, onEnd, onError, deviceFallback);
    }
  }

  handleAzureSpeechError(error, generation, onStart, onEnd, onError, deviceFallback) {
    if (deviceFallback && generation === this.audioGeneration) {
      console.warn('[AudioController] Azure speech unavailable; using device pronunciation:', error);
      this.speakWithDevice(deviceFallback, onStart, onEnd, onError);
      return;
    }
    console.error('[AudioController] Azure speech failed:', error);
    if (onError) onError(error);
    this.finishAzureSpeech(generation, onEnd);
  }

  finishAzureSpeech(generation, onEnd) {
    if (generation !== this.audioGeneration) return;
    this.isSpeaking = false;
    this.currentAudioSource = null;
    this.currentAudioRequest = null;
    if (onEnd) onEnd();
  }

  finishUtterance(utterance, onEnd) {
    if (this.currentUtterance !== utterance) return;
    this.isSpeaking = false;
    this.currentUtterance = null;
    if (onEnd) onEnd();
  }

  stop() {
    this.audioGeneration += 1;
    if (this.pendingSpeechTimer !== null) {
      window.clearTimeout(this.pendingSpeechTimer);
      this.pendingSpeechTimer = null;
    }
    if (this.currentAudioRequest) {
      this.currentAudioRequest.abort();
      this.currentAudioRequest = null;
    }
    if (this.currentAudioSource) {
      this.currentAudioSource.onended = null;
      try {
        this.currentAudioSource.stop();
      } catch (error) {
        console.warn('[AudioController] Could not stop audio:', error);
      }
      this.currentAudioSource = null;
    }
    if (this.synth) {
      this.synth.cancel();
      this.isSpeaking = false;
      this.currentUtterance = null;
    }
  }

  toggle(text, lang, onStart, onEnd) {
    if (this.isSpeaking) {
      this.stop();
      if (onEnd) onEnd();
    } else {
      this.speak(text, lang, onStart, onEnd);
    }
  }
}

window.audioCtrl = new AudioController();

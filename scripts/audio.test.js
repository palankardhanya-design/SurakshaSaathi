import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const audioSource = await readFile(fileURLToPath(new URL('./audio.js', import.meta.url)), 'utf8');

function createAudioController(voices, options = {}) {
  const spoken = [];
  const timers = [];
  const synthesis = {
    paused: false,
    cancel() {},
    getVoices: () => voices,
    speak: utterance => spoken.push(utterance)
  };
  class MockUtterance {
    constructor(text) {
      this.text = text;
    }
  }

  const window = {
    speechSynthesis: synthesis,
    setTimeout: callback => {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout() {}
  };
  if (options.audioContext) {
    window.AudioContext = class {
      constructor() {
        return options.audioContext;
      }
    };
  }
  const context = {
    window,
    SpeechSynthesisUtterance: MockUtterance,
    AbortController,
    console
  };
  if (options.fetch) context.fetch = options.fetch;
  vm.runInNewContext(audioSource, context);

  return {
    audioCtrl: window.audioCtrl,
    speakQueuedUtterance: () => timers.shift()(),
    spoken
  };
}

test('uses an installed Kannada voice for the localized risk label', () => {
  const kannadaVoice = { lang: 'kn-IN' };
  const { audioCtrl, speakQueuedUtterance, spoken } = createAudioController([kannadaVoice]);

  audioCtrl.speak('ಅನಿಶ್ಚಿತ ಅಪಾಯ.', 'kn');
  speakQueuedUtterance();

  assert.equal(spoken[0].text, 'ಅನಿಶ್ಚಿತ ಅಪಾಯ.');
  assert.equal(spoken[0].lang, 'kn-IN');
  assert.equal(spoken[0].voice, kannadaVoice);
  assert.equal(spoken[0].rate, 0.85);
});

test('speaks the Kannada risk label audibly while device voices are loading', () => {
  const { audioCtrl, speakQueuedUtterance, spoken } = createAudioController([]);

  audioCtrl.speak('ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ', 'kn');
  speakQueuedUtterance();

  assert.equal(spoken[0].text, 'Anumanaspada. Jagarookaragiri.');
  assert.equal(spoken[0].lang, 'en-IN');
});

test('speaks the Telugu risk label when Azure is unavailable', () => {
  const englishVoice = { lang: 'en-US' };
  const { audioCtrl, speakQueuedUtterance, spoken } = createAudioController([englishVoice]);

  audioCtrl.speak('అధిక ప్రమాదం.', 'te');
  speakQueuedUtterance();

  assert.equal(spoken[0].text, 'Adhika pramadam.');
  assert.equal(spoken[0].lang, 'en-IN');
  assert.equal(spoken[0].voice, englishVoice);
});

test('uses the Azure Kannada neural audio when no Kannada device voice exists', async () => {
  let audioStarted = false;
  const audioContext = {
    state: 'running',
    destination: {},
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({
      connect() {},
      start() {
        audioStarted = true;
      },
      stop() {}
    })
  };
  let requestBody;
  const { audioCtrl, spoken } = createAudioController([{ lang: 'en-US' }], {
    audioContext,
    fetch: async (_url, request) => {
      requestBody = JSON.parse(request.body);
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(4)
      };
    }
  });

  audioCtrl.speak('ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ', 'kn');
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(requestBody, { text: 'ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ', language: 'kn' });
  assert.equal(audioStarted, true);
  assert.equal(spoken.length, 0);
});

test('uses a romanized Kannada fallback when Azure speech is unavailable', async () => {
  const audioContext = {
    state: 'running',
    destination: {},
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({ connect() {}, start() {}, stop() {} })
  };
  const { audioCtrl, speakQueuedUtterance, spoken } = createAudioController([{ lang: 'en-US' }], {
    audioContext,
    fetch: async () => ({
      ok: false,
      json: async () => ({ error: 'Azure Speech is not configured.' })
    })
  });

  audioCtrl.speak('ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ', 'kn');
  await new Promise(resolve => setImmediate(resolve));
  speakQueuedUtterance();

  assert.equal(spoken[0].text, 'Anumanaspada. Jagarookaragiri.');
  assert.equal(spoken[0].lang, 'en-IN');
  assert.equal(spoken[0].voice.lang, 'en-US');
});

test('uses the requested Kannada uncertain-risk wording', () => {
  const englishVoice = { lang: 'en-US' };
  const { audioCtrl, speakQueuedUtterance, spoken } = createAudioController([englishVoice]);

  audioCtrl.speak('ಅನುಮಾನಾಸ್ಪದ: ಜಾಗರೂಕರಾಗಿರಿ', 'kn');
  speakQueuedUtterance();

  assert.equal(spoken[0].text, 'Anumanaspada. Jagarookaragiri.');
  assert.equal(spoken[0].lang, 'en-IN');
  assert.equal(spoken[0].voice, englishVoice);
});

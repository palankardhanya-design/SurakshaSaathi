import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAzureSpeechHandler } from './azure-speech.js';

const originalFetch = globalThis.fetch;

async function withSpeechServer(config, run) {
  const server = createServer(createAzureSpeechHandler(config));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

test('returns Azure-generated Kannada audio without exposing the key', async () => {
  let azureRequest;
  globalThis.fetch = async (url, options) => {
    azureRequest = { url, options };
    return new Response(Uint8Array.from([73, 68, 51]), { status: 200 });
  };

  try {
    await withSpeechServer({ key: 'server-only-key', region: 'eastus' }, async url => {
      const response = await originalFetch(`${url}/api/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Risk <alert>', language: 'kn' })
      });

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'audio/mpeg');
      assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [73, 68, 51]);
      assert.equal(azureRequest.url, 'https://eastus.tts.speech.microsoft.com/cognitiveservices/v1');
      assert.equal(azureRequest.options.headers['Ocp-Apim-Subscription-Key'], 'server-only-key');
      assert.match(azureRequest.options.body, /kn-IN-SapnaNeural/);
      assert.match(azureRequest.options.body, /<prosody rate="-10%">/);
      assert.ok(azureRequest.options.body.includes('&lt;alert&gt;'));
      assert.equal(response.headers.get('Ocp-Apim-Subscription-Key'), null);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('selects the supported Telugu neural voice', async () => {
  let ssml = '';
  globalThis.fetch = async (_url, options) => {
    ssml = options.body;
    return new Response(Uint8Array.from([73, 68, 51]), { status: 200 });
  };

  try {
    await withSpeechServer({ key: 'server-only-key', region: 'centralindia' }, async url => {
      const response = await originalFetch(`${url}/api/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Risk advice', language: 'te' })
      });

      assert.equal(response.status, 200);
      assert.match(ssml, /te-IN-ShrutiNeural/);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects invalid language and malformed payloads before contacting Azure', async () => {
  globalThis.fetch = async () => {
    throw new Error('Azure should not be called for invalid input.');
  };

  try {
    await withSpeechServer({ key: 'server-only-key', region: 'eastus' }, async url => {
      const invalidLanguage = await originalFetch(`${url}/api/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'hello', language: 'xx' })
      });
      assert.equal(invalidLanguage.status, 400);

      const invalidBody = await originalFetch(`${url}/api/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'null'
      });
      assert.equal(invalidBody.status, 400);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports missing Azure configuration without making an upstream request', async () => {
  await withSpeechServer({}, async url => {
    const response = await originalFetch(`${url}/api/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'नमस्कार', language: 'te' })
    });

    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /not configured/);
  });
});

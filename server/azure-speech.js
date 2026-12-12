const MAX_BODY_BYTES = 16 * 1024;
const MAX_TEXT_LENGTH = 5000;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 1000;
const requestCounts = new Map();
const VOICES = {
  te: { locale: 'te-IN', name: 'te-IN-ShrutiNeural' },
  kn: { locale: 'kn-IN', name: 'kn-IN-SapnaNeural' }
};

function sendJson(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(value));
}

function isRateLimited(req) {
  const now = Date.now();
  for (const [ip, entry] of requestCounts) {
    if (entry.resetAt <= now) requestCounts.delete(ip);
  }

  const ip = req.socket.remoteAddress || 'unknown';
  const entry = requestCounts.get(ip);
  if (!entry || entry.resetAt <= now) {
    requestCounts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_LIMIT) return true;
  entry.count += 1;
  return false;
}

function escapeXml(text) {
  return text.replace(/[<>&'"]/g, character => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;'
  })[character]);
}

export function createAzureSpeechHandler({ key = '', region = '' } = {}) {
  return (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Use POST to request speech.' });
    }

    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host) {
          return sendJson(res, 403, { error: 'Cross-origin speech requests are not allowed.' });
        }
      } catch {
        return sendJson(res, 403, { error: 'Invalid request origin.' });
      }
    }
    if (isRateLimited(req)) {
      return sendJson(res, 429, { error: 'Too many speech requests. Please wait a moment.' });
    }
    if (!key.trim() || !/^[a-z0-9-]+$/i.test(region)) {
      return sendJson(res, 503, { error: 'Azure Speech is not configured on the server.' });
    }

    const chunks = [];
    let bodyBytes = 0;
    let bodyTooLarge = false;
    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        bodyTooLarge = true;
        if (!res.headersSent) sendJson(res, 413, { error: 'Speech text is too large.' });
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (bodyTooLarge || res.writableEnded) return;

      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return sendJson(res, 400, { error: 'Request must contain valid JSON.' });
      }

      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return sendJson(res, 400, { error: 'Request must be a JSON object.' });
      }

      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      const voice = Object.hasOwn(VOICES, payload.language) ? VOICES[payload.language] : null;
      if (!voice || !text || text.length > MAX_TEXT_LENGTH) {
        return sendJson(res, 400, { error: 'Provide non-empty Telugu or Kannada speech text.' });
      }

      const ssml = `<speak version="1.0" xml:lang="${voice.locale}"><voice name="${voice.name}"><prosody rate="-10%">${escapeXml(text)}</prosody></voice></speak>`;
      try {
        const response = await fetch(
          `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/ssml+xml',
              'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
              'Ocp-Apim-Subscription-Key': key.trim()
            },
            body: ssml,
            signal: AbortSignal.timeout(15000)
          }
        );

        if (!response.ok) {
          console.error(`[Azure Speech] Synthesis failed with HTTP ${response.status}.`);
          return sendJson(res, 502, { error: 'Azure Speech could not generate audio. Check the service settings and try again.' });
        }

        const audio = Buffer.from(await response.arrayBuffer());
        if (audio.length === 0) {
          return sendJson(res, 502, { error: 'Azure Speech returned empty audio.' });
        }
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': audio.length,
          'Cache-Control': 'no-store'
        });
        res.end(audio);
      } catch (error) {
        const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
        console.error('[Azure Speech] Synthesis request failed:', error.message);
        sendJson(res, timedOut ? 504 : 502, {
          error: timedOut
            ? 'Azure Speech timed out. Check your connection and try again.'
            : 'Could not connect to Azure Speech. Check your connection and try again.'
        });
      }
    });
  };
}

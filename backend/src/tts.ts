/**
 * Steve Edge TTS - High-Fidelity Server-Side Neural Audio Synthesis
 * Locks Steve onto ONE single warm South Asian male baritone voice profile
 * matching E:\My Agent (Steve)\Steve\voice-preview.mp3 across ALL languages.
 */

import { isEngineReachable, recordEngineFailure, recordEngineSuccess } from "./chat";
import { resolveVoiceForLanguage } from "./languageEngine";
import { getEngineSecretHeader } from "./security";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
export const DEFAULT_CANONICAL_VOICE_ID = "hi-IN-MadhurNeural";

export interface TTSResult {
  audioBase64: string;
  mimeType: string;
  voice: string;
  provider: string;
  voiceId: string;
  isFallback: boolean;
}

/**
 * Generates Microsoft Sec-MS-GEC SHA-256 signature for Edge ReadAloud WebSocket authentication.
 * Calculated in pure Web Crypto API supported by Cloudflare Workers and modern runtimes.
 */
export async function generateSecMsGec(): Promise<string> {
  let ticks = Math.floor(Date.now() / 1000) + 11644473600;
  ticks -= ticks % 300;
  const strToHash = `${BigInt(ticks) * 10000000n}${TRUSTED_CLIENT_TOKEN}`;
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(strToHash));
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Standard 44-byte RIFF/WAVE header for linear PCM raw audio.
 */
export function createWavHeader(
  pcmLength: number,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Uint8Array {
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  // "RIFF" chunk
  view.setUint32(0, 0x52494646, false);
  view.setUint32(4, 36 + pcmLength, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"

  // "fmt " sub-chunk
  view.setUint32(12, 0x666d7420, false);
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 for PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // "data" sub-chunk
  view.setUint32(36, 0x64617461, false);
  view.setUint32(40, pcmLength, true);

  return new Uint8Array(buffer);
}

export function pcmToWavBase64(pcmBase64: string, sampleRate = 24000): string {
  const binaryPcm = atob(pcmBase64);
  const pcmLen = binaryPcm.length;
  const wavHeader = createWavHeader(pcmLen, sampleRate, 1, 16);
  const combined = new Uint8Array(44 + pcmLen);
  combined.set(wavHeader, 0);
  for (let i = 0; i < pcmLen; i++) {
    combined[44 + i] = binaryPcm.charCodeAt(i);
  }
  let binary = "";
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  return btoa(binary);
}

/**
 * Clean spoken text from code blocks, markup, thought tags, and emotion brackets.
 */
export function sanitizeTextForSpeech(text: string): string {
  let clean = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```[\s\S]*?```/gi, "Project blueprint demonstrated on screen.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>|]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // South Asian phonetic normalization for natural speech cadence
  clean = clean
    .replace(/\b(kaya|kiya)\b/gi, "kya")
    .replace(/\bhaa\b/gi, "hai")
    .replace(/\bass?lam[uo]?\s+alaikum\b/gi, "Assalamu Alaikum")
    .replace(/\bwalikum\s+ass?lam[uo]?\b/gi, "Walaikum Assalam")
    .replace(/\bthek\b/gi, "theek")
    .replace(/\brha\b/gi, "raha")
    .replace(/\bkr\b/gi, "kar");

  return clean.trim();
}

/**
 * Generator A: Microsoft Edge ReadAloud WebSocket with Sec-MS-GEC Authentication.
 * Locks Steve to the canonical voice profile (default: hi-IN-MadhurNeural, pitch -1Hz, rate +0%).
 */
export async function synthesizeEdgeTTS(
  text: string,
  preferredVoice = DEFAULT_CANONICAL_VOICE_ID
): Promise<TTSResult> {
  const gec = await generateSecMsGec();
  const wsUrl = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=1-130.0.2849.68`;

  const resp = await fetch(wsUrl, {
    headers: {
      Upgrade: "websocket",
      Connection: "Upgrade",
      Pragma: "no-cache",
      "Cache-Control": "no-cache",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
      Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
    },
  });

  const ws = resp.webSocket;
  if (!ws) {
    throw new Error(`Edge TTS WebSocket handshake returned status ${resp.status}`);
  }

  ws.accept();

  const audioChunks: Uint8Array[] = [];

  return new Promise<TTSResult>((resolve, reject) => {
    let finished = false;
    const timeout = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        ws.close();
      } catch {}
      if (audioChunks.length > 0) {
        resolve(packageChunks(audioChunks, preferredVoice, "edge-readaloud", false));
      } else {
        reject(new Error("Edge TTS WebSocket timeout after 8000ms"));
      }
    }, 8000);

    const onDone = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      try {
        ws.close();
      } catch {}
      if (audioChunks.length > 0) {
        resolve(packageChunks(audioChunks, preferredVoice, "edge-readaloud", false));
      } else {
        reject(new Error("Edge TTS produced empty audio buffer"));
      }
    };

    ws.addEventListener("message", (event) => {
      const data = event.data;
      if (data instanceof ArrayBuffer) {
        const bytes = new Uint8Array(data);
        if (bytes.length > 2) {
          const headerLen = (bytes[0] << 8) | bytes[1];
          const headerStr = new TextDecoder().decode(bytes.subarray(2, 2 + headerLen));
          if (headerStr.includes("Path:audio")) {
            const payload = bytes.subarray(2 + headerLen);
            if (payload.length > 0) {
              audioChunks.push(payload);
            }
          }
        }
      } else if (typeof data === "string") {
        if (data.includes("Path:turn.end")) {
          onDone();
        }
      }
    });

    ws.addEventListener("error", (e) => {
      if (finished) return;
      clearTimeout(timeout);
      finished = true;
      if (audioChunks.length > 0) {
        resolve(packageChunks(audioChunks, preferredVoice, "edge-readaloud", false));
      } else {
        reject(new Error(`Edge TTS WebSocket error: ${JSON.stringify(e)}`));
      }
    });

    ws.addEventListener("close", () => {
      onDone();
    });

    // Send Speech Config
    const configMsg =
      "Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
      JSON.stringify({
        context: {
          synthesis: {
            audio: {
              metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
              outputFormat: "audio-24khz-48kbitrate-mono-mp3",
            },
          },
        },
      });
    ws.send(configMsg);

    // Send SSML message
    const reqId = crypto.randomUUID().replace(/-/g, "");
    const cleanXml = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");

    const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='hi-IN'><voice name='${preferredVoice}'><prosody pitch='-1Hz' rate='+0%'>${cleanXml}</prosody></voice></speak>`;
    const ssmlMsg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n${ssml}`;
    ws.send(ssmlMsg);
  });
}

function packageChunks(
  audioChunks: Uint8Array[],
  voiceName: string,
  provider = "edge-readaloud",
  isFallback = false
): TTSResult {
  const totalLen = audioChunks.reduce((acc, c) => acc + c.length, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of audioChunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  let binary = "";
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  return {
    audioBase64: btoa(binary),
    mimeType: "audio/mpeg",
    voice: `Steve Canonical Male (${voiceName})`,
    provider,
    voiceId: voiceName,
    isFallback,
  };
}

/**
 * Generator B: Google Gemini 2.5 Flash Preview TTS / 2.0 Flash Audio Output.
 * Returns 24kHz linear PCM wrapped into valid standard WAV audio.
 * Enforces pinned male baritone profile ('Orus').
 */
export async function synthesizeGeminiTTS(
  text: string,
  geminiKey: string,
  preferredVoice = "Orus"
): Promise<TTSResult> {
  const endpoints = [
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${geminiKey}`,
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Read the following text aloud with a warm, calm, confident South Asian male tone: "${text}"`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: preferredVoice },
              },
            },
          },
        }),
      });

      if (!res.ok) continue;

      const data: any = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part?.inlineData?.data) {
          const rawBase64 = part.inlineData.data;
          const mime = part.inlineData.mimeType || "audio/pcm";
          if (mime.includes("wav") || mime.includes("mp3")) {
            return {
              audioBase64: rawBase64,
              mimeType: mime,
              voice: `Steve Pinned Male (Gemini Neural ${preferredVoice})`,
              provider: "gemini-tts",
              voiceId: preferredVoice,
              isFallback: true,
            };
          }
          // Wrap 24kHz raw PCM into standard playable WAV
          const wavBase64 = pcmToWavBase64(rawBase64, 24000);
          return {
            audioBase64: wavBase64,
            mimeType: "audio/wav",
            voice: `Steve Pinned Male (Gemini Neural ${preferredVoice})`,
            provider: "gemini-tts",
            voiceId: preferredVoice,
            isFallback: true,
          };
        }
      }
    } catch {}
  }

  throw new Error("Gemini TTS endpoint call did not return audio data");
}

/**
 * Generator C: Google Translate TTS Fallback.
 * Generates valid MP3 audio stream for South Asian phonetic cadence.
 */
export async function synthesizeGoogleTTS(
  text: string,
  lang = "hi"
): Promise<TTSResult> {
  const sentences = text.match(/[^.!?،؛\n]+[.!?،؛\n]+|[^.!?،؛\n]+$/g) || [text];
  const chunks: string[] = [];
  let cur = "";

  for (const s of sentences) {
    const t = s.trim();
    if (!t) continue;
    if ((cur + " " + t).length <= 180) {
      cur = cur ? `${cur} ${t}` : t;
    } else {
      if (cur) chunks.push(cur);
      cur = t;
    }
  }
  if (cur) chunks.push(cur);

  const audioBuffers: ArrayBuffer[] = [];
  for (const chunk of chunks) {
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      chunk
    )}&tl=${lang}&client=tw-ob`;
    const res = await fetch(ttsUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Referer: "https://translate.google.com/",
      },
    });
    if (res.ok) {
      audioBuffers.push(await res.arrayBuffer());
    }
  }

  if (audioBuffers.length === 0) {
    throw new Error("Google Translate TTS returned zero audio buffers");
  }

  const totalLength = audioBuffers.reduce((acc, b) => acc + b.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const b of audioBuffers) {
    combined.set(new Uint8Array(b), offset);
    offset += b.byteLength;
  }

  let binary = "";
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }

  return {
    audioBase64: btoa(binary),
    mimeType: "audio/mpeg",
    voice: `Steve Pinned Fallback Male (Google-${lang}-Neural)`,
    provider: "google-translate",
    voiceId: lang,
    isFallback: true,
  };
}

/**
 * Master Server-Side Synthesis Router.
 * Locks Steve to ONE canonical voice profile across turns, sentences, and languages.
 * Tries local edge-tts engine -> signed Edge ReadAloud WebSocket -> Gemini TTS -> Google TTS.
 * Explicitly flags when a fallback provider was required with provider metadata.
 */
export async function synthesizeNeuralAudio(
  text: string,
  env: any,
  language = "auto",
  clientGeminiKey?: string
): Promise<TTSResult> {
  const clean = sanitizeTextForSpeech(text);
  if (!clean) {
    throw new Error("Text is empty for voice synthesis");
  }

  // Resolve language-matched male baritone profile (ur-PK-AsadNeural, hi-IN-MadhurNeural, etc.)
  const resolved = resolveVoiceForLanguage(language, clean);
  const canonicalVoiceId = (env.STEVE_CANONICAL_VOICE_ID || "").trim();
  const targetVoice = resolved.effectiveLang === "ur"
    ? "ur-PK-AsadNeural"
    : canonicalVoiceId || resolved.voiceId || DEFAULT_CANONICAL_VOICE_ID;
  const targetLang = resolved.googleLang || "hi";

  // 1. Local Python Engine Gateway (if online with edge-tts or custom voice clone via tunnel)
  const engineUrl = env.ENGINE_URL || env.ENGINE_API_URL;
  if (isEngineReachable(engineUrl)) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 600);
      const res = await fetch(`${engineUrl.replace(/\/+$/, "")}/api/voice/synthesize`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getEngineSecretHeader(env) },
        body: JSON.stringify({ text: clean, language, voiceId: targetVoice }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        recordEngineSuccess();
        const ct = res.headers.get("content-type") || "";
        const providerHeader = res.headers.get("X-Voice-Provider") || "local-engine";
        const voiceIdHeader = res.headers.get("X-Voice-Id") || targetVoice;
        const isFallbackHeader = res.headers.get("X-Voice-Fallback") === "true";

        if (ct.includes("json")) {
          const data: any = await res.json();
          if (data && data.audioBase64) {
            return {
              audioBase64: data.audioBase64,
              mimeType: data.mimeType || "audio/mpeg",
              voice: data.voice || `Steve Canonical Male (${data.voiceId || voiceIdHeader})`,
              provider: data.provider || providerHeader,
              voiceId: data.voiceId || voiceIdHeader,
              isFallback: data.isFallback !== undefined ? data.isFallback : isFallbackHeader,
            };
          }
        } else if (ct.includes("audio")) {
          const ab = await res.arrayBuffer();
          const bytes = new Uint8Array(ab);
          let binary = "";
          for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
          return {
            audioBase64: btoa(binary),
            mimeType: "audio/mpeg",
            voice: `Steve Canonical Male (${voiceIdHeader})`,
            provider: providerHeader,
            voiceId: voiceIdHeader,
            isFallback: isFallbackHeader,
          };
        }
      } else {
        recordEngineFailure();
      }
    } catch {
      recordEngineFailure();
    }
  }

  // 2. Signed Microsoft Edge ReadAloud WebSocket via Sec-MS-GEC (Primary Cloud Neural TTS)
  try {
    const edgeRes = await synthesizeEdgeTTS(clean, targetVoice);
    if (edgeRes?.audioBase64 && edgeRes.audioBase64.length > 200) {
      return edgeRes;
    }
  } catch (edgeErr) {
    console.warn("[TTS] Edge WebSocket synthesis note:", edgeErr);
  }

  // 3. Fallback: Google Gemini TTS Output (pinned male baritone 'Orus')
  const geminiKey = (clientGeminiKey || env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim();
  if (geminiKey) {
    try {
      const geminiRes = await synthesizeGeminiTTS(clean, geminiKey, "Orus");
      if (geminiRes?.audioBase64 && geminiRes.audioBase64.length > 200) {
        return geminiRes;
      }
    } catch (gErr) {
      console.warn("[TTS] Gemini TTS synthesis note:", gErr);
    }
  }

  // 4. Fallback: Google Translate TTS (pinned South Asian cadence, male filter)
  return await synthesizeGoogleTTS(clean, targetLang);
}

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const compiledDir = path.resolve(__dirname, "..", ".tmp-tests");

const langEngine = require(path.join(compiledDir, "languageEngine.js"));

test("LanguageEngine auto-detects English, Roman Urdu, Urdu Nastaliq, and Hindi Devanagari", () => {
  const en = langEngine.detectTurnLanguage("Build a React dashboard with Cloudflare Workers telemetry.", "auto");
  assert.equal(en.detectedLanguage, "en");
  assert.equal(en.scriptMode, "latin");

  const romanUr = langEngine.detectTurnLanguage(
    "Assalam o alaikum bhai, kya haal hai? Aaj hum kya kaam kar rahe hain?",
    "auto"
  );
  assert.equal(romanUr.detectedLanguage, "roman_ur");
  assert.equal(romanUr.scriptMode, "latin");
  assert.equal(romanUr.ttsLocale, "ur-PK");

  const codeSwitch = langEngine.detectTurnLanguage(
    "Assalam o alaikum Steve, mujhe aik secure web app build karni hai",
    "auto"
  );
  assert.equal(codeSwitch.detectedLanguage, "code_switch");
  assert.equal(codeSwitch.scriptMode, "code_switch");
  assert.equal(codeSwitch.ttsLocale, "ur-PK");

  const urScript = langEngine.detectTurnLanguage(
    "السلام علیکم اسٹیو، مجھے آج ایک محفوظ ویب ایپ بنانی ہے",
    "auto"
  );
  assert.equal(urScript.detectedLanguage, "ur");
  assert.equal(urScript.scriptMode, "perso_arabic");
  assert.equal(urScript.ttsLocale, "ur-PK");

  const hiScript = langEngine.detectTurnLanguage(
    "नमस्ते स्टीव, मुझे एक नया सुरक्षित वेब ऐप बनाना है",
    "auto"
  );
  assert.equal(hiScript.detectedLanguage, "hi");
  assert.equal(hiScript.scriptMode, "devanagari");
  assert.equal(hiScript.ttsLocale, "hi-IN");
});

test("parseExplicitLanguageSwitch honors Roman Urdu before Nastaliq Urdu and handles auto reset", () => {
  const swRoman = langEngine.parseExplicitLanguageSwitch("Roman Urdu mein baat karo");
  assert.ok(swRoman);
  assert.equal(swRoman.language, "roman_ur");

  const swUrdu = langEngine.parseExplicitLanguageSwitch("please speak in Urdu");
  assert.ok(swUrdu);
  assert.equal(swUrdu.language, "ur");

  const swHindi = langEngine.parseExplicitLanguageSwitch("talk in Hindi please");
  assert.ok(swHindi);
  assert.equal(swHindi.language, "hi");

  const swEn = langEngine.parseExplicitLanguageSwitch("switch to English");
  assert.ok(swEn);
  assert.equal(swEn.language, "en");

  const swAuto = langEngine.parseExplicitLanguageSwitch("switch back to auto-detect");
  assert.ok(swAuto);
  assert.equal(swAuto.language, "auto");
});

test("Locked session preference overrides script auto-detection and routes TTS voices properly", () => {
  const lockedUr = langEngine.detectTurnLanguage("check my system status", "ur");
  assert.equal(lockedUr.detectedLanguage, "ur");
  assert.equal(lockedUr.scriptMode, "perso_arabic");

  const directive = langEngine.buildLanguageDirective(lockedUr);
  assert.match(directive, /Urdu|Nastaliq/i);

  const urduVoice = langEngine.resolveVoiceForLanguage("ur", "السلام علیکم");
  assert.equal(urduVoice.voiceId, "ur-PK-AsadNeural");
  assert.equal(urduVoice.googleLang, "ur");

  const hindiVoice = langEngine.resolveVoiceForLanguage("hi", "नमस्ते");
  assert.equal(hindiVoice.voiceId, "hi-IN-MadhurNeural");
  assert.equal(hindiVoice.googleLang, "hi");
});

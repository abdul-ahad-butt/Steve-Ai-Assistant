# Steve AI Assistant — Web & Voice Studio Frontend

React 19 + TypeScript + Vite + Tailwind CSS interactive frontend for **Steve: Autonomous Multimodal Polymath & Assistant**.

Hosted live on Cloudflare Pages: [https://steve-ai-assistant.pages.dev](https://steve-ai-assistant.pages.dev)

---

## 🚀 Key Features

* **Real-Time Voice & Video Studio (`VoiceRoomModal.tsx`):**
  * Full duplex hands-free voice conversation powered by Web Speech API & Edge TTS synthesis.
  * Real-time camera co-presence feed (`VisionFeed.tsx`) with cooperative hardware arbitration.
  * Canonical voice lock to Steve's warm South Asian baritone (`hi-IN-MadhurNeural`).
* **Audio-Reactive 2D/3D Canvas (`SteveAvatar.tsx` / `Steve3DCanvas.tsx`):**
  * 60 FPS real-time audio visualization using Web Audio API `AudioContext` and `AnalyserNode`.
  * Dynamic emotional responsiveness (`happy`, `focused`, `empathetic`, `excited`, `vigilant`, `calm`).
* **Dual-Brain Telemetry & Consensus Pill (`ColabBrainPill.tsx`):**
  * Live status pill in the top navigation bar displaying active Google Colab GPU server connection (`empero-ai/Qwythos-9B-Claude-Mythos-5-1M`).
  * Instant runtime URL updates with Cloudflare KV & D1 persistence without redeploying.
  * Real-time inference badge display: `🧠 STEVE CONSENSUS (Gemma-4-12B + Qwythos-9B-Mythos)`.
* **Zero-Trust Memory & Axioms View (`MemoryTab.tsx` / `LessonsTab.tsx`):**
  * Direct visual inspection of memories stored in Cloudflare D1 and autonomous lessons distilled by Steve.
* **Autonomous App & Web Project Builder (`ProjectBuilderTab.tsx`):**
  * Scaffold, write, and execute multi-file fullstack applications within safe workspace boundaries.

---

## 🛠️ Tech Stack & Directory Structure

```
frontend/
├── src/
│   ├── components/
│   │   ├── ColabBrainPill.tsx     # Dynamic Google Colab GPU tunnel manager & status pill
│   │   ├── VoiceRoomModal.tsx     # Duplex voice/video call studio & turn arbitration
│   │   ├── SteveAvatar.tsx        # 60 FPS audio-driven responsive portrait canvas
│   │   ├── Steve3DCanvas.tsx      # WebGL / Three.js perspective canvas
│   │   ├── VisionFeed.tsx         # Webcam frame capturer for multimodal vision
│   │   ├── ChatView.tsx           # SSE streaming chat interface with CoT accordions
│   │   ├── Navbar.tsx             # Header navigation & live engine status badges
│   │   ├── MemoryTab.tsx          # Cloudflare D1 persistent memory inspector
│   │   ├── LessonsTab.tsx         # Autonomous Socratic lesson inspector
│   │   ├── ProjectBuilderTab.tsx  # Sandboxed project builder
│   │   └── SettingsModal.tsx      # API key configurations & persona overrides
│   ├── hooks/
│   │   ├── useVoice.ts            # Speech synthesis, Web Speech recognition & barge-in
│   │   ├── useCamera.ts           # Video stream management with graceful release events
│   │   └── useAudioVisualizer.ts  # Web Audio API frequency analysis
│   ├── lib/
│   │   └── api.ts                 # Type-safe API client connecting to Cloudflare Edge
│   ├── App.tsx                    # Root application container & auth routing
│   └── main.tsx                   # React 19 bootstrap
├── vite.config.ts                 # Vite bundler configuration
└── tailwind.config.js             # Cyberpunk theme styling tokens
```

---

## ⚙️ Development & Local Setup

### Prerequisites
* Node.js v20.x or higher
* npm v10.x or higher

### Installation
```bash
cd frontend
npm install
```

### Local Development Server
```bash
npm run dev
```
Starts the local dev server at `http://localhost:5173`.

### Environment Configuration
The frontend automatically proxies requests to the active Cloudflare Worker edge backend or local engine. To override the backend endpoint explicitly during development, create a `.env.local` file:
```env
VITE_API_URL=http://127.0.0.1:8787
```

---

## 📦 Production Build & Deployment

### Build Command
```bash
npm run build
```
This triggers TypeScript compiler validation (`tsc -b`) and bundles the static assets into `dist/`.

### Deploying to Cloudflare Pages
Deploy directly using Wrangler:
```bash
npx wrangler pages deploy dist --project-name steve-ai-assistant
```
Or connect your GitHub repository to Cloudflare Pages for automatic deployments on push to `main` with:
* **Build command:** `npm --prefix frontend run build`
* **Build output directory:** `frontend/dist`

---

## 🛡️ Troubleshooting & Operational Notes

1. **Camera Access Error (`AbortError: Timeout starting video source`):**
   * Occurs if another tab or component holds an unyielding lock on the webcam. Steve frontend dispatches a `steve:request-camera-release` custom event and yields before re-requesting access.
2. **Audio Autoplay Blocked:**
   * Browsers restrict audio playback before user interaction. Clicking anywhere in the Voice Room unlocks the Web Audio `AudioContext`.
3. **Colab Brain Tunnel Offline:**
   * If the Colab tunnel URL changes, click the **Colab Brain** pill in the top navigation bar, paste the new `trycloudflare.com` URL, and click **Save**. Steve will immediately route requests to the new tunnel.

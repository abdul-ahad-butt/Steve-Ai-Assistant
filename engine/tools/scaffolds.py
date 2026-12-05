"""
Dynamic Project & AppSec Tool Scaffolders + Static Attachment Inspector for Steve Brain 2.
Generates multi-file web apps, Cloudflare Workers, and authorized defensive security auditors.
"""

import json
import re
from typing import Any, Dict, List, Optional


def is_app_builder_system_prompt(system_prompt: Optional[str]) -> bool:
    """Returns True when the request originates directly from App Builder code generation."""
    if not system_prompt:
        return False
    sp = system_prompt.lower()
    return (
        "steve app & web builder" in sp
        or "return only raw code blocks using" in sp
        or "```filepath:" in sp
    )


def detect_build_intent(query: str, system_prompt: Optional[str] = None) -> bool:
    """Detects whether the user is asking Steve to create/build an app, website, or tool."""
    if is_app_builder_system_prompt(system_prompt):
        return True

    q = query.strip().lower()
    explicit_build_verbs = (
        "build ", "create ", "make ", "generate ", "scaffold ", "develop ", "design ", "write an app",
        "write a tool", "code a ", "code an ",
    )
    app_nouns = (
        "chat app", "web app", "webapp", "website", "landing page", "dashboard", "portfolio",
        "tracker", "scanner", "bug scanner", "vulnerability scanner", "link scanner",
        "auditor", "saas", "kanban", "todo app", "calculator", "game", "pwa", "mobile app",
        "ecommerce", "e-commerce", "api tester", "clone", "tool which", "tool that", "tool for",
    )
    if any(v in q for v in explicit_build_verbs) and any(
        k in q for k in ("app", "site", "web", "tool", "scanner", "dashboard", "game", "page", "portal", "tracker", "ui", "extension")
    ):
        return True
    if any(n in q for n in app_nouns) and not any(
        info in q for info in ("what is ", "explain ", "compare ", "vs ", "difference between", "how does ")
    ):
        return True
    return False


def _slugify_project_name(raw: str, default: str = "steve-generated-app") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9\s\-_]", " ", raw.lower()).strip()
    stop = {"please", "build", "create", "make", "a", "an", "the", "me", "for", "which", "can", "help", "to", "just", "with", "steve"}
    tokens = [t for t in cleaned.split() if t not in stop][:4]
    slug = "-".join(tokens)
    slug = re.sub(r"-+", "-", slug).strip("-")
    return slug or default


def _build_realtime_chat_bundle() -> Dict[str, Any]:
    index_html = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>PulseChat — Real-Time Channels & Edge WebSocket</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="chat-shell">
    <aside class="sidebar">
      <div class="brand">
        <span class="dot"></span>
        <div>
          <h1>PulseChat</h1>
          <p id="connStatus">Multi-tab live sync ready</p>
        </div>
      </div>

      <div class="profile-box">
        <label for="displayName">Your Handle</label>
        <input id="displayName" type="text" maxlength="28" value="Architect" />
      </div>

      <div class="section-label">CHANNELS</div>
      <ul id="channelList" class="channel-list"></ul>

      <div class="ws-box">
        <label for="wsEndpoint">Cloudflare Worker WS URL (optional)</label>
        <div class="ws-row">
          <input id="wsEndpoint" type="url" placeholder="wss://your-worker.workers.dev/ws" />
          <button id="connectWsBtn" type="button">Connect</button>
        </div>
      </div>
    </aside>

    <main class="stage">
      <header class="stage-header">
        <div>
          <h2 id="activeChannelTitle"># general</h2>
          <span id="channelMeta" class="meta">End-to-end local + WebSocket relay</span>
        </div>
        <div class="header-actions">
          <input id="searchMessages" type="search" placeholder="Search messages..." />
          <button id="clearRoomBtn" type="button" class="ghost-btn">Clear Room</button>
        </div>
      </header>

      <section id="messageFeed" class="message-feed" aria-live="polite"></section>
      <div id="typingRow" class="typing-row"></div>

      <form id="composerForm" class="composer">
        <input id="messageInput" type="text" autocomplete="off" placeholder="Write a real-time message to this channel..." required />
        <button type="submit" class="send-btn">Send</button>
      </form>
    </main>
  </div>
  <script src="app.js"></script>
</body>
</html>
"""

    style_css = """:root {
  --bg: #070b14;
  --panel: #0e1626;
  --card: #131f35;
  --border: #1e2d4a;
  --text: #e2e8f0;
  --muted: #94a3b8;
  --accent: #10b981;
  --cyan: #06b6d4;
}
* { box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, system-ui, -apple-system, sans-serif; }
body { background: var(--bg); color: var(--text); height: 100vh; overflow: hidden; }
.chat-shell { display: grid; grid-template-columns: 270px 1fr; height: 100vh; }
.sidebar { background: var(--panel); border-right: 1px solid var(--border); padding: 16px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 10px var(--accent); }
.brand h1 { font-size: 1rem; font-weight: 700; }
.brand p { font-size: 0.72rem; color: var(--muted); }
.profile-box, .ws-box { display: flex; flex-direction: column; gap: 6px; }
.profile-box label, .ws-box label, .section-label { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 700; }
input { background: var(--bg); border: 1px solid var(--border); color: var(--text); border-radius: 8px; padding: 8px 10px; font-size: 0.85rem; outline: none; }
input:focus { border-color: var(--cyan); }
.ws-row { display: flex; gap: 6px; }
.ws-row input { flex: 1; min-width: 0; font-size: 0.75rem; }
.ws-row button, .send-btn, .ghost-btn { background: linear-gradient(135deg, var(--accent), var(--cyan)); color: #041019; border: none; border-radius: 8px; padding: 8px 12px; font-weight: 700; cursor: pointer; font-size: 0.8rem; }
.ghost-btn { background: transparent; color: var(--muted); border: 1px solid var(--border); }
.channel-list { list-style: none; display: flex; flex-direction: column; gap: 6px; }
.channel-item { padding: 9px 12px; border-radius: 8px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; color: var(--muted); font-size: 0.88rem; border: 1px solid transparent; }
.channel-item.active { background: rgba(16, 185, 129, 0.12); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.35); }
.stage { display: flex; flex-direction: column; height: 100vh; min-width: 0; }
.stage-header { padding: 14px 20px; border-bottom: 1px solid var(--border); background: rgba(14, 22, 38, 0.8); display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.stage-header h2 { font-size: 1rem; color: #f8fafc; }
.stage-header .meta { font-size: 0.75rem; color: var(--muted); }
.header-actions { display: flex; gap: 8px; align-items: center; }
.message-feed { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; }
.msg { max-width: 78%; padding: 10px 14px; border-radius: 12px; background: var(--card); border: 1px solid var(--border); }
.msg.self { align-self: flex-end; background: rgba(6, 182, 212, 0.14); border-color: rgba(6, 182, 212, 0.35); }
.msg-head { display: flex; justify-content: space-between; gap: 12px; font-size: 0.72rem; color: var(--muted); margin-bottom: 4px; }
.msg-author { font-weight: 700; color: #6ee7b7; }
.msg-body { font-size: 0.9rem; line-height: 1.45; word-break: break-word; }
.msg-actions { margin-top: 6px; display: flex; gap: 6px; }
.react-pill { font-size: 0.72rem; background: rgba(255,255,255,0.05); border: 1px solid var(--border); color: var(--muted); border-radius: 999px; padding: 2px 8px; cursor: pointer; }
.typing-row { padding: 0 20px 6px; font-size: 0.75rem; color: var(--cyan); min-height: 20px; }
.composer { padding: 14px 20px; border-top: 1px solid var(--border); background: var(--panel); display: flex; gap: 10px; }
.composer input { flex: 1; }
@media (max-width: 768px) {
  .chat-shell { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
  .sidebar { max-height: 210px; border-right: none; border-bottom: 1px solid var(--border); }
  .stage { height: calc(100vh - 210px); }
}
"""

    app_js = """(() => {
  const CHANNELS = ['general', 'engineering', 'security-ops', 'deployments'];
  const STORAGE_KEY = 'pulsechat_rooms_v1';
  const broadcast = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pulsechat_live') : null;

  let activeChannel = 'general';
  let ws = null;
  let store = loadStore();

  const channelListEl = document.getElementById('channelList');
  const feedEl = document.getElementById('messageFeed');
  const titleEl = document.getElementById('activeChannelTitle');
  const typingEl = document.getElementById('typingRow');
  const statusEl = document.getElementById('connStatus');
  const nameInput = document.getElementById('displayName');
  const searchInput = document.getElementById('searchMessages');
  const msgInput = document.getElementById('messageInput');

  function loadStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
    return {
      general: [{
        id: 'm1',
        author: 'Steve System',
        text: 'Welcome to #general. Messages sync instantly across open browser tabs via BroadcastChannel and optionally over Cloudflare Worker WebSockets.',
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        reactions: 1,
      }],
    };
  }

  function saveStore() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch {}
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function renderChannels() {
    channelListEl.innerHTML = '';
    CHANNELS.forEach(ch => {
      const li = document.createElement('li');
      li.className = 'channel-item' + (ch === activeChannel ? ' active' : '');
      const count = (store[ch] || []).length;
      li.innerHTML = '<span># ' + ch + '</span><span>' + count + '</span>';
      li.onclick = () => { activeChannel = ch; renderChannels(); renderMessages(); };
      channelListEl.appendChild(li);
    });
    titleEl.textContent = '# ' + activeChannel;
  }

  function renderMessages() {
    const q = (searchInput.value || '').trim().toLowerCase();
    const list = (store[activeChannel] || []).filter(m => !q || m.text.toLowerCase().includes(q) || m.author.toLowerCase().includes(q));
    feedEl.innerHTML = '';
    if (!list.length) {
      feedEl.innerHTML = '<p style="color:#94a3b8;font-size:0.85rem;">No messages in this channel yet. Start typing below.</p>';
      return;
    }
    const me = (nameInput.value || 'Architect').trim();
    list.forEach(m => {
      const card = document.createElement('article');
      card.className = 'msg' + (m.author === me ? ' self' : '');
      card.innerHTML =
        '<div class="msg-head"><span class="msg-author">' + escapeHtml(m.author) + '</span><span>' + escapeHtml(m.ts) + '</span></div>' +
        '<div class="msg-body">' + escapeHtml(m.text) + '</div>' +
        '<div class="msg-actions"><button type="button" class="react-pill">+1 (' + (m.reactions || 0) + ')</button></div>';
      card.querySelector('.react-pill').onclick = () => {
        m.reactions = (m.reactions || 0) + 1;
        saveStore();
        renderMessages();
      };
      feedEl.appendChild(card);
    });
    feedEl.scrollTop = feedEl.scrollHeight;
  }

  function pushMessage(channel, msg, relay = true) {
    if (!store[channel]) store[channel] = [];
    if (store[channel].some(x => x.id === msg.id)) return;
    store[channel].push(msg);
    saveStore();
    renderChannels();
    if (channel === activeChannel) renderMessages();
    if (relay && broadcast) broadcast.postMessage({ type: 'chat', channel, msg });
    if (relay && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'chat', channel, msg }));
    }
  }

  document.getElementById('composerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = msgInput.value.trim();
    if (!text) return;
    pushMessage(activeChannel, {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      author: (nameInput.value || 'Architect').trim(),
      text,
      ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      reactions: 0,
    });
    msgInput.value = '';
    typingEl.textContent = '';
  });

  msgInput.addEventListener('input', () => {
    const who = (nameInput.value || 'Architect').trim();
    if (broadcast) broadcast.postMessage({ type: 'typing', channel: activeChannel, author: who });
  });

  searchInput.addEventListener('input', renderMessages);

  document.getElementById('clearRoomBtn').onclick = () => {
    store[activeChannel] = [];
    saveStore();
    renderChannels();
    renderMessages();
  };

  document.getElementById('connectWsBtn').onclick = () => {
    const url = document.getElementById('wsEndpoint').value.trim();
    if (!url) return;
    try { if (ws) ws.close(); } catch {}
    try {
      ws = new WebSocket(url);
      statusEl.textContent = 'Connecting WebSocket...';
      ws.onopen = () => { statusEl.textContent = 'Connected to Worker WS'; };
      ws.onclose = () => { statusEl.textContent = 'WS disconnected (local sync active)'; };
      ws.onerror = () => { statusEl.textContent = 'WS error (check URL)'; };
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload.type === 'chat' && payload.msg) pushMessage(payload.channel || activeChannel, payload.msg, false);
        } catch {}
      };
    } catch {
      statusEl.textContent = 'Invalid WebSocket URL';
    }
  };

  if (broadcast) {
    broadcast.onmessage = (evt) => {
      const payload = evt.data || {};
      if (payload.type === 'chat' && payload.msg) {
        pushMessage(payload.channel || activeChannel, payload.msg, false);
      } else if (payload.type === 'typing' && payload.channel === activeChannel) {
        typingEl.textContent = payload.author + ' is typing...';
        clearTimeout(window.__pulseTypingTimer);
        window.__pulseTypingTimer = setTimeout(() => { typingEl.textContent = ''; }, 1600);
      }
    };
  }

  renderChannels();
  renderMessages();
})();
"""

    worker_js = """export class ChatRoom {
  constructor(state) {
    this.state = state;
    this.sessions = new Set();
  }
  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.sessions.add(server);
    server.addEventListener('message', (event) => {
      for (const peer of this.sessions) {
        if (peer !== server && peer.readyState === 1) {
          peer.send(event.data);
        }
      }
    });
    server.addEventListener('close', () => this.sessions.delete(server));
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const room = url.searchParams.get('room') || 'general';
      const id = env.CHAT_ROOM.idFromName(room);
      return env.CHAT_ROOM.get(id).fetch(request);
    }
    return new Response(JSON.stringify({ ok: true, service: 'PulseChat Edge Relay' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
"""

    wrangler_toml = """name = "pulsechat-edge-relay"
main = "worker.js"
compatibility_date = "2026-01-01"

[durable_objects]
bindings = [{ name = "CHAT_ROOM", class_name = "ChatRoom" }]

[[migrations]]
tag = "v1"
new_classes = ["ChatRoom"]
"""

    return {
        "projectName": "realtime-chat-app",
        "description": "PulseChat multi-channel real-time chat app with BroadcastChannel sync and Cloudflare Durable Objects WebSocket relay.",
        "stack": "vanilla",
        "files": {
            "index.html": index_html,
            "style.css": style_css,
            "app.js": app_js,
            "worker.js": worker_js,
            "wrangler.toml": wrangler_toml,
        },
        "summary": (
            "Built **PulseChat (`realtime-chat-app`)** with multi-channel switching, instant multi-tab `BroadcastChannel` synchronization, "
            "typing indicators, reactions, search, and a production `worker.js` + `wrangler.toml` Cloudflare Durable Objects WebSocket relay."
        ),
    }


def _build_link_security_scanner_bundle() -> Dict[str, Any]:
    index_html = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>LinkGuard — Authorized Web Security & Bug Audit Scanner</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="scanner-app">
    <header class="topbar">
      <div>
        <span class="badge">Authorized Defensive AppSec</span>
        <h1>LinkGuard Security &amp; Header Auditor</h1>
        <p>Inspect any authorized URL for weak security headers, CORS misconfigurations, open-redirect sinks, reflected parameters, and leaked secrets.</p>
      </div>
      <div class="score-box">
        <span class="score-label">Security Grade</span>
        <strong id="gradeValue">--</strong>
      </div>
    </header>

    <form id="scanForm" class="scan-panel">
      <div class="input-row">
        <input id="targetUrl" type="url" placeholder="https://your-authorized-target.example.com/search?next=/home&q=test" required />
        <button type="submit" id="scanBtn">Run Security Audit</button>
      </div>
      <div class="sub-row">
        <input id="proxyUrl" type="url" placeholder="Optional Worker /api/audit Proxy URL (for CORS-restricted headers)" />
        <button type="button" id="sampleBtn" class="secondary">Load Sample URL</button>
        <button type="button" id="exportJsonBtn" class="secondary">Export JSON</button>
      </div>
      <details class="raw-headers-box">
        <summary>Optional: Paste Raw HTTP Response Headers (for offline or firewall-gated targets)</summary>
        <textarea id="rawHeaders" rows="4" placeholder="HTTP/2 200&#10;content-type: text/html&#10;access-control-allow-origin: *"></textarea>
      </details>
    </form>

    <section class="summary-grid" id="summaryGrid">
      <div class="stat-card"><span>Critical / High</span><strong id="highCount">0</strong></div>
      <div class="stat-card"><span>Medium</span><strong id="medCount">0</strong></div>
      <div class="stat-card"><span>Low / Info</span><strong id="lowCount">0</strong></div>
      <div class="stat-card"><span>Checks Passed</span><strong id="passCount">0</strong></div>
    </section>

    <section class="results-section">
      <h2>Findings &amp; Remediation Checklist</h2>
      <div id="findingsList" class="findings-list">
        <p class="empty-msg">Enter an authorized target link above and click <strong>Run Security Audit</strong>.</p>
      </div>
    </section>
  </div>
  <script src="app.js"></script>
</body>
</html>
"""

    style_css = """:root {
  --bg: #050914;
  --panel: #0c1324;
  --card: #111b31;
  --border: #1f2e4d;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --emerald: #10b981;
  --amber: #f59e0b;
  --red: #ef4444;
  --cyan: #06b6d4;
}
* { box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, system-ui, -apple-system, sans-serif; }
body { background: var(--bg); color: var(--text); padding: 20px; line-height: 1.5; }
.scanner-app { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.topbar { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 20px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.badge { display: inline-block; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em; padding: 3px 10px; border-radius: 999px; background: rgba(16, 185, 129, 0.14); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); margin-bottom: 8px; }
.topbar h1 { font-size: 1.35rem; font-weight: 800; }
.topbar p { font-size: 0.85rem; color: var(--muted); max-width: 650px; }
.score-box { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 12px 20px; text-align: center; min-width: 115px; }
.score-label { display: block; font-size: 0.7rem; text-transform: uppercase; color: var(--muted); }
.score-box strong { font-size: 1.9rem; color: var(--cyan); }
.scan-panel { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.input-row, .sub-row { display: flex; gap: 10px; flex-wrap: wrap; }
input, textarea { background: var(--bg); border: 1px solid var(--border); color: var(--text); border-radius: 10px; padding: 10px 12px; font-size: 0.86rem; outline: none; }
input:focus, textarea:focus { border-color: var(--cyan); }
.input-row input { flex: 1; min-width: 220px; }
.sub-row input { flex: 1; min-width: 220px; font-size: 0.8rem; }
button { background: linear-gradient(135deg, var(--emerald), var(--cyan)); color: #031317; font-weight: 800; border: none; border-radius: 10px; padding: 10px 16px; cursor: pointer; font-size: 0.85rem; }
button.secondary { background: var(--card); color: var(--text); border: 1px solid var(--border); font-weight: 600; }
.raw-headers-box summary { cursor: pointer; font-size: 0.78rem; color: var(--muted); }
.raw-headers-box textarea { width: 100%; margin-top: 8px; font-family: ui-monospace, monospace; font-size: 0.78rem; }
.summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.stat-card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.stat-card span { display: block; font-size: 0.75rem; color: var(--muted); }
.stat-card strong { font-size: 1.5rem; font-weight: 800; }
.results-section { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 18px; }
.results-section h2 { font-size: 1rem; margin-bottom: 12px; }
.findings-list { display: flex; flex-direction: column; gap: 10px; }
.finding { background: var(--card); border: 1px solid var(--border); border-left-width: 4px; border-radius: 10px; padding: 12px 14px; }
.finding.high { border-left-color: var(--red); }
.finding.medium { border-left-color: var(--amber); }
.finding.pass { border-left-color: var(--emerald); }
.finding.info { border-left-color: var(--cyan); }
.finding-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
.sev { font-size: 0.7rem; font-weight: 800; text-transform: uppercase; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.06); }
.finding p { font-size: 0.84rem; color: var(--muted); }
.finding code { display: inline-block; margin-top: 6px; font-size: 0.76rem; background: var(--bg); padding: 4px 8px; border-radius: 6px; color: #a5f3fc; word-break: break-all; }
.empty-msg { color: var(--muted); font-size: 0.88rem; }
"""

    app_js = """(() => {
  const REQUIRED_HEADERS = [
    { key: 'content-security-policy', sev: 'high', title: 'Content-Security-Policy (CSP)', fix: "Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'" },
    { key: 'strict-transport-security', sev: 'high', title: 'HTTP Strict Transport Security (HSTS)', fix: 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload' },
    { key: 'x-frame-options', sev: 'medium', title: 'X-Frame-Options (Clickjacking Defense)', fix: 'X-Frame-Options: DENY' },
    { key: 'x-content-type-options', sev: 'medium', title: 'X-Content-Type-Options', fix: 'X-Content-Type-Options: nosniff' },
    { key: 'referrer-policy', sev: 'info', title: 'Referrer-Policy', fix: 'Referrer-Policy: strict-origin-when-cross-origin' },
    { key: 'permissions-policy', sev: 'info', title: 'Permissions-Policy', fix: 'Permissions-Policy: geolocation=(), camera=(), microphone=()' },
  ];

  const REDIRECT_PARAMS = ['next', 'url', 'redirect', 'redirect_uri', 'return', 'returnto', 'dest', 'target'];
  const SECRET_KEY_PARAMS = ['token', 'apikey', 'api_key', 'secret', 'password', 'passwd', 'auth', 'jwt'];

  let lastReport = null;

  function parseRawHeaders(text) {
    const map = {};
    String(text || '').split(/\\r?\\n/).forEach(line => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim().toLowerCase();
        const v = line.slice(idx + 1).trim();
        if (k) map[k] = v;
      }
    });
    return map;
  }

  function analyzeUrlStructure(rawUrl) {
    const urlFindings = [];
    const parsed = new URL(rawUrl);

    if (parsed.protocol !== 'https:') {
      urlFindings.push({
        sev: 'high',
        title: 'Insecure Transport Protocol (' + parsed.protocol + ')',
        detail: 'Target URL does not enforce TLS encryption, exposing traffic to passive interception.',
        fix: 'Redirect all HTTP traffic permanently (301) to HTTPS.'
      });
    } else {
      urlFindings.push({
        sev: 'pass',
        title: 'HTTPS Transport Active',
        detail: 'Target endpoint enforces encrypted HTTPS transport.',
        fix: ''
      });
    }

    for (const [param, val] of parsed.searchParams.entries()) {
      const pLower = param.toLowerCase();
      if (REDIRECT_PARAMS.includes(pLower)) {
        const externalTarget = /^https?:\\/\\//i.test(val) || val.startsWith('//');
        urlFindings.push({
          sev: externalTarget ? 'high' : 'medium',
          title: 'Potential Open-Redirect Parameter: ' + param,
          detail: 'Query parameter "' + param + '" passes navigation destinations. Validate against an allowlist of relative paths or owned origins.',
          fix: 'Enforce strict relative path validation before redirecting.'
        });
      }
      if (SECRET_KEY_PARAMS.includes(pLower) && val) {
        urlFindings.push({
          sev: 'high',
          title: 'Sensitive Credential / Token in URL Query: ' + param,
          detail: 'URL query strings are logged in proxies, browser history, and Referer headers.',
          fix: 'Move credentials to Authorization headers or HttpOnly cookies.'
        });
      }
      if (/[<>\\"']/.test(val)) {
        urlFindings.push({
          sev: 'medium',
          title: 'Unencoded Special Characters in Parameter: ' + param,
          detail: 'Verify server and client output escaping to protect against reflected XSS.',
          fix: 'Apply context-aware HTML/URL output encoding.'
        });
      }
    }
    return urlFindings;
  }

  function analyzeHeadersMap(headersMap, note) {
    const findings = [];
    const keys = Object.keys(headersMap);
    if (!keys.length) {
      findings.push({
        sev: 'info',
        title: 'Live Browser Header Read Blocked by CORS',
        detail: note || 'Provide a Worker /api/audit proxy URL or paste raw headers above to verify full HTTP response headers.',
        fix: 'Deploy worker.js from this project and paste its URL into the Proxy field.'
      });
      return findings;
    }

    REQUIRED_HEADERS.forEach(spec => {
      if (headersMap[spec.key]) {
        findings.push({
          sev: 'pass',
          title: spec.title + ' Present',
          detail: headersMap[spec.key],
          fix: ''
        });
      } else {
        findings.push({
          sev: spec.sev,
          title: 'Missing ' + spec.title,
          detail: 'Response omitted recommended defensive header ' + spec.key + '.',
          fix: spec.fix
        });
      }
    });

    const acao = headersMap['access-control-allow-origin'];
    const acac = headersMap['access-control-allow-credentials'];
    if (acao === '*' && String(acac).toLowerCase() === 'true') {
      findings.push({
        sev: 'high',
        title: 'Dangerous CORS Wildcard + Credentials Configuration',
        detail: 'Allowing credentials with wildcard/reflected origins exposes authenticated responses cross-origin.',
        fix: 'Restrict Access-Control-Allow-Origin to an exact static domain allowlist.'
      });
    }
    return findings;
  }

  function renderReport(targetUrl, findings) {
    let high = 0, med = 0, low = 0, pass = 0;
    const container = document.getElementById('findingsList');
    container.innerHTML = '';

    findings.forEach(f => {
      if (f.sev === 'high') high++;
      else if (f.sev === 'medium') med++;
      else if (f.sev === 'pass') pass++;
      else low++;

      const el = document.createElement('div');
      el.className = 'finding ' + f.sev;
      el.innerHTML =
        '<div class="finding-top"><strong>' + f.title.replace(/</g, '&lt;') + '</strong><span class="sev">' + f.sev + '</span></div>' +
        '<p>' + f.detail.replace(/</g, '&lt;') + '</p>' +
        (f.fix ? '<code>Remediation: ' + f.fix.replace(/</g, '&lt;') + '</code>' : '');
      container.appendChild(el);
    });

    document.getElementById('highCount').textContent = String(high);
    document.getElementById('medCount').textContent = String(med);
    document.getElementById('lowCount').textContent = String(low);
    document.getElementById('passCount').textContent = String(pass);

    const score = Math.max(0, 100 - high * 22 - med * 10 - low * 3);
    const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 45 ? 'D' : 'F';
    document.getElementById('gradeValue').textContent = grade + ' (' + score + ')';
    lastReport = { scannedAt: new Date().toISOString(), targetUrl, grade, score, findings };
  }

  document.getElementById('scanForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const targetUrl = document.getElementById('targetUrl').value.trim();
    const proxyUrl = document.getElementById('proxyUrl').value.trim();
    const rawHeadersText = document.getElementById('rawHeaders').value.trim();
    const scanBtn = document.getElementById('scanBtn');
    scanBtn.disabled = true;
    scanBtn.textContent = 'Scanning...';

    try {
      const urlFindings = analyzeUrlStructure(targetUrl);
      let headersMap = rawHeadersText ? parseRawHeaders(rawHeadersText) : {};
      let headerNote = '';

      if (!Object.keys(headersMap).length && proxyUrl) {
        const res = await fetch(proxyUrl + '?url=' + encodeURIComponent(targetUrl));
        const data = await res.json();
        if (data && data.headers) headersMap = data.headers;
      } else if (!Object.keys(headersMap).length) {
        try {
          const res = await fetch(targetUrl, { method: 'HEAD' });
          res.headers.forEach((v, k) => { headersMap[k.toLowerCase()] = v; });
          if (!Object.keys(headersMap).length) {
            headerNote = 'Browser isolated readable headers via Fetch CORS policy. Use Worker proxy or paste raw headers for full inspection.';
          }
        } catch (err) {
          headerNote = 'Direct browser fetch blocked by CORS (' + (err && err.message ? err.message : 'cross-origin') + '). URL & parameter security checks still completed.';
        }
      }

      const headerFindings = analyzeHeadersMap(headersMap, headerNote);
      renderReport(targetUrl, [...urlFindings, ...headerFindings]);
    } catch (err) {
      renderReport(targetUrl, [{
        sev: 'high',
        title: 'Invalid URL',
        detail: err && err.message ? err.message : 'Provide a valid http(s):// URL.',
        fix: 'Include protocol prefix e.g. https://example.com'
      }]);
    } finally {
      scanBtn.disabled = false;
      scanBtn.textContent = 'Run Security Audit';
    }
  });

  document.getElementById('sampleBtn').onclick = () => {
    document.getElementById('targetUrl').value = 'http://app.example.com/login?next=https://external.example&token=demo_leak_123';
    document.getElementById('rawHeaders').value = 'HTTP/1.1 200 OK\\ncontent-type: text/html\\nx-content-type-options: nosniff\\naccess-control-allow-origin: *\\naccess-control-allow-credentials: true';
  };

  document.getElementById('exportJsonBtn').onclick = () => {
    if (!lastReport) return;
    const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'linkguard-security-report.json';
    a.click();
  };
})();
"""

    worker_js = """export default {
  async fetch(request) {
    const reqUrl = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }
    const target = reqUrl.searchParams.get('url');
    if (!target || !/^https?:\\/\\//i.test(target)) {
      return Response.json({ error: 'Valid ?url=https://... query required' }, { status: 400 });
    }
    try {
      const upstream = await fetch(target, { method: 'HEAD', redirect: 'manual' });
      const headers = {};
      upstream.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      return Response.json(
        { ok: true, status: upstream.status, target, headers },
        { headers: { 'Access-Control-Allow-Origin': '*' } }
      );
    } catch (err) {
      return Response.json(
        { ok: false, error: err?.message || 'Fetch failed' },
        { status: 502, headers: { 'Access-Control-Allow-Origin': '*' } }
      );
    }
  },
};
"""

    auditor_py = """#!/usr/bin/env python3
\"\"\"Authorized Passive Link & HTTP Security Header Auditor (CLI companion).\"\"\"
import json
import sys
import urllib.request
from urllib.parse import urlparse, parse_qs

SECURITY_HEADERS = [
    "content-security-policy",
    "strict-transport-security",
    "x-frame-options",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
]

def audit_link(target_url: str) -> dict:
    parsed = urlparse(target_url)
    report = {"target": target_url, "scheme": parsed.scheme, "query_params": list(parse_qs(parsed.query).keys()), "missing_headers": [], "present_headers": {}}
    req = urllib.request.Request(target_url, method="HEAD", headers={"User-Agent": "LinkGuard-Auditor/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        hdrs = {k.lower(): v for k, v in resp.headers.items()}
        for h in SECURITY_HEADERS:
            if h in hdrs:
                report["present_headers"][h] = hdrs[h]
            else:
                report["missing_headers"].append(h)
    return report

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python auditor.py <https://authorized-target>")
        sys.exit(1)
    print(json.dumps(audit_link(sys.argv[1]), indent=2))
"""

    return {
        "projectName": "web-bug-link-scanner",
        "description": "LinkGuard authorized passive web security & bug-bounty link/header auditing workspace with Cloudflare Worker header proxy.",
        "stack": "vanilla",
        "files": {
            "index.html": index_html,
            "style.css": style_css,
            "app.js": app_js,
            "worker.js": worker_js,
            "auditor.py": auditor_py,
        },
        "summary": (
            "Built **LinkGuard (`web-bug-link-scanner`)**, an authorized AppSec auditing suite that inspects target URLs for TLS enforcement, "
            "open-redirect parameters, leaked URL credentials, CORS wildcard+credentials bugs, and missing security headers (CSP, HSTS, X-Frame-Options), "
            "backed by an edge `worker.js` header-inspection proxy and `auditor.py` CLI."
        ),
    }


def _build_generic_dynamic_bundle(query: str) -> Dict[str, Any]:
    clean_q = re.sub(r"\s+", " ", query.strip())
    slug = _slugify_project_name(clean_q, "steve-web-workspace")
    display_title = " ".join(w.capitalize() for w in slug.split("-")[:4]) or "Steve Workspace App"
    summary_text = clean_q[:160] + ("..." if len(clean_q) > 160 else "")

    index_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>{display_title}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="app-container">
    <header class="hero-bar">
      <div>
        <span class="tag">Production Workspace</span>
        <h1>{display_title}</h1>
        <p class="subtitle">{summary_text.replace('<', '&lt;').replace('>', '&gt;')}</p>
      </div>
      <div class="kpi-pill">
        <span>Active Entries</span>
        <strong id="entryTotal">0</strong>
      </div>
    </header>

    <form id="createForm" class="control-bar">
      <input id="entryTitle" type="text" placeholder="Add new item or task for {display_title}..." required />
      <select id="entryCategory">
        <option value="Core">Core</option>
        <option value="Priority">Priority</option>
        <option value="Review">Review</option>
      </select>
      <button type="submit">Add Entry</button>
    </form>

    <div class="toolbar">
      <input id="filterInput" type="search" placeholder="Filter entries..." />
      <button id="exportBtn" type="button" class="ghost">Export JSON</button>
    </div>

    <div id="recordsGrid" class="records-grid"></div>
  </div>
  <script src="app.js"></script>
</body>
</html>
"""

    style_css = """:root {
  --bg: #070b14;
  --panel: #0f172a;
  --card: #141f38;
  --border: #1e293b;
  --text: #f8fafc;
  --muted: #94a3b8;
  --accent: #10b981;
  --cyan: #06b6d4;
}
* { box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, system-ui, -apple-system, sans-serif; }
body { background: var(--bg); color: var(--text); padding: 20px; }
.app-container { max-width: 900px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.hero-bar { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 20px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.tag { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em; padding: 3px 10px; border-radius: 999px; background: rgba(6, 182, 212, 0.14); color: #67e8f9; border: 1px solid rgba(6, 182, 212, 0.35); display: inline-block; margin-bottom: 8px; }
.hero-bar h1 { font-size: 1.4rem; }
.subtitle { color: var(--muted); font-size: 0.85rem; margin-top: 4px; }
.kpi-pill { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 10px 18px; text-align: center; }
.kpi-pill span { display: block; font-size: 0.7rem; color: var(--muted); }
.kpi-pill strong { font-size: 1.5rem; color: var(--accent); }
.control-bar, .toolbar { display: flex; gap: 10px; flex-wrap: wrap; }
input, select { background: var(--panel); border: 1px solid var(--border); color: var(--text); border-radius: 10px; padding: 10px 12px; font-size: 0.88rem; }
.control-bar input, .toolbar input { flex: 1; min-width: 200px; }
button { background: linear-gradient(135deg, var(--accent), var(--cyan)); color: #041319; font-weight: 700; border: none; border-radius: 10px; padding: 10px 16px; cursor: pointer; }
button.ghost { background: var(--panel); color: var(--text); border: 1px solid var(--border); }
.records-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.record-card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
.record-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; color: var(--cyan); }
.del-btn { background: transparent; color: #f87171; padding: 2px 6px; font-size: 0.75rem; }
"""

    app_js = f"""(() => {{
  const KEY = 'steve_app_{slug.replace("-", "_")}_v1';
  let entries = [];
  try {{
    entries = JSON.parse(localStorage.getItem(KEY) || 'null') || [
      {{ id: 'e1', title: 'Architecture & Schema Initialized', category: 'Core', status: 'Active' }},
      {{ id: 'e2', title: 'Interactive Controls Ready', category: 'Priority', status: 'Verified' }}
    ];
  }} catch {{}}

  const gridEl = document.getElementById('recordsGrid');
  const countEl = document.getElementById('entryTotal');
  const filterEl = document.getElementById('filterInput');

  function persist() {{
    try {{ localStorage.setItem(KEY, JSON.stringify(entries)); }} catch {{}}
  }}

  function render() {{
    const q = (filterEl.value || '').trim().toLowerCase();
    const visible = entries.filter(x => !q || x.title.toLowerCase().includes(q) || x.category.toLowerCase().includes(q));
    countEl.textContent = String(entries.length);
    gridEl.innerHTML = '';
    visible.forEach(entry => {{
      const card = document.createElement('div');
      card.className = 'record-card';
      card.innerHTML =
        '<div class="record-head"><span>' + entry.category + '</span><button type="button" class="del-btn">Remove</button></div>' +
        '<strong>' + String(entry.title).replace(/</g, '&lt;') + '</strong>' +
        '<span style="font-size:0.75rem;color:#94a3b8;">Status: ' + entry.status + '</span>';
      card.querySelector('.del-btn').onclick = () => {{
        entries = entries.filter(x => x.id !== entry.id);
        persist();
        render();
      }};
      gridEl.appendChild(card);
    }});
  }}

  document.getElementById('createForm').addEventListener('submit', (e) => {{
    e.preventDefault();
    const titleEl = document.getElementById('entryTitle');
    const title = titleEl.value.trim();
    if (!title) return;
    entries.unshift({{
      id: 'e_' + Date.now(),
      title,
      category: document.getElementById('entryCategory').value,
      status: 'Active'
    }});
    titleEl.value = '';
    persist();
    render();
  }});

  filterEl.addEventListener('input', render);
  document.getElementById('exportBtn').onclick = () => {{
    const blob = new Blob([JSON.stringify(entries, null, 2)], {{ type: 'application/json' }});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '{slug}-export.json';
    a.click();
  }};

  render();
}})();
"""

    return {
        "projectName": slug,
        "description": f"Full-stack interactive workspace generated for: {summary_text}",
        "stack": "vanilla",
        "files": {
            "index.html": index_html,
            "style.css": style_css,
            "app.js": app_js,
        },
        "summary": f"Built **`{slug}`** with complete HTML/CSS/JS modules, persistent state, search filtering, and JSON export.",
    }


def _enhance_bundle_archetype(bundle: Dict[str, Any], query: str) -> Dict[str, Any]:
    """Enriches generated bundles with archetype files (Mobile PWA/Capacitor, Desktop CLI, Authorized AppSec)."""
    q_lower = query.lower()
    slug = bundle.get("projectName", "steve-app")
    files: Dict[str, str] = dict(bundle.get("files") or {})

    if any(k in q_lower for k in ("bug", "vulnerability", "vuln", "link scanner", "security scanner", "bug scanner", "url scanner", "appsec", "pentest", "header audit")):
        bundle["archetype"] = "security"
    elif any(k in q_lower for k in ("android", "apk", "mobile app", "capacitor", "pwa", "phone app")):
        bundle["archetype"] = "mobile"
        files.setdefault("manifest.json", json.dumps({
            "name": slug,
            "short_name": slug[:16],
            "start_url": "./index.html",
            "display": "standalone",
            "background_color": "#060913",
            "theme_color": "#06b6d4",
        }, indent=2))
        files.setdefault("sw.js", (
            "const CACHE = 'steve-pwa-v1';\n"
            "self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './style.css', './app.js']))));\n"
            "self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));\n"
        ))
        files.setdefault("capacitor.config.json", json.dumps({
            "appId": f"dev.steve.{re.sub(r'[^a-z0-9]', '', slug[:20]) or 'app'}",
            "appName": slug,
            "webDir": ".",
            "bundledWebRuntime": False,
        }, indent=2))
    elif any(k in q_lower for k in ("desktop", "cli tool", "powershell", "python utility", "local utility")):
        bundle["archetype"] = "desktop"
        files.setdefault("run.ps1", (
            "Write-Host 'Launching local desktop workspace...' -ForegroundColor Cyan\n"
            "if (Get-Command python -ErrorAction SilentlyContinue) { python -m http.server 4173 } else { npx --yes serve . }\n"
        ))
    else:
        bundle.setdefault("archetype", "web")

    bundle["files"] = files
    return bundle


def build_project_bundle(query: str) -> Dict[str, Any]:
    """Selects or dynamically constructs the requested full multi-file project."""
    q_lower = query.lower()
    if any(k in q_lower for k in ("chat app", "real-time chat", "realtime chat", "messaging app")):
        bundle = _build_realtime_chat_bundle()
    elif any(k in q_lower for k in ("bug", "vulnerability", "vuln", "link scanner", "security scanner", "bug scanner", "url scanner")):
        bundle = _build_link_security_scanner_bundle()
    else:
        bundle = _build_generic_dynamic_bundle(query)
    return _enhance_bundle_archetype(bundle, query)


def format_filepath_blocks(bundle: Dict[str, Any], include_tool_call: bool = False) -> str:
    """Formats a generated project either as raw ```filepath:...``` blocks or a <tool_call> handoff."""
    files: Dict[str, str] = bundle.get("files", {})
    if include_tool_call:
        tool_payload = {
            "tool": "send_to_app_builder",
            "args": {
                "projectName": bundle["projectName"],
                "description": bundle["description"],
                "stack": bundle.get("stack", "vanilla"),
                "archetype": bundle.get("archetype", "web"),
                "files": files,
            },
        }
        return (
            f"<tool_call>{json.dumps(tool_payload)}</tool_call>\n\n"
            f"{bundle['summary']}\n\n"
            f"I have created the **`{bundle['projectName']}`** project folder with **{len(files)} files** "
            f"(`{'`, `'.join(files.keys())}`) and opened it in **App Builder** so you can inspect code, preview live, save to Drive, or deploy to GitHub/Cloudflare."
        )

    blocks = [bundle["summary"], ""]
    for rel_path, content in files.items():
        blocks.append(f"```filepath:{rel_path}\n{content.rstrip()}\n```")
    return "\n\n".join(blocks)


def analyze_attached_code_or_files(query: str) -> Optional[str]:
    """Inspects attached files/code snippets inside the prompt and returns concrete security & code findings."""
    file_matches = re.findall(r"(?:Attached File|File(?:path)?):\s*([^\n\r`]+)", query, re.IGNORECASE)
    has_code_fence = "```" in query
    if not file_matches and not has_code_fence and "[visual attachment" not in query.lower():
        return None

    q_lower = query.lower()
    findings: List[str] = []

    if "eval(" in q_lower or "new function(" in q_lower:
        findings.append("**Code Injection Sink**: Avoid `eval()` / `new Function()`; replace with strict `JSON.parse()` or an allowlisted parser.")
    if "innerhtml" in q_lower or "dangerouslysetinnerhtml" in q_lower or "document.write(" in q_lower:
        findings.append("**DOM XSS Risk**: `innerHTML` / `dangerouslySetInnerHTML` renders raw markup; use `textContent` or sanitize HTML strictly before insertion.")
    if re.search(r"(api_key|secret|token|password)\s*[:=]\s*['\"][A-Za-z0-9_\-]{12,}['\"]", query, re.IGNORECASE):
        findings.append("**Hardcoded Secret Pattern**: Detected credential-like literal in snippet; move secrets into environment bindings (`env.*`) / Wrangler Secrets.")
    if "select " in q_lower and ("+ " in query or "${" in query):
        findings.append("**SQL Injection Risk**: String interpolation detected inside SQL statement; use parameterized `.prepare(...).bind(...)` queries.")
    if "http://" in q_lower and "127.0.0.1" not in q_lower and "localhost" not in q_lower:
        findings.append("**Plaintext HTTP Reference**: Upgrade `http://` endpoints to `https://` to prevent downgrade/MitM tampering.")
    if "127.0.0.1" in q_lower or "localhost" in q_lower:
        findings.append("**Loopback Exposure Note**: Direct browser calls to `127.0.0.1`/`localhost` from HTTPS origins fail CORS/Private Network Access checks; proxy through your Worker API.")

    header = "### Attached Code & File Inspection"
    if file_matches:
        unique_files = list(dict.fromkeys(m.strip() for m in file_matches))
        header += f"\nAnalyzed **{len(unique_files)} attached file(s)**: `{'`, `'.join(unique_files[:8])}`."

    if findings:
        bullets = "\n".join(f"- {f}" for f in findings)
        return f"{header}\n\n{bullets}\n\nTell me which change you want applied and I'll patch or scaffold the fix directly."

    if "[visual attachment" in q_lower:
        return (
            "### Visual & Attachment Analysis Ready\n\n"
            "I've received your attached screenshot/file context. Notice: full pixel vision weights require a multimodal model or GPU host, "
            "so if anything inside the screenshot is code, error logs, or UI copy you want patched right away, drop the key line or target file and I'll build/fix it immediately."
        )

    return f"{header}\n\nNo critical static security anti-patterns flagged in the attached excerpt. Ask what refactor, test, or feature you'd like built from it."


def format_direct_engineering_reply(query: str, vault_context: str = "") -> str:
    """Produces a direct, zero-boilerplate response grounded in the prompt and optional vault context."""
    q_clean = re.sub(r"\s+", " ", query.strip())
    vault_section = f"\n\n**Grounded Workspace Context**:\n{vault_context.strip()}" if vault_context else ""

    if any(k in q_clean.lower() for k in ("debug", "fix", "error", "bug", "exception", "530", "cors", "abort")):
        return (
            f"### Debugging Plan for: `{q_clean[:100]}`\n\n"
            "1. Reproduce the failing request or stack trace end-to-end (browser Network/Console + Worker route + upstream response status).\n"
            "2. Check boundary contracts: request timeout/AbortController signals, JSON vs SSE framing, and stale tunnel or cache keys.\n"
            "3. Paste the exact failing error payload or file snippet and I'll generate the surgical patch right away."
            f"{vault_section}"
        )

    return (
        f"### Direct Engineering Response: `{q_clean[:100]}`\n\n"
        f"Ready to act on **{q_clean[:120]}**. "
        "If you want me to scaffold a full multi-file project in **App Builder**, say e.g. *\"Build a ...\"* or switch to the App Builder tab; "
        "or paste the exact file/URL/constraints for targeted code implementation or authorized AppSec review."
        f"{vault_section}"
    )

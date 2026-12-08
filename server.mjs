// =====================================================================
//  Smart Home Dashboard — Zero-dependency HTTP-to-MQTT Bridge + Static Server
//  Works in Preview Panes, strict HTTP-only proxies, and Google Cloud Run!
//  Serves dist/ and exposes plain HTTP JSON endpoints (/api/mqtt/*) backed
//  by a real server-side MQTT 3.1.1 over WSS connection.
// =====================================================================
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const enc = new TextEncoder();
const dec = new TextDecoder();

function encodeUtf8(str) {
  const bytes = enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeRemLen(len) {
  const out = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return new Uint8Array(out);
}

function concatBytes(parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function buildPacket(firstByte, body) {
  return concatBytes([new Uint8Array([firstByte]), encodeRemLen(body.length), body]);
}

// ---------------------------------------------------------------------
//  Server-side MQTT 3.1.1 over WSS bridge
// ---------------------------------------------------------------------
const bridge = {
  ws: null,
  status: 'disconnected',
  detail: '',
  cfgKey: '',
  cfg: {
    wsUrl: 'wss://test.mosquitto.org:8081',
    prefix: 'shd-7f3a91-change-me',
    username: '',
    password: '',
  },
  connack: false,
  nextPid: 1,
  rxBuf: new Uint8Array(0),
  pingTimer: null,
  reconnectTimer: null,
  connectTimer: null,
  seq: 0,
  messages: [],
  retained: new Map(),
};

function clearBridgeTimers() {
  if (bridge.pingTimer) clearInterval(bridge.pingTimer);
  if (bridge.reconnectTimer) clearTimeout(bridge.reconnectTimer);
  if (bridge.connectTimer) clearTimeout(bridge.connectTimer);
  bridge.pingTimer = null;
  bridge.reconnectTimer = null;
  bridge.connectTimer = null;
}

function allocPid() {
  const p = bridge.nextPid;
  bridge.nextPid = p >= 65535 ? 1 : p + 1;
  return p;
}

function pushMsg(topic, payload, retain) {
  const item = { seq: ++bridge.seq, topic, payload, retain, ts: Date.now() };
  bridge.messages.push(item);
  if (bridge.messages.length > 200) bridge.messages.shift();
  if (retain) bridge.retained.set(topic, item);
}

function subscribeAll() {
  if (!bridge.ws || bridge.ws.readyState !== 1) return;
  const base = `${bridge.cfg.prefix}/room1`;
  for (const [topic, qos] of [
    [`${base}/telemetry`, 0],
    [`${base}/status`, 1],
    [`${base}/relay/state`, 1],
    [`${base}/valve/state`, 1],
    [`${base}/door/state`, 1],
    [`${base}/fan/state`, 1],
    [`${base}/rgb/state`, 1],
  ]) {
    const pid = allocPid();
    const body = concatBytes([
      new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]),
      encodeUtf8(topic),
      new Uint8Array([qos]),
    ]);
    bridge.ws.send(buildPacket(0x82, body));
  }
}

function handleMqttPacket(firstByte, body) {
  const type = firstByte >> 4;
  if (type === 2) {
    if (bridge.connectTimer) {
      clearTimeout(bridge.connectTimer);
      bridge.connectTimer = null;
    }
    const rc = body[1] ?? 255;
    if (rc === 0) {
      bridge.connack = true;
      bridge.status = 'connected';
      bridge.detail = bridge.cfg.wsUrl;
      subscribeAll();
      bridge.pingTimer = setInterval(() => {
        if (bridge.ws && bridge.ws.readyState === 1) {
          bridge.ws.send(new Uint8Array([0xc0, 0x00]));
        }
      }, 15000);
    } else {
      bridge.status = 'error';
      bridge.detail = `CONNACK error ${rc}`;
      try {
        bridge.ws?.close();
      } catch {
        // ignore
      }
    }
  } else if (type === 3) {
    const qos = (firstByte >> 1) & 3;
    const retain = (firstByte & 1) === 1;
    if (body.length < 2) return;
    const tlen = (body[0] << 8) | body[1];
    let off = 2 + tlen;
    if (off > body.length) return;
    const topic = dec.decode(body.slice(2, off));
    if (qos > 0) {
      if (off + 2 > body.length) return;
      const hi = body[off];
      const lo = body[off + 1];
      off += 2;
      if (qos === 1 && bridge.ws?.readyState === 1) {
        bridge.ws.send(new Uint8Array([0x40, 0x02, hi, lo]));
      }
    }
    const payload = dec.decode(body.slice(off));
    pushMsg(topic, payload, retain);
  }
}

function handleMqttChunk(chunk) {
  bridge.rxBuf = concatBytes([bridge.rxBuf, chunk]);
  while (bridge.rxBuf.length >= 2) {
    let mult = 1;
    let rem = 0;
    let idx = 1;
    let done = false;
    while (idx < bridge.rxBuf.length && idx <= 4) {
      const b = bridge.rxBuf[idx++];
      rem += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) {
        done = true;
        break;
      }
      mult *= 128;
    }
    if (!done || bridge.rxBuf.length < idx + rem) break;
    const first = bridge.rxBuf[0];
    const body = bridge.rxBuf.slice(idx, idx + rem);
    bridge.rxBuf = bridge.rxBuf.slice(idx + rem);
    handleMqttPacket(first, body);
  }
}

function connectBridge(force = false) {
  const key = JSON.stringify(bridge.cfg);
  if (!force && bridge.cfgKey === key && (bridge.status === 'connected' || bridge.status === 'connecting')) {
    return;
  }
  bridge.cfgKey = key;
  clearBridgeTimers();
  if (bridge.ws) {
    try {
      bridge.ws.close();
    } catch {
      // ignore
    }
    bridge.ws = null;
  }
  bridge.connack = false;
  bridge.rxBuf = new Uint8Array(0);
  bridge.messages = [];
  bridge.retained.clear();
  bridge.status = 'connecting';
  bridge.detail = bridge.cfg.wsUrl;

  let ws;
  try {
    ws = new WebSocket(bridge.cfg.wsUrl, 'mqtt');
  } catch (err) {
    bridge.status = 'error';
    bridge.detail = err instanceof Error ? err.message : String(err);
    bridge.reconnectTimer = setTimeout(() => connectBridge(true), 4000);
    return;
  }
  ws.binaryType = 'arraybuffer';
  bridge.ws = ws;

  bridge.connectTimer = setTimeout(() => {
    if (bridge.ws !== ws || bridge.connack) return;
    bridge.status = 'error';
    bridge.detail = `Timeout connecting to ${bridge.cfg.wsUrl}`;
    try {
      ws.close();
    } catch {
      // ignore
    }
  }, 7000);

  ws.onopen = () => {
    if (bridge.ws !== ws) return;
    const hasU = Boolean(bridge.cfg.username);
    const hasP = hasU && Boolean(bridge.cfg.password);
    const flags = 0x02 | (hasU ? 0x80 : 0) | (hasP ? 0x40 : 0);
    const vh = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, flags, 0x00, 0x1e]);
    const cid = `shd-srv-${Math.random().toString(16).slice(2, 10)}`;
    const parts = [vh, encodeUtf8(cid)];
    if (hasU) parts.push(encodeUtf8(bridge.cfg.username));
    if (hasP) parts.push(encodeUtf8(bridge.cfg.password));
    ws.send(buildPacket(0x10, concatBytes(parts)));
  };

  ws.onmessage = (ev) => {
    if (bridge.ws !== ws) return;
    if (ev.data instanceof ArrayBuffer) {
      handleMqttChunk(new Uint8Array(ev.data));
    }
  };

  ws.onerror = () => {
    if (bridge.ws !== ws) return;
    bridge.status = 'error';
    bridge.detail = `WebSocket error on ${bridge.cfg.wsUrl}`;
  };

  ws.onclose = () => {
    if (bridge.ws !== ws) return;
    clearBridgeTimers();
    bridge.ws = null;
    bridge.connack = false;
    if (bridge.status !== 'error') {
      bridge.status = 'disconnected';
      bridge.detail = 'Reconnecting...';
    }
    bridge.reconnectTimer = setTimeout(() => connectBridge(true), 3500);
  };
}

function publishBridge(topic, payload, qos = 0, retain = false) {
  if (!bridge.ws || bridge.ws.readyState !== 1 || !bridge.connack) return false;
  const first = 0x30 | ((qos & 1) << 1) | (retain ? 1 : 0);
  const parts = [encodeUtf8(topic)];
  if (qos > 0) {
    const pid = allocPid();
    parts.push(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]));
  }
  parts.push(enc.encode(String(payload)));
  bridge.ws.send(buildPacket(first, concatBytes(parts)));
  return true;
}

// Start default connection immediately
connectBridge(true);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 65536) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/mqtt/state' && req.method === 'GET') {
    const wsUrl = (url.searchParams.get('wsUrl') || '').trim();
    const prefix = (url.searchParams.get('prefix') || '').trim();
    const username = url.searchParams.get('username') || '';
    const password = url.searchParams.get('password') || '';

    if (wsUrl && prefix) {
      const next = { wsUrl, prefix, username, password };
      if (JSON.stringify(next) !== bridge.cfgKey) {
        bridge.cfg = next;
        connectBridge(true);
      }
    }

    const since = Number(url.searchParams.get('since') || 0);
    let msgs;
    if (since <= 0) {
      const seen = new Set();
      msgs = [];
      for (const m of bridge.retained.values()) {
        seen.add(m.seq);
        msgs.push(m);
      }
      for (const m of bridge.messages.slice(-25)) {
        if (!seen.has(m.seq)) msgs.push(m);
      }
      msgs.sort((a, b) => a.seq - b.seq);
    } else {
      msgs = bridge.messages.filter((m) => m.seq > since);
    }

    return sendJson(res, 200, {
      ok: true,
      transport: 'http-bridge',
      status: bridge.status,
      detail: bridge.detail,
      prefix: bridge.cfg.prefix,
      wsUrl: bridge.cfg.wsUrl,
      seq: bridge.seq,
      messages: msgs,
    });
  }

  if (url.pathname === '/api/mqtt/publish' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const ok = publishBridge(
        String(body.topic || ''),
        String(body.payload ?? ''),
        Number(body.qos || 0),
        Boolean(body.retain),
      );
      return sendJson(res, ok ? 200 : 503, { ok, status: bridge.status });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e instanceof Error ? e.message : 'Bad JSON' });
    }
  }

  if (url.pathname === '/api/mqtt/reconnect' && req.method === 'POST') {
    connectBridge(true);
    return sendJson(res, 200, { ok: true, status: bridge.status });
  }

  // Static file serving from dist/
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.resolve(DIST_DIR, '.' + rel);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  const target = fs.existsSync(filePath) && fs.statSync(filePath).isFile()
    ? filePath
    : path.join(DIST_DIR, 'index.html');
  const ext = path.extname(target);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
  });
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Smart Home Dashboard server listening on http://0.0.0.0:${PORT}`);
});

import type { BrokerConfig, ConnectionStatus } from '../types/smartHome';
import {
  buildConnectPacket,
  buildPingreqPacket,
  buildPubackPacket,
  buildPublishPacket,
  buildSubscribePacket,
  concatBytes,
  extractPackets,
  parsePublishPacket,
} from './mqttCodec';
import { buildTopics } from './smartHomeEngine';

export interface MqttMessageEvent {
  topic: string;
  payload: string;
  retain: boolean;
}

export interface MqttClientCallbacks {
  onStatus: (status: ConnectionStatus, detail: string, activeTransport: string) => void;
  onMessage: (msg: MqttMessageEvent) => void;
}

export class SmartHomeMqttClient {
  private ws: WebSocket | null = null;
  private rxBuf = new Uint8Array(0);
  private nextPid = 1;
  private connack = false;
  private pingTimer: number | null = null;
  private connectTimer: number | null = null;
  private pollTimer: number | null = null;
  private httpSeq = 0;
  private activeMode: 'none' | 'ws' | 'http' = 'none';
  private disposed = false;
  private config: BrokerConfig;
  private callbacks: MqttClientCallbacks;

  constructor(config: BrokerConfig, callbacks: MqttClientCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }

  private allocPid(): number {
    const pid = this.nextPid;
    this.nextPid = pid >= 65535 ? 1 : pid + 1;
    return pid;
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    if (this.connectTimer !== null) window.clearTimeout(this.connectTimer);
    if (this.pollTimer !== null) window.clearInterval(this.pollTimer);
    this.pingTimer = null;
    this.connectTimer = null;
    this.pollTimer = null;
  }

  private buildProxyWsUrl(): string | null {
    if (!this.config.proxyPath) return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${this.config.proxyPath}`;
  }

  public connect(): void {
    this.disposed = false;
    this.disconnect(true);
    this.disposed = false;

    const pref = this.config.transport;
    if (pref === 'http-bridge') {
      this.startHttpBridge();
      return;
    }

    if (pref === 'direct-wss') {
      this.connectWebSocket(this.config.wsUrl, 'direct-wss', false);
      return;
    }

    const proxyUrl = this.buildProxyWsUrl();
    if (pref === 'vite-proxy' && proxyUrl) {
      this.connectWebSocket(proxyUrl, 'vite-proxy', false);
      return;
    }

    // Auto fallback chain: Vite WS proxy -> Direct WSS -> HTTP Bridge
    if (proxyUrl) {
      this.connectWebSocket(proxyUrl, 'vite-proxy', true);
    } else {
      this.connectWebSocket(this.config.wsUrl, 'direct-wss', true);
    }
  }

  private connectWebSocket(url: string, label: string, allowFallback: boolean): void {
    if (this.disposed) return;
    this.clearTimers();
    this.activeMode = 'ws';
    this.connack = false;
    this.rxBuf = new Uint8Array(0);
    this.callbacks.onStatus('connecting', url, label);

    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.handleWsFailure(label, msg, allowFallback);
      return;
    }

    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    this.connectTimer = window.setTimeout(() => {
      if (this.ws !== ws || this.connack) return;
      try {
        ws.close();
      } catch {
        // ignore close error
      }
      this.handleWsFailure(label, `انتهت مهلة الاتصال (${url})`, allowFallback);
    }, 6000);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      const clientId = `shd-web-${Math.random().toString(16).slice(2, 10)}`;
      const packet = buildConnectPacket({
        clientId,
        username: this.config.username || undefined,
        password: this.config.password || undefined,
        keepAliveSec: 30,
      });
      ws.send(packet);
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || !(event.data instanceof ArrayBuffer)) return;
      this.rxBuf = concatBytes([this.rxBuf, new Uint8Array(event.data)]);
      const { packets, remainder } = extractPackets(this.rxBuf);
      this.rxBuf = remainder;

      for (const pkt of packets) {
        if (pkt.type === 2) {
          // CONNACK
          if (this.connectTimer !== null) {
            window.clearTimeout(this.connectTimer);
            this.connectTimer = null;
          }
          const rc = pkt.body[1] ?? 255;
          if (rc === 0) {
            this.connack = true;
            this.callbacks.onStatus('connected', url, label);
            this.subscribeDefaultTopics();
            this.pingTimer = window.setInterval(() => {
              if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(buildPingreqPacket());
              }
            }, 15000);
          } else {
            this.callbacks.onStatus('error', `رفض البروكر الاتصال (CONNACK ${rc})`, label);
            ws.close();
          }
        } else if (pkt.type === 3) {
          const pub = parsePublishPacket(pkt);
          if (!pub) continue;
          if (pub.qos === 1 && pub.packetId !== undefined && this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(buildPubackPacket(pub.packetId));
          }
          this.callbacks.onMessage({
            topic: pub.topic,
            payload: pub.payload,
            retain: pub.retain,
          });
        }
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.handleWsFailure(label, `تعذر فتح قناة WebSocket (${url})`, allowFallback);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasConnected = this.connack;
      this.clearTimers();
      this.ws = null;
      this.connack = false;
      if (this.disposed) return;
      if (wasConnected) {
        this.callbacks.onStatus('disconnected', 'انقطع الاتصال بالبروكر', label);
      }
    };
  }

  private handleWsFailure(failedLabel: string, reason: string, allowFallback: boolean): void {
    this.clearTimers();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    if (this.disposed) return;

    if (allowFallback) {
      if (failedLabel === 'vite-proxy') {
        this.connectWebSocket(this.config.wsUrl, 'direct-wss', true);
        return;
      }
      if (failedLabel === 'direct-wss') {
        this.startHttpBridge();
        return;
      }
    }

    this.callbacks.onStatus('error', reason, failedLabel);
  }

  private subscribeDefaultTopics(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const topics = buildTopics(this.config.prefix);
    const list: Array<[string, 0 | 1]> = [
      [topics.telemetry, 0],
      [topics.status, 1],
      [topics.relayState, 1],
      [topics.valveState, 1],
      [topics.doorState, 1],
      [topics.fanState, 1],
      [topics.rgbState, 1],
    ];
    for (const [topic, qos] of list) {
      this.ws.send(buildSubscribePacket(this.allocPid(), topic, qos));
    }
  }

  private startHttpBridge(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.activeMode = 'http';
    this.httpSeq = 0;
    this.callbacks.onStatus('connecting', '/api/mqtt/state', 'http-bridge');

    const poll = async () => {
      if (this.disposed || this.activeMode !== 'http') return;
      try {
        const params = new URLSearchParams({
          wsUrl: this.config.wsUrl,
          prefix: this.config.prefix,
          username: this.config.username,
          password: this.config.password,
          since: String(this.httpSeq),
        });
        const res = await fetch(`/api/mqtt/state?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          status: ConnectionStatus;
          detail: string;
          seq: number;
          messages: Array<{ seq: number; topic: string; payload: string; retain: boolean }>;
        };
        if (this.disposed) return;
        this.httpSeq = Math.max(this.httpSeq, data.seq || 0);
        this.callbacks.onStatus(data.status, data.detail || this.config.wsUrl, 'http-bridge');
        for (const msg of data.messages || []) {
          this.callbacks.onMessage({
            topic: msg.topic,
            payload: msg.payload,
            retain: Boolean(msg.retain),
          });
        }
      } catch {
        if (!this.disposed) {
          this.callbacks.onStatus(
            'error',
            'تعذر الاتصال بالبروكر عبر WebSocket أو HTTP Bridge. تأكد من الاتصال بالإنترنت أو جرّب وضع المحاكاة.',
            'http-bridge',
          );
        }
      }
    };

    void poll();
    this.pollTimer = window.setInterval(() => {
      void poll();
    }, 1200);
  }

  public async publish(
    topic: string,
    payload: string,
    options?: { qos?: 0 | 1; retain?: boolean },
  ): Promise<boolean> {
    const qos = options?.qos ?? 0;
    const retain = Boolean(options?.retain);

    if (this.activeMode === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN && this.connack) {
      const pkt = buildPublishPacket({
        topic,
        payload,
        qos,
        retain,
        packetId: qos > 0 ? this.allocPid() : undefined,
      });
      this.ws.send(pkt);
      return true;
    }

    if (this.activeMode === 'http') {
      try {
        const res = await fetch('/api/mqtt/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic, payload, qos, retain }),
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    return false;
  }

  public disconnect(silent = false): void {
    this.disposed = true;
    this.clearTimers();
    this.activeMode = 'none';
    this.connack = false;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    if (!silent) {
      this.callbacks.onStatus('disconnected', '', 'none');
    }
  }
}

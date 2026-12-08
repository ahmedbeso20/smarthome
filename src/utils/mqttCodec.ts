const enc = new TextEncoder();
const dec = new TextDecoder();

export interface ParsedMqttPacket {
  type: number;
  flags: number;
  body: Uint8Array;
}

export interface ParsedPublish {
  topic: string;
  payload: string;
  qos: number;
  retain: boolean;
  packetId?: number;
}

export function encodeUtf8(str: string): Uint8Array<ArrayBuffer> {
  const bytes = enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

export function encodeRemainingLength(len: number): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return new Uint8Array(out);
}

export function concatBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function buildPacket(firstByte: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  return concatBytes([new Uint8Array([firstByte]), encodeRemainingLength(body.length), body]);
}

export function buildConnectPacket(options: {
  clientId: string;
  username?: string;
  password?: string;
  keepAliveSec?: number;
}): Uint8Array<ArrayBuffer> {
  const hasUser = Boolean(options.username);
  const hasPass = hasUser && Boolean(options.password);
  const flags = 0x02 | (hasUser ? 0x80 : 0) | (hasPass ? 0x40 : 0);
  const keepAlive = options.keepAliveSec ?? 30;
  const variableHeader = new Uint8Array([
    0x00,
    0x04,
    0x4d, // M
    0x51, // Q
    0x54, // T
    0x54, // T
    0x04, // MQTT 3.1.1
    flags,
    (keepAlive >> 8) & 0xff,
    keepAlive & 0xff,
  ]);
  const parts: Uint8Array[] = [variableHeader, encodeUtf8(options.clientId)];
  if (hasUser && options.username) parts.push(encodeUtf8(options.username));
  if (hasPass && options.password) parts.push(encodeUtf8(options.password));
  return buildPacket(0x10, concatBytes(parts));
}

export function buildSubscribePacket(packetId: number, topic: string, qos: 0 | 1 = 0): Uint8Array<ArrayBuffer> {
  const body = concatBytes([
    new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]),
    encodeUtf8(topic),
    new Uint8Array([qos]),
  ]);
  return buildPacket(0x82, body);
}

export function buildPublishPacket(options: {
  topic: string;
  payload: string;
  qos?: 0 | 1;
  retain?: boolean;
  packetId?: number;
}): Uint8Array<ArrayBuffer> {
  const qos = options.qos ?? 0;
  const retain = Boolean(options.retain);
  const firstByte = 0x30 | ((qos & 1) << 1) | (retain ? 1 : 0);
  const parts: Uint8Array[] = [encodeUtf8(options.topic)];
  if (qos > 0) {
    const pid = options.packetId ?? 1;
    parts.push(new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]));
  }
  parts.push(enc.encode(options.payload));
  return buildPacket(firstByte, concatBytes(parts));
}

export function buildPubackPacket(packetId: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x40, 0x02, (packetId >> 8) & 0xff, packetId & 0xff]);
}

export function buildPingreqPacket(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0xc0, 0x00]);
}

export function extractPackets(buffer: Uint8Array<ArrayBuffer>): {
  packets: ParsedMqttPacket[];
  remainder: Uint8Array<ArrayBuffer>;
} {
  let cursor = buffer;
  const packets: ParsedMqttPacket[] = [];

  while (cursor.length >= 2) {
    let multiplier = 1;
    let remainingLen = 0;
    let index = 1;
    let done = false;

    while (index < cursor.length && index <= 4) {
      const byte = cursor[index++];
      remainingLen += (byte & 0x7f) * multiplier;
      if ((byte & 0x80) === 0) {
        done = true;
        break;
      }
      multiplier *= 128;
    }

    if (!done || cursor.length < index + remainingLen) {
      break;
    }

    const firstByte = cursor[0];
    const body = cursor.slice(index, index + remainingLen);
    cursor = cursor.slice(index + remainingLen);

    packets.push({
      type: firstByte >> 4,
      flags: firstByte & 0x0f,
      body,
    });
  }

  return { packets, remainder: cursor };
}

export function parsePublishPacket(packet: ParsedMqttPacket): ParsedPublish | null {
  if (packet.type !== 3 || packet.body.length < 2) return null;
  const qos = (packet.flags >> 1) & 3;
  const retain = (packet.flags & 1) === 1;
  const topicLen = (packet.body[0] << 8) | packet.body[1];
  let offset = 2 + topicLen;
  if (offset > packet.body.length) return null;

  const topic = dec.decode(packet.body.slice(2, offset));
  let packetId: number | undefined;

  if (qos > 0) {
    if (offset + 2 > packet.body.length) return null;
    packetId = (packet.body[offset] << 8) | packet.body[offset + 1];
    offset += 2;
  }

  const payload = dec.decode(packet.body.slice(offset));
  return { topic, payload, qos, retain, packetId };
}

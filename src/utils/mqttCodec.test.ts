import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConnectPacket,
  buildPublishPacket,
  buildSubscribePacket,
  concatBytes,
  extractPackets,
  parsePublishPacket,
} from './mqttCodec';

test('buildConnectPacket produces valid MQTT 3.1.1 CONNECT frame', () => {
  const pkt = buildConnectPacket({
    clientId: 'shd-test',
    username: 'u1',
    password: 'p1',
    keepAliveSec: 30,
  });
  assert.equal(pkt[0], 0x10);
  const { packets, remainder } = extractPackets(pkt);
  assert.equal(packets.length, 1);
  assert.equal(remainder.length, 0);
  assert.equal(packets[0].type, 1);
  // Protocol name "MQTT" starts at body[2..5], level 4 at body[6]
  assert.equal(packets[0].body[6], 0x04);
  // Flags: CleanSession (0x02) | User (0x80) | Pass (0x40) = 0xC2
  assert.equal(packets[0].body[7], 0xc2);
});

test('extractPackets reassembles chunked PUBLISH streams across boundaries', () => {
  const p1 = buildPublishPacket({
    topic: 'shd-demo/room1/telemetry',
    payload: '{"temp":25.4,"hum":49}',
    qos: 0,
    retain: false,
  });
  const p2 = buildPublishPacket({
    topic: 'shd-demo/room1/relay/state',
    payload: 'ON',
    qos: 1,
    retain: true,
    packetId: 42,
  });
  const stream = concatBytes([p1, p2]);

  // Split right inside the first packet
  const partA = stream.slice(0, 12);
  const partB = stream.slice(12);

  const firstPass = extractPackets(partA);
  assert.equal(firstPass.packets.length, 0);
  assert.equal(firstPass.remainder.length, 12);

  const secondPass = extractPackets(concatBytes([firstPass.remainder, partB]));
  assert.equal(secondPass.packets.length, 2);
  assert.equal(secondPass.remainder.length, 0);

  const decoded1 = parsePublishPacket(secondPass.packets[0]);
  assert.ok(decoded1);
  assert.equal(decoded1.topic, 'shd-demo/room1/telemetry');
  assert.equal(decoded1.payload, '{"temp":25.4,"hum":49}');
  assert.equal(decoded1.qos, 0);
  assert.equal(decoded1.retain, false);

  const decoded2 = parsePublishPacket(secondPass.packets[1]);
  assert.ok(decoded2);
  assert.equal(decoded2.topic, 'shd-demo/room1/relay/state');
  assert.equal(decoded2.payload, 'ON');
  assert.equal(decoded2.qos, 1);
  assert.equal(decoded2.retain, true);
  assert.equal(decoded2.packetId, 42);
});

test('buildSubscribePacket encodes QoS and packet ID accurately', () => {
  const sub = buildSubscribePacket(7, 'shd-demo/room1/status', 1);
  assert.equal(sub[0], 0x82);
  const { packets } = extractPackets(sub);
  assert.equal(packets.length, 1);
  assert.equal(packets[0].type, 8);
  assert.equal(packets[0].body[0], 0);
  assert.equal(packets[0].body[1], 7);
  assert.equal(packets[0].body[packets[0].body.length - 1], 1);
});

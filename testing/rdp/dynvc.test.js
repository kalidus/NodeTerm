'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseMcsSendData } = require('../../src/main/services/rdp-autodetect');
const {
  parseDvcPdu,
  buildDvcCreateResponse,
  handleDvcRequest,
  clearActiveDvcChannels,
  STATUS_SUCCESS,
  STATUS_NOT_SUPPORTED
} = require('../../src/main/services/rdp-dynvc');
const {
  createChannelFilterState,
  learnFromServerGcc,
  processServerFrame,
  remapClientDrdynvcFrame,
  wasmAllowsGraphicsDvc,
  CHANNEL_FLAG_FIRST
} = require('../../src/main/services/rdp-channel-filter');
const {
  isBastionSession,
  resolveIronRdpGraphics,
  isNoisyDrop,
  isInterestingDvcTimelineNote
} = require('../../src/main/services/RdpNativeBridgeService');

function buildMcsIndication(channelId, userData) {
  const lenField = userData.length < 0x80
    ? Buffer.from([userData.length])
    : Buffer.from([0x80 | ((userData.length >> 8) & 0x7f), userData.length & 0xff]);
  const mcsHdr = Buffer.concat([
    Buffer.from([
      0x02, 0xf0, 0x80, 0x68,
      0x00, 0x00,
      (channelId >> 8) & 0xff, channelId & 0xff,
      0x70
    ]),
    lenField
  ]);
  const tpktLen = 4 + mcsHdr.length + userData.length;
  const tpktHdr = Buffer.from([0x03, 0x00, (tpktLen >> 8) & 0xff, tpktLen & 0xff]);
  return Buffer.concat([tpktHdr, mcsHdr, userData]);
}

function buildScNet(ioId, channelIds) {
  const count = channelIds.length;
  const blockLen = 8 + count * 2;
  const body = Buffer.alloc(blockLen);
  body.writeUInt16LE(0x0c03, 0);
  body.writeUInt16LE(blockLen, 2);
  body.writeUInt16LE(ioId, 4);
  body.writeUInt16LE(count, 6);
  channelIds.forEach((id, i) => body.writeUInt16LE(id, 8 + i * 2));
  const tpkt = Buffer.alloc(4 + body.length);
  tpkt[0] = 0x03;
  tpkt[1] = 0x00;
  tpkt.writeUInt16BE(tpkt.length, 2);
  body.copy(tpkt, 4);
  return tpkt;
}

function buildDisplayControlCreatePdu(dvcChannelId = 0x15) {
  const nameBuf = Buffer.from('Microsoft::Windows::RDS::DisplayControl\0', 'ascii');
  const createReq = Buffer.concat([Buffer.from([0x10, dvcChannelId]), nameBuf]);
  const cpdu = Buffer.alloc(8 + createReq.length);
  cpdu.writeUInt32LE(createReq.length, 0);
  cpdu.writeUInt32LE(0x03, 4);
  createReq.copy(cpdu, 8);
  return cpdu;
}

describe('rdp-dynvc', () => {
  it('responde instantáneamente a AUDIO_PLAYBACK_DVC (gap-6994ms)', () => {
    const p = path.join(__dirname, 'frames/gap-6994ms-from-f122-43b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    assert.ok(mcs);
    assert.equal(mcs.channelId, 1001);

    const dvc = parseDvcPdu(mcs.userData);
    assert.ok(dvc);
    assert.equal(dvc.type, 'create-req');
    assert.equal(dvc.channelId, 0x12);
    assert.equal(dvc.channelName, 'AUDIO_PLAYBACK_DVC');

    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData);
    assert.ok(res.handled);
    assert.equal(res.replies.length, 1);
    assert.ok(res.note.includes('AUDIO_PLAYBACK_DVC'));

    // Verificar estructura del paquete de respuesta generado
    const reply = res.replies[0];
    const replyMcs = parseMcsSendData(reply);
    assert.ok(replyMcs);
    assert.equal(replyMcs.channelId, 1001);
    assert.equal(replyMcs.initiator, 1002);

    // CHANNEL_PDU length
    assert.equal(replyMcs.userData.readUInt32LE(0), 6); // 1 header + 1 id + 4 status
    // DVC header byte (0x10 = Create/CREATE_RSP Cmd=0x01, cbId=0) — MS-RDPEDYC
    assert.equal(replyMcs.userData[8], 0x10);
    assert.equal(replyMcs.userData[9], 0x12); // ChannelId 0x12
    assert.equal(replyMcs.userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('responde a Microsoft::Windows::RDS::Input (gap-2131ms)', () => {
    const p = path.join(__dirname, 'frames/gap-2131ms-from-f123-55b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    assert.ok(mcs);

    const dvc = parseDvcPdu(mcs.userData);
    assert.ok(dvc);
    assert.equal(dvc.channelName, 'Microsoft::Windows::RDS::Input');

    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData);
    assert.ok(res.handled);
    assert.equal(res.replies.length, 1);
  });

  it('responde a RDCamera_Device_Enumerator (gap-7876ms)', () => {
    const p = path.join(__dirname, 'frames/gap-7876ms-from-f124-51b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    assert.ok(mcs);

    const dvc = parseDvcPdu(mcs.userData);
    assert.ok(dvc);
    assert.equal(dvc.channelName, 'RDCamera_Device_Enumerator');

    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData);
    assert.ok(res.handled);
    assert.equal(res.replies.length, 1);
  });

  it('rechaza DisplayControl si WASM no declara drdynvc', () => {
    const p = path.join(__dirname, 'frames/gap-2136ms-from-f125-64b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    assert.ok(mcs);

    const dvc = parseDvcPdu(mcs.userData);
    assert.ok(dvc);
    assert.equal(dvc.channelName, 'Microsoft::Windows::RDS::DisplayControl');

    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData);
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);
    assert.equal(parseMcsSendData(res.replies[0]).userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('reenvia DisplayControl al WASM cuando allowDisplayControl', () => {
    const p = path.join(__dirname, 'frames/gap-2136ms-from-f125-64b.hex');
    const userData = fs.existsSync(p)
      ? parseMcsSendData(Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex')).userData
      : buildDisplayControlCreatePdu();
    const dvc = parseDvcPdu(userData);
    assert.ok(dvc);
    assert.equal(dvc.channelName, 'Microsoft::Windows::RDS::DisplayControl');

    const res = handleDvcRequest(1005, 1002, userData, { allowDisplayControl: true });
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.equal(res.replies.length, 0);
    assert.ok(res.note.includes('DisplayControl'));
  });

  it('reenvia EGFX Graphics al WASM cuando allowGraphics', () => {
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Graphics\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x20]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.equal(res.replies.length, 0);
    assert.ok(res.note.includes('Graphics'));
  });

  it('con allowGraphics no rechaza un CREATE fragmentado (sin FLAG_LAST)', () => {
    clearActiveDvcChannels();
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Graphics\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x21]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x01, 4); // solo FIRST: fragmento
    createReq.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.equal(res.handled, false);
    assert.equal(res.forward, false);
    assert.ok((res.note || '').includes('fragment'));
  });

  it('con allowGraphics absorbe DATA de canal sin CREATE (no llega a IronRDP)', () => {
    clearActiveDvcChannels();
    const dvc = Buffer.from([0x30, 0x2a, 0x01, 0x02, 0x03, 0x04]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 0);
    assert.ok((res.note || '').includes('unopened'));
  });

  it('con allowGraphics reenvia DATA de Graphics tras CREATE_RSP ok del WASM', () => {
    clearActiveDvcChannels();
    const opened = new Set();
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Graphics\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x2a]), nameBuf]);
    const createPdu = Buffer.alloc(8 + createReq.length);
    createPdu.writeUInt32LE(createReq.length, 0);
    createPdu.writeUInt32LE(0x03, 4);
    createReq.copy(createPdu, 8);
    const opts = { allowGraphics: true, wasmOpenedDvcChannels: opened };
    const created = handleDvcRequest(1005, 1002, createPdu, opts);
    assert.equal(created.forward, true);

    const dvc = Buffer.from([0x30, 0x2a, 0x01, 0x02, 0x03, 0x04]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);

    const pending = handleDvcRequest(1005, 1002, cpdu, opts);
    assert.ok(pending.handled);
    assert.equal(pending.forward, false);
    assert.ok((pending.note || '').includes('pending-open'));

    opened.add(0x2a);
    const res = handleDvcRequest(1005, 1002, cpdu, opts);
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.ok((res.note || '').includes('Graphics'));
  });

  it('fragmento DATA de canal sin CREATE se absorbe', () => {
    clearActiveDvcChannels();
    const dvc = Buffer.from([0x30, 0x2a, 0x01, 0x02]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(400, 0); // length anunciada > payload: fragmento
    cpdu.writeUInt32LE(0x01, 4); // solo FIRST
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.ok((res.note || '').includes('unopened'));
  });

  it('con allowGraphics absorbe DATA con channelId imposible', () => {
    clearActiveDvcChannels();
    const dvc = Buffer.from([0x32, 0x44, 0x3c, 0x43, 0x01, 0xaa, 0xbb]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.ok((res.note || '').includes('implausible'));
  });

  it('no reenvia DataCompressed al WASM (IronRDP no lo soporta)', () => {
    clearActiveDvcChannels();
    // Cmd=0x07 DataCompressed, cbId=0, ch=0x15, 3 bytes payload
    const dvc = Buffer.from([0x70, 0x15, 0xaa, 0xbb, 0xcc]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 0);
    assert.ok((res.note || '').includes('compressed-drop'));
  });

  it('reenvia DYNVC_DATA_FIRST (Cmd=0x02) de Graphics, no lo trata como CREATE_RSP', () => {
    // Header 0x24 = Cmd=DataFirst(2), Sp=1 (Length u16), cbId=0; chId=7; Length=0x06f9; payload ZGFX 0xe0
    const dvc = Buffer.from('2407f906e0240900', 'hex');
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);

    // Registrar canal Graphics (CREATE previo) + CREATE_RSP ok
    const opened = new Set([7]);
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Graphics\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x07]), nameBuf]);
    const createPdu = Buffer.alloc(8 + createReq.length);
    createPdu.writeUInt32LE(createReq.length, 0);
    createPdu.writeUInt32LE(0x03, 4);
    createReq.copy(createPdu, 8);
    const opts = { allowGraphics: true, wasmOpenedDvcChannels: opened };
    handleDvcRequest(1005, 1002, createPdu, opts);

    const parsed = parseDvcPdu(cpdu);
    assert.ok(parsed);
    assert.equal(parsed.type, 'data');
    assert.equal(parsed.cmd, 0x02);
    assert.equal(parsed.channelId, 7);
    assert.equal(parsed.totalLength, 0x06f9);
    assert.equal(parsed.data[0], 0xe0);

    const res = handleDvcRequest(1005, 1002, cpdu, opts);
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.ok((res.note || '').includes('data-first'));
    assert.ok((res.note || '').includes('Graphics'));
  });

  it('emite CREATE_RSP con Cmd=0x01 (no 0x02 DataFirst)', () => {
    const pdu = buildDvcCreateResponse(0, 0x12, STATUS_NOT_SUPPORTED);
    assert.equal(pdu[8], 0x10);
    assert.equal(pdu[9], 0x12);
    assert.equal(pdu.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('sigue rechazando AUDIO con allowDisplayControl', () => {
    const p = path.join(__dirname, 'frames/gap-6994ms-from-f122-43b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData, { allowDisplayControl: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);
    assert.equal(parseMcsSendData(res.replies[0]).userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('reenvia AUDIO_PLAYBACK_DVC cuando allowAudio', () => {
    const p = path.join(__dirname, 'frames/gap-6994ms-from-f122-43b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const mcs = parseMcsSendData(raw);
    const res = handleDvcRequest(mcs.channelId, 1002, mcs.userData, { allowAudio: true });
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.equal(res.replies.length, 0);
    assert.ok((res.note || '').includes('AUDIO'));
  });

  it('responde a DVC Capabilities Request con estructura correcta', () => {
    // DVC Caps Request V3: Cmd=0x05, Sp=0x01 (0x54), pad8=0x00, Version=0x0003, MaxDataSize, Flags
    const dvcPayload = Buffer.from('54000300333311113d0aa704', 'hex');
    const channelPdu = Buffer.alloc(8 + dvcPayload.length);
    channelPdu.writeUInt32LE(dvcPayload.length, 0);
    channelPdu.writeUInt32LE(0x03, 4);
    dvcPayload.copy(channelPdu, 8);

    const parsed = parseDvcPdu(channelPdu);
    assert.ok(parsed);
    assert.equal(parsed.type, 'caps-req');
    assert.equal(parsed.version, 3);
    assert.equal(parsed.sp, 1);

    const res = handleDvcRequest(1003, 1002, channelPdu);
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);

    const replyMcs = parseMcsSendData(res.replies[0]);
    assert.ok(replyMcs);
    assert.equal(replyMcs.userData.readUInt32LE(0), 12); // V3 len = 12
    assert.equal(replyMcs.userData[8], 0x54); // Cmd = 0x05, Sp = 1
    assert.equal(replyMcs.userData[9], 0x00); // pad8 = 0
    assert.equal(replyMcs.userData.readUInt16LE(10), 3); // Version = 3
    assert.equal(replyMcs.userData.readUInt32LE(12), 0x11113333);
  });

  it('acepta ECHO DVC y responde a ping Echo (MS-RDPEECO)', () => {
    // 1. Create REQ for "ECHO"
    const nameBuf = Buffer.from('ECHO\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x08]), nameBuf]); // Cmd=1, cbId=0, chId=8, "ECHO\0"
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);

    const resCreate = handleDvcRequest(1003, 1002, cpdu);
    assert.ok(resCreate.handled);
    assert.equal(resCreate.replies.length, 1);
    assert.ok(resCreate.note.includes('dvc-accept'));

    // 2. Data Ping on channel 8 (MS-RDPEDYC: DATA Cmd=0x03 → header 0x30)
    const pingData = Buffer.from('HEARTBEAT_TEST_123', 'ascii');
    const dataReq = Buffer.concat([Buffer.from([0x30, 0x08]), pingData]);
    const cpduData = Buffer.alloc(8 + dataReq.length);
    cpduData.writeUInt32LE(dataReq.length, 0);
    cpduData.writeUInt32LE(0x03, 4);
    dataReq.copy(cpduData, 8);

    const resData = handleDvcRequest(1003, 1002, cpduData);
    assert.ok(resData.handled);
    assert.equal(resData.replies.length, 1);
    assert.ok(resData.note.includes('dvc-echo-reply'));

    const replyMcs = parseMcsSendData(resData.replies[0]);
    assert.ok(replyMcs);
    assert.equal(replyMcs.userData[8], 0x30); // Cmd=3 DATA, cbId=0
    assert.equal(replyMcs.userData[9], 0x08); // chId=8
    assert.equal(replyMcs.userData.subarray(10).toString('ascii'), 'HEARTBEAT_TEST_123');

    // Regresión: Echo es "noisy" para logs, pero replies NO deben filtrarse en el bridge.
    assert.equal(isNoisyDrop(resData.note), true);
    assert.equal(isInterestingDvcTimelineNote(resData.note), false);
    assert.equal(resData.replies.length, 1);
  });

  it('no reenvia DynVC Cmd 0x0b al WASM (IronRDP invalid Cmd)', () => {
    clearActiveDvcChannels();
    // CHANNEL_PDU FIRST|LAST + header DVC Cmd=0x0b
    const dvc = Buffer.from([0xb0]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 0);
    assert.ok(/dvc-unsupported-cmd-drop/i.test(res.note));
    assert.match(res.note, /cmd=0xb\b/i);
  });

  it('TPKT a medias con flags FIRST|LAST no se absorbe (evita dechunkify huerfano)', () => {
    clearActiveDvcChannels();
    // Cabecera dice length=500 y FIRST|LAST, pero solo hay 20B de payload.
    const cpdu = Buffer.alloc(28, 0xab);
    cpdu.writeUInt32LE(500, 0);
    cpdu.writeUInt32LE(0x03, 4);
    cpdu[8] = 0xb0; // parecería Cmd 0x0b si se tratara como completo
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.equal(res.handled, false);
    assert.equal(res.forward, false);
    assert.ok(/dvc-fragment-passthrough/i.test(res.note));
  });

  it('responde Soft-Sync Request en local sin reenviar al WASM', () => {
    clearActiveDvcChannels();
    const dvc = Buffer.from([0x80, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const cpdu = Buffer.alloc(8 + dvc.length);
    cpdu.writeUInt32LE(dvc.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    dvc.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);
    assert.ok(/dvc-soft-sync-response/i.test(res.note));
    const mcs = parseMcsSendData(res.replies[0]);
    assert.ok(mcs);
    // CHANNEL_PDU + Soft-Sync Response Cmd=0x09
    assert.equal(mcs.userData[8], 0x90);
  });

  it('Maps DynVC por sesion: clear en A no rompe Echo replies en B', () => {
    clearActiveDvcChannels();
    const mapA = new Map();
    const mapB = new Map();

    const nameBuf = Buffer.from('ECHO\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x08]), nameBuf]);
    const cpduCreate = Buffer.alloc(8 + createReq.length);
    cpduCreate.writeUInt32LE(createReq.length, 0);
    cpduCreate.writeUInt32LE(0x03, 4);
    createReq.copy(cpduCreate, 8);

    const createA = handleDvcRequest(1003, 1002, cpduCreate, { activeDvcChannels: mapA });
    const createB = handleDvcRequest(1003, 1002, cpduCreate, { activeDvcChannels: mapB });
    assert.ok(createA.note.includes('dvc-accept'));
    assert.ok(createB.note.includes('dvc-accept'));
    assert.equal(mapA.get(8), 'ECHO');
    assert.equal(mapB.get(8), 'ECHO');

    // Simula abrir/cerrar otra pestana que vaciaba el Map global.
    mapA.clear();
    clearActiveDvcChannels();

    assert.equal(mapB.get(8), 'ECHO');

    const pingData = Buffer.from('KEEPALIVE', 'ascii');
    const dataReq = Buffer.concat([Buffer.from([0x30, 0x08]), pingData]);
    const cpduData = Buffer.alloc(8 + dataReq.length);
    cpduData.writeUInt32LE(dataReq.length, 0);
    cpduData.writeUInt32LE(0x03, 4);
    dataReq.copy(cpduData, 8);

    const pingB = handleDvcRequest(1003, 1002, cpduData, { activeDvcChannels: mapB });
    assert.ok(pingB.handled);
    assert.equal(pingB.replies.length, 1);
    assert.ok(pingB.note.includes('dvc-echo-reply'));

    // Sin mapa (sesion A ya vacia): no debe inventar reply de Echo.
    const pingA = handleDvcRequest(1003, 1002, cpduData, { activeDvcChannels: mapA });
    assert.ok(pingA.handled);
    assert.equal(pingA.replies.length, 0);
    assert.ok(/absorbed/i.test(pingA.note));
  });

  it('reenvia CAPS al WASM y responde ya al servidor (caps-quick)', () => {
    const dvcPayload = Buffer.from('54000300333311113d0aa704', 'hex');
    const channelPdu = Buffer.alloc(8 + dvcPayload.length);
    channelPdu.writeUInt32LE(dvcPayload.length, 0);
    channelPdu.writeUInt32LE(0x03, 4);
    dvcPayload.copy(channelPdu, 8);

    const res = handleDvcRequest(1003, 1002, channelPdu, { allowDisplayControl: true });
    assert.ok(res.handled);
    assert.equal(res.forward, true);
    assert.equal(res.replies.length, 1);
    assert.equal(res.capsQuickReply, true);
    assert.ok(res.note.includes('dvc-forward-caps-quick'));
  });

  it('bastionStub acepta DisplayControl/Geometry con SUCCESS local', () => {
    clearActiveDvcChannels();
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::DisplayControl\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x15]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const res = handleDvcRequest(1005, 1002, cpdu, { allowGraphics: true, bastionStub: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);
    assert.ok(res.note.includes('dvc-accept-stub'));
    assert.ok(res.note.includes('DisplayControl'));
  });

  it('bastionStub rechaza RDS::Input y Video para preservar FastPath input sin lag', () => {
    clearActiveDvcChannels();
    for (const name of [
      'Microsoft::Windows::RDS::Input',
      'Microsoft::Windows::RDS::Video::Control::v08.01'
    ]) {
      const nameBuf = Buffer.from(`${name}\0`, 'ascii');
      const createReq = Buffer.concat([Buffer.from([0x10, 0x19]), nameBuf]);
      const cpdu = Buffer.alloc(8 + createReq.length);
      cpdu.writeUInt32LE(createReq.length, 0);
      cpdu.writeUInt32LE(0x03, 4);
      createReq.copy(cpdu, 8);
      const res = handleDvcRequest(1005, 1002, cpdu, { bastionStub: true });
      assert.ok(res.handled, name);
      assert.equal(res.forward, false, name);
      assert.ok(res.note.includes('dvc-reject'), name);
      const mcs = parseMcsSendData(res.replies[0]);
      assert.equal(mcs.userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
    }
  });

  it('no reenvia al WASM el DATA de un canal ya rechazado', () => {
    clearActiveDvcChannels();
    const nameBuf = Buffer.from('RDCamera_Device_Enumerator\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x21]), nameBuf]);
    const createPdu = Buffer.alloc(8 + createReq.length);
    createPdu.writeUInt32LE(createReq.length, 0);
    createPdu.writeUInt32LE(0x03, 4);
    createReq.copy(createPdu, 8);
    handleDvcRequest(1005, 1002, createPdu, { allowGraphics: true });
    const dvc = Buffer.from([0x30, 0x21, 0x01, 0x02, 0x03, 0x04]);
    const dataPdu = Buffer.alloc(8 + dvc.length);
    dataPdu.writeUInt32LE(dvc.length, 0);
    dataPdu.writeUInt32LE(0x03, 4);
    dvc.copy(dataPdu, 8);
    const res = handleDvcRequest(1005, 1002, dataPdu, { allowGraphics: true });
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.ok((res.note || '').includes('absorbed'));
  });

  it('responde CAPS DVC en local si WASM no consume DynVC', () => {
    const dvcPayload = Buffer.from('54000300333311113d0aa704', 'hex');
    const channelPdu = Buffer.alloc(8 + dvcPayload.length);
    channelPdu.writeUInt32LE(dvcPayload.length, 0);
    channelPdu.writeUInt32LE(0x03, 4);
    dvcPayload.copy(channelPdu, 8);

    const res = handleDvcRequest(1003, 1002, channelPdu, {});
    assert.ok(res.handled);
    assert.equal(res.forward, false);
    assert.equal(res.replies.length, 1);
    assert.ok(res.note.includes('dvc-caps'));
  });

  it('conserva initiator 0, que es el que usa IronRDP con Wallix', () => {
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::DisplayControl\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x15]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);

    const res = handleDvcRequest(1005, 0, cpdu);
    const replyMcs = parseMcsSendData(res.replies[0]);
    assert.equal(replyMcs.initiator, 0);
    assert.equal(replyMcs.channelId, 1005);
  });
});

describe('drdynvc remap DisplayControl', () => {
  function injectedDrdynvcState() {
    const state = createChannelFilterState();
    state.wasmChannelNames = ['cliprdr', 'drdynvc'];
    state.clientChannelNames = ['rdpdr', 'rdpsnd', 'cliprdr', 'drdynvc'];
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005, 1006, 1007])), true);
    assert.equal(state.drdynvcChannelId, 1007);
    // Alineado por nombre: mismo ID que el servidor (ya no zip por indice WASM).
    assert.equal(state.wasmDrdynvcChannelId, 1007);
    assert.deepEqual(state.wasmAlignedServerIds, [1006, 1007]);
    return state;
  }

  it('rechaza DisplayControl en directo (IronRDP CREATE_RSP fail)', () => {
    const state = injectedDrdynvcState();
    const frame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
    assert.ok((res.note || '').includes('dvc-reject') || (res.note || '').includes('DisplayControl'));
  });

  it('reenvia CAPS al WASM en processServerFrame cuando hay drdynvc', () => {
    const state = injectedDrdynvcState();
    const dvcPayload = Buffer.from('54000300333311113d0aa704', 'hex');
    const channelPdu = Buffer.alloc(8 + dvcPayload.length);
    channelPdu.writeUInt32LE(dvcPayload.length, 0);
    channelPdu.writeUInt32LE(0x03, 4);
    dvcPayload.copy(channelPdu, 8);
    const frame = buildMcsIndication(1007, channelPdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.replies.length, 1);
    assert.equal(state.egfxCapsRepliedByBridge, true);
    assert.ok((res.note || '').includes('dvc-forward-caps-quick'));
  });

  it('solape Wallix: DynVC CAPS en IO 1003 no se tira como invalid-share-control', () => {
    // Hex real de nodeterm-RDP-2026-10-16T10-10-22 (solape): CAPS por ch=1003.
    const frame = Buffer.from(
      '0300002202f08068000003eb70140c000000030000005c000300333311113d0aa704',
      'hex'
    );
    const state = injectedDrdynvcState();
    state.isBastion = true;
    state.virtualChannels = true;
    state.egfxGraphics = true;
    state.wallixService = 'RDP';

    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false, res.note);
    assert.equal(res.dvcForward, true);
    assert.ok(res.forward, 'debe llegar al WASM (remap a drdynvc)');
    assert.equal(res.replies.length, 1, 'caps-quick reply al servidor (no en IO)');
    assert.equal(state.egfxCapsRepliedByBridge, true);
    assert.ok((res.note || '').includes('dvc-forward-caps-quick'));
    assert.ok(!(res.note || '').includes('invalid-share-control'));
    // Synth en IO corta Wallix (2a APP ECONNRESET): remap a drdynvc declarado.
    assert.equal(parseMcsSendData(res.replies[0]).channelId, 1007);
  });

  it('sigue rechazando Geometry aunque WASM declare drdynvc', () => {
    const state = injectedDrdynvcState();
    const p = path.join(__dirname, 'frames/from-18-66b.hex');
    if (!fs.existsSync(p)) return;
    const raw = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
    const parsed = parseMcsSendData(raw);
    const frame = buildMcsIndication(1007, parsed.userData);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
  });

  it('WASM->servidor drdynvc: con IDs alineados el frame no se reescribe', () => {
    const state = injectedDrdynvcState();
    const frame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const out = remapClientDrdynvcFrame(state, frame);
    assert.equal(out.readUInt16BE(10), 1007);
    assert.equal(out, frame);
  });

  it('en bastion+EGFX acepta DisplayControl con SUCCESS stub (sin reenviar al WASM)', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    state.egfxGraphics = true;
    const frame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
    assert.ok((res.note || '').includes('dvc-accept-stub') || (res.note || '').includes('DisplayControl'));
  });

  it('en directo rechaza DisplayControl (no reenviar al WASM)', () => {
    const state = injectedDrdynvcState();
    state.isBastion = false;
    state.egfxGraphics = true;
    const frame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
    assert.ok((res.note || '').includes('dvc-reject') || (res.note || '').includes('DisplayControl'));
  });

  it('reenvia EGFX Graphics en bastion cuando WASM declara drdynvc', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Graphics\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x21]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const frame = buildMcsIndication(1007, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.forward.readUInt16BE(10), 1007);
  });

  it('egfxGraphics permite Graphics aunque wasmChannelNames no liste drdynvc aun', () => {
    const state = createChannelFilterState();
    state.isBastion = true;
    state.egfxGraphics = true;
    state.wasmChannelNames = ['cliprdr'];
    assert.equal(wasmAllowsGraphicsDvc(state), true);
    state.egfxGraphics = false;
    assert.equal(wasmAllowsGraphicsDvc(state), false);
  });

  it('drdynvc cliente en bastion+EGFX: IDs alineados no requieren remap', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    const frame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const out = remapClientDrdynvcFrame(state, frame);
    assert.equal(out.readUInt16BE(10), 1007);
    assert.equal(out, frame);
  });

  it('no remapea drdynvc si los IDs coinciden', () => {
    const state = createChannelFilterState();
    state.wasmChannelNames = ['cliprdr', 'drdynvc'];
    state.clientChannelNames = ['cliprdr', 'drdynvc'];
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005])), true);
    assert.equal(state.drdynvcChannelId, 1005);
    assert.equal(state.wasmDrdynvcChannelId, 1005);
    const frame = buildMcsIndication(1005, buildDisplayControlCreatePdu());
    const out = remapClientDrdynvcFrame(state, frame);
    assert.equal(out.readUInt16BE(10), 1005);
    assert.equal(out, frame);
  });

  it('detecta bastion por flag explícito o formato de cadena PAM sin mirar hostname ni selectedProtocol', () => {
    assert.equal(isBastionSession({ host: '10.0.0.1', useBastionWallix: true }), true);
    assert.equal(isBastionSession({ host: '10.0.0.1', isBastion: true }), true);
    assert.equal(isBastionSession({ host: '10.0.0.1', username: 'rt01119@default@target:APP:rt01119' }), true);
    assert.equal(isBastionSession({ host: '10.0.0.1', username: 'rt01119#target#vault' }), true);
    assert.equal(isBastionSession({ host: '10.0.0.1', username: 'Administrator' }), false);
    // selectedProtocol no implica bastion: SSL (0x01) y HYBRID_EX (0x08) son RDP directo habitual.
    assert.equal(isBastionSession({ host: '10.0.0.1', username: 'Administrator', selectedProtocol: 0x01 }), false);
    assert.equal(isBastionSession({ host: '192.168.10.52', username: 'Administrator', selectedProtocol: 0x08 }), false);
    assert.equal(isBastionSession({ host: '192.168.10.52', bastionHost: '10.0.0.1' }), true);
  });

  it('no degrada EGFX a bitmap solo por bastion o cadena :RDP:/:APP:', () => {
    const rdpChain = {
      ironRdpGraphics: 'egfx',
      username: 'rt01119@default@target:RDP:rt01119',
      useBastionWallix: true
    };
    const appChain = {
      ironRdpGraphics: 'egfx',
      username: 'rt01119@default@target:APP:rt01119',
      bastionHost: '10.0.0.1'
    };
    assert.equal(isBastionSession(rdpChain), true);
    assert.equal(isBastionSession(appChain), true);
    assert.equal(resolveIronRdpGraphics(rdpChain), 'egfx');
    assert.equal(resolveIronRdpGraphics(appChain), 'egfx');
    assert.equal(resolveIronRdpGraphics({ ironRdpGraphics: 'bitmap', useBastionWallix: true }), 'bitmap');
    assert.equal(resolveIronRdpGraphics({ useBastionWallix: true }), 'egfx');
    assert.equal(resolveIronRdpGraphics({ ironRdpGraphics: 'egfx', username: 'Administrator' }), 'egfx');
  });

  it('activa isBastion dinámicamente si cliprdr llega por canal 1001 y rechaza DVC en 0ms', () => {
    const state = injectedDrdynvcState();
    assert.equal(state.isBastion, false);

    // Saludo cliprdr por canal 1001 (Wallix selector)
    const clipPdu = Buffer.from([0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]); // CB_MONITOR_READY
    const clipChannelPdu = Buffer.concat([
      Buffer.from([0x08, 0x00, 0x00, 0x00, 0x13, 0x00, 0x00, 0x00]),
      clipPdu
    ]);
    processServerFrame(state, buildMcsIndication(1001, clipChannelPdu));

    assert.equal(state.isBastion, true);

    // La siguiente petición DVC de DisplayControl debe ser rechazada inmediatamente
    const dvcFrame = buildMcsIndication(1007, buildDisplayControlCreatePdu());
    const res = processServerFrame(state, dvcFrame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
  });

  it('directo: middle CHANNEL_PDU drdynvc se reenvia (passthrough, sin orphan drop)', () => {
    const state = injectedDrdynvcState();
    state.egfxGraphics = true;
    // MIDDLE fragment: no FIRST/LAST, payload ZGFX-like (0xe0…) — no es PDU DVC parseable
    const body = Buffer.alloc(1590, 0xab);
    body[0] = 0xe0;
    body[1] = 0x01;
    const channelPdu = Buffer.alloc(8 + body.length);
    channelPdu.writeUInt32LE(body.length, 0);
    channelPdu.writeUInt32LE(0x00, 4); // middle: ni FIRST ni LAST
    body.copy(channelPdu, 8);
    const frame = buildMcsIndication(1007, channelPdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.dvcForward, true);
    assert.ok(!(res.note || '').includes('orphan'));
  });

  it('message channel: PDU tipo SEC_AUTODETECT/CHANNEL no llega a WASM (BeeSer crash)', () => {
    const state = injectedDrdynvcState();
    state.egfxGraphics = true;
    state.messageChannelId = 1006;
    // Mismo patron live: len=0x1000 flags=0xN0012 ud=22B en msg channel
    const userData = Buffer.alloc(22, 0);
    userData.writeUInt32LE(0x1000, 0);
    userData.writeUInt32LE(0x50012, 4);
    const res = processServerFrame(state, buildMcsIndication(1006, userData));
    assert.equal(res.forward, null);
    assert.equal(res.dropped, true);
    assert.ok(/msg-channel-absorb|autodetect|multitransport/i.test(res.note || ''));
    assert.notEqual(res.dvcForward, true);
  });

  it('directo: FIRST|LAST incompleto (len=0x1000) demotea flags y reenvia; middle tambien', () => {
    const state = injectedDrdynvcState();
    state.egfxGraphics = true;
    const totalLen = 0x1000;
    const partA = Buffer.alloc(29, 0xaa);
    partA[0] = 0x40; // DATA cmd-ish
    const partB = Buffer.alloc(200, 0xbb);

    const mk = (chunk, flags) => {
      const pdu = Buffer.alloc(8 + chunk.length);
      pdu.writeUInt32LE(totalLen, 0);
      pdu.writeUInt32LE(flags, 4);
      chunk.copy(pdu, 8);
      return buildMcsIndication(1007, pdu);
    };

    const r1 = processServerFrame(state, mk(partA, 0x03)); // FIRST|LAST prematuro
    assert.equal(r1.dropped, false);
    assert.ok(r1.forward);
    assert.ok((r1.note || '').includes('demoted incomplete FIRST|LAST'));
    const ud1 = parseMcsSendData(r1.forward).userData;
    assert.equal(ud1.readUInt32LE(0), totalLen);
    assert.equal(ud1.readUInt32LE(4) & 0x03, CHANNEL_FLAG_FIRST); // LAST quitado

    const r2 = processServerFrame(state, mk(partB, 0x00));
    assert.equal(r2.dropped, false);
    assert.ok(r2.forward);
  });

  it('bastion: middle CHANNEL_PDU drdynvc se reenvia (legacy passthrough)', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    const body = Buffer.alloc(1590, 0xab);
    body[0] = 0xe0;
    body[1] = 0x01;
    const channelPdu = Buffer.alloc(8 + body.length);
    channelPdu.writeUInt32LE(body.length, 0);
    channelPdu.writeUInt32LE(0x00, 4);
    body.copy(channelPdu, 8);
    const frame = buildMcsIndication(1007, channelPdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.dvcForward, true);
    assert.ok((res.note || '').includes('dvc-passthrough-frag'));
    assert.equal(res.forward.readUInt16BE(10), 1007);
  });

  it('tras absorber FIRST DynVC comprimido sin LAST no reenvia middle/LAST al WASM', () => {
    const state = injectedDrdynvcState();
    const totalLen = 3200;
    // FIRST: DataFirstCompressed (Cmd=0x06) — IronRDP no lo soporta
    const firstBody = Buffer.alloc(1400, 0xcd);
    firstBody[0] = 0x60; // Cmd=6
    const firstPdu = Buffer.alloc(8 + firstBody.length);
    firstPdu.writeUInt32LE(totalLen, 0);
    firstPdu.writeUInt32LE(0x01, 4); // FIRST only
    firstBody.copy(firstPdu, 8);
    const first = processServerFrame(state, buildMcsIndication(1007, firstPdu));
    assert.equal(first.dropped, true);
    assert.equal(first.forward, null);
    assert.ok(/dvc-compressed-drop/i.test(first.note || ''));
    assert.equal(state.serverDrdynvcDropFragmentOpen, true);
    assert.equal(state.serverDrdynvcDropChannelId, 1007);

    const middleBody = Buffer.alloc(1400, 0xee);
    const middlePdu = Buffer.alloc(8 + middleBody.length);
    middlePdu.writeUInt32LE(totalLen, 0);
    middlePdu.writeUInt32LE(0x00, 4);
    middleBody.copy(middlePdu, 8);
    const middle = processServerFrame(state, buildMcsIndication(1007, middlePdu));
    assert.equal(middle.dropped, true);
    assert.equal(middle.forward, null);
    assert.ok(/dvc-drop-fragment-continuation/i.test(middle.note || ''));
    assert.equal(state.serverDrdynvcDropFragmentOpen, true);

    const lastBody = Buffer.alloc(400, 0xef);
    const lastPdu = Buffer.alloc(8 + lastBody.length);
    lastPdu.writeUInt32LE(totalLen, 0);
    lastPdu.writeUInt32LE(0x02, 4); // LAST
    lastBody.copy(lastPdu, 8);
    const last = processServerFrame(state, buildMcsIndication(1007, lastPdu));
    assert.equal(last.dropped, true);
    assert.equal(last.forward, null);
    assert.ok(/dvc-drop-fragment-continuation/i.test(last.note || ''));
    assert.equal(state.serverDrdynvcDropFragmentOpen, false);
    assert.equal(state.serverDrdynvcDropChannelId, null);
  });

  it('tras absorber FIRST cmd 0x0b incompleto tampoco reenvia la continuacion', () => {
    const state = injectedDrdynvcState();
    const totalLen = 2000;
    const firstBody = Buffer.from([0xb0, 0x01, 0x02, 0x03]);
    const firstPdu = Buffer.alloc(8 + 1400);
    firstPdu.writeUInt32LE(totalLen, 0);
    firstPdu.writeUInt32LE(0x01, 4);
    firstBody.copy(firstPdu, 8);
    const first = processServerFrame(state, buildMcsIndication(1007, firstPdu));
    assert.equal(first.dropped, true);
    assert.ok(/dvc-unsupported-cmd-drop/i.test(first.note || ''));
    assert.equal(state.serverDrdynvcDropFragmentOpen, true);

    const lastBody = Buffer.alloc(600, 0xaa);
    const lastPdu = Buffer.alloc(8 + lastBody.length);
    lastPdu.writeUInt32LE(totalLen, 0);
    lastPdu.writeUInt32LE(0x02, 4);
    lastBody.copy(lastPdu, 8);
    const last = processServerFrame(state, buildMcsIndication(1007, lastPdu));
    assert.equal(last.dropped, true);
    assert.equal(last.forward, null);
    assert.equal(state.serverDrdynvcDropFragmentOpen, false);
  });

  it('sigue rechazando CREATE Audio en processServerFrame aunque allowGraphics', () => {
    const state = injectedDrdynvcState();
    const nameBuf = Buffer.from('AUDIO_PLAYBACK_DVC\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x30]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const frame = buildMcsIndication(1007, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
    assert.ok((res.note || '').includes('dvc-reject'));
    assert.ok((res.note || '').includes('AUDIO'));
    assert.equal(parseMcsSendData(res.replies[0]).userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('reenvia CREATE Audio en processServerFrame si WASM anuncio rdpsnd+drdynvc', () => {
    const state = injectedDrdynvcState();
    state.wasmChannelNames = ['cliprdr', 'rdpsnd', 'drdynvc'];
    const nameBuf = Buffer.from('AUDIO_PLAYBACK_DVC\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x30]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const frame = buildMcsIndication(1007, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.dvcForward, true);
    assert.ok((res.note || '').includes('AUDIO'));
  });

  it('reenvia CREATE Audio con allowAudioPlayback aunque wasmChannelNames no liste rdpsnd', () => {
    const state = injectedDrdynvcState();
    assert.ok(!state.wasmChannelNames.some((n) => String(n).toLowerCase() === 'rdpsnd'));
    state.allowAudioPlayback = true;
    const nameBuf = Buffer.from('AUDIO_PLAYBACK_DVC\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x30]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const frame = buildMcsIndication(1007, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.dvcForward, true);
    assert.ok((res.note || '').includes('AUDIO'));
  });

  it('con egfxGraphics rechaza AUDIO_PLAYBACK_DVC aunque haya rdpsnd+drdynvc', () => {
    const state = injectedDrdynvcState();
    state.wasmChannelNames = ['cliprdr', 'rdpsnd', 'drdynvc'];
    state.egfxGraphics = true;
    state.allowAudioPlayback = true;
    const nameBuf = Buffer.from('AUDIO_PLAYBACK_DVC\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, 0x30]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    const frame = buildMcsIndication(1007, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
    assert.equal(res.replies.length, 1);
    assert.ok((res.note || '').includes('dvc-reject'));
    assert.ok((res.note || '').includes('AUDIO'));
    assert.equal(parseMcsSendData(res.replies[0]).userData.readUInt32LE(10), STATUS_NOT_SUPPORTED);
  });

  it('con egfxGraphics sigue reenviando rdpsnd estatico', () => {
    const state = createChannelFilterState();
    state.wasmChannelNames = ['cliprdr', 'rdpsnd', 'drdynvc'];
    state.clientChannelNames = ['rdpdr', 'cliprdr', 'rdpsnd', 'drdynvc'];
    state.egfxGraphics = true;
    state.allowAudioPlayback = true;
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005, 1006, 1007])), true);
    assert.equal(state.rdpsndChannelId, 1006);
    const payload = Buffer.alloc(4, 0xab);
    const cpdu = Buffer.alloc(8 + payload.length);
    cpdu.writeUInt32LE(payload.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    payload.copy(cpdu, 8);
    const frame = buildMcsIndication(1006, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.rdpsndForward, true);
  });

  function buildGeometryCreatePdu(dvcChannelId = 0x20) {
    const nameBuf = Buffer.from('Microsoft::Windows::RDS::Geometry\0', 'ascii');
    const createReq = Buffer.concat([Buffer.from([0x10, dvcChannelId]), nameBuf]);
    const cpdu = Buffer.alloc(8 + createReq.length);
    cpdu.writeUInt32LE(createReq.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    createReq.copy(cpdu, 8);
    return cpdu;
  }

  it('DynVC CREATE en IO 1003 remapea synth replies a drdynvc 1007 (solape APP)', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    state.virtualChannels = true;
    state.ready = true;
    state.ioChannelId = 1003;
    const res = processServerFrame(state, buildMcsIndication(1003, buildGeometryCreatePdu()));
    assert.ok(res.replies.length >= 1, 'stub CREATE debe generar reply');
    for (const reply of res.replies) {
      assert.equal(parseMcsSendData(reply).channelId, 1007, 'nunca synth DynVC en IO');
    }
  });

  it('DynVC CREATE en IO sin drdynvcChannelId suprime replies (mejor que RST)', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    state.virtualChannels = true;
    state.ready = true;
    state.ioChannelId = 1003;
    state.drdynvcChannelId = null;
    const res = processServerFrame(state, buildMcsIndication(1003, buildGeometryCreatePdu()));
    assert.equal(res.replies.length, 0, 'sin canal seguro: no CHANNEL_PDU en IO');
  });

  it('DynVC CREATE en 1007 deja replies en el mismo canal', () => {
    const state = injectedDrdynvcState();
    state.isBastion = true;
    state.virtualChannels = true;
    state.ready = true;
    state.ioChannelId = 1003;
    const res = processServerFrame(state, buildMcsIndication(1007, buildGeometryCreatePdu()));
    assert.ok(res.replies.length >= 1);
    assert.equal(parseMcsSendData(res.replies[0]).channelId, 1007);
  });
});

describe('static rdpsnd forward', () => {
  function buildChannelPdu(payloadLen = 4) {
    const payload = Buffer.alloc(payloadLen, 0xab);
    const cpdu = Buffer.alloc(8 + payload.length);
    cpdu.writeUInt32LE(payload.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    payload.copy(cpdu, 8);
    return cpdu;
  }

  function rdpsndState(wasmNames) {
    const state = createChannelFilterState();
    state.wasmChannelNames = wasmNames;
    state.clientChannelNames = ['rdpdr', 'rdpsnd', 'cliprdr', 'drdynvc'];
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005, 1006, 1007])), true);
    assert.equal(state.rdpsndChannelId, 1005);
    return state;
  }

  it('reenvia PDU estatico rdpsnd si WASM anuncio rdpsnd', () => {
    const state = rdpsndState(['cliprdr', 'rdpsnd', 'drdynvc']);
    assert.equal(state.wasmRdpsndChannelId, 1005);
    const frame = buildMcsIndication(1005, buildChannelPdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.rdpsndForward, true);
    assert.ok((res.note || '').includes('rdpsnd-forward'));
    assert.equal(res.forward.readUInt16BE(10), 1005);
  });

  it('descarta PDU estatico rdpsnd si no hay opt-in audio', () => {
    const state = rdpsndState(['cliprdr', 'drdynvc']);
    assert.equal(state.allowAudioPlayback, false);
    const frame = buildMcsIndication(1005, buildChannelPdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, true);
    assert.equal(res.forward, null);
  });

  it('reenvia PDU estatico rdpsnd con allowAudioPlayback sin nombre en CS_NET wasm', () => {
    const state = rdpsndState(['cliprdr', 'drdynvc']);
    state.allowAudioPlayback = true;
    const frame = buildMcsIndication(1005, buildChannelPdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.rdpsndForward, true);
  });

  it('con inyeccion, wasmRdpsnd usa el ID real del servidor (sin zip por indice)', () => {
    const state = createChannelFilterState();
    // WASM: rdpsnd primero; al servidor se antepone rdpdr.
    state.wasmChannelNames = ['rdpsnd', 'cliprdr', 'drdynvc'];
    state.clientChannelNames = ['rdpdr', 'rdpsnd', 'cliprdr', 'drdynvc'];
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005, 1006, 1007])), true);
    assert.equal(state.rdpsndChannelId, 1005);
    assert.equal(state.wasmRdpsndChannelId, 1005);
    assert.deepEqual(state.wasmAlignedServerIds, [1005, 1006, 1007]);
    const frame = buildMcsIndication(1005, buildChannelPdu());
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.ok(res.forward);
    assert.equal(res.forward.readUInt16BE(10), 1005);
  });

  it('no trata SNDC_TRAINING (0x06) en rdpsnd como CB_TEMP_DIRECTORY', () => {
    // Caso real NLA: solo rdpdr inyectado → wire rdpsnd=1006, wasm index rdpsnd→1005.
    const state = createChannelFilterState();
    state.wasmChannelNames = ['cliprdr', 'rdpsnd', 'drdynvc'];
    state.clientChannelNames = ['rdpdr', 'cliprdr', 'rdpsnd', 'drdynvc'];
    assert.equal(learnFromServerGcc(state, buildScNet(1003, [1004, 1005, 1006, 1007])), true);
    assert.equal(state.rdpsndChannelId, 1006);
    assert.equal(state.channelIdToName.get(1006), 'rdpsnd');
    // CHANNEL_PDU + payload que parece cliprdr TEMP_DIRECTORY (msgType=0x0006, dataLen=520)
    // pero es SNDC_TRAINING en rdpsnd.
    const clipLike = Buffer.alloc(8);
    clipLike.writeUInt16LE(0x0006, 0);
    clipLike.writeUInt16LE(0, 2);
    clipLike.writeUInt32LE(520, 4);
    const cpdu = Buffer.alloc(8 + clipLike.length);
    cpdu.writeUInt32LE(clipLike.length, 0);
    cpdu.writeUInt32LE(0x03, 4);
    clipLike.copy(cpdu, 8);
    const frame = buildMcsIndication(1006, cpdu);
    const res = processServerFrame(state, frame);
    assert.equal(res.dropped, false);
    assert.equal(res.rdpsndForward, true);
    assert.equal(res.isCliprdr, false);
    assert.ok(!(res.note || '').includes('cliprdr'));
  });
});



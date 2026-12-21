const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  buildPingInvocation,
  buildTracerouteInvocation,
  resolveLocalBind,
  clampScanDelay,
  clampBannerTimeout,
  clampNmapTimeout,
  limitPortList,
  dscpToTos
} = require('../../src/main/services/network-tools/connectivity-args');
const {
  describeHostKey,
  formatKnownHostsLine,
  validateKnownHostsPath,
  buildSshConnectOptions
} = require('../../src/main/services/network-tools/ssh-hostkey');

const IFACES = {
  eth0: [
    { address: '10.0.0.5', family: 'IPv4', internal: false },
    { address: 'fe80::1', family: 'IPv6', internal: false }
  ],
  lo: [
    { address: '127.0.0.1', family: 'IPv4', internal: true }
  ]
};

function sshString(value) {
  const body = Buffer.isBuffer(value) ? value : Buffer.from(value);
  const out = Buffer.alloc(4 + body.length);
  out.writeUInt32BE(body.length, 0);
  body.copy(out, 4);
  return out;
}

describe('opciones de conectividad', () => {
  it('arma ping de Linux con origen local, DF, DNS, DSCP y marca de tiempo', () => {
    const built = buildPingInvocation({
      platform: 'linux',
      host: '1.1.1.1',
      count: 2,
      timeout: 3,
      interfaces: IFACES,
      options: {
        source: 'eth0',
        dontFragment: true,
        noDns: true,
        dscp: 46,
        timestamp: true,
        size: 100,
        ttl: 32,
        interval: 0.5,
        ipVersion: 4
      }
    });
    assert.strictEqual(built.error, undefined);
    assert.deepStrictEqual(built.args.slice(0, 4), ['-c', '2', '-W', '3']);
    assert.ok(built.args.includes('-4'));
    assert.ok(built.args.includes('-n'));
    assert.ok(built.args.includes('-D'));
    assert.ok(built.args.includes('-I'));
    assert.strictEqual(built.args[built.args.indexOf('-I') + 1], 'eth0');
    assert.strictEqual(built.args[built.args.indexOf('-M') + 1], 'do');
    assert.strictEqual(built.args[built.args.indexOf('-Q') + 1], '184');
    assert.strictEqual(built.args.at(-1), '1.1.1.1');
    assert.strictEqual(built.ignored.length, 0);
    assert.match(built.commandLine, /^ping /);
  });

  it('en Windows ignora intervalo, DNS y marca de tiempo, y traduce la interfaz a dirección', () => {
    const built = buildPingInvocation({
      platform: 'win32',
      host: '1.1.1.1',
      count: 1,
      timeout: 1,
      interfaces: IFACES,
      options: { source: 'eth0', interval: 1, noDns: true, timestamp: true, dontFragment: true, ipVersion: 4 }
    });
    assert.strictEqual(built.command, 'ping');
    assert.ok(built.args.includes('-f'));
    assert.strictEqual(built.args[built.args.indexOf('-S') + 1], '10.0.0.5');
    assert.ok(!built.args.includes('-n') || built.args[0] === '-n');
    const ignored = built.ignored.map((item) => item.option);
    assert.ok(ignored.includes('interval'));
    assert.ok(ignored.includes('noDns'));
    assert.ok(ignored.includes('timestamp'));
  });

  it('rechaza un origen que no es de este equipo', () => {
    const built = buildPingInvocation({
      platform: 'linux',
      host: '1.1.1.1',
      count: 1,
      timeout: 1,
      interfaces: IFACES,
      options: { source: '8.8.8.8' }
    });
    assert.match(built.error, /no es una interfaz/);
    const bind = resolveLocalBind('1.2.3.4', IFACES, 4);
    assert.match(bind.error, /no es una interfaz/);
    assert.strictEqual(resolveLocalBind('lo', IFACES, 4).address, '127.0.0.1');
  });

  it('acota DSCP, pausa, banner, nmap y puertos de descubrimiento', () => {
    assert.strictEqual(dscpToTos(99), 63 << 2);
    assert.strictEqual(dscpToTos(''), null);
    assert.strictEqual(clampScanDelay(5000), 1000);
    assert.strictEqual(clampScanDelay(-1), 0);
    assert.strictEqual(clampBannerTimeout(10), 200);
    assert.strictEqual(clampNmapTimeout(99), 30);
    assert.strictEqual(clampNmapTimeout(undefined), 12);
    const tooMany = limitPortList(Array.from({ length: 33 }, (_, i) => i + 1), 32);
    assert.match(tooMany.error, /32/);
    assert.deepStrictEqual(limitPortList([22, 80], 32).ports, [22, 80]);
  });

  it('arma traceroute de Linux con primer salto, tamaño, origen, DF y AS', () => {
    const built = buildTracerouteInvocation({
      platform: 'linux',
      host: 'example.com',
      maxHops: 20,
      interfaces: IFACES,
      options: {
        firstHop: 3,
        size: 80,
        source: '10.0.0.5',
        dontFragment: true,
        resolveAs: true,
        protocol: 'tcp',
        port: 443,
        ipVersion: 4,
        noDns: true,
        queries: 2,
        hopTimeout: 2
      }
    });
    assert.strictEqual(built.command, 'traceroute');
    assert.ok(built.args.includes('-f'));
    assert.strictEqual(built.args[built.args.indexOf('-f') + 1], '3');
    assert.ok(built.args.includes('-F'));
    assert.ok(built.args.includes('-A'));
    assert.ok(built.args.includes('-T'));
    assert.strictEqual(built.args[built.args.indexOf('-s') + 1], '10.0.0.5');
    assert.strictEqual(built.args.at(-2), 'example.com');
    assert.strictEqual(built.args.at(-1), '80');
  });

  it('en Windows traceroute no aplica primer salto, tamaño, DF ni AS', () => {
    const built = buildTracerouteInvocation({
      platform: 'win32',
      host: 'example.com',
      maxHops: 15,
      interfaces: IFACES,
      options: { firstHop: 4, size: 80, dontFragment: true, resolveAs: true, protocol: 'tcp', queries: 5 }
    });
    assert.strictEqual(built.command, 'tracert');
    assert.ok(!built.args.includes('-f'));
    assert.ok(!built.args.includes('-F'));
    assert.ok(!built.args.includes('-A'));
    const ignored = built.ignored.map((item) => item.option);
    assert.ok(ignored.includes('firstHop'));
    assert.ok(ignored.includes('size'));
    assert.ok(ignored.includes('dontFragment'));
    assert.ok(ignored.includes('resolveAs'));
    assert.ok(ignored.includes('protocol'));
  });

  it('describe la clave SSH y no prepara autenticación', () => {
    const key = Buffer.concat([
      sshString('ssh-ed25519'),
      sshString(Buffer.alloc(32, 7))
    ]);
    const described = describeHostKey(key);
    assert.strictEqual(described.keyType, 'ssh-ed25519');
    assert.strictEqual(described.keyBits, 256);
    assert.match(described.fingerprintSha256, /^SHA256:/);
    assert.match(described.fingerprintSha1, /^[0-9a-f]{2}(?::[0-9a-f]{2}){19}$/);
    assert.strictEqual(
      formatKnownHostsLine('host.example', 22, described),
      `host.example ssh-ed25519 ${described.publicKey}`
    );
    assert.strictEqual(
      formatKnownHostsLine('2001:db8::1', 22, described).startsWith('[2001:db8::1]:22 '),
      true
    );

    let seen = null;
    const opts = buildSshConnectOptions({
      host: 'host.example',
      port: 22,
      timeoutMs: 1000,
      algorithms: ['ssh-ed25519'],
      onKey: (buf) => { seen = buf; }
    });
    assert.strictEqual(opts.username, 'nodeterm-probe');
    assert.strictEqual(opts.privateKey, undefined);
    assert.strictEqual(opts.agent, undefined);
    assert.strictEqual(opts.authHandler, undefined);
    assert.strictEqual(opts.tryKeyboard, undefined);
    assert.deepStrictEqual(opts.algorithms.serverHostKey, ['ssh-ed25519']);
    assert.strictEqual(opts.hostVerifier(Buffer.from('clave')), false);
    assert.ok(Buffer.isBuffer(seen));
  });

  it('rechaza una ruta de known_hosts inválida y acepta vacío', () => {
    assert.strictEqual(validateKnownHostsPath('').file, null);
    assert.strictEqual(validateKnownHostsPath(null).file, null);
    assert.ok(validateKnownHostsPath('-rf').error);
    assert.ok(validateKnownHostsPath('a\0b').error);
    assert.match(validateKnownHostsPath('~/known_hosts').file, /known_hosts$/);
  });
});

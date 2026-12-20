/**
 * Networking command simulators: ip, ss, netstat, ping, curl, dig, nslookup, hostname.
 */

import { parseArgsWithValues } from '../parser.js';

export const networkCommands = {
  hostname(_cmd, vfs) {
    return { stdout: vfs.hostname + '\n', stderr: '', exitCode: 0 };
  },

  ip(cmd, vfs) {
    const sub = cmd.positional[0] || 'addr';
    const ifaces = vfs.network.interfaces || [];
    if (sub === 'a' || sub === 'addr' || sub === 'address') {
      const out = ifaces.map((i) =>
        `${i.index}: ${i.name}: <${i.flags}> mtu ${i.mtu} state ${i.state}\n    inet ${i.inet} brd ${i.brd || '-'} scope ${i.scope}`
      );
      return { stdout: out.join('\n') + '\n', stderr: '', exitCode: 0 };
    }
    if (sub === 'r' || sub === 'route') {
      return { stdout: (vfs.network.routes || []).join('\n') + '\n', stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: `ip: unsupported subcommand '${sub}'\n`, exitCode: 1 };
  },

  ss(cmd, vfs) {
    const { boolFlags } = parseArgsWithValues(cmd);
    const listen = boolFlags.has('l') || boolFlags.has('listening');
    const tcp = boolFlags.has('t') || boolFlags.has('tcp');
    const udp = boolFlags.has('u') || boolFlags.has('udp');
    const showProc = boolFlags.has('p') || boolFlags.has('processes');
    let socks = vfs.network.sockets || [];
    if (listen) socks = socks.filter((s) => s.state === 'LISTEN' || s.state === 'UNCONN');
    if (tcp && !udp) socks = socks.filter((s) => s.proto === 'tcp');
    if (udp && !tcp) socks = socks.filter((s) => s.proto === 'udp');
    const header = 'Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port' + (showProc ? ' Process' : '');
    const rows = socks.map((s) =>
      `${s.proto.padEnd(5)} ${s.state.padEnd(6)} 0      128    ${s.local.padEnd(18)} ${s.peer.padEnd(17)}${showProc && s.proc ? ' ' + s.proc : ''}`
    );
    return { stdout: [header, ...rows].join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  netstat(cmd, vfs) {
    return networkCommands.ss(cmd, vfs);
  },

  ping(cmd, vfs) {
    const { flags, positionals } = parseArgsWithValues(cmd, new Set(['c']));
    const host = positionals[0];
    if (!host) return { stdout: '', stderr: 'ping: usage error: Destination address required\n', exitCode: 1 };
    const count = Math.min(4, parseInt(flags.get('c') ?? '4', 10) || 4);
    const dns = vfs.network.dns || {};
    const resolved = dns[host] || (/^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : null);
    if (!resolved) {
      return { stdout: '', stderr: `ping: ${host}: Name or service not known\n`, exitCode: 2 };
    }
    const lines = [`PING ${host} (${resolved}) 56(84) bytes of data.`];
    for (let i = 1; i <= count; i++) {
      lines.push(`64 bytes from ${resolved}: icmp_seq=${i} ttl=64 time=${(1.2 + i * 0.1).toFixed(2)} ms`);
    }
    lines.push(`\n--- ${host} ping statistics ---`);
    lines.push(`${count} packets transmitted, ${count} received, 0% packet loss`);
    return { stdout: lines.join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  curl(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd, new Set(['X', 'H', 'd', 'o', 'u']));
    const headOnly = boolFlags.has('I') || boolFlags.has('head');
    const includeHeaders = boolFlags.has('i') || boolFlags.has('include');
    const url = positionals[0];
    if (!url) return { stdout: '', stderr: 'curl: try \'curl --help\' for more information\n', exitCode: 2 };
    const endpoints = vfs.network.http || {};
    const entry = endpoints[url];
    if (!entry) {
      return { stdout: '', stderr: `curl: (7) Failed to connect to ${url} (simulated lab: endpoint not mocked)\n`, exitCode: 7 };
    }
    const hdr = `HTTP/1.1 ${entry.status}\nContent-Type: ${entry.contentType || 'text/plain'}\nServer: ${entry.server || 'nginx/1.26.2'}\n`;
    if (headOnly) return { stdout: hdr, stderr: '', exitCode: 0 };
    if (includeHeaders) return { stdout: hdr + '\n' + entry.body, stderr: '', exitCode: 0 };
    return { stdout: entry.body, stderr: '', exitCode: 0 };
  },

  dig(cmd, vfs) {
    const short = cmd.args.includes('+short');
    const host = cmd.positional.find((p) => !p.startsWith('+') && !p.startsWith('@') && !/^(A|AAAA|MX|TXT|CNAME|NS)$/i.test(p));
    if (!host) return { stdout: '', stderr: 'dig: missing domain\n', exitCode: 1 };
    const ip = (vfs.network.dns || {})[host];
    if (!ip) return { stdout: short ? '' : `;; status: NXDOMAIN\n`, stderr: '', exitCode: 0 };
    if (short) return { stdout: ip + '\n', stderr: '', exitCode: 0 };
    return {
      stdout: `;; ANSWER SECTION:\n${host}.\t\t300\tIN\tA\t${ip}\n`,
      stderr: '',
      exitCode: 0,
    };
  },

  nslookup(cmd, vfs) {
    const host = cmd.positional[0];
    if (!host) return { stdout: '', stderr: 'nslookup: missing host\n', exitCode: 1 };
    const ip = (vfs.network.dns || {})[host];
    if (!ip) return { stdout: `** server can't find ${host}: NXDOMAIN\n`, stderr: '', exitCode: 1 };
    return { stdout: `Server:\t\t127.0.0.53\nAddress:\t127.0.0.53#53\n\nName:\t${host}\nAddress: ${ip}\n`, stderr: '', exitCode: 0 };
  },
};

import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { lanAddresses } from '../src/network/lanAddress.js';

function ipv4(address: string, internal = false): NetworkInterfaceInfo[] {
  return [
    { address, internal, family: 'IPv4', netmask: '', mac: '', cidr: null },
    { address: 'fe80::1', internal, family: 'IPv6', netmask: '', mac: '', cidr: null, scopeid: 0 },
  ];
}

describe('lanAddresses', () => {
  it('donne le Wi-Fi en premier et écarte les cartes virtuelles, le VPN et les cartes débranchées', () => {
    expect(
      lanAddresses({
        'vEthernet (WSL (Hyper-V firewall))': ipv4('172.19.160.1'),
        Tailscale: ipv4('100.95.31.21'),
        'OpenVPN Connect DCO Adapter': ipv4('10.8.0.2'),
        Ethernet: ipv4('10.0.0.5'),
        'Connexion au réseau local* 12': ipv4('169.254.210.86'),
        'Wi-Fi': ipv4('192.168.1.20'),
        'Loopback Pseudo-Interface 1': ipv4('127.0.0.1', true),
      }),
    ).toEqual(['192.168.1.20', '10.0.0.5']);
  });

  it('ne donne rien hors réseau', () => {
    expect(lanAddresses({ lo: ipv4('127.0.0.1', true) })).toEqual([]);
  });
});

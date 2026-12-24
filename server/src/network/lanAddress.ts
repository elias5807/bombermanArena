import type { NetworkInterfaceInfo } from 'node:os';

/** Cartes créées par un logiciel (Docker, WSL, machines virtuelles, VPN) : les invités n'y sont pas. */
const VIRTUAL_INTERFACE =
  /vethernet|virtualbox|vmware|docker|wsl|hyper-v|vpn|tap|tun|wintun|tailscale|zerotier|^br-|^veth/i;

const WIFI_INTERFACE = /wi-?fi|wlan|wlp|sans fil/i;

/**
 * Adresses IPv4 de ce PC sur le réseau local, la plus probable en premier : le Wi-Fi, puis les
 * autres cartes. Aucune si le PC n'est relié à aucun réseau.
 */
export function lanAddresses(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>,
): string[] {
  return Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL_INTERFACE.test(name))
    .sort(([a], [b]) => Number(WIFI_INTERFACE.test(b)) - Number(WIFI_INTERFACE.test(a)))
    .flatMap(([, addresses = []]) => addresses)
    .filter(
      // 169.254.x.x : adresse que Windows s'attribue quand la carte n'est reliée à rien.
      ({ family, internal, address }) =>
        family === 'IPv4' && !internal && !address.startsWith('169.254.'),
    )
    .map(({ address }) => address);
}

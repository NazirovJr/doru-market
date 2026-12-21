/**
 * Кому `apps/api` верит в заголовках `X-Forwarded-*` (опция `trustProxy` Fastify).
 *
 * Перед API стоит ровно один прокси — граничный nginx, он в приватной сети (compose/loopback).
 * Поэтому доверяем только непосредственному соседу (`hop === 0`) и только с приватного адреса:
 * `request.ip` — это последний элемент `X-Forwarded-For`, его ставит сам nginx, а всё, что левее,
 * прислал клиент. Число хопов вместо проверки адреса Fastify с 5.12 не принимает: прямой клиент
 * мог бы подставить любой IP (GHSA-3m5p-2c4r-xxw2).
 */
import { BlockList, isIPv4, isIPv6 } from 'node:net'

/** Loopback и приватные диапазоны RFC 1918 / RFC 4193 (CIDR). */
const PRIVATE_IPV4_SUBNETS = ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'] as const
const PRIVATE_IPV6_SUBNETS = ['::1/128', 'fc00::/7'] as const
/** Node отдаёт IPv4-адрес dual-stack сокета как `::ffff:172.18.0.5`. */
const IPV4_MAPPED_PREFIX = '::ffff:'

const privateNetworks = new BlockList()
for (const cidr of PRIVATE_IPV4_SUBNETS) addSubnet(cidr, 'ipv4')
for (const cidr of PRIVATE_IPV6_SUBNETS) addSubnet(cidr, 'ipv6')

function addSubnet(cidr: string, family: 'ipv4' | 'ipv6'): void {
  const [network = '', prefix] = cidr.split('/')
  privateNetworks.addSubnet(network, Number(prefix), family)
}

function isPrivateAddress(address: string): boolean {
  const plain = address.startsWith(IPV4_MAPPED_PREFIX) ? address.slice(IPV4_MAPPED_PREFIX.length) : address
  if (isIPv4(plain)) return privateNetworks.check(plain, 'ipv4')
  return isIPv6(plain) && privateNetworks.check(plain, 'ipv6')
}

/** `address` — `undefined`, если сокет уже закрыт или это `inject()` без адреса: такому не доверяем. */
export function isTrustedProxy(address: string | undefined, hop: number): boolean {
  return hop === 0 && address !== undefined && isPrivateAddress(address)
}

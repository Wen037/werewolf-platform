/** Who is asking, for limits. One home has a whole block of IPv6 addresses, so they count as one. */
export function networkOf(request: Request): string {
  return network(request.headers.get('CF-Connecting-IP') ?? 'local');
}

export function network(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [start = [], end] = ip.split('::').map((part) => (part ? part.split(':') : []));
  // "::" stands for as many zeros as are missing.
  const all = end ? [...start, ...Array<string>(8 - start.length - end.length).fill('0'), ...end] : start;
  return all.slice(0, 4).join(':');
}

// DNS fallback for MongoDB Atlas "mongodb+srv://" connection strings.
// On some Windows networks Node's built-in resolver only sees 127.0.0.1 and the
// SRV lookup fails with "querySrv ECONNREFUSED", even though Windows itself
// resolves the address fine. When Node has nothing but loopback DNS servers,
// switch to public resolvers. On a normal setup (e.g. Render) nothing changes.
import dns from 'node:dns';

const PUBLIC_DNS = ['8.8.8.8', '1.1.1.1'];

const isLoopback = (server) => /^(127\.|::1$|\[::1\])/.test(server);

export function applyDnsFallback() {
  const current = dns.getServers();
  if (current.length && !current.every(isLoopback)) return null;
  dns.setServers(PUBLIC_DNS);
  return `Node DNS only had [${current.join(', ') || 'none'}], using ${PUBLIC_DNS.join(', ')} instead`;
}

import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

function getSubnetBase(subnet) {
  const [address, prefix, ...extra] = subnet.split('/');
  const octets = address.split('.');

  if (
    extra.length > 0 ||
    (prefix !== undefined && prefix !== '24') ||
    octets.length !== 4 ||
    octets.some(octet => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)
  ) {
    throw new Error('Subnetz muss eine gültige IPv4-Adresse mit optionalem /24-Präfix sein');
  }

  return octets.slice(0, 3).join('.');
}

export async function scanNetwork(subnet, onProgress) {
  // Wenn kein Subnetz angegeben, aktuelles ermitteln
  if (!subnet) {
    const interfaces = os.networkInterfaces();
    for (const addrs of Object.values(interfaces)) {
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal) {
          const parts = addr.address.split('.');
          subnet = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
          break;
        }
      }
      if (subnet) break;
    }
  }

  if (!subnet) {
    throw new Error('Konnte kein lokales Netzwerk ermitteln');
  }

  const base = getSubnetBase(subnet);
  const devices = [];
  const total = 254;

  // Parallel scannen (schneller!)
  const batches = [];
  for (let i = 1; i <= total; i++) {
    batches.push(`${base}.${i}`);
  }

  // In Batches von 20 parallel
  const batchSize = 20;
  let processed = 0;

  for (let i = 0; i < batches.length; i += batchSize) {
    const batch = batches.slice(i, i + batchSize);
    
    const results = await Promise.all(
      batch.map(async (ip) => {
        const isWindows = process.platform === 'win32';
        const args = isWindows ? ['-n', '1', '-w', '100', ip] : ['-c', '1', '-W', '1', ip];

        try {
          const { stdout } = await execFileAsync('ping', args, { timeout: 1500 });
          // Prüfen ob Antwort kam (Windows: "Antwort von", Linux: "bytes from")
          if (stdout.match(/Antwort von|bytes from|ttl=/i)) {
            return ip;
          }
        } catch (error) {
          if (error.code === 'ENOENT') throw error;
        }
        return null;
      })
    );

    for (const ip of results) {
      if (ip) devices.push({ ip, hostname: null });
    }

    processed += batch.length;
    if (onProgress) {
      onProgress({ current: processed, total });
    }
  }

  return devices;
}
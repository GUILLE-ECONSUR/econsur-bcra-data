// Solo servidor: completa una cadena de certificados incompleta (extensión AIA), como hacen
// los navegadores. Un certificado descargado solo se acepta si lo firmó una raíz confiable,
// o un intermedio que a su vez lo esté.
import http from 'node:http';
import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';

const issuerUrl = (cert: X509Certificate) => cert.infoAccess?.match(/CA Issuers - URI:(http:\/\/\S+)/)?.[1];
const signedBy = (cert: X509Certificate, issuer: X509Certificate) => cert.checkIssued(issuer) && cert.verify(issuer.publicKey);
const current = (cert: X509Certificate) => Date.parse(cert.validFrom) <= Date.now() && Date.now() <= Date.parse(cert.validTo);

/** Lee el certificado del servidor sin enviar ningún dato. */
function leaf(host: string, port: number): Promise<X509Certificate> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerX509Certificate();
      socket.destroy();
      cert ? resolve(cert) : reject(new Error('El servidor no presentó certificado.'));
    });
    socket.setTimeout(10_000, () => socket.destroy(new Error('timeout')));
    socket.on('error', reject);
  });
}

function fetchCertificate(url: string): Promise<X509Certificate> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, response => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (c: Buffer) => { size += c.length; if (size > 100_000) request.destroy(new Error('Certificado demasiado grande')); else chunks.push(c); });
      response.on('end', () => { try { resolve(new X509Certificate(Buffer.concat(chunks))); } catch (e) { reject(e); } });
    });
    request.setTimeout(10_000, () => request.destroy(new Error('timeout')));
    request.on('error', reject);
  });
}

export async function certificateChain(host: string, port = 443, roots: readonly string[] = tls.rootCertificates): Promise<string[]> {
  const trusted = roots.map(pem => new X509Certificate(pem));
  const chain: X509Certificate[] = [];
  let cert = await leaf(host, port);
  for (let depth = 0; depth < 4; depth++) {
    const url = issuerUrl(cert);
    if (!url) break;
    const issuer = await fetchCertificate(url);
    if (!issuer.ca || !current(issuer) || !signedBy(cert, issuer)) break;
    chain.push(issuer);
    if (trusted.some(root => signedBy(issuer, root))) return [...roots, ...chain.map(c => c.toString())];
    cert = issuer;
  }
  throw Object.assign(new Error('No se pudo completar la cadena de certificados.'), { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' });
}

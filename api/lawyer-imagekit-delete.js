const crypto = require('node:crypto');

const PROJECT_ID = 'iraq-law-test';
const FIREBASE_API_KEY = 'AIzaSyDDZNWGjUfcuyXHyWtILZ06hnOWW-ZxGIM';
const CERTS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let certCache = { expiresAt: 0, keys: [] };

async function verifyFirebaseToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Invalid authentication token.');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported authentication token.');
  if (!certCache.keys.length || Date.now() >= certCache.expiresAt) {
    const response = await fetch(CERTS_URL);
    if (!response.ok) throw new Error('Unable to verify authentication token.');
    const body = await response.json();
    certCache = { keys: body.keys || [], expiresAt: Date.now() + 50 * 60 * 1000 };
  }
  const jwk = certCache.keys.find(key => key.kid === header.kid);
  if (!jwk) throw new Error('Authentication key not found.');
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(parts[0] + '.' + parts[1]),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(parts[2], 'base64url')
  );
  const now = Math.floor(Date.now() / 1000);
  if (!valid || payload.aud !== PROJECT_ID
    || payload.iss !== 'https://securetoken.google.com/' + PROJECT_ID
    || !payload.sub || payload.sub !== payload.user_id
    || payload.exp <= now || payload.iat > now + 60) {
    throw new Error('Authentication token is invalid or expired.');
  }
  return payload;
}

async function verifyAdmin(uid, token) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID
    + '/databases/(default)/documents/admins/' + encodeURIComponent(uid)
    + '?key=' + FIREBASE_API_KEY;
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Unable to verify administrator permissions.');
  const document = await response.json();
  const fields = document.fields || {};
  return fields.role?.stringValue === 'admin' && fields.enabled?.booleanValue !== false;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const user = await verifyFirebaseToken(token);
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const fileId = String(body.fileId || '').trim();
    const ownerUid = String(body.ownerUid || '').trim();
    if (!fileId || !ownerUid || fileId.length > 180 || ownerUid.length > 128) {
      return res.status(400).json({ error: 'Invalid image reference.' });
    }

    const isAdmin = await verifyAdmin(user.sub, token);
    if (!isAdmin && user.sub !== ownerUid) {
      return res.status(403).json({ error: 'Not authorized to delete this image.' });
    }

    const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
    if (!privateKey || !process.env.IMAGEKIT_PUBLIC_KEY || !process.env.IMAGEKIT_URL_ENDPOINT) {
      return res.status(503).json({ error: 'ImageKit is not configured.' });
    }

    const credentials = Buffer.from(privateKey + ':').toString('base64');
    const headers = { Authorization: 'Basic ' + credentials, Accept: 'application/json' };
    const fileUrl = 'https://api.imagekit.io/v1/files/' + encodeURIComponent(fileId);
    const lookup = await fetch(fileUrl, { headers });
    if (lookup.status === 404) return res.status(200).json({ deleted: true, alreadyMissing: true });
    if (!lookup.ok) throw new Error('Unable to inspect ImageKit file.');
    const file = await lookup.json();
    const expectedPrefix = '/lawyers/' + ownerUid + '/';
    if (typeof file.filePath !== 'string' || !file.filePath.startsWith(expectedPrefix)) {
      return res.status(403).json({ error: 'Image does not belong to the specified lawyer folder.' });
    }

    const deletion = await fetch(fileUrl, { method: 'DELETE', headers });
    if (deletion.status === 404) return res.status(200).json({ deleted: true, alreadyMissing: true });
    if (!deletion.ok) throw new Error('ImageKit could not delete the image.');
    return res.status(200).json({ deleted: true });
  } catch (error) {
    console.error('Lawyer ImageKit deletion failed:', error.message);
    const status = /authentication/i.test(error.message) ? 401 : 500;
    return res.status(status).json({ error: 'Unable to safely delete the lawyer image.' });
  }
};

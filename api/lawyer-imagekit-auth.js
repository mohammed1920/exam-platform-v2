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
  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(parts[0] + '.' + parts[1]),
    publicKey,
    Buffer.from(parts[2], 'base64url')
  );
  const now = Math.floor(Date.now() / 1000);
  if (!valid || payload.aud !== PROJECT_ID || payload.iss !== 'https://securetoken.google.com/' + PROJECT_ID
    || !payload.sub || payload.sub !== payload.user_id || payload.exp <= now || payload.iat > now + 60) {
    throw new Error('Authentication token is invalid or expired.');
  }
  return payload;
}

async function verifyApprovedLawyer(uid, token) {
  const endpoint = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID
    + '/databases/(default)/documents:runQuery?key=' + FIREBASE_API_KEY;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'lawyerApplications' }],
        where: { compositeFilter: { op: 'AND', filters: [
          { fieldFilter: { field: { fieldPath: 'applicantUid' }, op: 'EQUAL', value: { stringValue: uid } } },
          { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'approved' } } }
        ] } },
        limit: 2
      }
    })
  });
  if (!response.ok) throw new Error('Unable to verify the lawyer profile.');
  const rows = await response.json();
  const match = (rows || []).map(row => row.document).find(doc =>
    doc && doc.fields?.applicantUid?.stringValue === uid
      && doc.fields?.status?.stringValue === 'approved'
  );
  if (!match) throw new Error('Only an approved lawyer can upload a profile image.');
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
    await verifyApprovedLawyer(user.sub, token);

    const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
    const publicKey = process.env.IMAGEKIT_PUBLIC_KEY;
    if (!privateKey || !publicKey || !process.env.IMAGEKIT_URL_ENDPOINT) {
      return res.status(503).json({ error: 'Image upload is not configured.' });
    }

    const now = Math.floor(Date.now() / 1000);
    const expire = now + 5 * 60;
    const uploadToken = crypto.randomUUID();
    const signature = crypto.createHmac('sha1', privateKey)
      .update(uploadToken + expire)
      .digest('hex');

    return res.status(200).json({
      token: uploadToken,
      expire,
      signature,
      publicKey,
      folder: '/lawyers/' + user.sub
    });
  } catch (error) {
    const status = /approved lawyer/i.test(error.message) ? 403
      : /authentication/i.test(error.message) ? 401 : 400;
    console.error('ImageKit upload authorization failed:', error.message);
    return res.status(status).json({ error: status === 403 ? error.message : 'Unable to authorize image upload.' });
  }
};

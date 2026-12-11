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
    certCache = { keys: (await response.json()).keys || [], expiresAt: Date.now() + 50 * 60 * 1000 };
  }
  const jwk = certCache.keys.find(key => key.kid === header.kid);
  if (!jwk) throw new Error('Authentication key not found.');
  const valid = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  if (!valid || payload.aud !== PROJECT_ID
    || payload.iss !== 'https://securetoken.google.com/' + PROJECT_ID
    || !payload.sub || payload.sub !== payload.user_id || payload.exp <= now || payload.iat > now + 60) {
    throw new Error('Authentication token is invalid or expired.');
  }
  return payload;
}

async function verifyAdmin(uid, token) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID
    + '/databases/(default)/documents/admins/' + encodeURIComponent(uid) + '?key=' + FIREBASE_API_KEY;
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Unable to verify administrator permissions.');
  const fields = (await response.json()).fields || {};
  return fields.role?.stringValue === 'admin' && fields.enabled?.booleanValue !== false;
}

function readString(fields, key) { return String(fields?.[key]?.stringValue || '').trim(); }
function normalizeImageUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(String(value));
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    return url.origin + url.pathname;
  } catch (_) {
    return String(value).trim();
  }
}

async function listFirestoreCollection(name, token) {
  const rows = [];
  let pageToken = '';
  do {
    const url = new URL('https://firestore.googleapis.com/v1/projects/' + PROJECT_ID
      + '/databases/(default)/documents/' + name);
    url.searchParams.set('pageSize', '1000');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    url.searchParams.set('key', FIREBASE_API_KEY);
    const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) throw new Error('Unable to read lawyer image references.');
    const body = await response.json();
    rows.push(...(body.documents || []));
    pageToken = body.nextPageToken || '';
    if (rows.length > 20000) throw new Error('The lawyer reference scan exceeded its safety limit.');
  } while (pageToken);
  return rows;
}

async function listImageKitFolder(folder, headers) {
  const files = [];
  for (let skip = 0; skip < 10000; skip += 1000) {
    const url = new URL('https://api.imagekit.io/v1/files');
    url.searchParams.set('path', folder);
    url.searchParams.set('limit', '1000');
    url.searchParams.set('skip', String(skip));
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error('Unable to inspect an ImageKit lawyer folder.');
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('ImageKit returned an unexpected file listing.');
    files.push(...page);
    if (page.length < 1000) return files;
  }
  throw new Error('An ImageKit lawyer folder exceeded the 10,000-file safety limit.');
}

async function confirmImageKitFileExists(fileId, headers) {
  const response = await fetch('https://api.imagekit.io/v1/files/' + encodeURIComponent(fileId), { headers });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('تعذر التحقق من حالة أحد ملفات ImageKit؛ أوقف الفحص لحماية الصور.');
  const record = await response.json();
  return String(record.fileId || '') === String(fileId);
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
    if (!await verifyAdmin(user.sub, token)) return res.status(403).json({ error: 'هذه العملية متاحة للإدارة فقط.' });

    const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
    if (!privateKey || !process.env.IMAGEKIT_URL_ENDPOINT) {
      return res.status(503).json({ error: 'ImageKit is not configured.' });
    }
    const headers = { Authorization: 'Basic ' + Buffer.from(privateKey + ':').toString('base64'), Accept: 'application/json' };
    const [profiles, applications, editRequests] = await Promise.all([
      listFirestoreCollection('lawyerProfiles', token),
      listFirestoreCollection('lawyerApplications', token),
      listFirestoreCollection('lawyerEditRequests', token)
    ]);

    const owners = new Set();
    const referencedIds = new Set();
    const referencedUrls = new Set();
    const addReference = (fields) => {
      if (!fields) return;
      const id = readString(fields, 'logoFileId');
      const url = readString(fields, 'logoUrl');
      if (id) referencedIds.add(id);
      if (url) referencedUrls.add(normalizeImageUrl(url));
    };
    for (const doc of profiles) {
      const fields = doc.fields || {};
      const uid = readString(fields, 'applicantUid') || readString(fields, 'uid');
      if (uid) owners.add(uid);
      addReference(fields);
    }
    for (const doc of applications) {
      const fields = doc.fields || {};
      const uid = readString(fields, 'applicantUid') || readString(fields, 'uid');
      if (uid) owners.add(uid);
      if (!['rejected', 'deleted'].includes(readString(fields, 'status').toLowerCase())) addReference(fields);
    }
    for (const doc of editRequests) {
      const fields = doc.fields || {};
      const uid = readString(fields, 'applicantUid');
      if (uid) owners.add(uid);
      if (readString(fields, 'status').toLowerCase() === 'pending') {
        addReference(fields.data?.mapValue?.fields || {});
      }
    }

    const candidates = [];
    let scannedFiles = 0;
    for (const ownerUid of owners) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)) continue;
      const folder = '/lawyers/' + ownerUid;
      const files = await listImageKitFolder(folder, headers);
      scannedFiles += files.length;
      for (const file of files) {
        if (!file?.fileId || typeof file.filePath !== 'string'
          || !file.filePath.startsWith(folder + '/') || typeof file.url !== 'string') continue;
        if (!referencedIds.has(String(file.fileId)) && !referencedUrls.has(normalizeImageUrl(file.url))) {
          // The folder listing can briefly retain stale entries after deletion.
          // Only show a candidate if the authoritative file-by-ID endpoint still finds it.
          const stillExists = await confirmImageKitFileExists(String(file.fileId), headers);
          if (!stillExists) continue;
          candidates.push({
            fileId: String(file.fileId),
            ownerUid,
            fileName: String(file.name || ''),
            filePath: file.filePath,
            url: file.url,
            size: Number(file.size || 0),
            createdAt: file.createdAt || null
          });
        }
      }
    }
    return res.status(200).json({
      scannedOwners: owners.size,
      scannedFiles,
      referencedImages: referencedIds.size + referencedUrls.size,
      orphanCount: candidates.length,
      candidates
    });
  } catch (error) {
    console.error('Lawyer ImageKit audit failed:', error.message);
    const status = /authentication/i.test(error.message) ? 401 : 500;
    return res.status(status).json({ error: 'تعذر فحص صور المحامين بأمان. ' + (status === 401 ? 'سجّل الدخول مجدداً.' : '') });
  }
};

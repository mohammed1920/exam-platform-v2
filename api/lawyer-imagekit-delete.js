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

async function listFirestoreCollection(name, token) {
  const rows = [];
  let pageToken = '';
  do {
    const url = new URL('https://firestore.googleapis.com/v1/projects/' + PROJECT_ID
      + '/databases/(default)/documents/' + name);
    url.searchParams.set('pageSize', '1000');
    url.searchParams.set('key', FIREBASE_API_KEY);
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) throw new Error('Unable to verify active lawyer image references.');
    const body = await response.json();
    rows.push(...(body.documents || []));
    pageToken = body.nextPageToken || '';
    if (rows.length > 20000) throw new Error('Image reference check exceeded its safety limit.');
  } while (pageToken);
  return rows;
}

function fieldString(fields, key) { return String(fields?.[key]?.stringValue || '').trim(); }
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
function sameImageUrl(left, right) {
  const a = normalizeImageUrl(left);
  const b = normalizeImageUrl(right);
  return Boolean(a && b && a === b);
}

async function hasActiveImageReference(fileId, imageUrl, token) {
  const [profiles, applications, edits] = await Promise.all([
    listFirestoreCollection('lawyerProfiles', token),
    listFirestoreCollection('lawyerApplications', token),
    listFirestoreCollection('lawyerEditRequests', token)
  ]);
  const matches = fields => {
    const id = fieldString(fields, 'logoFileId');
    const url = fieldString(fields, 'logoUrl');
    return Boolean((fileId && id === fileId) || (imageUrl && sameImageUrl(url, imageUrl)));
  };
  if (profiles.some(doc => matches(doc.fields || {}))) return true;
  if (applications.some(doc => {
    const fields = doc.fields || {};
    const status = fieldString(fields, 'status').toLowerCase();
    return !['rejected', 'deleted'].includes(status) && matches(fields);
  })) return true;
  return edits.some(doc => {
    const fields = doc.fields || {};
    if (fieldString(fields, 'status').toLowerCase() !== 'pending') return false;
    return matches(fields.data?.mapValue?.fields || {});
  });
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
    let fileId = String(body.fileId || '').trim();
    const fileUrl = String(body.fileUrl || '').trim();
    const ownerUid = String(body.ownerUid || '').trim();
    if ((!fileId && !fileUrl) || fileId.length > 180 || fileUrl.length > 2048
      || !/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)) {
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
    let fileRecord = null;
    if (fileId) {
      const lookupUrl = 'https://api.imagekit.io/v1/files/' + encodeURIComponent(fileId);
      const lookup = await fetch(lookupUrl, { headers });
      if (lookup.status === 404) return res.status(200).json({ deleted: true, verified: true, alreadyMissing: true });
      if (!lookup.ok) throw new Error('Unable to inspect ImageKit file.');
      fileRecord = await lookup.json();
    } else {
      const endpoint = new URL(process.env.IMAGEKIT_URL_ENDPOINT);
      const suppliedUrl = new URL(fileUrl);
      if (suppliedUrl.origin !== endpoint.origin || !suppliedUrl.pathname.startsWith(endpoint.pathname.replace(/\/$/, '') + '/')) {
        return res.status(403).json({ error: 'Image URL does not belong to this ImageKit endpoint.' });
      }
      const folder = '/lawyers/' + ownerUid;
      let match = null;
      for (let skip = 0; skip < 10000; skip += 1000) {
        const listUrl = new URL('https://api.imagekit.io/v1/files');
        listUrl.searchParams.set('path', folder);
        listUrl.searchParams.set('limit', '1000');
        listUrl.searchParams.set('skip', String(skip));
        const listing = await fetch(listUrl, { headers });
        if (!listing.ok) throw new Error('Unable to resolve the legacy ImageKit image.');
        const page = await listing.json();
        if (!Array.isArray(page)) throw new Error('Unexpected ImageKit file listing.');
        match = page.find(item => sameImageUrl(item.url, fileUrl) && typeof item.filePath === 'string'
          && item.filePath.startsWith(folder + '/')) || match;
        if (match || page.length < 1000) break;
      }
      if (!match) return res.status(409).json({ error: 'تعذر تحديد معرّف الصورة القديمة في ImageKit؛ لم يتم تأكيد حذفها.' });
      fileRecord = match;
      fileId = String(match.fileId || '');
    }
    const expectedPrefix = '/lawyers/' + ownerUid + '/';
    if (!fileId || typeof fileRecord?.filePath !== 'string' || !fileRecord.filePath.startsWith(expectedPrefix)) {
      return res.status(403).json({ error: 'Image does not belong to the specified lawyer folder.' });
    }

    if (isAdmin && await hasActiveImageReference(fileId, fileRecord.url || fileUrl, token)) {
      return res.status(409).json({ error: 'لا يمكن حذف الصورة لأنها ما زالت مرتبطة بملف محامٍ أو طلب تعديل نشط.' });
    }

    const deleteUrl = 'https://api.imagekit.io/v1/files/' + encodeURIComponent(fileId);
    const deletion = await fetch(deleteUrl, { method: 'DELETE', headers });
    if (deletion.status !== 404 && !deletion.ok) {
      throw new Error('ImageKit could not delete the image.');
    }

    // A successful DELETE response alone is not proof that the object is gone.
    // Verify the exact file ID against ImageKit before reporting success.
    const alreadyMissing = deletion.status === 404;
    const delays = alreadyMissing ? [] : [250, 600, 1200, 2000];
    let confirmedMissing = alreadyMissing;
    let lastLookupStatus = null;
    for (const delay of delays) {
      await new Promise(resolve => setTimeout(resolve, delay));
      const verification = await fetch(deleteUrl, { headers });
      lastLookupStatus = verification.status;
      if (verification.status === 404) {
        confirmedMissing = true;
        break;
      }
      if (!verification.ok) {
        throw new Error('ImageKit deletion was sent, but the file removal could not be verified.');
      }
    }
    if (!confirmedMissing) {
      throw new Error('ImageKit accepted the deletion request, but the image is still present. Retry after checking the file status.');
    }
    return res.status(200).json({ deleted: true, verified: true, alreadyMissing });
  } catch (error) {
    console.error('Lawyer ImageKit deletion failed:', error.message);
    const status = /authentication/i.test(error.message) ? 401 : 500;
    return res.status(status).json({ error: status === 401 ? 'انتهت جلسة الإدارة أو تعذر التحقق منها.' : (error.message || 'تعذر حذف الصورة والتحقق من اختفائها من ImageKit.') });
  }
};

import { handleUpload } from '@vercel/blob/client';
import { getUserFromSession } from '../_lib/session.js';
import { DOC_KIND_IDS, UPLOAD_TYPES, MAX_UPLOAD_BYTES } from '../../src/components/designer/documentKinds.js';

/**
 * Hands the browser a one-time token so a template file (up to 40 MB) uploads
 * straight to Vercel Blob instead of through this function's 4.5 MB body limit.
 * The record is saved afterwards with POST /api/designer/documents.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = req.body || {};
    // Blob's own "upload completed" callback carries no session; it needs no answer from us.
    if (body.type === 'blob.upload-completed') {
      const out = await handleUpload({ body, request: req, onBeforeGenerateToken: async () => ({}), onUploadCompleted: async () => {} });
      return res.status(200).json(out);
    }
    const user = await getUserFromSession(req);
    if (!user || user.guest) return res.status(401).json({ error: 'Unauthorized' });
    const out = await handleUpload({
      body,
      request: req,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname) => {
        const [root, kind] = String(pathname).split('/');
        if (root !== 'designer-docs' || !DOC_KIND_IDS.includes(kind)) throw new Error('Unknown document type.');
        return {
          allowedContentTypes: Object.keys(UPLOAD_TYPES),
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true
        };
      },
      onUploadCompleted: async () => {}
    });
    return res.status(200).json(out);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Upload failed.' });
  }
}

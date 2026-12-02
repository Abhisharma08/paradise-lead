import handle from '../lib/vercel-handler.mjs';

export default function config(req, res) {
  req.url = '/api/config';
  return handle(req, res);
}

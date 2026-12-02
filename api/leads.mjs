import handle from '../lib/vercel-handler.mjs';

export default function leads(req, res) {
  req.url = '/api/leads';
  return handle(req, res);
}

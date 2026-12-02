import { createApp } from '../src/app.js';

export async function demarrer() {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const api = async (method, path, { token, body, form } = {}) => {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body) headers['content-type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  };
  let n = 0;
  const inscrire = async () => {
    n += 1;
    const email = `archi${n}-${Date.now()}@test.ma`;
    const r = await api('POST', '/auth/register', { body: { email, password: 'motdepasse1', nom: 'Archi', cabinet_nom: `Cabinet ${n}` } });
    return r.data.token;
  };
  return { api, inscrire, close: () => server.close() };
}

export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

export function formFichier(champ, buffer, type, nom) {
  const f = new FormData();
  f.append(champ, new Blob([buffer], { type }), nom);
  return f;
}

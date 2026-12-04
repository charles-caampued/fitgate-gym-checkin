/**
 * HTTP helpers for endpoint tests, using only Node built-ins: the app is started on a
 * random free port (app.listen(0)) for each request and called with the built-in fetch,
 * as the ELEC3 guide asks. Redirects are not followed, so tests can check 302s.
 *
 *   const res = await request(app).post('/api/x').set('X-CSRF-Token', t).send({ a: 1 });
 *   res.status, res.body (parsed JSON or {}), res.text, res.headers (lower-case keys)
 *
 * request.agent(app) keeps cookies between requests, like a browser session.
 */
import * as usersRepository from '../../src/repositories/usersRepository.js';
import * as passwordService from '../../src/services/passwordService.js';
import * as memberIdentity from '../../src/services/memberIdentity.js';

const PASSWORD = 'test password 123';
// Keep the real fetch: tests may mock globalThis.fetch (external APIs) with mock.method().
const realFetch = globalThis.fetch;

async function call(app, method, path, { headers = {}, body, form = false, jar = null } = {}) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    const h = { ...headers };
    if (jar && jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (body !== undefined) {
      if (form) {
        h['content-type'] = 'application/x-www-form-urlencoded';
        payload = new URLSearchParams(body).toString();
      } else {
        h['content-type'] = h['content-type'] || 'application/json';
        payload = typeof body === 'string' ? body : JSON.stringify(body);
      }
    }
    const res = await realFetch(`http://127.0.0.1:${port}${path}`, { method, headers: h, body: payload, redirect: 'manual' });
    const text = await res.text();
    const setCookie = res.headers.getSetCookie();
    if (jar) {
      for (const c of setCookie) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        const name = pair.slice(0, i).trim();
        const value = pair.slice(i + 1).trim();
        if (/expires=Thu, 01 Jan 1970/i.test(c) || value === '') jar.delete(name);
        else jar.set(name, value);
      }
    }
    const headersOut = Object.fromEntries(res.headers.entries());
    if (setCookie.length) headersOut['set-cookie'] = setCookie;
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = {};
    }
    return { status: res.status, text, body: json, headers: headersOut };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

/** A request builder with the small chainable API the tests use: .set(), .type('form'), .send(). */
function builder(app, method, path, jar) {
  const opts = { headers: {}, jar };
  const req = {
    set(name, value) {
      opts.headers[name] = value;
      return req;
    },
    type(kind) {
      if (kind === 'form') opts.form = true;
      return req;
    },
    send(body) {
      opts.body = body;
      return req;
    },
    then(resolve, reject) {
      return call(app, method, path, opts).then(resolve, reject);
    },
  };
  return req;
}

function client(app, jar = null) {
  const c = {};
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) c[m] = (path) => builder(app, m.toUpperCase(), path, jar);
  return c;
}

/** request(app).get('/x') — one-off request without cookies. request.agent(app) keeps cookies. */
function request(app) {
  return client(app);
}
request.agent = (app) => client(app, new Map());

async function createUser(role, email, extra = {}) {
  const id = usersRepository.insert({
    role,
    email,
    passwordHash: await passwordService.hash(PASSWORD),
    fullName: `${role} ${email.split('@')[0]}`,
    ...extra,
  });
  if (role === 'member') memberIdentity.createProfile(id, { channel: 'online' });
  return id;
}

/** An agent (keeps cookies) with a CSRF token ready to send. */
async function agentWithCsrf(app) {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf');
  agent.csrf = res.body.data.csrfToken;
  return agent;
}

async function loggedInAgent(app, email) {
  const agent = await agentWithCsrf(app);
  const res = await agent.post('/api/auth/login').set('X-CSRF-Token', agent.csrf).send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  // login regenerates the session, so fetch a fresh token
  agent.csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
  return agent;
}

export { PASSWORD, request, createUser, agentWithCsrf, loggedInAgent };

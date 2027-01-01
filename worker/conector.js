// Conector para Muse: un servidor MCP (/mcp, Streamable HTTP sin sesiones) con permiso por OAuth. Muse se conecta con la dirección
// y Pablo lo autoriza con un código de un solo uso que da la app; sin ese código no se puede ni registrar otra aplicación.
// Entiende la versión de 2026 del protocolo y las anteriores, que empiezan con `initialize`.
import { AuthorizationError, CimdFetchError, getOAuthApi, OAuthProvider } from '@cloudflare/workers-oauth-provider';
import { anotar } from './anotar.js';
import { INSTRUCCIONES, listaDeHerramientas, usarHerramienta } from './muse.js';
import { trabajo } from './trabajos.js';
import { json } from './util.js';

const DIA = 24 * 60 * 60;
const USUARIO = 'pablo';
const PERMISO = 'inventario';
const FUENTE = 'muse';

// ---------- Permiso ----------

const codigos = (env) => trabajo(env, 'conector');

/** Las opciones dependen de la dirección, que en pruebas es otra. */
const opciones = (env, origen) => ({
  apiRoute: '/mcp',
  apiHandler: { fetch: (request, e, ctx) => mcp(request, { ...e, esperar: (p) => ctx.waitUntil(p) }, origen) },
  defaultHandler: { fetch: (request, e) => permiso(request, e, origen) },
  authorizeEndpoint: '/conector/permiso',
  tokenEndpoint: '/conector/token',
  clientRegistrationEndpoint: '/conector/registro',
  clientRegistrationCallback: async () =>
    (await codigos(env).hayCodigo()) ? undefined : { code: 'access_denied', description: 'Primero abre Revende, Ajustes, Conectar con Muse.', status: 403 },
  clientIdMetadataDocumentEnabled: true,
  scopesSupported: [PERMISO, 'offline_access'],
  requiredScopes: [PERMISO],
  resourceMetadata: { resource: `${origen}/mcp`, authorization_servers: [origen], resource_name: 'Revende' },
  // Mientras Muse lo use sigue conectado; tras 90 días sin usarse hay que volver a autorizarlo.
  refreshTokenTTL: 90 * DIA,
  refreshTokenIdleTTL: 90 * DIA,
});

export const esRutaConector = (ruta) => /^\/(mcp|conector\/(permiso|token|registro)|\.well-known\/oauth-[a-z-]+(\/mcp)?)$/.test(ruta);

export const conector = (request, env, ctx) => new OAuthProvider(opciones(env, new URL(request.url).origin)).fetch(request, env, ctx);

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function pagina(titulo, cuerpo, { status = 200, headers = new Headers() } = {}) {
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'no-store');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('content-security-policy', `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`);
  return new Response(
    `<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo}</title>
<style>
:root{color-scheme:light dark;--f:#f4f6fb;--s:#fff;--t:#0b1533;--g:#55607d;--b:#c9d1e6;--p:#1f5bff;--r:#b3261e}
@media(prefers-color-scheme:dark){:root{--f:#0a1024;--s:#131c38;--t:#f2f5ff;--g:#a9b4d3;--b:#33406a;--p:#2f67ff;--r:#ffb4ab}}
*{box-sizing:border-box}body{margin:0;background:var(--f);color:var(--t);font:17px/1.5 system-ui,sans-serif}
main{max-width:26rem;margin:0 auto;padding:2rem 1.25rem}h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}
p,li{color:var(--g);margin:0 0 .75rem}ul{padding-left:1.25rem;margin:0 0 1rem}strong{color:var(--t)}
form{background:var(--s);border-radius:20px;padding:1.25rem;margin-top:1.25rem}label{display:block;font-weight:600;margin-bottom:.5rem}
input{width:100%;min-height:56px;border:1px solid var(--b);border-radius:14px;background:var(--f);color:var(--t);font:600 1.6rem/1 system-ui;letter-spacing:.12em;text-align:center}
button{width:100%;min-height:52px;border:0;border-radius:14px;font:600 1.05rem system-ui;margin-top:.75rem;background:var(--p);color:#fff}
button.no{background:transparent;color:var(--t);border:1px solid var(--b)}.mal{color:var(--r);font-weight:600}
</style><main>${cuerpo}</main></html>`,
    { status, headers },
  );
}

const aviso = (titulo, texto, status = 400) => pagina(titulo, `<h1>${titulo}</h1><p>${texto}</p>`, { status });

/** La página que abre Muse: Pablo ve quién pide permiso y a dónde llega, y escribe el código de la app. */
async function permiso(request, env, origen) {
  const url = new URL(request.url);
  if (url.pathname !== '/conector/permiso') return json({ ok: false, error: 'Ruta no válida' }, 404);
  const oauth = getOAuthApi(opciones(env, origen), env);
  try {
    if (request.method === 'POST') return await decidir(request, env, oauth, url);
    if (request.method !== 'GET') return json({ ok: false, error: 'Usa GET o POST' }, 405);
    // Sin un código en curso no hay nada que autorizar, y no se consulta la página de quien lo pide.
    if (!(await codigos(env).hayCodigo())) {
      return aviso('Falta el código', 'Abre la app Revende, entra a Ajustes y toca «Conectar con Muse» para ver tu código. Luego vuelve a intentarlo en Muse.', 403);
    }
    const pide = await oauth.parseAuthRequest(request);
    const quien = await oauth.describeConsent(pide);
    const paso = await oauth.beginConsent(pide);
    const nombre = escapar(quien.clientName || 'Una aplicación');
    return pagina(
      'Conectar con Revende',
      `<h1>¿Dejar que ${nombre} use tu inventario?</h1>
<p>${quien.clientDomain ? `Es de <strong>${escapar(quien.clientDomain)}</strong>.` : 'El nombre lo puso la propia aplicación.'} El permiso llega a <strong>${escapar(quien.redirectHost)}</strong>${quien.redirectIsLoopback ? ', un programa de este equipo' : ''}. Si no lo pediste tú, cierra esta página.</p>
<ul><li>Podrá ver lo que tienes sin vender, con sus fotos y precios de venta.</li><li>Podrá guardar el enlace de cada anuncio y el precio de Marketplace.</li><li>Las ventas, los apartados y los cambios de modelo los confirmas tú.</li><li>No podrá borrar nada ni ver cuánto te costó.</li></ul>
<form method="post"><input type="hidden" name="paso" value="${escapar(paso.handle)}">
<label for="codigo">Código que te da la app Revende</label>
<input id="codigo" name="codigo" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0000 0000" autofocus>
${url.searchParams.has('mal') ? '<p class="mal" role="alert">Ese código no es correcto o ya venció. Revísalo en la app.</p>' : ''}
<button name="decision" value="si">Dar permiso</button><button class="no" name="decision" value="no" formnovalidate>No dar permiso</button></form>`,
      { headers: paso.headers },
    );
  } catch (e) {
    if (e instanceof AuthorizationError && e.redirectTo) return Response.redirect(e.redirectTo, 302);
    if (e instanceof AuthorizationError) return aviso('No se pudo conectar', 'La página venció o ya se usó. Vuelve a intentarlo desde Muse.');
    if (e instanceof CimdFetchError) return aviso('No se pudo conectar', 'No se pudo comprobar quién pide el permiso. Vuelve a intentarlo desde Muse.');
    throw e;
  }
}

async function decidir(request, env, oauth, url) {
  const datos = await request.clone().formData();
  const paso = String(datos.get('paso') ?? '');
  if (datos.get('decision') !== 'si') {
    const no = await oauth.denyConsent(request, paso);
    return new Response(null, { status: 302, headers: no.headers });
  }
  if (!(await codigos(env).usarCodigo(String(datos.get('codigo') ?? '')))) {
    url.searchParams.set('mal', '1');
    return Response.redirect(url.href, 303);
  }
  const si = await oauth.approveConsent(request, paso, { scope: [PERMISO] });
  const quien = await oauth.describeConsent(si.request);
  const { redirectTo } = await oauth.completeAuthorization({
    request: si.request,
    userId: USUARIO,
    metadata: { nombre: String(quien.clientName || quien.redirectHost).slice(0, 60) },
    scope: si.request.scope,
    props: {},
  });
  si.headers.set('location', redirectTo);
  return new Response(null, { status: 302, headers: si.headers });
}

// ---------- Desde la app ----------

/** GET /api/conector: quién está conectado · POST /api/conector: código nuevo · DELETE /api/conector/<id>: desconectar. */
export async function administrar(request, env, url) {
  const oauth = getOAuthApi(opciones(env, url.origin), env);
  const id = /^\/api\/conector\/([\w-]+)$/.exec(url.pathname)?.[1];
  if (id) {
    if (request.method !== 'DELETE') return json({ ok: false, error: 'Usa DELETE' }, 405);
    await oauth.revokeGrant(id, USUARIO);
  } else if (request.method === 'POST') return json({ ok: true, direccion: `${url.origin}/mcp`, ...(await codigos(env).nuevoCodigo()) });
  else if (request.method !== 'GET') return json({ ok: false, error: 'Usa GET o POST' }, 405);
  const [{ items }, uso] = await Promise.all([
    oauth.listUserGrants(USUARIO),
    env.DB.prepare('SELECT bien FROM estado_fuentes WHERE fuente = ?').bind(FUENTE).first(),
  ]);
  const conexiones = items.filter((g) => g.id !== id).map((g) => ({ id: g.id, nombre: g.metadata?.nombre ?? 'Muse', desde: new Date(g.createdAt * 1000).toISOString() }));
  return json({ ok: true, direccion: `${url.origin}/mcp`, conexiones, ultimo_uso: uso?.bien ?? null });
}

// ---------- Protocolo ----------

const ACTUAL = '2026-07-28';
const ANTERIORES = ['2025-11-25', '2025-06-18', '2025-03-26'];
const META = 'io.modelcontextprotocol/';
const SERVIDOR = { name: 'revende', title: 'Revende', version: '3.0.0' };
const PUEDE = { tools: {} };

const contestar = (id, result, status = 200) => Response.json({ jsonrpc: '2.0', id, result }, { status });
const falla = (id, code, message, status, data) => Response.json({ jsonrpc: '2.0', id: id ?? null, error: { code, message, data } }, { status });

async function mcp(request, env, origen) {
  // No se guarda nada entre llamadas: no hay avisos que escuchar ni sesión que cerrar.
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const m = await request.json().catch(() => null);
  if (!m || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return falla(null, -32600, 'Se espera un solo mensaje JSON-RPC', 400);
  const { id, method, params = {} } = m;
  if (id === undefined) return new Response(null, { status: 202 });

  const version = params._meta?.[`${META}protocolVersion`];
  if (version !== undefined) {
    if (version !== ACTUAL) return falla(id, -32022, 'Unsupported protocol version', 400, { supported: [ACTUAL, ...ANTERIORES], requested: version });
    const dice = (encabezado, valor) => request.headers.get(encabezado) === valor;
    if (!dice('mcp-protocol-version', version) || !dice('mcp-method', method) || (method === 'tools/call' && !dice('mcp-name', params.name))) {
      return falla(id, -32020, 'Header mismatch', 400);
    }
  }
  const nueva = version === ACTUAL;
  const con = (r, extra = {}) => contestar(id, nueva ? { resultType: 'complete', ...r, ...extra, _meta: { [`${META}serverInfo`]: SERVIDOR } } : r);
  const guardable = { ttlMs: 60 * 60 * 1000, cacheScope: 'private' };

  if (method === 'initialize') {
    return contestar(id, { protocolVersion: ANTERIORES.includes(params.protocolVersion) ? params.protocolVersion : ANTERIORES[0], capabilities: PUEDE, serverInfo: SERVIDOR, instructions: INSTRUCCIONES });
  }
  if (method === 'server/discover') return con({ supportedVersions: [ACTUAL, ...ANTERIORES], capabilities: PUEDE, instructions: INSTRUCCIONES }, guardable);
  if (method === 'ping' && !nueva) return contestar(id, {});
  if (method === 'tools/list') return con({ tools: listaDeHerramientas }, guardable);
  if (method === 'tools/call') {
    try {
      const r = await usarHerramienta(env, params.name, params.arguments, origen);
      if (!r) return falla(id, -32602, `No existe la herramienta ${String(params.name).slice(0, 60)}`, nueva ? 400 : 200);
      anotar(env, FUENTE);
      return con(r);
    } catch (e) {
      console.error('muse', String(params.name).slice(0, 60), String(e).slice(0, 300));
      anotar(env, FUENTE, 'No se pudo guardar lo que mandó Muse');
      return con({ content: [{ type: 'text', text: 'Revende no pudo hacerlo. Inténtalo más tarde.' }], isError: true });
    }
  }
  return falla(id, -32601, 'Method not found', nueva ? 404 : 200);
}

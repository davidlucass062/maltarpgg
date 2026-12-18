const API_ORIGIN = 'http://api.santagroup.com.br:4030';
const ALLOWED_QUERIES = new Set([
  'accounts_created_per_day',
  'bans_per_day_by_tag',
  'recruitment_per_day',
  'whitelists_per_day',
  'health',
  'queries',
  'cache/status',
]);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

async function readJson(response) {
  const text = await response.text();
  if (text.length > 1_000_000) throw new Error('Resposta acima do limite permitido.');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('A API respondeu com conteúdo que não é JSON.');
  }
}

export default async function metricsHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Método não permitido.' });
  }

  const accessToken = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!accessToken) return send(res, 401, { error: 'Sessão necessária.' });

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const apiToken = process.env.SANTA_API_BEARER_TOKEN;
  if (!supabaseUrl || !supabaseAnonKey || !apiToken) {
    return send(res, 503, { error: 'A integração ainda não foi configurada no servidor.' });
  }

  try {
    const authResponse = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!authResponse.ok) return send(res, 401, { error: 'Sessão inválida ou expirada.' });
    const user = await readJson(authResponse);

    const rolesUrl = new URL('/rest/v1/user_roles', supabaseUrl);
    rolesUrl.searchParams.set('select', 'app_roles(can_view,can_admin)');
    rolesUrl.searchParams.set('user_id', `eq.${user.id}`);
    const roleResponse = await fetch(rolesUrl, {
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!roleResponse.ok) return send(res, 403, { error: 'Não foi possível validar as permissões.' });
    const roleRows = await readJson(roleResponse);
    const hasAccess = Array.isArray(roleRows) && roleRows.some((row) => {
      const roles = Array.isArray(row.app_roles) ? row.app_roles : [row.app_roles];
      return roles.some((role) => role?.can_view || role?.can_admin);
    });
    if (!hasAccess) return send(res, 403, { error: 'Acesso não autorizado.' });

    const requestUrl = new URL(req.url, 'http://localhost');
    const query = requestUrl.searchParams.get('query') || '';
    if (!ALLOWED_QUERIES.has(query)) return send(res, 400, { error: 'Consulta inválida.' });

    const path = query === 'cache/status' ? '/cache/status' : query === 'health' ? '/health' : query === 'queries' ? '/queries' : `/data/${query}`;
    const upstreamUrl = new URL(path, API_ORIGIN);
    if (query !== 'health' && query !== 'queries' && query !== 'cache/status') upstreamUrl.searchParams.set('city', 'Malta');
    const headers = { Accept: 'application/json' };
    if (query !== 'health') headers.Authorization = `Bearer ${apiToken}`;

    const upstreamResponse = await fetch(upstreamUrl, {
      headers,
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    const data = await readJson(upstreamResponse);
    if (!upstreamResponse.ok) {
      return send(res, upstreamResponse.status, { error: `A API externa respondeu HTTP ${upstreamResponse.status}.`, data });
    }
    return send(res, 200, { query, data });
  } catch (error) {
    const message = error?.name === 'TimeoutError' ? 'A consulta excedeu o tempo limite.' : error?.message || 'Falha ao consultar a API.';
    return send(res, 502, { error: message });
  }
}

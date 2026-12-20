// テスト用の「Supabase のふりをするサーバー」。ブラウザから Supabase への通信を横取りして、メモリ上の表で答える。
// 本番と同じように「自分（owner）の行しか見えない・書けない」ようにしてある。
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');

export class FakeSupabase {
  constructor() {
    this.users = [];          // {id, email, password}
    this.db = {kids: [], kid_state: [], activity_log: []};
    this.down = false;        // true のあいだは通信できない（機内モード）
    this.dropActivityResponse = 0; // activity_log を保存したあと、返事を届けない回数
    this.requests = [];
  }
  addUser(email, password) {
    const u = {id: crypto.randomUUID(), email, password};
    this.users.push(u);
    return u;
  }
  userOf(email) { return this.users.find(u => u.email === email); }
  rows(table, email) { const u = this.userOf(email); return this.db[table].filter(r => r.owner === u.id); }

  session(u) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp})}.sig`;
    return {
      access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + u.id,
      user: {id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString()},
    };
  }

  async install(page) {
    await page.route(/supabase\.co\//, route => this.handle(route));
  }

  async handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    this.requests.push(`${req.method()} ${url.pathname}${url.search}`);
    if (this.down) return route.abort('internetdisconnected');
    const json = (status, body) => route.fulfill({status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body)});
    const body = () => { try { return JSON.parse(req.postData() || 'null'); } catch (e) { return null; } };
    const p = url.pathname;

    // ---- Auth ----
    if (p === '/auth/v1/token') {
      const b = body();
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const u = this.users.find(x => 'r-' + x.id === b.refresh_token);
        return u ? json(200, this.session(u)) : json(400, {code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token'});
      }
      const u = this.users.find(x => x.email === b.email && x.password === b.password);
      return u ? json(200, this.session(u)) : json(400, {code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials'});
    }
    if (p === '/auth/v1/signup') {
      const b = body();
      if (this.userOf(b.email)) return json(422, {code: 422, error_code: 'user_already_exists', msg: 'User already registered'});
      return json(200, this.session(this.addUser(b.email, b.password)));
    }
    if (p === '/auth/v1/logout') return route.fulfill({status: 204, body: ''});
    if (p === '/auth/v1/user') {
      const u = this.authUser(req);
      return u ? json(200, this.session(u).user) : json(401, {code: 401, msg: 'unauthorized'});
    }

    // ---- REST（PostgREST のふり）----
    const m = p.match(/^\/rest\/v1\/(\w+)$/);
    if (!m || !this.db[m[1]]) return json(404, {message: 'not found: ' + p});
    const table = m[1], u = this.authUser(req);
    if (!u) return json(401, {code: '42501', message: 'not logged in'});
    const deny = () => json(403, {code: '42501', message: `new row violates row-level security policy for table "${table}"`});

    if (req.method() === 'GET') {
      let rows = this.db[table].filter(r => r.owner === u.id);
      for (const [k, v] of url.searchParams) {
        if (k === 'select') continue;
        const inm = v.match(/^in\.\((.*)\)$/);
        if (inm) { const set = new Set(inm[1].split(',').map(s => s.replace(/^"|"$/g, ''))); rows = rows.filter(r => set.has(String(r[k]))); }
        const eq = v.match(/^eq\.(.*)$/);
        if (eq) rows = rows.filter(r => String(r[k]) === eq[1]);
      }
      const cols = (url.searchParams.get('select') || '*').split(',');
      return json(200, rows.map(r => cols[0] === '*' ? r : Object.fromEntries(cols.map(c => [c, r[c]]))));
    }
    if (req.method() === 'POST') {
      const prefer = req.headers()['prefer'] || '';
      const key = url.searchParams.get('on_conflict') || 'id';
      const list = [].concat(body() || []);
      const ownsKid = id => this.db.kids.some(k => k.id === id && k.owner === u.id);
      for (const row of list) {
        if (table !== 'kids' && !ownsKid(row.kid_id)) return deny();
        const old = this.db[table].find(r => r[key] === row[key]);
        if (old && old.owner !== u.id) return deny();
      }
      for (const row of list) {
        const old = this.db[table].find(r => r[key] === row[key]);
        if (old) { if (!prefer.includes('ignore-duplicates')) Object.assign(old, row); }
        else this.db[table].push({...row, owner: u.id, ...(table === 'activity_log' ? {id: this.db[table].length + 1} : {})});
      }
      if (table === 'activity_log' && this.dropActivityResponse > 0) { this.dropActivityResponse--; return route.abort('connectionreset'); }
      return route.fulfill({status: 201, body: ''});
    }
    return json(405, {message: 'method not allowed'});
  }

  authUser(req) {
    const a = req.headers()['authorization'] || '';
    const t = a.replace(/^Bearer /, '').split('.')[1];
    if (!t) return null;
    try { const c = JSON.parse(Buffer.from(t, 'base64url').toString()); return this.users.find(u => u.id === c.sub) || null; } catch (e) { return null; }
  }
}

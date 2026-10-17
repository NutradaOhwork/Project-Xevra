const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { test } = require("node:test");
const { createCommunityAuth } = require("../services/community-auth");

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function withServer(discordFetch, run, options = {}) {
  let clock = 1000;
  const auth = createCommunityAuth({
    clientId: "test-client",
    clientSecret: "test-secret",
    redirectUri: "http://localhost:3000/auth/discord/callback",
    guildId: "1429010352175058946",
    botToken: options.botToken,
    publicRoot: path.join(__dirname, "..", "public"),
    fetch: discordFetch,
    now: () => clock,
  });
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    if (!auth.shouldHandle(request, pathname)) { response.writeHead(404); response.end(); return; }
    auth.handle(request, response, pathname).catch(error => {
      response.writeHead(500);
      response.end(error.message);
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try { await run({ origin, advance: ms => { clock += ms; } }); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

async function begin(origin) {
  const response = await fetch(origin + "/auth/discord/start", { redirect: "manual" });
  const authorize = new URL(response.headers.get("location"));
  return {
    authorize,
    state: authorize.searchParams.get("state"),
    cookie: response.headers.get("set-cookie").split(";")[0],
  };
}

test("a blank OAuth Client ID is not replaced by a default application", async () => {
  const auth = createCommunityAuth({
    clientId: "",
    clientSecret: "test-secret",
    redirectUri: "http://localhost:3000/auth/discord/callback",
  });
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    auth.handle(request, response, pathname).catch(error => {
      response.writeHead(500);
      response.end(error.message);
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const session = await fetch(origin + "/api/community/session");
    assert.deepEqual(await session.json(), { authenticated: false, configured: false });

    const start = await fetch(origin + "/auth/discord/start", { redirect: "manual" });
    assert.equal(start.headers.get("location"), "/community?status=setup");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("RNC pages require a verified Discord session", async () => {
  await withServer(async () => { throw new Error("Discord should not be called"); }, async ({ origin }) => {
    for (const page of ["/community/rnc", "/community/rnc/profiles.html", "/community/rnc/editor"]) {
      const response = await fetch(origin + page, { redirect: "manual" });
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), "/community");
    }
    const gate = await fetch(origin + "/community");
    assert.equal(gate.status, 200);
    assert.match(await gate.text(), /เชื่อมต่อ Discord/);
  });
});

test("server preview returns only the Discord icon, name, and online count", async () => {
  let calls = 0;
  await withServer(async (url, init) => {
    calls += 1;
    assert.equal(url, "https://discord.com/api/v10/guilds/1429010352175058946?with_counts=true");
    assert.equal(init.headers.Authorization, "Bot test-bot-token");
    return json({
      id: "1429010352175058946",
      name: "Reverse : Noir Chronicle",
      icon: "abc123",
      approximate_presence_count: 14,
      members: [{ username: "must not be returned" }],
    });
  }, async ({ origin }) => {
    const first = await fetch(origin + "/api/community/preview");
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), {
      name: "Reverse : Noir Chronicle",
      iconUrl: "https://cdn.discordapp.com/icons/1429010352175058946/abc123.png?size=128",
      onlineCount: 14,
    });
    const cached = await fetch(origin + "/api/community/preview");
    assert.deepEqual(await cached.json(), {
      name: "Reverse : Noir Chronicle",
      iconUrl: "https://cdn.discordapp.com/icons/1429010352175058946/abc123.png?size=128",
      onlineCount: 14,
    });
    assert.equal(calls, 1);
  }, { botToken: "test-bot-token" });
});

test("OAuth state and guild membership grant access", async () => {
  const requested = [];
  await withServer(async (url, init) => {
    requested.push(url);
    if (url.endsWith("/oauth2/token")) return json({ access_token: "test-token", token_type: "Bearer", expires_in: 3600 });
    if (url.endsWith("/users/@me")) return json({ id: "123", username: "member" });
    if (url.endsWith("/member")) {
      assert.equal(init.headers.Authorization, "Bearer test-token");
      return json({ user: { id: "123" } });
    }
    throw new Error("Unexpected Discord URL");
  }, async ({ origin }) => {
    const login = await begin(origin);
    assert.equal(login.authorize.searchParams.get("scope"), "identify guilds.members.read");
    assert.equal(login.authorize.searchParams.get("client_id"), "test-client");
    const callback = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get("location"), "/community/rnc");
    const sessionCookie = /rnc_session=[^;]+/.exec(callback.headers.get("set-cookie"))[0];
    const gallery = await fetch(origin + "/community/rnc", { headers: { Cookie: sessionCookie }, redirect: "manual" });
    assert.equal(gallery.status, 200);
    assert.match(await gallery.text(), /Character Gallery/);
    const status = await fetch(origin + "/api/community/session", { headers: { Cookie: sessionCookie } });
    assert.deepEqual(await status.json(), { authenticated: true, name: "member" });
  });
  assert.ok(requested.some(url => url.endsWith("/users/@me/guilds/1429010352175058946/member")));
});

test("OAuth exchange failures expose Discord status and code without its response body", async () => {
  await withServer(async url => {
    if (url.endsWith("/oauth2/token")) {
      return json({ message: "Invalid OAuth2 redirect_uri", code: 0 }, 400);
    }
    throw new Error("Unexpected Discord URL");
  }, async ({ origin }) => {
    const login = await begin(origin);
    const callback = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    const location = new URL(callback.headers.get("location"), origin);
    assert.equal(location.pathname, "/community");
    assert.equal(location.searchParams.get("status"), "oauth");
    assert.equal(location.searchParams.get("discord_status"), "400");
    assert.equal(location.searchParams.get("discord_code"), "0");
    assert.equal(location.searchParams.has("message"), false);
  });
});

test("invalid OAuth state and non-members cannot enter", async () => {
  await withServer(async url => {
    if (url.endsWith("/oauth2/token")) return json({ access_token: "test-token", token_type: "Bearer", expires_in: 3600 });
    if (url.endsWith("/users/@me")) return json({ id: "123", username: "guest" });
    if (url.endsWith("/member")) return json({ message: "Unknown Member" }, 404);
    throw new Error("Unexpected Discord URL");
  }, async ({ origin }) => {
    const login = await begin(origin);
    const invalid = await fetch(origin + "/auth/discord/callback?code=valid&state=wrong", {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    assert.equal(invalid.headers.get("location"), "/community?status=state");
    const denied = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    assert.equal(denied.headers.get("location"), "/community?status=not-member");
    assert.equal(/rnc_session=/.test(denied.headers.get("set-cookie")), false);
  });
});

test("missing member scope asks the user to consent again", async () => {
  await withServer(async url => {
    if (url.endsWith("/oauth2/token")) {
      return json({ access_token: "test-token", token_type: "Bearer", expires_in: 3600, scope: "identify" });
    }
    throw new Error("The user and guild endpoints must not be called without the member scope");
  }, async ({ origin }) => {
    const login = await begin(origin);
    const callback = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    assert.equal(callback.headers.get("location"), "/community?status=scope");

    const reauthorize = await fetch(origin + "/auth/discord/start?consent=1", { redirect: "manual" });
    const authorizeUrl = new URL(reauthorize.headers.get("location"));
    assert.equal(authorizeUrl.searchParams.get("prompt"), "consent");
    assert.equal(authorizeUrl.searchParams.get("scope"), "identify guilds.members.read");
  });
});

test("a forbidden membership lookup is reported as a scope issue", async () => {
  await withServer(async url => {
    if (url.endsWith("/oauth2/token")) {
      return json({ access_token: "test-token", token_type: "Bearer", expires_in: 3600, scope: "identify guilds.members.read" });
    }
    if (url.endsWith("/users/@me")) return json({ id: "123", username: "member" });
    if (url.endsWith("/member")) return json({ message: "Missing Access", code: 50001 }, 403);
    throw new Error("Unexpected Discord URL");
  }, async ({ origin }) => {
    const login = await begin(origin);
    const callback = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    assert.equal(callback.headers.get("location"), "/community?status=scope");
  });
});

test("membership is checked again after the cache window", async () => {
  let member = true;
  await withServer(async url => {
    if (url.endsWith("/oauth2/token")) return json({ access_token: "test-token", token_type: "Bearer", expires_in: 3600 });
    if (url.endsWith("/users/@me")) return json({ id: "123", username: "member" });
    if (url.endsWith("/member")) return member ? json({}) : json({ message: "Unknown Member" }, 404);
    throw new Error("Unexpected Discord URL");
  }, async ({ origin, advance }) => {
    const login = await begin(origin);
    const callback = await fetch(origin + `/auth/discord/callback?code=valid&state=${login.state}`, {
      headers: { Cookie: login.cookie }, redirect: "manual",
    });
    const sessionCookie = /rnc_session=[^;]+/.exec(callback.headers.get("set-cookie"))[0];
    member = false;
    advance(5 * 60 * 1000);
    const gallery = await fetch(origin + "/community/rnc", { headers: { Cookie: sessionCookie }, redirect: "manual" });
    assert.equal(gallery.headers.get("location"), "/community");
  });
});

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const STATE_LIFETIME = 10 * 60 * 1000;
const SESSION_LIFETIME = 6 * 60 * 60 * 1000;
const MEMBERSHIP_CACHE = 5 * 60 * 1000;
const SERVER_PREVIEW_CACHE = 60 * 1000;
const DEFAULT_GUILD_ID = "1429010352175058946";
const PROTECTED_PAGES = new Map([
  ["/community/rnc", "community/rnc/profiles.html"],
  ["/community/rnc/", "community/rnc/profiles.html"],
  ["/community/rnc/profiles", "community/rnc/profiles.html"],
  ["/community/rnc/profiles-mockup", "community/rnc/profiles.html"],
  ["/community/rnc/profiles.html", "community/rnc/profiles.html"],
  ["/community/rnc/character", "community/rnc/character.html"],
  ["/community/rnc/character.html", "community/rnc/character.html"],
  ["/community/rnc/create", "community/rnc/editor.html"],
  ["/community/rnc/editor", "community/rnc/editor.html"],
  ["/community/rnc/editor.html", "community/rnc/editor.html"],
  ["/community/rnc/community", "community/rnc/community.html"],
  ["/community/rnc/community.html", "community/rnc/community.html"],
  ["/community/rnc/labuu", "community/rnc/labuu.html"],
  ["/community/rnc/labuu.html", "community/rnc/labuu.html"],
]);

function readCookie(request, name) {
  const pair = (request.headers.cookie || "").split(";").map(part => part.trim())
    .find(part => part.startsWith(name + "="));
  return pair ? pair.slice(name.length + 1) : "";
}

function createCommunityAuth(options = {}) {
  const clientId = options.clientId ?? process.env.DISCORD_CLIENT_ID ?? "";
  const clientSecret = options.clientSecret || process.env.DISCORD_CLIENT_SECRET || "";
  const redirectUri = options.redirectUri || process.env.DISCORD_REDIRECT_URI || "";
  const guildId = options.guildId || process.env.COMMUNITY_GUILD_ID || DEFAULT_GUILD_ID;
  const botToken = options.botToken || process.env.BOT_TOKEN || "";
  const publicRoot = options.publicRoot || path.join(__dirname, "..", "public");
  const fetchDiscord = options.fetch || fetch;
  const now = options.now || Date.now;
  const pendingStates = new Map();
  const sessions = new Map();
  let serverPreviewCache = null;
  const secureCookie = redirectUri.startsWith("https://") ? "; Secure" : "";
  const configured = Boolean(clientId && clientSecret && redirectUri);

  function cookie(name, value, maxAge, cookiePath = "/") {
    return `${name}=${value}; HttpOnly; SameSite=Lax; Path=${cookiePath}; Max-Age=${maxAge}${secureCookie}`;
  }

  function redirect(response, location, cookies = []) {
    response.writeHead(302, {
      Location: location,
      "Cache-Control": "no-store",
      ...(cookies.length ? { "Set-Cookie": cookies } : {}),
    });
    response.end();
  }

  function prune() {
    for (const [key, createdAt] of pendingStates) {
      if (now() - createdAt > STATE_LIFETIME) pendingStates.delete(key);
    }
    for (const [key, session] of sessions) {
      if (now() >= session.expiresAt) sessions.delete(key);
    }
  }

  async function discordJson(url, init) {
    const response = await fetchDiscord(url, { ...init, signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      let payload = {};
      try { payload = await response.json(); } catch {}
      const error = new Error(payload.message || ("Discord returned " + response.status));
      error.status = response.status;
      error.discordCode = payload.code;
      throw error;
    }
    return response.json();
  }

  async function checkMembership(accessToken) {
    try {
      await discordJson(`https://discord.com/api/v10/users/@me/guilds/${guildId}/member`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw error;
    }
  }

  async function getServerPreview() {
    if (serverPreviewCache && now() - serverPreviewCache.fetchedAt < SERVER_PREVIEW_CACHE) {
      return serverPreviewCache.data;
    }
    if (!botToken) throw new Error("Discord bot token is not configured");

    const guild = await discordJson(`https://discord.com/api/v10/guilds/${guildId}?with_counts=true`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (!guild.id || !guild.name) throw new Error("Discord returned an incomplete guild");

    const iconExtension = guild.icon?.startsWith("a_") ? "gif" : "png";
    const data = {
      name: guild.name,
      iconUrl: guild.icon
        ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${iconExtension}?size=128`
        : null,
      onlineCount: Number.isFinite(guild.approximate_presence_count)
        ? guild.approximate_presence_count
        : null,
    };
    serverPreviewCache = { data, fetchedAt: now() };
    return data;
  }

  async function currentSession(request) {
    prune();
    const id = readCookie(request, "rnc_session");
    const session = sessions.get(id);
    if (!session) return null;
    if (now() - session.checkedAt >= MEMBERSHIP_CACHE) {
      try {
        if (!await checkMembership(session.accessToken)) {
          sessions.delete(id);
          return null;
        }
        session.checkedAt = now();
      } catch {
        return null;
      }
    }
    return session;
  }

  function shouldHandle(request, pathname) {
    if (pathname === "/community" || pathname === "/api/community/session"
      || pathname === "/api/community/preview"
      || pathname.startsWith("/auth/discord/")) return true;
    if (!pathname.startsWith("/community/rnc")) return false;
    const filename = pathname.split("/").pop();
    return request.method === "GET" && (!filename.includes(".") || filename.endsWith(".html"));
  }

  async function handle(request, response, pathname) {
    response.setHeader("Cache-Control", "no-store");
    if (request.method !== "GET") {
      response.writeHead(405);
      response.end();
      return;
    }

    if (pathname === "/community") {
      if (await currentSession(request)) return redirect(response, "/community/rnc");
      const html = await fs.readFile(path.join(publicRoot, "community", "connect.html"));
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }

    if (pathname === "/api/community/session") {
      const session = await currentSession(request);
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(session
        ? { authenticated: true, name: session.name }
        : { authenticated: false, configured }));
      return;
    }

    if (pathname === "/api/community/preview") {
      try {
        const preview = await getServerPreview();
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify(preview));
      } catch (error) {
        console.error("[community-auth] Discord server preview failed", {
          status: error.status || null,
          discordCode: error.discordCode || null,
        });
        response.writeHead(botToken ? 502 : 503, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: "preview-unavailable" }));
      }
      return;
    }

    if (pathname === "/auth/discord/start") {
      if (!configured) return redirect(response, "/community?status=setup");
      prune();
      const state = crypto.randomBytes(32).toString("base64url");
      pendingStates.set(state, now());
      const query = new URL(request.url, "http://localhost").searchParams;
      const authorization = new URL("https://discord.com/oauth2/authorize");
      const parameters = {
        response_type: "code",
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: "identify guilds.members.read",
        state,
      };
      if (query.get("consent") === "1") parameters.prompt = "consent";
      authorization.search = new URLSearchParams(parameters).toString();
      return redirect(response, authorization.toString(), [cookie("rnc_oauth_state", state, 600, "/auth/discord/callback")]);
    }

    if (pathname === "/auth/discord/callback") {
      const clearState = cookie("rnc_oauth_state", "", 0, "/auth/discord/callback");
      const query = new URL(request.url, "http://localhost").searchParams;
      const state = query.get("state") || "";
      const createdAt = pendingStates.get(state);
      pendingStates.delete(state);
      if (!createdAt || now() - createdAt > STATE_LIFETIME || state !== readCookie(request, "rnc_oauth_state")) {
        return redirect(response, "/community?status=state", [clearState]);
      }
      if (query.get("error") === "access_denied") {
        return redirect(response, "/community?status=cancelled", [clearState]);
      }
      const code = query.get("code");
      if (!code || !configured) return redirect(response, "/community?status=oauth", [clearState]);
      let phase = "token";
      try {
        const token = await discordJson("https://discord.com/api/v10/oauth2/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
          }),
        });
        if (!token.access_token || token.token_type?.toLowerCase() !== "bearer") throw new Error("Invalid token response");
        if (token.scope && !token.scope.split(/\s+/).includes("guilds.members.read")) {
          return redirect(response, "/community?status=scope", [clearState]);
        }
        phase = "identity";
        const user = await discordJson("https://discord.com/api/v10/users/@me", {
          headers: { Authorization: `Bearer ${token.access_token}` },
        });
        if (!user.id) throw new Error("Missing Discord user");
        phase = "membership";
        if (!await checkMembership(token.access_token)) {
          return redirect(response, "/community?status=not-member", [clearState]);
        }
        const sessionId = crypto.randomBytes(32).toString("base64url");
        sessions.set(sessionId, {
          name: user.global_name || user.username || "Discord member",
          accessToken: token.access_token,
          checkedAt: now(),
          expiresAt: now() + Math.min(SESSION_LIFETIME, Number(token.expires_in || 0) * 1000),
        });
        return redirect(response, "/community/rnc", [
          clearState,
          cookie("rnc_session", sessionId, Math.floor(SESSION_LIFETIME / 1000)),
        ]);
      } catch (error) {
        console.error("[community-auth] Discord verification failed", {
          phase,
          status: error.status || null,
          discordCode: error.discordCode || null,
        });
        let status = "discord-error";
        if (phase === "token") status = "oauth";
        if (phase === "membership" && [401, 403].includes(error.status)) status = "scope";
        const failure = new URLSearchParams({ status });
        if (phase === "token") {
          if (Number.isInteger(error.status)) failure.set("discord_status", String(error.status));
          if (Number.isInteger(error.discordCode)) failure.set("discord_code", String(error.discordCode));
        }
        return redirect(response, `/community?${failure}`, [clearState]);
      }
    }

    if (pathname.startsWith("/community/rnc")) {
      if (!await currentSession(request)) return redirect(response, "/community");
      const page = PROTECTED_PAGES.get(pathname);
      if (!page) {
        response.writeHead(404);
        response.end();
        return;
      }
      const html = await fs.readFile(path.join(publicRoot, page));
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }

    response.writeHead(404);
    response.end();
  }

  return { shouldHandle, handle };
}

module.exports = { createCommunityAuth };

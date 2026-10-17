// Serve the Community mockup without starting the Discord bot.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { detectAndConvert } = require("../services/keyboard");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { createCommunityAuth } = require("../services/community-auth");

const publicRoot = path.resolve(__dirname, "..", "public");
const communityAuth = createCommunityAuth({ publicRoot });
const port = Number(process.env.PREVIEW_PORT || 3000);
const pages = new Map([
  ["/", "index.html"],
]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
};

http.createServer(function(request, response) {
  if (request.method === "POST" && request.url === "/api/convert") {
    let body = "";
    request.on("data", function(chunk) { body += chunk; });
    request.on("end", function() {
      try {
        const { text } = JSON.parse(body);
        const { result, direction } = detectAndConvert(text || "");
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ result, direction }));
      } catch {
        response.writeHead(400);
        response.end();
      }
    });
    return;
  }
  if (request.method === "GET" && request.url === "/api/bot-info") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ avatar: null, name: "Xevra.GPT" }));
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400);
    response.end();
    return;
  }
  if (communityAuth.shouldHandle(request, pathname)) {
    communityAuth.handle(request, response, pathname).catch(function() {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
    return;
  }
  if (request.method !== "GET") {
    response.writeHead(405);
    response.end();
    return;
  }
  const relative = pages.get(pathname) || pathname.replace(/^\/+/, "");
  const file = path.resolve(publicRoot, relative);
  if (!file.startsWith(publicRoot + path.sep)) {
    response.writeHead(403);
    response.end();
    return;
  }

  fs.readFile(file, function(error, data) {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end();
      return;
    }
    response.writeHead(200, { "Content-Type": mimeTypes[path.extname(file).toLowerCase()] || "application/octet-stream" });
    response.end(data);
  });
}).listen(port, "127.0.0.1", function() {
  console.log("Xevra: http://localhost:" + port + "/");
  console.log("Community: http://localhost:" + port + "/community/rnc");
});

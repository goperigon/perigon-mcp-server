/** Standalone loopback-only preview; never starts the Worker or calls Perigon. */
const assets = new Map([
  [
    "/",
    new URL("../worker/mcp/ui/preview/research-viewer.html", import.meta.url),
  ],
  [
    "/research-viewer.html",
    new URL("../worker/mcp/ui/research-viewer.html", import.meta.url),
  ],
]);
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 4174,
  fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== "127.0.0.1")
      return new Response("Invalid host", { status: 403 });
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("Method not allowed", { status: 405 });
    const asset = assets.get(url.pathname);
    if (!asset) return new Response("Not found", { status: 404 });
    return new Response(request.method === "HEAD" ? null : Bun.file(asset), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  },
});
console.log(`Research UI preview: ${server.url}`);

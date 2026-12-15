export class HashRouter {
  constructor(routes) {
    this.routes = routes;
  }

  start() {
    window.addEventListener("hashchange", () => this.resolve());
    this.resolve();
  }

  resolve() {
    const raw = window.location.hash.slice(1) || "/home";
    const match = raw.match(/^\/([^/]+)(?:\/([^/]+))?/);
    if (!match) {
      this.routes.notFound?.(raw);
      return;
    }
    const [, page, id] = match;
    const handler = this.routes[page];
    if (handler) {
      handler(id);
    } else {
      this.routes.notFound?.(raw);
    }
  }
}

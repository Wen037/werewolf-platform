interface Env {
  DB: D1Database;
  /** Both are GitHub Secrets. Without them nobody can sign in, and anyone can open a room. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('./index.ts');
    durableNamespaces: 'Room';
  }
}

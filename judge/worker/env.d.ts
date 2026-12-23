interface Env {
  DB: D1Database;
  /** All three are GitHub Secrets. The first two open Google sign-in, the last one email. With neither, anyone can open a room. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
}

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('./index.ts');
    durableNamespaces: 'Room';
  }
}

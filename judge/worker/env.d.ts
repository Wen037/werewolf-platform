interface Env {
  DB: D1Database;
  /** How fast one network may open rooms. */
  NEW_ROOMS: RateLimit;
  /** All three are GitHub Secrets. The first two open Google sign-in, the last one email. With neither, the message board is read-only. */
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

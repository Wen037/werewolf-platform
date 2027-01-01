interface Env {
  DB: D1Database;
  /** How fast one network may open rooms. */
  NEW_ROOMS: RateLimit;
  /** How fast one network may ask whether a room exists, so nobody can scan the 9000 room numbers. */
  ROOM_LOOKUPS: RateLimit;
  ROOM_JOINS: RateLimit;
  ROOM_CONNECTIONS: RateLimit;
  /** All three are GitHub Secrets. The first two open Google sign-in, the last one email. With neither, the message board is read-only. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  /** GitHub Secrets too. With both, asking for a code by email needs a Turnstile pass. */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('./index.ts');
    durableNamespaces: 'Room';
  }
}

// Provider messages sometimes echo request data. Only log descriptions we control.
const reasons: Record<string, string> = {
  invalid_grant: 'The authorization grant is invalid or expired',
  invalid_client: 'The client credentials were rejected',
  invalid_request: 'The authorization request was rejected',
  redirect_uri_mismatch: 'The callback address does not match',
  'timeout-or-duplicate': 'The verification expired or was already used',
  'invalid-input-response': 'The verification response was rejected',
  'invalid-input-secret': 'The verification secret was rejected',
  'internal-error': 'The verification service reported an internal error',
  rate_limit_exceeded: 'The email request limit was reached',
  validation_error: 'The email request failed validation',
  restricted_api_key: 'The email service denied permission',
  network: 'The service request could not be completed',
  unknown: 'The service returned an unrecognized error',
  storage: 'The finished game could not be stored',
};

export function reportError(operation: string, status: number | null, reason: unknown, error?: unknown) {
  const code = typeof reason === 'string' && /^[a-z0-9_-]{1,40}$/i.test(reason) ? reason : 'unknown';
  const name = error instanceof Error && /^[a-z]+Error$|^Error$/i.test(error.name) ? error.name : undefined;
  let message = Object.hasOwn(reasons, code) ? reasons[code] : reasons.unknown;
  // Binding errors can include the rejected value. Keep only schema and SQLite diagnostics.
  if (code === 'storage' && error instanceof Error &&
      /^D1_ERROR: (?:no such (?:table|column): [a-z_]+|database is locked|database is busy|disk I\/O error|database or disk is full|FOREIGN KEY constraint failed)(?:: SQLITE_[A-Z_]+)?$/i.test(error.message)) {
    message = error.message.slice(0, 200);
  }
  console.error({ operation, status, code, name, message });
}

export async function reportResponse(operation: string, response: Response) {
  const body = await response.json<{ error?: unknown; name?: unknown }>().catch(() => null);
  reportError(operation, response.status, body?.error ?? body?.name);
}

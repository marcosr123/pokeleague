export function validateEnvironment(config: Record<string, unknown>) {
  const jwtSecret =
    typeof config['JWT_SECRET'] === 'string'
      ? config['JWT_SECRET'].trim()
      : '';
  const corsOrigins =
    typeof config['CORS_ORIGIN'] === 'string'
      ? config['CORS_ORIGIN']
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      : [];

  if (!jwtSecret) {
    throw new Error('JWT_SECRET must be configured before the API can start.');
  }

  if (config['NODE_ENV'] === 'production') {
    if (
      jwtSecret.length < 32 ||
      /^(change|default|development|example|test|secret)/i.test(jwtSecret)
    ) {
      throw new Error(
        'Production JWT_SECRET must be at least 32 characters and must not be a placeholder.',
      );
    }

    if (
      corsOrigins.length === 0 ||
      corsOrigins.some((origin) => {
        try {
          const parsed = new URL(origin);
          return (
            parsed.origin !== origin ||
            !['http:', 'https:'].includes(parsed.protocol)
          );
        } catch {
          return true;
        }
      })
    ) {
      throw new Error(
        'Production CORS_ORIGIN must contain one or more exact HTTP(S) origins.',
      );
    }
  }

  return config;
}

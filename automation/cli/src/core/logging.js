const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

export function createLogger(namespace, options = {}) {
  const threshold = LEVELS[options.level ?? process.env.LOG_LEVEL ?? 'info'] ?? LEVELS.info;
  const sink = options.sink ?? console;
  const logger = {};
  for (const [level, value] of Object.entries(LEVELS)) {
    logger[level] = (...values) => {
      if (value < threshold) return;
      const method = level === 'debug' ? 'log' : level;
      sink[method](`[${namespace}]`, ...values);
    };
  }
  return logger;
}

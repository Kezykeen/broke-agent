// Job handlers Precious's scheduler registers (pg-boss). Singleton keys stop overlaps and double runs.
export const JOBS = {
  listen: { every: '*/10 * * * *', singletonKey: (collector: string, slot: string) => `collect:${collector}:${slot}` },
  newsRun: { name: 'news.run', cron: '0 11 * * *', singletonKey: (date: string) => `news:${date}` },
  eventRun: { singletonKey: (companyId: string, triggerId: string) => `event:${companyId}:${triggerId}` },
} as const;

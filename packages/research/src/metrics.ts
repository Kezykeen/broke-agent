// F3: nightly metrics as SQL window functions, straight from the prices table.
// Each row only looks backwards (ROWS ... PRECEDING), so a metric dated D only
// uses prices up to D. A window that is not full yet gives NULL, not a guess.
//
//   ma50, ma200    moving averages of the close
//   ret12m         return over the last 252 trading days
//   vol30, vol90   annualised volatility of daily log returns
//   drawdown       fall from the highest close of the last 252 days
//   beta           regr_slope of the stock's returns on the benchmark's (SPY)
//   daily_move_sd  sd of one day's return over 90 days: a "normal" daily move
import { sql } from 'drizzle-orm';
import type { SystemDb } from '@broke-agent/db/pg';

export async function computeMetrics(db: SystemDb, since: string, benchmark = 'SPY'): Promise<void> {
  await db.execute(sql`
    WITH p AS (
      SELECT symbol, date, close, volume,
             ln(close / lag(close) OVER (PARTITION BY symbol ORDER BY date)) AS r
      FROM prices
    ),
    b AS (SELECT date, r AS rb FROM p WHERE symbol = ${benchmark}),
    j AS (SELECT p.*, b.rb FROM p LEFT JOIN b USING (date)),
    w AS (
      SELECT symbol, date, close,
        CASE WHEN count(*) OVER w50  = 50  THEN avg(close) OVER w50  END AS ma50,
        CASE WHEN count(*) OVER w200 = 200 THEN avg(close) OVER w200 END AS ma200,
        close / NULLIF(lag(close, 252) OVER (PARTITION BY symbol ORDER BY date), 0) - 1 AS ret12m,
        CASE WHEN count(r) OVER w30 = 30 THEN stddev_samp(r) OVER w30 * sqrt(252) END AS vol30,
        CASE WHEN count(r) OVER w90 = 90 THEN stddev_samp(r) OVER w90 * sqrt(252) END AS vol90,
        1 - close / max(close) OVER w252 AS drawdown,
        CASE WHEN regr_count(r, rb) OVER w252 >= 120 THEN regr_slope(r, rb) OVER w252 END AS beta,
        avg(volume) OVER w30 AS avg_volume30,
        CASE WHEN count(r) OVER w90 = 90 THEN stddev_samp(r) OVER w90 END AS daily_move_sd
      FROM j
      WINDOW
        w30  AS (PARTITION BY symbol ORDER BY date ROWS BETWEEN 29  PRECEDING AND CURRENT ROW),
        w50  AS (PARTITION BY symbol ORDER BY date ROWS BETWEEN 49  PRECEDING AND CURRENT ROW),
        w90  AS (PARTITION BY symbol ORDER BY date ROWS BETWEEN 89  PRECEDING AND CURRENT ROW),
        w200 AS (PARTITION BY symbol ORDER BY date ROWS BETWEEN 199 PRECEDING AND CURRENT ROW),
        w252 AS (PARTITION BY symbol ORDER BY date ROWS BETWEEN 251 PRECEDING AND CURRENT ROW)
    )
    INSERT INTO metrics (symbol, date, close, ma50, ma200, ret12m, vol30, vol90, drawdown, beta, avg_volume30, daily_move_sd)
    SELECT symbol, date, close, ma50, ma200, ret12m, vol30, vol90, drawdown, beta, avg_volume30, daily_move_sd
    FROM w WHERE date >= ${since}::date
    ON CONFLICT (symbol, date) DO UPDATE SET
      close = EXCLUDED.close, ma50 = EXCLUDED.ma50, ma200 = EXCLUDED.ma200, ret12m = EXCLUDED.ret12m,
      vol30 = EXCLUDED.vol30, vol90 = EXCLUDED.vol90, drawdown = EXCLUDED.drawdown, beta = EXCLUDED.beta,
      avg_volume30 = EXCLUDED.avg_volume30, daily_move_sd = EXCLUDED.daily_move_sd
  `);
}

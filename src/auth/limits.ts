import { HttpException, Injectable } from '@nestjs/common';
import { Config } from '../config';
import { Database } from '../database';
import { mac } from './credentials';

@Injectable()
export class Limits {
  constructor(
    private readonly db: Database,
    private readonly config: Config,
  ) {}

  async check(action: string, dimension: 'ip' | 'account', value: string) {
    const bucket = mac(this.config.secret, action + '/' + dimension, value);
    const threshold = dimension === 'ip' ? 30 : 6;
    // Contadores compartidos entre procesos. Una petición bloqueada no prolonga el bloqueo.
    const result = await this.db.pool.query(
      `
      INSERT INTO rate_limits(bucket,hits,window_start) VALUES ($1,1,clock_timestamp())
      ON CONFLICT(bucket) DO UPDATE SET
        hits = CASE WHEN rate_limits.window_start < now()-interval '1 hour' THEN 1 ELSE rate_limits.hits+1 END,
        window_start = CASE WHEN rate_limits.window_start < now()-interval '1 hour' THEN now() ELSE rate_limits.window_start END,
        blocked_until = CASE WHEN rate_limits.window_start >= now()-interval '1 hour' AND rate_limits.hits + 1 >= $2
          THEN now() + interval '15 seconds' * power(2,least(rate_limits.hits+1-$2,7)) ELSE '-infinity' END
      WHERE rate_limits.blocked_until <= now()
      RETURNING bucket`,
      [bucket, threshold],
    );
    if (!result.rowCount) throw new HttpException('RATE_LIMIT', 429);
  }
}

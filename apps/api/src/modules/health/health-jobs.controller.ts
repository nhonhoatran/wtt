import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../access-control/access-decorators.js';
import { type JobAlertReason, JobHealthService } from './job-health.service.js';

export type JobsHealthReport = { status: 'ok' } | { status: 'alert'; reasons: JobAlertReason[] };

/** Internal network only (uptime monitor): the admin proxy and public client never forward /health/*. No counts, no job data. */
@Public()
@Controller('health')
export class HealthJobsController {
  constructor(private readonly jobs: JobHealthService) {}

  @Get('jobs')
  @HttpCode(200)
  async jobsHealth(@Res({ passthrough: true }) res: Response): Promise<JobsHealthReport> {
    let reasons: JobAlertReason[];
    try {
      reasons = await this.jobs.alertReasons();
    } catch {
      // Queues unreadable (Redis away): the worker cannot be shown alive either.
      reasons = ['WORKER_STALE'];
    }
    if (reasons.length === 0) return { status: 'ok' };
    res.status(503);
    return { status: 'alert', reasons };
  }
}

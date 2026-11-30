import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { RequirePermission } from '../access-control/access-decorators.js';
import { type WorkerBeat, JobHealthService } from './job-health.service.js';

export interface AdminJobHealth {
  queues: { name: string; failed: number; waiting: number }[];
  worker: WorkerBeat;
}

/** Dashboard card source: counts per queue and the worker beat, no job data. */
@Controller('admin/job-health')
export class AdminJobHealthController {
  constructor(private readonly jobs: JobHealthService) {}

  @Get()
  @RequirePermission('queues', 'read')
  async get(): Promise<{ data: AdminJobHealth }> {
    try {
      const { queues, worker } = await this.jobs.snapshot();
      return { data: { queues: queues.map(({ name, failed, waiting }) => ({ name, failed, waiting })), worker } };
    } catch {
      throw new ServiceUnavailableException({ code: 'QUEUES_UNAVAILABLE', message: 'Queue state is unavailable' });
    }
  }
}

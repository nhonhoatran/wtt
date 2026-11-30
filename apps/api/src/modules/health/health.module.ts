import { Module } from '@nestjs/common';
import { AdminJobHealthController } from './admin-job-health.controller.js';
import { HealthJobsController } from './health-jobs.controller.js';
import { HealthLiveController } from './health-live.controller.js';
import { HealthReadyController } from './health-ready.controller.js';
import { JobHealthService } from './job-health.service.js';
import { ReadinessChecksService } from './readiness-checks.service.js';

@Module({
  controllers: [HealthLiveController, HealthReadyController, HealthJobsController, AdminJobHealthController],
  providers: [ReadinessChecksService, JobHealthService],
})
export class HealthModule {}

import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { registrationApproveBody, registrationRejectBody } from '@kamito/shared';
import type { Request } from 'express';
import { PaginationLimitsService } from '../../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../../common/pagination/pagination-query.js';
import { parseBody } from '../../../common/validation/parse-body.js';
import { RequirePermission } from '../../access-control/access-decorators.js';
import { requireAuthContext } from '../../auth/auth-context.js';
import { RegistrationApprovalService } from './registration-approval.service.js';
import { RegistrationPartnerReviewService } from './registration-partner-review.service.js';
import { RegistrationRejectionService } from './registration-rejection.service.js';
import { parseRegistrationFilter, REGISTRATION_FILTER_KEYS, RegistrationsQueryService } from './registrations-query.service.js';

@Controller('admin')
export class AdminRegistrationsController {
  constructor(
    private readonly query: RegistrationsQueryService,
    private readonly approval: RegistrationApprovalService,
    private readonly rejection: RegistrationRejectionService,
    private readonly partnerReview: RegistrationPartnerReviewService,
    private readonly pagination: PaginationLimitsService,
  ) {}

  @Get('registrations')
  @RequirePermission('tournaments', 'update')
  async list(@Query() raw: Record<string, unknown>) {
    const page = parsePaginationQuery(raw, { sortable: [], filterable: REGISTRATION_FILTER_KEYS }, await this.pagination.limits());
    return this.query.list(parseRegistrationFilter(page.filter ?? {}), page);
  }

  @Get('events/:eventId/registration-counts')
  @RequirePermission('tournaments', 'update')
  async counts(@Param('eventId') eventId: string) {
    return { data: await this.query.countsByEvent(eventId) };
  }

  @Get('registrations/:id/partner-review')
  @RequirePermission('tournaments', 'update')
  getPartnerReview(@Param('id', ParseUUIDPipe) id: string) {
    return this.partnerReview.review(id);
  }

  @Post('registrations/:id/approve')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  approve(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const { user } = requireAuthContext(req);
    return this.approval.approve(id, parseBody(registrationApproveBody, body ?? {}), { id: user.id, role: user.role });
  }

  @Post('registrations/:id/reject')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  reject(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.rejection.reject(id, parseBody(registrationRejectBody, body ?? {}), requireAuthContext(req).user.id);
  }
}

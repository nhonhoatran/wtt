import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, StreamableFile } from '@nestjs/common';
import { registrationPaymentActionBody } from '@kamito/shared';
import type { Request, Response } from 'express';
import { parseBody } from '../../../common/validation/parse-body.js';
import { RequirePermission } from '../../access-control/access-decorators.js';
import { requireAuthContext } from '../../auth/auth-context.js';
import { RegistrationPaymentService } from './registration-payment.service.js';
import { receiptHeaders } from './registration-receipt-response.js';

@Controller('admin/registrations/:id')
export class AdminRegistrationPaymentsController {
  constructor(private readonly payments: RegistrationPaymentService) {}

  @Post('payment/confirm')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  confirm(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.payments.confirm(id, parseBody(registrationPaymentActionBody, body ?? {}), requireAuthContext(req).user.id);
  }

  @Post('payment/unconfirm')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  unconfirm(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.payments.unconfirm(id, parseBody(registrationPaymentActionBody, body ?? {}));
  }

  @Post('payment/refunded')
  @HttpCode(200)
  @RequirePermission('tournaments', 'update')
  refunded(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.payments.refunded(id, parseBody(registrationPaymentActionBody, body ?? {}), requireAuthContext(req).user.id);
  }

  @Get('receipt')
  @RequirePermission('tournaments', 'update')
  async receipt(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { bytes, mime, code } = await this.payments.receipt(id);
    res.set(receiptHeaders(mime, code));
    return new StreamableFile(bytes);
  }
}

import { Module } from '@nestjs/common';
import { SsrInternalGuard } from '../../common/guards/ssr-internal.guard.js';
import { PublicContentController } from './public-content.controller.js';
import { PublicContentQuery } from './public-content.query.js';

@Module({ controllers: [PublicContentController], providers: [SsrInternalGuard, PublicContentQuery] })
export class PublicContentModule {}

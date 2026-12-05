import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { createUnitBody, updateUnitBody } from '@kamito/shared';
import { listRules } from '../../common/crud/prisma-list-query.js';
import { PaginationLimitsService } from '../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../common/pagination/pagination-query.js';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { UNIT_LIST_SPEC, UnitsService } from './units.service.js';

@Controller('admin/units')
export class AdminUnitsController {
  constructor(
    private readonly units: UnitsService,
    private readonly pagination: PaginationLimitsService,
  ) {}

  @Get()
  @RequirePermission('tournaments', 'list')
  async list(@Query() raw: Record<string, unknown>) {
    return this.units.list(parsePaginationQuery(raw, listRules(UNIT_LIST_SPEC), await this.pagination.limits()));
  }

  @Get(':id')
  @RequirePermission('tournaments', 'read')
  async get(@Param('id') id: string) {
    return { data: await this.units.get(id) };
  }

  @Post()
  @RequirePermission('tournaments', 'create')
  async create(@Body() body: unknown) {
    return this.units.createRefreshed(parseBody(createUnitBody, body));
  }

  @Patch(':id')
  @RequirePermission('tournaments', 'update')
  async update(@Param('id') id: string, @Body() body: unknown) {
    return this.units.updateRefreshed(id, parseBody(updateUnitBody, body));
  }

  @Delete(':id')
  @RequirePermission('tournaments', 'delete')
  async remove(@Param('id') id: string) {
    return this.units.removeRefreshed(id);
  }
}

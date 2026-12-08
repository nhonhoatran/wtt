import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../access-control/access-decorators.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { loadSessionPresets } from './session-presets.js';

@Controller('admin/session-presets')
export class SessionPresetsController {
  constructor(private readonly settings: AppSettingsService) {}

  /** Sáng / Chiều / Tối with their configured start times; the admin only prefills a form or creates sessions from them. */
  @Get()
  @RequirePermission('tournaments', 'list')
  async list() {
    return { data: await loadSessionPresets(this.settings) };
  }
}

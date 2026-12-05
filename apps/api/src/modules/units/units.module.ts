import { Module } from '@nestjs/common';
import { AdminUnitsController } from './admin-units.controller.js';
import { PlayerUnitHistoryService } from './player-unit-history.service.js';
import { PlayerUnitsController } from './player-units.controller.js';
import { UnitsService } from './units.service.js';

@Module({
  controllers: [AdminUnitsController, PlayerUnitsController],
  providers: [UnitsService, PlayerUnitHistoryService],
  exports: [UnitsService],
})
export class UnitsModule {}

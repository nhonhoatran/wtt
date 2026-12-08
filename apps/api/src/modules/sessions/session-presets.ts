import { scheduleSettings, type SessionPresetView } from '@kamito/shared';
import type { AppSettingsService } from '../settings/app-settings.service.js';

/** The quick-create presets with their start times from the event settings (`schedule.sessionPreset.*`). */
export async function loadSessionPresets(settings: AppSettingsService): Promise<SessionPresetView[]> {
  const [morning, afternoon, evening] = await settings.getMany([
    scheduleSettings.scheduleSessionPresetMorning,
    scheduleSettings.scheduleSessionPresetAfternoon,
    scheduleSettings.scheduleSessionPresetEvening,
  ] as const);
  return [
    { key: 'MORNING', name: 'Sáng', nameEn: 'Morning', startTime: morning, codeSuffix: 'SANG' },
    { key: 'AFTERNOON', name: 'Chiều', nameEn: 'Afternoon', startTime: afternoon, codeSuffix: 'CHIEU' },
    { key: 'EVENING', name: 'Tối', nameEn: 'Evening', startTime: evening, codeSuffix: 'TOI' },
  ];
}

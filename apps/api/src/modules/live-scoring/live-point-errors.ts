import { ConflictException } from '@nestjs/common';
import type { AdminLiveState } from '@kamito/shared';

/** 409s that carry the current `state` so the phone resyncs without another GET. */
const withState = (code: string, message: string, state?: AdminLiveState) => new ConflictException({ code, message, ...(state && { state }) });

export const liveScoringOff = () => withState('LIVE_SCORING_OFF', 'Giải này chưa bật chấm điểm từng quả');

export const liveScoringUnsupported = () => withState('LIVE_SCORING_UNSUPPORTED', 'Trận đồng đội chưa chấm từng quả được. Nhập theo từng trận con');

export const pointSeqConflict = (state: AdminLiveState) => withState('POINT_SEQ_CONFLICT', 'Tỷ số vừa được cập nhật ở nơi khác. Đã tải lại tỷ số mới', state);

export const matchAlreadyDecided = (state: AdminLiveState) => withState('MATCH_ALREADY_DECIDED', 'Trận đã đủ ván thắng, không ghi thêm điểm được', state);

export const nothingToUndo = (state: AdminLiveState) => withState('NOTHING_TO_UNDO', 'Không còn điểm nào để hoàn tác', state);

import { ConflictException } from '@nestjs/common';
import type { AdminLiveState } from '@kamito/shared';

/** 409s that carry the current `state` so the phone resyncs without another GET. */
const withState = (code: string, message: string, state?: AdminLiveState) => new ConflictException({ code, message, ...(state && { state }) });

export const liveScoringOff = (state?: AdminLiveState) => withState('LIVE_SCORING_OFF', 'Giải này chưa bật chấm điểm từng quả', state);

export const liveMatchStateInvalid = (state: AdminLiveState) => withState('MATCH_STATE_INVALID', 'Chỉ ghi điểm được cho trận chưa chốt kết quả', state);

export const liveScoringUnsupported = (state?: AdminLiveState) => withState('LIVE_SCORING_UNSUPPORTED', 'Trận đồng đội chưa chấm từng quả được. Nhập theo từng trận con', state);

export const pointSeqConflict = (state: AdminLiveState) => withState('POINT_SEQ_CONFLICT', 'Tỷ số vừa được cập nhật ở nơi khác. Đã tải lại tỷ số mới', state);

export const matchAlreadyDecided = (state: AdminLiveState) => withState('MATCH_ALREADY_DECIDED', 'Trận đã đủ ván thắng, không ghi thêm điểm được', state);

export const nothingToUndo = (state: AdminLiveState) => withState('NOTHING_TO_UNDO', 'Không còn điểm nào để hoàn tác', state);

export const matchFinished = (state: AdminLiveState) => withState('MATCH_FINISHED', 'Trận đã được báo kết thúc. Bấm "Hủy kết thúc" nếu trận còn đấu tiếp', state);

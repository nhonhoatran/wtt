const crudLabels = (prefix: string, noun: string): Record<string, string> => ({
  [`${prefix}.create`]: `Thêm ${noun}`,
  [`${prefix}.update`]: `Sửa ${noun}`,
  [`${prefix}.delete`]: `Xóa ${noun}`,
});

/** Display names for audit actions; unknown actions show their raw code. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  ...crudLabels('event', 'giải đấu'),
  ...crudLabels('subEvent', 'nội dung thi đấu'),
  ...crudLabels('player', 'vận động viên'),
  ...crudLabels('session', 'buổi thi đấu'),
  'session.umpire.set': 'Phân trọng tài theo bàn',
  ...crudLabels('article', 'bài viết'),
  ...crudLabels('video', 'video'),
  ...crudLabels('sponsor', 'nhà tài trợ'),
  ...crudLabels('staticPage', 'trang tĩnh'),
  ...crudLabels('venue', 'địa điểm'),
  ...crudLabels('venueTable', 'bàn thi đấu'),
  ...crudLabels('tier', 'hạng giải'),
  ...crudLabels('eventType', 'loại giải'),
  ...crudLabels('category', 'nhóm thi đấu'),
  ...crudLabels('discipline', 'nội dung chuẩn'),
  ...crudLabels('unit', 'đơn vị (Đoàn/CLB)'),
  ...crudLabels('matchFormat', 'thể thức trận'),
  ...crudLabels('groupScoringRule', 'quy tắc tính điểm bảng'),
  ...crudLabels('ranking.list', 'bảng xếp hạng'),
  'event.checkIn': 'Điểm danh VĐV',
  'entry.create': 'Thêm đăng ký thi đấu',
  'entry.update': 'Sửa đăng ký thi đấu',
  'entry.override': 'Duyệt ngoại lệ đăng ký',
  'entry.fillUnits': 'Điền đơn vị cho đăng ký từ hồ sơ VĐV',
  'player.identity.set': 'Cập nhật CCCD',
  'player.identity.reveal': 'Xem số CCCD đầy đủ',
  'membership.paid': 'Xác nhận phí hội viên',
  'membership.waive': 'Miễn phí hội viên',
  'membership.undo': 'Hoàn tác phí hội viên',
  'membership.codeCancel': 'Hủy mã chuyển khoản hội viên',
  'membership.code.create': 'Tạo mã chuyển khoản hội viên',
  'player.unit.add': 'Chuyển đơn vị của VĐV',
  'player.unit.update': 'Sửa dòng lịch sử đơn vị của VĐV',
  'player.unit.remove': 'Xóa dòng lịch sử đơn vị của VĐV',
  'draw.generate': 'Tạo bốc thăm',
  'draw.publish': 'Công bố bốc thăm',
  'draw.unpublish': 'Hủy công bố bốc thăm',
  'draw.swap': 'Đổi chỗ trên nhánh',
  'draw.swapGroupMembers': 'Đổi chỗ trong bảng',
  'draw.discard': 'Hủy bản bốc thăm nháp',
  'draw.delete': 'Xóa bốc thăm',
  'draw.placeQualifiers': 'Xếp người vượt vòng loại',
  'draw.placeGroupQualifiers': 'Xếp người đi tiếp từ bảng',
  'group.recompute': 'Tính lại bảng đấu',
  'group.manualRanks': 'Xếp hạng bảng thủ công',
  'group.autoLot': 'Bốc thăm tự động thứ hạng bảng',
  'round.matchFormat': 'Đổi thể thức vòng đấu',
  'match.schedule': 'Xếp lịch trận',
  'match.schedule.release': 'Gỡ lịch trận',
  'match.start': 'Bắt đầu trận',
  'match.unStart': 'Hủy bắt đầu trận',
  'match.saveProgress': 'Lưu tỷ số tạm',
  'match.confirm': 'Xác nhận kết quả',
  'match.amend': 'Sửa kết quả trận',
  'match.reopen': 'Mở lại trận',
  'match.forceReopen': 'Mở lại trận (bắt buộc)',
  'match.umpire.set': 'Phân trọng tài trận',
  'match.stream.set': 'Đặt link trực tiếp của trận',
  'match.point.set': 'Đặt tỷ số ván đang đấu',
  'match.finish': 'Kết thúc trận',
  'match.unfinish': 'Hủy kết thúc trận',
  'match.duration.set': 'Đặt thời lượng riêng của trận',
  'session.table.delay.set': 'Đặt giờ trễ của bàn',
  'match.resetByReopen': 'Trận bị đặt lại do mở lại',
  'match.tieSides.set': 'Nhập bốc thăm bên A-B-C',
  'match.lineup.save': 'Lưu thứ tự thi đấu',
  'match.rubber.save': 'Lưu tỷ số trận con',
  'match.rubber.confirm': 'Chốt trận con',
  'team.update': 'Sửa thông tin đội',
  'team.member.add': 'Thêm VĐV vào đội',
  'team.member.remove': 'Bỏ VĐV khỏi đội',
  'team.captain.set': 'Đổi đội trưởng',
  'import.create': 'Tải file Excel lên',
  'import.commit.request': 'Xác nhận nhập Excel',
  'import.revalidate': 'Kiểm tra lại file Excel',
  'ranking.recompute': 'Tính lại bảng xếp hạng',
  'ranking.rules.save': 'Lưu quy tắc điểm',
  'ranking.points.manual.create': 'Thêm điểm thủ công',
  'ranking.points.manual.delete': 'Xóa điểm thủ công',
  'ranking.snapshot.publish': 'Chốt kỳ xếp hạng',
  'ranking.snapshot.delete': 'Xóa kỳ xếp hạng',
  'player.merge': 'Gộp hồ sơ vận động viên',
  'contactMessage.update': 'Xử lý tin nhắn liên hệ',
  'media.create': 'Tạo ảnh tải lên',
  'media.complete': 'Hoàn tất tải ảnh',
  'media.complete.revert': 'Hoàn tác hoàn tất tải ảnh (hàng đợi lỗi)',
  'media.update': 'Sửa ảnh',
  'sponsor.reorder': 'Đổi thứ tự nhà tài trợ',
  'user.create': 'Tạo tài khoản',
  'user.update': 'Sửa tài khoản',
  'user.role.change': 'Đổi vai trò',
  'user.lock': 'Khóa tài khoản',
  'user.unlock': 'Mở khóa tài khoản',
  'user.password.reset': 'Cấp mật khẩu tạm',
  'user.sessions.revoke': 'Đăng xuất mọi thiết bị',
  'user.admin.create.cli': 'Tạo quản trị (dòng lệnh)',
  'user.admin.restore.cli': 'Khôi phục quản trị (dòng lệnh)',
  'auth.password.change': 'Đổi mật khẩu',
  'auth.step-up.failed': 'Nhập lại mật khẩu sai',
  'playerClaim.create': 'Gửi yêu cầu liên kết VĐV',
  'playerClaim.approve': 'Duyệt yêu cầu liên kết VĐV',
  'playerClaim.reject': 'Từ chối yêu cầu liên kết VĐV',
  'playerClaim.revoke': 'Gỡ liên kết VĐV',
  'registration.create': 'Gửi đăng ký trực tuyến',
  'registration.cancel': 'Hủy đăng ký trực tuyến',
  'registration.approve': 'Duyệt đăng ký trực tuyến',
  'registration.reject': 'Từ chối đăng ký trực tuyến',
  'registration.receipt.upload': 'Gửi ảnh chuyển khoản',
  'registration.payment.confirm': 'Xác nhận đã nhận tiền',
  'registration.payment.unconfirm': 'Hủy xác nhận đã nhận tiền',
  'registration.payment.refund': 'Ghi nhận đã hoàn tiền',
  'registration.expire': 'Hủy đăng ký vì hết hạn chuyển khoản',
  'registration.export': 'Xuất Excel đăng ký trực tuyến',
  'setting.update': 'Đổi cài đặt',
  'setting.reset': 'Khôi phục cài đặt mặc định',
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  User: 'Tài khoản',
  AppSetting: 'Cài đặt',
  Event: 'Giải đấu',
  Match: 'Trận đấu',
  EventSession: 'Buổi thi đấu',
  Draw: 'Bốc thăm',
  Entry: 'Đăng ký thi đấu',
  Player: 'Vận động viên',
  Unit: 'Đơn vị',
  Team: 'Đội',
};

/** Who did it: staff name, system, or a public visitor (id prefix only; no personal data in the log). */
export function auditActorText(row: Pick<AuditLogRecord, 'actorType' | 'actorId' | 'actorName'>, deletedLabel?: string): string {
  if (row.actorType === 'SYSTEM') return 'Hệ thống';
  if (row.actorType === 'PUBLIC_USER') return `Người xem (tài khoản công khai) ${row.actorId.slice(0, 8)}`;
  return row.actorName ?? deletedLabel ?? row.actorId;
}

export const toOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export interface AuditLogRecord {
  id: string;
  actorType: 'USER' | 'SYSTEM' | 'PUBLIC_USER';
  actorId: string;
  actorName: string | null;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  createdAt: string;
}

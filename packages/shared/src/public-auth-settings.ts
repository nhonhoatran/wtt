import { defineNumberSetting } from './app-setting-definition.js';

const group = 'publicAccounts' as const;

export const publicAuthSettings = {
  publicAuthWindowSeconds: defineNumberSetting({
    key: 'publicAuth.rateLimit.windowSeconds',
    group,
    label: 'Khoảng tính giới hạn tần suất',
    description: 'Cửa sổ thời gian dùng chung cho mọi giới hạn bên dưới.',
    unit: 'giây',
    min: 60,
    max: 86400,
    defaultValue: 900,
  }),
  publicAuthSignInIpMax: defineNumberSetting({
    key: 'publicAuth.signIn.ipMaxRequests',
    group,
    label: 'Số lần đăng nhập, xác minh, đặt lại mật khẩu mỗi IP',
    description: 'Vượt ngưỡng trong khoảng thời gian trên thì IP đó phải chờ.',
    unit: 'lần',
    min: 3,
    max: 1000,
    defaultValue: 20,
  }),
  publicAuthSignUpIpMax: defineNumberSetting({
    key: 'publicAuth.signUp.ipMaxRequests',
    group,
    label: 'Số lần đăng ký mỗi IP',
    description: 'Mạng dùng chung tại sân thi đấu có thể cần đặt cao hơn.',
    unit: 'lần',
    min: 1,
    max: 1000,
    defaultValue: 5,
  }),
  publicAuthMailIpMax: defineNumberSetting({
    key: 'publicAuth.mail.ipMaxRequests',
    group,
    label: 'Số yêu cầu gửi lại email xác minh hoặc quên mật khẩu mỗi IP',
    description: 'Đếm chung cho gửi lại xác minh và quên mật khẩu.',
    unit: 'lần',
    min: 1,
    max: 1000,
    defaultValue: 10,
  }),
  publicAuthMailEmailMax: defineNumberSetting({
    key: 'publicAuth.mail.emailMaxRequests',
    group,
    label: 'Số email gửi tối đa mỗi địa chỉ',
    description: 'Vượt ngưỡng thì email bị bỏ qua âm thầm, người dùng vẫn thấy phản hồi như bình thường.',
    unit: 'email',
    min: 1,
    max: 50,
    defaultValue: 3,
  }),
} as const;

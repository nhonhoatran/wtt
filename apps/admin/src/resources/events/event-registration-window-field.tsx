import { DatePicker, Flex, Form, Input, Switch, TimePicker, theme } from 'antd';
import { DISPLAY_DATE_FORMAT, TIME_FORMAT, WINDOW_CLOSES_ERROR_SLOT, WINDOW_ERROR_SLOT, windowOrderError, type RegistrationWindowFormValues } from './event-labels';

const REQUIRED_DATE = [{ required: true, message: 'Chọn ngày' }];
const REQUIRED_TIME = [{ required: true, message: 'Chọn giờ' }];

/** Shows a server error the API files under a key that is not a picker (the form has no other place for it). */
function ServerErrorSlot({ name }: { name: string }) {
  return (
    <Form.Item name={name} style={{ marginBottom: 0 }}>
      <Input type="hidden" />
    </Form.Item>
  );
}

/** Online registration window, typed as wall clock in the event timezone: the browser never converts it. */
export function RegistrationWindowField() {
  const { token } = theme.useToken();
  const form = Form.useFormInstance<RegistrationWindowFormValues & { timezone?: string }>();
  const timezone = Form.useWatch('timezone', form);
  const enabled = Form.useWatch('registrationWindowEnabled', form);

  return (
    <>
      <Form.Item
        name="registrationWindowEnabled"
        valuePropName="checked"
        label="Đặt thời gian đăng ký trực tuyến"
        extra={`Giờ theo múi giờ của giải${timezone ? `: ${timezone}` : ''}`}
      >
        <Switch />
      </Form.Item>
      {enabled && (
        <>
          <Flex wrap gap={token.margin}>
            <Form.Item name="opensDate" label="Mở – ngày" rules={REQUIRED_DATE}>
              <DatePicker format={DISPLAY_DATE_FORMAT} />
            </Form.Item>
            <Form.Item name="opensTime" label="Mở – giờ" rules={REQUIRED_TIME}>
              <TimePicker format={TIME_FORMAT} needConfirm={false} />
            </Form.Item>
          </Flex>
          <Flex wrap gap={token.margin}>
            <Form.Item name="closesDate" label="Đóng – ngày" rules={REQUIRED_DATE}>
              <DatePicker format={DISPLAY_DATE_FORMAT} />
            </Form.Item>
            <Form.Item
              name="closesTime"
              label="Đóng – giờ"
              dependencies={['opensDate', 'opensTime', 'closesDate']}
              rules={[
                ...REQUIRED_TIME,
                ({ getFieldsValue }) => ({
                  validator: () => {
                    const error = windowOrderError(getFieldsValue(['opensDate', 'opensTime', 'closesDate', 'closesTime']) as RegistrationWindowFormValues);
                    return error ? Promise.reject(new Error(error)) : Promise.resolve();
                  },
                }),
              ]}
            >
              <TimePicker format={TIME_FORMAT} needConfirm={false} />
            </Form.Item>
          </Flex>
        </>
      )}
      <ServerErrorSlot name={WINDOW_ERROR_SLOT} />
      <ServerErrorSlot name={WINDOW_CLOSES_ERROR_SLOT} />
    </>
  );
}

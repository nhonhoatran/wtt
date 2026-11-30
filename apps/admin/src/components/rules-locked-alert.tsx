import { Alert, theme } from 'antd';

/** One info notice above locked rule fields; says why they cannot change and where they still can. */
export function RulesLockedAlert({ message }: { message: string }) {
  const { token } = theme.useToken();
  return <Alert type="info" showIcon message={message} style={{ marginBottom: token.margin }} />;
}

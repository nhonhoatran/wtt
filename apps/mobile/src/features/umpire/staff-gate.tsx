import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { Button, Notice, Screen, s } from '../../components/ui';
import { StaffField, ConfirmAction } from './controls';
import { errorText, useUmpireCopy } from './copy';
import { useStaffSession } from './session';

export function StaffAccount() {
  const { session, busy, controller } = useStaffSession();
  const t = useUmpireCopy();
  return <View style={s.card}>
    <Text style={s.body}>{session?.user.name}</Text>
    <Text style={s.muted}>{session?.user.email}</Text>
    <ConfirmAction label={t.signOut} description={t.signOutHelp} disabled={busy} allowUnverified onConfirm={() => void controller.signOut()} />
  </View>;
}
function Credentials({ rotate }: { rotate: boolean }) {
  const { controller, busy, error } = useStaffSession();
  const t = useUmpireCopy();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const submit = () => {
    if (rotate && next !== repeat) { setMismatch(true); return; }
    setMismatch(false);
    const current = password;
    const replacement = next;
    setPassword(''); setNext(''); setRepeat('');
    if (rotate) void controller.changePassword(current, replacement);
    else void controller.signIn(email, current);
  };
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={s.card}>
      <Text style={s.body}>{rotate ? t.rotateHelp : t.staffOnly}</Text>
      {!rotate && <StaffField label={t.email} value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} autoComplete="email" editable={!busy} maxLength={254} />}
      <StaffField label={rotate ? t.currentPassword : t.password} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete="current-password" autoCapitalize="none" autoCorrect={false} editable={!busy} maxLength={128} />
      {rotate && <>
        <StaffField label={t.newPassword} value={next} onChangeText={setNext} secureTextEntry
          autoComplete="new-password" autoCapitalize="none" autoCorrect={false} editable={!busy} maxLength={128} />
        <StaffField label={t.repeatPassword} value={repeat} onChangeText={setRepeat} secureTextEntry
          autoComplete="new-password" autoCapitalize="none" autoCorrect={false} editable={!busy} maxLength={128} />
      </>}
      {mismatch && <Notice text={t.passwordMismatch} />}
      {error && <Notice text={rotate && error !== 'TOKEN_STORAGE_ERROR' ? t.passwordInvalid : errorText(error, t)!} />}
      <Button label={rotate ? t.rotate : t.signIn} disabled={busy || !password || (rotate ? !next || !repeat : !email.trim())} onPress={submit} />
    </View>
  </KeyboardAvoidingView>;
}
export function StaffGate({ children }: { children: ReactNode }) {
  const { mode, controller, busy, session, error } = useStaffSession();
  const t = useUmpireCopy();
  return <View style={{ flex: 1 }}>
    {mode !== 'ready' && <Screen title={mode === 'password' ? t.rotate : t.umpire}>
    {mode === 'restoring' ? <><ActivityIndicator /><Text style={s.body}>{t.checking}</Text></>
      : mode === 'signed-out' ? <Credentials key="login" rotate={false} />
      : mode === 'password' ? <><Credentials key="rotate" rotate /><StaffAccount /></>
      : <>
        <Notice text={mode === 'blocked' ? errorText(error, t) ?? t.denied : t.sessionOffline} />
        <Button label={t.checkSession} disabled={busy} onPress={() => void controller.restore()} />
        {session ? <StaffAccount /> : <Button label={t.signOut} disabled={busy} onPress={() => void controller.signOut()} />}
      </>}
    </Screen>}
    {session && <View key={session.user.id} pointerEvents={mode === 'ready' ? 'auto' : 'none'}
      aria-hidden={mode !== 'ready'} style={{ flex: 1, display: mode === 'ready' ? 'flex' : 'none' }}>{children}</View>}
  </View>;
}

import { useEffect, useState, type ReactNode } from 'react';
import { useIsFocused } from 'expo-router/react-navigation';
import { AppState, Modal, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Button, colors, s } from '../../components/ui';
import { useUmpireCopy } from './copy';
import { useStaffSession } from './session';

export function StaffField({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6, flex: 1 }}>
    <Text style={s.body}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={[s.search, { flex: undefined }]} {...props} />
  </View>;
}
export function ConfirmAction({ label, title, description, disabled, onConfirm, children, allowUnverified = false }: {
  label: string; title?: string; description: string; disabled?: boolean; onConfirm: () => void; children?: ReactNode; allowUnverified?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const focused = useIsFocused();
  const { mode } = useStaffSession();
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const t = useUmpireCopy();
  return <>
    <Button label={label} disabled={disabled} onPress={() => setOpen(true)} />
    <Modal visible={open && focused && active && (mode === 'ready'
      || allowUnverified && ['password', 'offline', 'blocked'].includes(mode))}
      transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 }}>
        <View accessibilityViewIsModal style={[s.card, { maxWidth: 620, maxHeight: '90%', width: '100%', alignSelf: 'center' }]}>
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={s.heading}>{title ?? label}</Text>
          <Text style={s.body}>{description}</Text>
          {children}
          <Button label={t.confirm} disabled={disabled} onPress={() => { setOpen(false); onConfirm(); }} />
          <Button label={t.cancel} onPress={() => setOpen(false)} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}

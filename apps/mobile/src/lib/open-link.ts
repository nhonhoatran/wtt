import { Alert, Linking } from 'react-native';

export async function openPublicLink(value: string, failure: string): Promise<void> {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid link');
    await Linking.openURL(url.href);
  } catch {
    Alert.alert(failure);
  }
}

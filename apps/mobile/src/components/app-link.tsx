import type { ReactNode } from 'react';
import { Link, type Href } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { s } from './styles';

export function AppLink({
  href,
  children,
  variant = 'button',
  grow = false,
}: {
  href: Href;
  children: ReactNode;
  variant?: 'button' | 'pill' | 'card';
  grow?: boolean;
}) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={StyleSheet.flatten([s[variant], grow && s.grow])}>
        {children}
      </Pressable>
    </Link>
  );
}

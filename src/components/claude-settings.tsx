import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Input, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AREAS } from '@/lib/claude/areas';
import { confirmAction } from '@/lib/confirm';
import { useClaude } from '@/providers/claude-provider';

/** Connects Claude to the parts of the app the person picks, through the person's own relay (see relay/README.md). */
export function ClaudeSettings() {
  const theme = useTheme();
  const { connection, applied, lastSync, error, connect, setArea, disconnect } = useClaude();
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'key' | 'address' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onConnect() {
    setBusy(true);
    setMessage(null);
    setMessage(await connect(address));
    setBusy(false);
  }

  async function onCopy(what: 'key' | 'address') {
    if (!connection) return;
    const text = what === 'key' ? connection.claudeUrl.split('/').pop()! : connection.claudeUrl;
    const ok = await Clipboard.setStringAsync(text).catch(() => false);
    setCopied(ok ? what : null);
    setMessage(ok ? null : 'Couldn’t copy. Try again.');
  }

  async function onDisconnect() {
    if (!(await confirmAction('Disconnect Claude?', 'Claude can no longer read or change anything here, and edits still waiting are dropped. Your data stays as it is.', 'Disconnect'))) return;
    setBusy(true);
    setCopied(null);
    const erased = await disconnect();
    setMessage(erased ? null : 'Disconnected, but the relay couldn’t be reached to erase its copy. It erases itself after 90 days.');
    setBusy(false);
  }

  return (
    <>
      <SectionTitle title="Claude" />
      <Card style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          {connection
            ? 'Claude can read and change what’s switched on. Its edits arrive while the app is open.'
            : 'Let Claude read and change parts of the app. A copy of what you share goes to your own relay. It starts with smoking; you can add more once connected.'}
        </ThemedText>

        {connection ? (
          <>
            <ThemedText type="small" style={{ color: error ? theme.expense : theme.income }}>
              {error ?? (lastSync ? `Connected · synced ${lastSync.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : 'Connecting…')}
            </ThemedText>
            <View style={styles.areas}>
              {AREAS.map((a) => (
                <View key={a.id} style={styles.area}>
                  <View style={styles.areaText}>
                    <ThemedText type="smallBold">
                      {a.icon} {a.label}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {a.hint}
                    </ThemedText>
                  </View>
                  <Switch
                    value={connection.areas.includes(a.id)}
                    onValueChange={(on) => setArea(a.id, on)}
                    trackColor={{ true: theme.accent, false: theme.backgroundElement }}
                    thumbColor="#fff"
                    // Web only: without it the thumb turns teal when on.
                    {...({ activeThumbColor: '#fff' } as object)}
                    accessibilityLabel={`Share ${a.label} with Claude`}
                  />
                </View>
              ))}
              <ThemedText type="small" themeColor="textSecondary">
                Switching one off erases its copy from your relay.
              </ThemedText>
            </View>
            <Button title={copied === 'key' ? 'Key copied ✓' : 'Copy key'} onPress={() => onCopy('key')} />
            <Button title={copied === 'address' ? 'Address copied ✓' : 'Copy connector address'} variant="secondary" onPress={() => onCopy('address')} />
            <ThemedText type="small" themeColor="textSecondary">
              Use the key where Claude asks for one in a secure form, or the address to add a custom connector. Treat both
              like a password: anyone who has one can read and change what you share. Never paste them in a chat.
            </ThemedText>
            {applied.slice(0, 5).map((a) => (
              <View key={a.id} style={styles.edit}>
                <ThemedText type="small">
                  {a.ok ? '✓' : '✕'} {a.summary}
                </ThemedText>
                {!a.ok && (
                  <ThemedText type="small" style={{ color: theme.expense }}>
                    {a.message}
                  </ThemedText>
                )}
              </View>
            ))}
            <Button title="Disconnect" variant="danger" disabled={busy} onPress={onDisconnect} />
          </>
        ) : (
          <>
            <Input
              value={address}
              onChangeText={setAddress}
              placeholder="jibi-relay.….workers.dev"
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              accessibilityLabel="Relay address"
            />
            <Button title={busy ? 'Connecting…' : 'Connect'} disabled={busy || !address.trim()} onPress={onConnect} />
          </>
        )}
        {message && (
          <ThemedText type="small" style={{ color: theme.expense }}>
            {message}
          </ThemedText>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  areas: { gap: Spacing.three },
  area: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  areaText: { flex: 1, gap: Spacing.half },
  edit: { gap: Spacing.half },
});

import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { parseSellerInput } from '../../sellers/parseSellerInput';
import { useSellers } from '../../sellers/SellersContext';
import { colors, layout, radii, spacing, type } from '../../theme/tokens';

export default function Home() {
  const { sellers, addSeller, removeSeller } = useSellers();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = parseSellerInput(text);
    if (parsed.kind === 'username') {
      addSeller(parsed.username);
      setText('');
      setError(null);
      setAdding(false);
    } else if (parsed.kind === 'listing') {
      setError('Listing links are not supported yet. Use the seller name or link.');
    } else {
      setError('Enter a Discogs username or a seller link.');
    }
  };

  return (
    <ScreenShell
      title="Home"
      right={
        sellers.length > 0 && !adding ? <Button variant="plain" label="Add" onPress={() => setAdding(true)} /> : null
      }
    >
      {adding ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
          <TextInput
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Username or seller link"
            placeholderTextColor={colors.tertiary}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            returnKeyType="done"
            style={[
              type.body,
              {
                minHeight: layout.minTouch,
                paddingHorizontal: spacing.lg,
                borderRadius: radii.button,
                backgroundColor: colors.raised,
                color: colors.text,
              },
            ]}
          />
          {error ? <Text style={[type.secondary, { color: colors.error }]}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Button variant="plain" label="Cancel" onPress={() => { setAdding(false); setError(null); setText(''); }} />
            <Button variant="plain" label="Add" onPress={submit} />
          </View>
        </View>
      ) : null}

      {sellers.length === 0 && !adding ? (
        <View style={{ marginTop: 80, alignItems: 'center', gap: spacing.lg }}>
          <Text style={[type.section, { color: colors.text }]}>No sellers yet</Text>
          <Button label="Add seller" onPress={() => setAdding(true)} />
        </View>
      ) : (
        <View style={{ marginTop: spacing.lg }}>
          {sellers.map((s) => (
            <View
              key={s.username}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <Text style={[type.rowTitle, { color: colors.text }]}>{s.username}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${s.username}`}
                onPress={() => removeSeller(s.username)}
                style={{ minHeight: layout.minTouch, justifyContent: 'center', paddingLeft: spacing.lg }}
              >
                <Text style={[type.secondary, { color: colors.accent }]}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScreenShell>
  );
}

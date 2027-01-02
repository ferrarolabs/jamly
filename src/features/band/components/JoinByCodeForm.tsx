import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Field, useToast } from '@/components';
import { spacing } from '@/theme';
import { joinToast } from '../bandToasts';
import { useJoinBand } from '../hooks/useJoinBand';

/**
 * The way in when the link itself did not work.
 *
 * Tapping the link is the real path (story A3). This exists because a link
 * that opens the wrong app, or arrives on a device without a build installed,
 * is the most likely thing to go wrong in the flow the product depends on —
 * and being stuck with a link you cannot use is a worse first impression than
 * typing twelve characters.
 */
export function JoinByCodeForm({ onJoined }: { onJoined?: () => void }) {
  const [code, setCode] = useState('');
  const { submit, isSubmitting, result } = useJoinBand();
  const toast = useToast();
  const isMalformed = result?.ok === false && result.outcome === 'malformed';

  const send = async () => {
    const outcome = await submit(code);
    // A typo is shown at the field. A toast is for the database's answer.
    if (!outcome.ok && outcome.outcome === 'malformed') return;

    toast.show(joinToast(outcome));
    if (outcome.ok) onJoined?.();
  };

  return (
    <View style={styles.root}>
      <Field
        label="Invite code"
        value={code}
        onChangeText={setCode}
        error={
          isMalformed
            ? "That doesn't look like an invite code. Paste the whole link or the code."
            : undefined
        }
        placeholder="Paste the link or the code"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={() => void send()}
        editable={!isSubmitting}
      />

      <Button
        label={isSubmitting ? 'Joining…' : 'Join a band'}
        variant="secondary"
        onPress={() => void send()}
        disabled={isSubmitting || !code.trim()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, useToast } from '@/components';
import { spacing } from '@/theme';
import { instrumentsToast } from '../bandToasts';
import { useUpdateInstruments } from '../hooks/useUpdateInstruments';
import type { RosterMember } from '../types';
import { InstrumentsEditor } from './InstrumentsEditor';
import { RosterRow } from './RosterRow';

/**
 * My own row on the roster: the same row as everyone's, plus "Edit".
 *
 * Instruments are per band, so they are edited here, on this band's roster,
 * and not in a profile screen (decision log, story A4). The row above the
 * editor keeps showing the saved list, so a failed save visibly changes
 * nothing.
 */
export function MyRosterRow({
  bandId,
  member,
  onEditingChange,
}: {
  bandId: string;
  member: RosterMember;
  /** Lets the screen step back while I edit: one primary action at a time (D55). */
  onEditingChange?: (isEditing: boolean) => void;
}) {
  const [isEditing, setEditingState] = useState(false);
  const update = useUpdateInstruments(bandId);
  const toast = useToast();

  const setEditing = (next: boolean) => {
    setEditingState(next);
    onEditingChange?.(next);
  };

  const save = async (instruments: string[]) => {
    const result = await update.submit(instruments);
    toast.show(instrumentsToast(result));
    if (result.ok) setEditing(false);
    return result.ok;
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <RosterRow member={member} />
        {isEditing ? null : (
          <Button label="Edit" variant="secondary" onPress={() => setEditing(true)} />
        )}
      </View>

      {isEditing ? (
        <InstrumentsEditor
          initial={member.instruments}
          onSave={save}
          onCancel={() => setEditing(false)}
          isSaving={update.isSubmitting}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});

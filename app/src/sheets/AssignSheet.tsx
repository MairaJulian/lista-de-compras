import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { BottomSheet } from '../components';
import { assigneeOf } from '../data/listLogic';
import type { ListItem, Member } from '../data/types';
import { colors, fontSizes, fonts } from '../theme';
import { AssigneeOptions } from './AssigneeOptions';

type Props = {
  visible: boolean;
  /** Ítem cuyo círculo se tocó. Puede desaparecer mientras el panel todavía se está cerrando. */
  item: ListItem | undefined;
  members: Member[];
  myId: string;
  onClose: () => void;
  onPick: (memberId: string | undefined) => void;
};

/** Panel "¿Quién lo compra?" (boceto de la Etapa 11): elegir guarda y cierra. */
export function AssignSheet({ visible, item, members, myId, onClose, onPick }: Props) {
  const [current, setCurrent] = useState(item);
  if (item && item !== current) setCurrent(item);

  return (
    <BottomSheet visible={visible} title="¿Quién lo compra?" onClose={onClose}>
      {current && (
        <>
          <Text style={styles.item}>{current.name}</Text>
          <AssigneeOptions
            members={members}
            myId={myId}
            selected={assigneeOf(current, members)?.id}
            onPick={onPick}
          />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  item: {
    marginBottom: 4,
    fontFamily: fonts.body,
    fontSize: fontSizes.body,
    color: colors.textSecondary,
  },
});

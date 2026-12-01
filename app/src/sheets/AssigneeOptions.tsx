import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Icon, UnassignedCircle } from '../components';
import type { Member } from '../data/types';
import { colors, fontSizes, fonts, heights, sizes } from '../theme';

/** El nombre completo, aclarando cuál es una misma (los datos de ejemplo ya se llaman "Vos"). */
export function memberLabel(member: Member, myId: string): string {
  return member.id === myId && member.name !== 'Vos' ? `${member.name} (vos)` : member.name;
}

type Props = {
  members: Member[];
  myId: string;
  /** `undefined` es "Nadie". */
  selected: string | undefined;
  onPick: (memberId: string | undefined) => void;
};

/** "Nadie" y los miembros del grupo, con la opción elegida tildada. */
export function AssigneeOptions({ members, myId, selected, onPick }: Props) {
  // Quien usa la app va primero: "yo me encargo" es lo más común.
  const ordered = [...members].sort((a, b) => Number(b.id === myId) - Number(a.id === myId));
  const options = [undefined, ...ordered];
  return (
    <View>
      {options.map((member) => {
        const checked = member?.id === selected;
        const label = member ? memberLabel(member, myId) : 'Nadie';
        return (
          <Pressable
            key={member?.id ?? ''}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={label}
            onPress={() => onPick(member?.id)}
            style={styles.option}
          >
            {member ? (
              <Avatar name={member.name} tone={member.tone} size={sizes.avatarLarge} />
            ) : (
              <UnassignedCircle size={sizes.avatarLarge} />
            )}
            <Text style={styles.name}>{label}</Text>
            <View style={styles.mark}>
              {checked && <Icon name="check" size={22} color={colors.primary} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: heights.rowPending,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.separator,
  },
  name: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.label,
    color: colors.textPrimary,
  },
  mark: { width: 22 },
});

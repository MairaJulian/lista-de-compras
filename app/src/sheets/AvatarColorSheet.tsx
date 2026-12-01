import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, BottomSheet, Button, Icon } from '../components';
import type { Member } from '../data/types';
import {
  AvatarTone,
  avatarToneNames,
  avatarTones,
  colors,
  fontSizes,
  fonts,
  radii,
  sizes,
  useLargeText,
} from '../theme';

type Props = {
  visible: boolean;
  householdName: string;
  /** Miembros activos del grupo, incluida la persona que elige. */
  members: Member[];
  myId: string;
  onClose: () => void;
  /** Guarda el color; rechaza si no se pudo. */
  onSave: (tone: AvatarTone) => Promise<void>;
};

/** Panel "Tu color en…" (boceto de la Etapa 11): cada persona elige el suyo en cada grupo. */
export function AvatarColorSheet({ visible, householdName, ...props }: Props) {
  return (
    <BottomSheet visible={visible} title={`Tu color en ${householdName}`} onClose={props.onClose}>
      <ColorForm {...props} />
    </BottomSheet>
  );
}

/** "Lo usa Lucía" o "Lo usan 2 personas"; nada si no lo usa nadie más. */
export function takenLabel(users: Member[]): string | undefined {
  if (users.length === 0) return undefined;
  if (users.length > 1) return `Lo usan ${users.length} personas`;
  return `Lo usa ${users[0].name.trim().split(/\s+/)[0]}`;
}

// El panel desmonta su contenido al cerrarse, así que arranca con el color actual cada vez.
function ColorForm({ members, myId, onClose, onSave }: Omit<Props, 'visible' | 'householdName'>) {
  const me = members.find((member) => member.id === myId);
  // Mientras no se elija nada se muestra el color actual (también si cambia desde otro celular).
  const [picked, setPicked] = useState<AvatarTone>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Con letra grande entran dos por fila sin partir las palabras.
  const columns = useLargeText() ? 2 : 3;
  if (!me) return null;
  const selected = picked ?? me.tone;
  const tones = Object.keys(avatarTones) as AvatarTone[];

  const save = async () => {
    if (selected === me.tone) {
      onClose();
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      await onSave(selected);
      onClose();
    } catch {
      setSaving(false);
      setFailed(true);
    }
  };

  return (
    <View>
      <View style={styles.preview}>
        <Avatar name={me.name} tone={selected} size={56} />
        <View style={styles.previewText}>
          <Text style={styles.previewName}>{me.name}</Text>
          <Text style={styles.previewTone}>{avatarToneNames[selected]}</Text>
        </View>
      </View>
      <View style={styles.grid}>
        {tones.map((tone) => {
          const checked = tone === selected;
          const taken = takenLabel(
            members.filter((member) => member.id !== myId && member.tone === tone),
          );
          return (
            <View key={tone} style={{ width: `${100 / columns}%` }}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                accessibilityLabel={[avatarToneNames[tone], taken].filter(Boolean).join(', ')}
                onPress={() => {
                  setPicked(tone);
                  setFailed(false);
                }}
                style={[styles.option, checked ? styles.optionChecked : styles.optionUnchecked]}
              >
                <View style={[styles.swatch, { backgroundColor: avatarTones[tone].background }]}>
                  {checked && <Icon name="check" size={24} color={avatarTones[tone].text} />}
                </View>
                <Text style={styles.toneName}>{avatarToneNames[tone]}</Text>
                {!!taken && <Text style={styles.taken}>{taken}</Text>}
              </Pressable>
            </View>
          );
        })}
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={styles.error}>
          No pudimos guardar el color. Revisá tu conexión y probá de nuevo.
        </Text>
      )}
      <View style={styles.actions}>
        <Button
          label={saving ? 'Guardando…' : 'Guardar'}
          large
          disabled={saving}
          onPress={() => void save()}
        />
        <Button label="Cancelar" variant="secondary" large onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
  previewText: { flex: 1 },
  previewName: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.label,
    color: colors.textPrimary,
  },
  previewTone: {
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    color: colors.textSecondary,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  option: {
    flex: 1,
    margin: 3,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderRadius: radii.field,
  },
  optionChecked: { borderColor: colors.primary },
  optionUnchecked: { borderColor: 'transparent' },
  swatch: {
    width: sizes.swatch,
    height: sizes.swatch,
    borderRadius: sizes.swatch / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toneName: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.secondary,
    textAlign: 'center',
    color: colors.textPrimary,
  },
  taken: {
    fontFamily: fonts.body,
    fontSize: fontSizes.caption,
    textAlign: 'center',
    color: colors.textSecondary,
  },
  error: {
    marginTop: 12,
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    color: colors.danger,
  },
  actions: { marginTop: 16, gap: 12 },
});

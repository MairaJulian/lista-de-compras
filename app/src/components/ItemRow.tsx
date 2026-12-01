import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AvatarTone, colors, fontSizes, fonts, heights, radii, sizes } from '../theme';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

type Props = {
  name: string;
  quantity?: string;
  done?: boolean;
  /** Cambio sin sincronizar: muestra el reloj ámbar. */
  pendingSync?: boolean;
  /** Por qué no se guardó ("No se guardó: ítem nuevo"): la fila se marca en rojo, con "!" en vez del avatar. */
  error?: string;
  /** De quién es el avatar: quien se encarga (pendiente) o quien lo tildó (comprado). */
  person?: { name: string; tone: AvatarTone };
  /** En un pendiente que se puede asignar: tocar el círculo (con avatar, o punteado sin encargado). */
  onAssign?: () => void;
  onToggle?: () => void;
  onPress?: () => void;
};

/** Fila de ítem: checkbox, nombre, cantidad y quién lo compra. Va dentro de un ItemGroup. */
export function ItemRow({
  name,
  quantity,
  done,
  pendingSync,
  error,
  person,
  onAssign,
  onToggle,
  onPress,
}: Props) {
  const minHeight = done ? heights.rowDone : heights.rowPending;
  return (
    <View style={[styles.row, { minHeight: error ? heights.rowError : minHeight }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!done }}
        accessibilityLabel={done ? 'Volver a pendientes' : 'Marcar como comprado'}
        onPress={onToggle}
        style={styles.checkboxArea}
      >
        {done ? (
          <View style={[styles.checkbox, styles.checkboxDone]}>
            <Icon name="check" size={14} color={colors.onPrimary} />
          </View>
        ) : (
          <View style={[styles.checkbox, styles.checkboxEmpty]} />
        )}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.content}>
        <View style={styles.line}>
          {/* El tachado va en un segmento propio: como estilo del Text raíz, Fabric lo omite en el
              primer montaje (se vio en Bienvenida; ver CLAUDE.md). */}
          <Text style={[styles.name, done && styles.nameDone]} numberOfLines={2}>
            {done ? <Text style={styles.struck}>{name}</Text> : name}
          </Text>
          {!!quantity && <Text style={styles.quantity}>{quantity}</Text>}
        </View>
        {!!error && <Text style={styles.error}>{error}</Text>}
      </Pressable>
      {pendingSync && (
        <View accessibilityRole="image" accessibilityLabel="Sin sincronizar">
          <Icon name="clock" size={20} color={colors.amberIcon} />
        </View>
      )}
      {error ? (
        <View accessibilityRole="image" accessibilityLabel="No se guardó" style={styles.errorBadge}>
          <Text style={styles.errorBadgeMark}>!</Text>
        </View>
      ) : onAssign && !done ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            person ? `Se encarga ${person.name}. Cambiar` : `Asignar quién compra ${name}`
          }
          onPress={onAssign}
          style={styles.assign}
        >
          {person ? <Avatar name={person.name} tone={person.tone} /> : <UnassignedCircle />}
        </Pressable>
      ) : (
        person && (
          <Avatar
            name={person.name}
            tone={person.tone}
            label={`${done ? 'Lo compró' : 'Se encarga'} ${person.name}`}
          />
        )
      )}
    </View>
  );
}

/** Círculo punteado de "sin encargado". Discreto: no asignar también está bien. */
export function UnassignedCircle({ size = sizes.avatar }: { size?: number }) {
  return (
    <View style={[styles.unassigned, { width: size, height: size, borderRadius: size / 2 }]}>
      <Icon name="userPlus" size={Math.round(size * 0.55)} color={colors.checkboxBorder} />
    </View>
  );
}

/** Une varias filas con la línea de 1 px entre ellas. */
export function ItemGroup({ children }: { children: React.ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

const styles = StyleSheet.create({
  group: {
    borderRadius: radii.group,
    overflow: 'hidden',
    backgroundColor: colors.separator,
    gap: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 6,
    paddingRight: 16,
    backgroundColor: colors.surface,
  },
  checkboxArea: {
    width: heights.touchTarget,
    height: heights.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxEmpty: { borderWidth: 2, borderColor: colors.checkboxBorder },
  checkboxDone: { backgroundColor: colors.primary },
  content: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: {
    marginTop: 2,
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.secondary,
    color: colors.danger,
  },
  // Área táctil de 44 sin correr el avatar de su lugar (el círculo mide 28).
  assign: {
    width: heights.touchTarget,
    height: heights.touchTarget,
    marginRight: -(heights.touchTarget - sizes.avatar) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unassigned: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.unassignedBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBadge: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: sizes.avatar / 2,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBadgeMark: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.label,
    includeFontPadding: false,
    color: colors.danger,
  },
  name: {
    flexShrink: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.bodyLarge,
    color: colors.textPrimary,
  },
  nameDone: {
    fontFamily: fonts.body,
    color: colors.textSecondary,
  },
  struck: { textDecorationLine: 'line-through' },
  quantity: { fontFamily: fonts.body, fontSize: fontSizes.secondary, color: colors.textSecondary },
});

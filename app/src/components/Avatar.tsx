import { StyleSheet, Text, View } from 'react-native';

import { AvatarTone, avatarTones, fonts, sizes } from '../theme';

type Props = {
  name: string;
  tone: AvatarTone;
  size?: number;
  /** Qué lee TalkBack, si no alcanza con el nombre ("Lo compró Lucía"). */
  label?: string;
};

/**
 * Las dos letras de una persona: con dos o más palabras, la inicial de la primera y de la última; con
 * una sola, sus dos primeras letras.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters =
    words.length > 1
      ? [Array.from(words[0])[0], Array.from(words[words.length - 1])[0]]
      : Array.from(words[0]).slice(0, 2);
  return letters.join('').toUpperCase();
}

export function Avatar({ name, tone, size = sizes.avatar, label }: Props) {
  const { background, text } = avatarTones[tone];

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label ?? name}
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: background },
      ]}
    >
      {/* Las letras viven en un círculo de tamaño fijo y no crecen con la letra del sistema: con
          1,15× "MW" ya no entraba en 28 y se partía en dos líneas. El nombre completo está en la
          etiqueta de accesibilidad y en el panel para asignar. */}
      <Text
        maxFontSizeMultiplier={1}
        style={[styles.initials, { color: text, fontSize: initialsSize(size) }]}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  initials: { fontFamily: fonts.heading, includeFontPadding: false },
});

/** Tamaño de las letras según el avatar: 12 en 28, 14 en 36, 17 en 44, 21 en 56, 36 en 96. */
function initialsSize(size: number) {
  if (size >= 96) return 36;
  if (size >= 56) return 21;
  if (size >= 44) return 17;
  if (size >= sizes.avatarLarge) return 14;
  return 12;
}

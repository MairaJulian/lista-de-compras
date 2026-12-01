export const colors = {
  background: '#F7F8F3',
  surface: '#FFFFFF',
  textPrimary: '#1C2621',
  textSecondary: '#5B675F',
  border: '#D5DAD0',
  separator: '#EEF1EA',
  tabBarBorder: '#E4E8DF',
  checkboxBorder: '#7C8A82',
  unassignedBorder: '#9AA69E',
  handle: '#C9D0C9',
  primary: '#2E7D57',
  primaryText: '#1F5C3E',
  primarySoft: '#E3F1E8',
  primarySoftStrong: '#CFE8D9',
  amberSoft: '#FCEBCB',
  amberText: '#7A4300',
  amberIcon: '#8A4B00',
  blueSoft: '#DDEBF7',
  blueText: '#1D4E75',
  neutralSoft: '#ECEEE8',
  neutralText: '#3F4A44',
  danger: '#A12D2D',
  dangerSoft: '#FBEAEA',
  dangerField: '#FFF8F8',
  onPrimary: '#FFFFFF',
  overlay: 'rgba(28,38,33,0.5)',
  overlayLight: 'rgba(255,255,255,0.7)',
  notificationBackground: '#16241D',
} as const;

export type ColorName = keyof typeof colors;

/** Fondo y texto de cada color de tarjeta de lista (Inicio). */
export const listTones = {
  green: { background: colors.primarySoft, text: colors.primaryText, swatch: '#9ED3B3' },
  amber: { background: colors.amberSoft, text: colors.amberText, swatch: '#F2C26B' },
  blue: { background: colors.blueSoft, text: colors.blueText, swatch: '#9CC4E8' },
  neutral: { background: colors.neutralSoft, text: colors.neutralText, swatch: '#C9D0C9' },
} as const;

export type ListTone = keyof typeof listTones;

/**
 * Colores de avatar (dos letras en un círculo): la paleta de la Etapa 11. Las claves son las que se
 * guardan en `colorAvatar` y tienen que coincidir con las reglas de Firestore.
 */
export const avatarTones = {
  green: { background: colors.primarySoftStrong, text: colors.primaryText },
  amber: { background: '#F8DDAE', text: colors.amberText },
  blue: { background: '#CFE0F2', text: colors.blueText },
  violet: { background: '#E2DAF5', text: '#49358A' },
  pink: { background: '#F6D6E4', text: '#8A2352' },
  teal: { background: '#C4EAEA', text: '#0F585C' },
  peach: { background: '#FAD5C2', text: '#8A3314' },
  lime: { background: '#E2EDB8', text: '#4A5600' },
  sand: { background: '#E8DDD0', text: '#5E4026' },
} as const;

export type AvatarTone = keyof typeof avatarTones;

/** Cómo se llama cada color en la interfaz ("Elegir tu color"). */
export const avatarToneNames: Record<AvatarTone, string> = {
  green: 'Verde',
  amber: 'Ámbar',
  blue: 'Azul',
  violet: 'Violeta',
  pink: 'Rosa',
  teal: 'Turquesa',
  peach: 'Durazno',
  lime: 'Lima',
  sand: 'Arena',
};

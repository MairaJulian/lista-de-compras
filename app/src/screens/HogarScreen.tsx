import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, CenteredDialog, Icon, ItemGroup, MemberRow } from '../components';
import {
  useAccount,
  useCurrentMember,
  useHousehold,
  useHouseholdLoad,
  useArchiveGroup,
  useCurrentGroupType,
  useLeaveHousehold,
  useNextGroupAfterLeaving,
  useRemoveMember,
  useRenameHousehold,
  useSetAvatarColor,
} from '../data/hooks';
import { groupAppearance } from '../data/groupLogic';
import { peekGroups } from '../data/groupsStore';
import { LeaveCase, leaveCase, nextCreator } from '../data/householdLogic';
import type { Member } from '../data/types';
import { AvatarColorSheet } from '../sheets/AvatarColorSheet';
import { EditHouseholdSheet } from '../sheets/EditHouseholdSheet';
import { MemberOptionsSheet } from '../sheets/MemberOptionsSheet';
import { colors, fontSizes, fonts, heights, radii, sizes } from '../theme';
import { LoadErrorState } from './InicioStates';

type Props = {
  /** Fila "Mis grupos" (`48`). */
  onOpenGroups?: () => void;
  onOpenProfile?: () => void;
  onInvite?: () => void;
  /** Después de confirmar "Salir del grupo": `stays` es si le queda otro grupo al que pasar. */
  onLeft?: (stays: boolean) => void;
  /** Después de confirmar "Archivar grupo" (`51`): `stays` es si le queda otro grupo al que pasar. */
  onArchived?: (stays: boolean) => void;
};

/** "Vas a pasar a X." cuando le queda otro grupo (`53`); nada si va a Sin grupo. */
function passTo(nextName: string | undefined) {
  return nextName ? ` Vas a pasar a ${nextName}.` : '';
}

function leaveDialogProps(leaving: LeaveCase, householdName: string, nextName?: string) {
  switch (leaving) {
    case 'creator':
      return {
        icon: 'logout',
        tone: 'danger',
        title: `¿Salir de ${householdName}?`,
        message: `Vos creaste el grupo. Si salís, el rol de creador pasa a otro miembro.${passTo(nextName)}`,
      } as const;
    case 'last':
      return {
        icon: 'alertCircle',
        tone: 'amber',
        title: 'Sos la última persona del grupo',
        message: `Si salís, ${householdName} se queda sin miembros y nadie va a poder ver sus listas.${passTo(nextName)}`,
      } as const;
    default:
      return {
        icon: 'logout',
        tone: 'danger',
        title: `¿Salir de ${householdName}?`,
        message: nextName
          ? `Vas a dejar de ver sus listas y vas a pasar a ${nextName}. Para volver, alguien del grupo tiene que invitarte de nuevo.`
          : 'Vas a dejar de ver sus listas. Para volver, alguien del grupo tiene que invitarte de nuevo.',
      } as const;
  }
}

type ActionState = 'idle' | 'busy' | 'failed';

/** Colores de la tarjeta del grupo según su tipo (`51`: Evento en ámbar). */
const cardLooks = {
  green: {
    card: colors.primarySoft,
    tile: colors.primary,
    icon: colors.onPrimary,
    text: colors.primaryText,
  },
  blue: {
    card: colors.blueSoft,
    tile: colors.blueText,
    icon: colors.blueSoft,
    text: colors.blueText,
  },
  amber: {
    card: colors.amberSoft,
    tile: colors.amberText,
    icon: colors.amberSoft,
    text: colors.amberText,
  },
  neutral: {
    card: colors.neutralSoft,
    tile: colors.neutralText,
    icon: colors.neutralSoft,
    text: colors.neutralText,
  },
} as const;

export function ActionError({ children }: { children: React.ReactNode }) {
  return (
    <Text accessibilityRole="alert" style={styles.actionError}>
      {children}
    </Text>
  );
}

function roleLabel(member: Member, currentId: string) {
  if (member.role === 'creator') {
    return member.id === currentId ? 'Creaste el grupo' : 'Creó el grupo';
  }
  return 'Miembro';
}

export function HogarScreen({ onOpenGroups, onOpenProfile, onInvite, onLeft, onArchived }: Props) {
  const household = useHousehold();
  const current = useCurrentMember();
  const account = useAccount();
  const load = useHouseholdLoad();
  const renameHousehold = useRenameHousehold();
  const removeMember = useRemoveMember();
  const setAvatarColor = useSetAvatarColor();
  const [colorOpen, setColorOpen] = useState(false);
  const leaveHousehold = useLeaveHousehold();
  const archiveGroup = useArchiveGroup();
  const groupType = useCurrentGroupType();
  const cardLook = cardLooks[groupAppearance(groupType).tone];
  const { top } = useSafeAreaInsets();
  // El panel y el aviso guardan a quién se refieren aparte de si están abiertos, para que el
  // contenido no desaparezca mientras se cierran.
  const [optionsFor, setOptionsFor] = useState<Member>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [removeFor, setRemoveFor] = useState<Member>();
  const [removeOpen, setRemoveOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Cada vez que se abre el aviso de salir se averigua a qué grupo pasaría (una lectura por apertura).
  const [leaveCount, setLeaveCount] = useState(0);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveCount, setArchiveCount] = useState(0);
  const [archiveAction, setArchiveAction] = useState<ActionState>('idle');
  const archiveTarget = useNextGroupAfterLeaving(archiveOpen ? archiveCount : undefined);
  const target = useNextGroupAfterLeaving(leaveOpen ? leaveCount : undefined);
  // Quitar y salir hablan con el servidor: mientras corren los botones se bloquean, y si fallan
  // (sin conexión, sin permiso) el aviso sigue abierto con el error para reintentar.
  const [removeAction, setRemoveAction] = useState<ActionState>('idle');
  const [leaveAction, setLeaveAction] = useState<ActionState>('idle');
  const [editOpen, setEditOpen] = useState(false);
  const count = household.members.length;
  // Cuántos grupos activos tiene, solo si ya se leyeron (abrir esta pestaña no lee nada nuevo).
  const knownGroups = peekGroups();
  const activeGroups = knownGroups?.filter((group) => !group.archived).length;
  // Solo quien creó el hogar puede sacar a otros miembros.
  const canRemove = current.role === 'creator';
  // Al salir se elige el aviso según el caso: miembro común, creador (el rol pasa a otro) o la última persona.
  const leaving = leaveCase(household.members, current.id);
  const successor = nextCreator(household.members, current.id);

  const confirmRemove = async () => {
    if (!removeFor) return;
    setRemoveAction('busy');
    try {
      await removeMember(removeFor.id);
      setRemoveOpen(false);
      setRemoveAction('idle');
    } catch {
      setRemoveAction('failed');
    }
  };

  const confirmArchive = async () => {
    setArchiveAction('busy');
    try {
      await archiveGroup(archiveTarget.next?.id);
    } catch {
      setArchiveAction('failed');
      return;
    }
    setArchiveOpen(false);
    setArchiveAction('idle');
    onArchived?.(archiveTarget.next !== undefined);
  };

  const confirmLeave = async () => {
    setLeaveAction('busy');
    try {
      await leaveHousehold(target.next?.id);
    } catch {
      setLeaveAction('failed');
      return;
    }
    setLeaveOpen(false);
    setLeaveAction('idle');
    onLeft?.(target.next !== undefined);
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={[styles.header, { paddingTop: top + 32 }]}>
          <Text accessibilityRole="header" style={styles.title}>
            Grupo
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tu perfil"
            onPress={onOpenProfile}
            style={styles.profile}
          >
            <Avatar
              name={account.member.name}
              tone={account.member.tone}
              size={sizes.avatarMember}
            />
          </Pressable>
        </View>

        {load.status !== 'ready' ? (
          // Leyendo el hogar (vacío) o con error (`32-error-carga`).
          load.status === 'error' && <LoadErrorState onRetry={load.retry} />
        ) : (
          <>
            <View style={[styles.householdCard, { backgroundColor: cardLook.card }]}>
              <View style={[styles.householdIcon, { backgroundColor: cardLook.tile }]}>
                <Icon name={groupAppearance(groupType).icon} size={28} color={cardLook.icon} />
              </View>
              <View style={styles.householdText}>
                <Text style={styles.householdName}>{household.name}</Text>
                <Text style={[styles.householdCount, { color: cardLook.text }]}>
                  {count === 1 ? '1 miembro' : `${count} miembros`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Editar el nombre del grupo"
                onPress={() => setEditOpen(true)}
                style={styles.edit}
              >
                <Icon name="pencil" size={20} color={colors.primaryText} />
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mis grupos"
              onPress={onOpenGroups}
              style={styles.groupsRow}
            >
              <Icon name="users" size={24} color={colors.primaryText} />
              <View style={styles.groupsText}>
                <Text style={styles.groupsLabel}>Mis grupos</Text>
                {activeGroups !== undefined && (
                  <Text style={styles.groupsCount}>
                    {activeGroups === 1 ? '1 grupo' : `${activeGroups} grupos`}
                  </Text>
                )}
              </View>
              <Icon name="chevronRight" size={24} color={colors.textSecondary} />
            </Pressable>

            <View style={styles.membersHeader}>
              <Text accessibilityRole="header" style={styles.membersTitle}>
                Miembros
              </Text>
              <Pressable accessibilityRole="button" onPress={onInvite} style={styles.invite}>
                <Icon name="userPlus" size={20} color={colors.onPrimary} />
                <Text style={styles.inviteLabel}>Invitar</Text>
              </Pressable>
            </View>

            <View style={styles.members}>
              <ItemGroup>
                {household.members.map((member) => (
                  <MemberRow
                    key={member.id}
                    name={member.id === current.id ? 'Vos' : member.name}
                    avatarName={member.name}
                    onAvatarPress={member.id === current.id ? () => setColorOpen(true) : undefined}
                    tone={member.tone}
                    roleLabel={roleLabel(member, current.id)}
                    showOptions={canRemove && member.id !== current.id}
                    onOptions={() => {
                      setOptionsFor(member);
                      setOptionsOpen(true);
                    }}
                  />
                ))}
              </ItemGroup>
            </View>

            <View style={styles.leave}>
              {canRemove && (
                <Button
                  label="Archivar grupo"
                  variant="secondary"
                  icon="archive"
                  onPress={() => {
                    setArchiveAction('idle');
                    setArchiveCount((n) => n + 1);
                    setArchiveOpen(true);
                  }}
                />
              )}
              <Button
                label="Salir del grupo"
                variant="danger"
                onPress={() => {
                  setLeaveAction('idle');
                  setLeaveCount((n) => n + 1);
                  setLeaveOpen(true);
                }}
              />
            </View>
          </>
        )}
      </ScrollView>

      <CenteredDialog
        visible={archiveOpen}
        icon="archive"
        tone="amber"
        title={`¿Archivar ${household.name}?`}
        message={`Queda en solo lectura para ${
          count === 1 ? 'vos' : `las ${count} personas del grupo`
        } y deja de avisar. Lo vas a encontrar en Mis grupos, en Archivados, y podés desarchivarlo cuando quieras.`}
        detail={
          archiveAction === 'failed' || archiveTarget.status === 'error' ? (
            <ActionError>
              {archiveAction === 'failed'
                ? 'No pudimos archivar el grupo. Revisá tu conexión y probá de nuevo.'
                : 'No pudimos revisar tus otros grupos. Revisá tu conexión y probá de nuevo.'}
            </ActionError>
          ) : undefined
        }
        onClose={() => archiveAction !== 'busy' && setArchiveOpen(false)}
      >
        <Button
          label={
            archiveAction === 'busy'
              ? 'Archivando…'
              : archiveTarget.status === 'error'
                ? 'Reintentar'
                : 'Archivar grupo'
          }
          disabled={archiveAction === 'busy' || archiveTarget.status === 'loading'}
          onPress={() =>
            archiveTarget.status === 'error' ? archiveTarget.retry() : void confirmArchive()
          }
        />
        <Button
          label="Cancelar"
          variant="secondary"
          disabled={archiveAction === 'busy'}
          onPress={() => setArchiveOpen(false)}
        />
      </CenteredDialog>

      <AvatarColorSheet
        visible={colorOpen}
        householdName={household.name}
        members={household.members}
        myId={current.id}
        onClose={() => setColorOpen(false)}
        onSave={setAvatarColor}
      />

      <EditHouseholdSheet
        visible={editOpen}
        name={household.name}
        onClose={() => setEditOpen(false)}
        onSave={renameHousehold}
      />

      <MemberOptionsSheet
        visible={optionsOpen}
        member={optionsFor}
        householdName={household.name}
        onClose={() => setOptionsOpen(false)}
        onRemove={(member) => {
          setOptionsOpen(false);
          setRemoveFor(member);
          setRemoveAction('idle');
          setRemoveOpen(true);
        }}
      />

      <CenteredDialog
        visible={removeOpen}
        leading={removeFor && <Avatar name={removeFor.name} tone={removeFor.tone} size={56} />}
        title={`¿Quitar a ${removeFor?.name ?? ''} del grupo?`}
        message={`Va a dejar de ver las listas de ${household.name}. Más adelante podés volver a invitar a ${removeFor?.name ?? ''}.`}
        detail={
          removeAction === 'failed' ? (
            <ActionError>
              No pudimos quitar a {removeFor?.name}. Revisá tu conexión y probá de nuevo.
            </ActionError>
          ) : undefined
        }
        onClose={() => removeAction !== 'busy' && setRemoveOpen(false)}
      >
        <Button
          label={removeAction === 'busy' ? 'Quitando…' : 'Quitar'}
          variant="dangerFilled"
          disabled={removeAction === 'busy'}
          onPress={() => void confirmRemove()}
        />
        <Button
          label="Cancelar"
          variant="secondary"
          disabled={removeAction === 'busy'}
          onPress={() => setRemoveOpen(false)}
        />
      </CenteredDialog>

      <CenteredDialog
        visible={leaveOpen}
        {...leaveDialogProps(leaving, household.name, target.next?.name)}
        detail={
          (leaving === 'creator' && successor) ||
          leaveAction === 'failed' ||
          target.status === 'error' ? (
            <>
              {leaving === 'creator' && successor && (
                <View style={styles.successor}>
                  <Avatar name={successor.name} tone={successor.tone} size={40} />
                  <View>
                    <Text style={styles.successorName}>{successor.name}</Text>
                    <Text style={styles.successorNote}>Será la nueva persona a cargo</Text>
                  </View>
                </View>
              )}
              {leaveAction === 'failed' && (
                <ActionError>
                  No pudimos sacarte del grupo. Revisá tu conexión y probá de nuevo.
                </ActionError>
              )}
              {target.status === 'error' && (
                <ActionError>
                  No pudimos revisar tus otros grupos. Revisá tu conexión y probá de nuevo.
                </ActionError>
              )}
            </>
          ) : undefined
        }
        onClose={() => leaveAction !== 'busy' && setLeaveOpen(false)}
      >
        <Button
          label={
            leaveAction === 'busy'
              ? 'Saliendo…'
              : target.status === 'error'
                ? 'Reintentar'
                : 'Salir del grupo'
          }
          variant="dangerFilled"
          // Hasta saber a qué grupo pasa (o si no le queda ninguno) no se puede confirmar.
          disabled={leaveAction === 'busy' || target.status === 'loading'}
          onPress={() => (target.status === 'error' ? target.retry() : void confirmLeave())}
        />
        <Button
          label="Cancelar"
          variant="secondary"
          disabled={leaveAction === 'busy'}
          onPress={() => setLeaveOpen(false)}
        />
      </CenteredDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 24 },
  header: {
    paddingHorizontal: 24,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: fontSizes.screenTitleLarge,
    lineHeight: 37,
    color: colors.textPrimary,
  },
  profile: { width: heights.touchTarget, height: heights.touchTarget },
  householdCard: {
    marginHorizontal: 24,
    marginTop: 12,
    padding: 20,
    borderRadius: radii.card,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  householdIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  householdText: { flex: 1 },
  edit: {
    width: heights.touchTarget,
    height: heights.touchTarget,
    borderRadius: radii.pill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  householdName: {
    fontFamily: fonts.heading,
    fontSize: 22,
    lineHeight: 24,
    color: colors.textPrimary,
  },
  householdCount: {
    marginTop: 4,
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    color: colors.primaryText,
  },
  groupsRow: {
    marginHorizontal: 24,
    marginTop: 12,
    minHeight: 64,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: radii.group,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  groupsText: { flex: 1 },
  groupsLabel: { fontFamily: fonts.bodyBold, fontSize: fontSizes.body, color: colors.textPrimary },
  groupsCount: {
    marginTop: 1,
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    color: colors.textSecondary,
  },
  membersHeader: {
    marginHorizontal: 24,
    marginTop: 28,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  membersTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.label,
    color: colors.textPrimary,
  },
  invite: {
    minHeight: heights.touchTarget,
    paddingLeft: 14,
    paddingRight: 18,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inviteLabel: { fontFamily: fonts.bodyBold, fontSize: fontSizes.label, color: colors.onPrimary },
  members: { marginHorizontal: 24 },
  leave: { marginHorizontal: 24, marginTop: 24, gap: 12 },
  actionError: {
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    lineHeight: 20,
    color: colors.danger,
  },
  successor: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  successorName: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.body,
    color: colors.textPrimary,
  },
  successorNote: {
    marginTop: 1,
    fontFamily: fonts.body,
    fontSize: fontSizes.secondary,
    color: colors.textSecondary,
  },
});

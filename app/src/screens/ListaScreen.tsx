import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  CenteredDialog,
  Icon,
  ItemGroup,
  ItemRow,
  QuickAddField,
  SaveErrorNotice,
  StatusPill,
  UndoToast,
} from '../components';
import { noticeCopy, type ListRow } from '../data/failureLogic';
import {
  useCurrentMember,
  useHousehold,
  useList,
  useListActions,
  useListContents,
  useMemberLookup,
  useRemovedList,
} from '../data/hooks';
import { assigneeOf, formatQuantity, MAX_ITEM_NAME } from '../data/listLogic';
import { offlineNotice } from '../data/syncLogic';
import { AssignSheet } from '../sheets/AssignSheet';
import { ItemDetailSheet } from '../sheets/ItemDetailSheet';
import { ListMenuSheet } from '../sheets/ListMenuSheet';
import { RenameListSheet } from '../sheets/RenameListSheet';
import { colors, fontSizes, fonts, radii, useLargeText } from '../theme';

type Props = {
  listId: string;
  onBack?: () => void;
};

export function ListaScreen({ listId, onBack }: Props) {
  const list = useList(listId);
  const household = useHousehold();
  const {
    pending,
    done,
    online,
    showConnection,
    unsyncedCount,
    showClocks,
    doneCount,
    checkLeave,
    failures,
    toggle,
    add,
    update,
    remove,
    restore,
    removeDone,
    toggleOnline,
  } = useListContents(listId);
  const memberOf = useMemberLookup();
  const me = useCurrentMember();
  // Se asigna solo entre miembros activos, y no tiene sentido si hay una sola persona.
  const canAssign = household.members.length > 1;
  const { rename, remove: removeList } = useListActions(listId);
  const removedList = useRemovedList(listId);
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Quien confirma "Eliminar lista" vuelve a Inicio: el aviso `38` es para las demás personas.
  const [deleting, setDeleting] = useState(false);
  const [detailId, setDetailId] = useState<string>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [assignId, setAssignId] = useState<string>();
  const [assignOpen, setAssignOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Último ítem eliminado, mientras todavía se puede deshacer.
  const [undoId, setUndoId] = useState<string>();
  const dismissUndo = useCallback(() => setUndoId(undefined), []);
  const { top, bottom } = useSafeAreaInsets();
  // Salir con ítems comprados pide confirmación para borrarlos (`08`), solo si nadie más tiene la
  // lista abierta. `checkLeave` lo decide (en la sesión real, con una lectura al servidor); si no
  // hay que preguntar, la flecha vuelve directo a Inicio, sin ningún texto.
  const hasDone = doneCount > 0;
  const checking = useRef(false);

  const goBack = useCallback(() => {
    if (checking.current) return;
    const verdict = checkLeave();
    if (typeof verdict === 'boolean') {
      if (verdict) setLeaveOpen(true);
      else onBack?.();
      return;
    }
    checking.current = true;
    verdict.then((ask) => {
      checking.current = false;
      if (ask) setLeaveOpen(true);
      else onBack?.();
    });
  }, [checkLeave, onBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!hasDone) return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [hasDone, goBack]);

  const leaveAndDelete = () => {
    removeDone();
    setLeaveOpen(false);
    onBack?.();
  };

  const openDetail = (itemId: string) => {
    setDetailId(itemId);
    setDetailOpen(true);
  };

  const serverItem = (itemId: string | undefined) =>
    [...pending, ...done].find((row) => row.item.id === itemId && !row.local)?.item;
  const detailItem = serverItem(detailId);
  const assignItem = serverItem(assignId);

  const openAssign = (itemId: string) => {
    setAssignId(itemId);
    setAssignOpen(true);
  };

  // Elegir guarda y cierra. Elegir lo que ya estaba (también "Nadie" si quien se encargaba se fue)
  // no escribe nada.
  const assign = (memberId: string | undefined) => {
    setAssignOpen(false);
    if (assignItem && memberId !== assigneeOf(assignItem, household.members)?.id) {
      update(assignItem.id, { assignedTo: memberId });
    }
  };

  // Si otra persona eliminó la lista, sus cambios sin guardar se pierden con ella.
  const { discard: discardFailures } = failures;
  const listRemoved = removedList !== undefined && !deleting;
  useEffect(() => {
    if (listRemoved) discardFailures();
  }, [listRemoved, discardFailures]);

  const confirmDelete = () => {
    setDeleting(true);
    setDeleteOpen(false);
    removeList();
    onBack?.();
  };

  const submit = () => {
    if (!draft.trim()) return;
    add(draft);
    setDraft('');
  };

  const renderRow = ({ item, error, local }: ListRow) => {
    // Pendiente: quien se encarga (si sigue en el grupo). Comprado: quien lo tildó.
    const person = item.done
      ? memberOf(item.doneBy ?? item.addedBy)
      : canAssign
        ? assigneeOf(item, household.members)
        : undefined;
    return (
      <ItemRow
        key={item.id}
        name={item.name}
        quantity={formatQuantity(item)}
        done={item.done}
        pendingSync={item.pendingSync && showClocks}
        error={error}
        person={person}
        onAssign={canAssign && !local ? () => openAssign(item.id) : undefined}
        // Un ítem que el servidor no tiene todavía no se puede tildar ni editar.
        onToggle={local ? undefined : () => toggle(item.id)}
        onPress={local ? undefined : () => openDetail(item.id)}
      />
    );
  };

  const empty = pending.length === 0 && done.length === 0;
  const unsaved = failures.failures.length > 0;
  // Con letra grande el indicador baja a su propia fila, debajo del título, para no aplastarlo.
  const largeText = useLargeText();
  const pill = (showConnection || unsaved) && (
    <StatusPill online={online} unsaved={unsaved} onPress={toggleOnline} />
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver a las listas"
          onPress={goBack}
          style={styles.back}
        >
          <Icon name="back" size={30} />
        </Pressable>
        <View style={styles.titles}>
          <Text accessibilityRole="header" numberOfLines={largeText ? 3 : 1} style={styles.title}>
            {list?.name ?? removedList?.name}
          </Text>
          <Text style={styles.household}>{household.name}</Text>
        </View>
        {/* Sin guardar (el servidor rechazó algo) gana sobre Sin conexión, y esta sobre Sincronizado. */}
        {!largeText && pill}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Menú de la lista"
          onPress={() => setMenuOpen(true)}
          style={styles.menu}
        >
          <Icon name="dots" size={26} />
        </Pressable>
      </View>

      {largeText && !!pill && (
        <View testID="status-row" style={styles.pillRow}>
          {pill}
        </View>
      )}

      {unsaved && (
        <View style={styles.notice}>
          <SaveErrorNotice
            {...noticeCopy(failures.failures)}
            onRetry={failures.retry}
            onDiscard={failures.discard}
          />
        </View>
      )}

      {showConnection && !online && !unsaved && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{offlineNotice(unsyncedCount)}</Text>
        </View>
      )}

      <View style={styles.quickAdd}>
        <QuickAddField
          value={draft}
          onChangeText={setDraft}
          onSubmit={submit}
          maxLength={MAX_ITEM_NAME}
        />
      </View>

      {empty ? (
        <View style={styles.empty}>
          <View style={styles.emptyCircle}>
            <Icon name="cart" size={56} color={colors.primary} />
          </View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>
            Esta lista está vacía
          </Text>
          <Text style={styles.emptyText}>
            Escribí arriba lo que falta comprar y se suma para todos en casa.
          </Text>
        </View>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: 28 + bottom }]}
        >
          <SectionTitle label="Pendientes" count={pending.length} />
          {pending.length > 0 && <ItemGroup>{pending.map(renderRow)}</ItemGroup>}
          {done.length > 0 && (
            <>
              <SectionTitle label="Comprados" count={done.length} muted />
              <ItemGroup>{done.map(renderRow)}</ItemGroup>
            </>
          )}
        </ScrollView>
      )}

      <ItemDetailSheet
        visible={detailOpen}
        item={detailItem}
        addedBy={memberOf(detailItem?.addedBy ?? '')}
        assignees={canAssign ? household.members : []}
        myId={me.id}
        onClose={() => setDetailOpen(false)}
        onSave={(itemId, patch) => {
          update(itemId, patch);
          setDetailOpen(false);
        }}
        onDelete={(itemId) => {
          setDetailOpen(false);
          remove(itemId);
          setUndoId(itemId);
        }}
      />

      <AssignSheet
        visible={assignOpen}
        item={assignItem}
        members={household.members}
        myId={me.id}
        onClose={() => setAssignOpen(false)}
        onPick={assign}
      />

      {undoId !== undefined && (
        <UndoToast
          key={undoId}
          message="Ítem eliminado"
          actionLabel="Deshacer"
          bottomInset={bottom}
          onAction={() => {
            restore(undoId);
            dismissUndo();
          }}
          onTimeout={dismissUndo}
        />
      )}

      <ListMenuSheet
        visible={menuOpen}
        name={list?.name ?? ''}
        itemCount={pending.length + done.length}
        householdName={household.name}
        onClose={() => setMenuOpen(false)}
        onRename={() => {
          setMenuOpen(false);
          setRenameOpen(true);
        }}
        onDelete={() => {
          setMenuOpen(false);
          setDeleteOpen(true);
        }}
      />

      <RenameListSheet
        visible={renameOpen}
        name={list?.name ?? ''}
        onClose={() => setRenameOpen(false)}
        onSave={rename}
      />

      <CenteredDialog
        visible={deleteOpen}
        icon="trash"
        tone="danger"
        title={`¿Eliminar ${list?.name ?? ''}?`}
        message={deleteMessage(pending.length, done.length)}
        onClose={() => setDeleteOpen(false)}
      >
        <Button label="Eliminar lista" variant="dangerFilled" onPress={confirmDelete} />
        <Button label="Cancelar" variant="secondary" onPress={() => setDeleteOpen(false)} />
      </CenteredDialog>

      {/* Sin forma de cerrarlo: solo "Volver a las listas". */}
      <CenteredDialog
        visible={listRemoved}
        icon="trash"
        tone="neutral"
        title="Esta lista ya no existe"
        message={`${memberOf(removedList?.deletedBy ?? '').name} eliminó ${removedList?.name ?? ''}. Sus ítems y los cambios que no se alcanzaron a sincronizar se perdieron.`}
        onClose={() => {}}
      >
        <Button label="Volver a las listas" onPress={onBack} />
      </CenteredDialog>

      <CenteredDialog
        visible={leaveOpen}
        icon="trash"
        title="¿Salir de la lista?"
        message={leaveMessage(doneCount, list?.name ?? '')}
        onClose={() => setLeaveOpen(false)}
      >
        <Button label="Salir y borrar" onPress={leaveAndDelete} />
        <Button label="Quedarme" variant="secondary" onPress={() => setLeaveOpen(false)} />
      </CenteredDialog>
    </View>
  );
}

/** "Se van a borrar los 10 ítems (7 pendientes y 3 comprados) y la lista desaparece..." (`36`). */
function deleteMessage(pending: number, done: number) {
  const total = pending + done;
  const ending = 'la lista desaparece para todo el grupo. No se puede deshacer.';
  if (total === 0) return `La lista está vacía y ${ending}`;
  const parts = [
    pending > 0 && (pending === 1 ? '1 pendiente' : `${pending} pendientes`),
    done > 0 && (done === 1 ? '1 comprado' : `${done} comprados`),
  ].filter(Boolean);
  return (
    <>
      {total === 1 ? 'Se va a borrar el ' : 'Se van a borrar los '}
      <Text style={styles.strong}>{total === 1 ? '1 ítem' : `${total} ítems`}</Text> (
      {parts.join(' y ')}) y {ending}
    </>
  );
}

function leaveMessage(doneCount: number, listName: string) {
  return doneCount === 1
    ? `Se va a borrar el ítem comprado de ${listName}. Los pendientes se quedan.`
    : `Se van a borrar los ${doneCount} ítems comprados de ${listName}. Los pendientes se quedan.`;
}

function SectionTitle({ label, count, muted }: { label: string; count: number; muted?: boolean }) {
  return (
    <View style={[styles.sectionTitle, muted && styles.sectionTitleSpaced]}>
      <Text accessibilityRole="header" style={[styles.sectionLabel, muted && styles.muted]}>
        {label}
      </Text>
      <Text style={[styles.sectionLabel, styles.muted]}>{count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 8,
    paddingRight: 16,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    width: 44,
    height: 44,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strong: { fontFamily: fonts.bodyBold, color: colors.textPrimary },
  titles: { flex: 1, minWidth: 0 },
  // Con letra grande: debajo del título, alineado con él (48 de la flecha + 8 de margen + 4 de espacio).
  pillRow: { marginTop: 8, marginLeft: 60, alignItems: 'flex-start' },
  title: {
    fontFamily: fonts.heading,
    fontSize: fontSizes.screenTitle,
    lineHeight: 26,
    color: colors.textPrimary,
  },
  household: {
    marginTop: 2,
    fontFamily: fonts.body,
    fontSize: fontSizes.caption,
    color: colors.textSecondary,
  },
  notice: {
    marginTop: 8,
    marginHorizontal: 20,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radii.notice,
    backgroundColor: colors.amberSoft,
  },
  noticeText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.caption,
    lineHeight: 18,
    color: colors.amberText,
  },
  quickAdd: { marginTop: 14, marginBottom: 8, marginHorizontal: 20 },
  content: { paddingHorizontal: 20, paddingTop: 4 },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    padding: 8,
    paddingHorizontal: 4,
  },
  sectionTitleSpaced: { paddingTop: 24 },
  sectionLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.label,
    color: colors.textPrimary,
  },
  muted: { color: colors.textSecondary },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 48,
    paddingBottom: 120,
    gap: 12,
  },
  emptyCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    marginBottom: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.heading,
    fontSize: fontSizes.screenTitle,
    lineHeight: 29,
    textAlign: 'center',
    color: colors.textPrimary,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.body,
    lineHeight: 24,
    textAlign: 'center',
    color: colors.textSecondary,
  },
});

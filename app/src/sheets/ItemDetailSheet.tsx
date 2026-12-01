import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Avatar,
  BottomSheet,
  Button,
  ButtonRow,
  Icon,
  QuantityStepper,
  TextField,
} from '../components';
import {
  assigneeOf,
  changedFields,
  MAX_ITEM_NAME,
  MAX_ITEM_NOTE,
  type ItemPatch,
} from '../data/listLogic';
import type { ListItem, Member } from '../data/types';
import { colors, fontSizes, fonts, heights, sizes } from '../theme';
import { AssigneeOptions, memberLabel } from './AssigneeOptions';

type Props = {
  visible: boolean;
  /** Ítem tocado. Puede desaparecer (Eliminar) mientras el panel todavía se está cerrando. */
  item: ListItem | undefined;
  addedBy: Member;
  /** Entre quiénes se puede asignar; vacío si no corresponde (una sola persona en el grupo). */
  assignees: Member[];
  myId: string;
  onClose: () => void;
  onSave: (itemId: string, patch: ItemPatch) => void;
  onDelete: (itemId: string) => void;
};

/** Panel "Detalle del ítem" (`10-detalle-item`). */
export function ItemDetailSheet({
  visible,
  item,
  addedBy,
  assignees,
  myId,
  onClose,
  onSave,
  onDelete,
}: Props) {
  // Si el ítem se elimina, el panel sigue mostrando el último mientras baja.
  const [current, setCurrent] = useState(item);
  if (item && item !== current) setCurrent(item);

  return (
    <BottomSheet visible={visible} title="Detalle del ítem" onClose={onClose}>
      {current && (
        <DetailForm
          item={current}
          addedBy={addedBy}
          assignees={assignees}
          myId={myId}
          onSave={(patch) => onSave(current.id, patch)}
          onDelete={() => onDelete(current.id)}
        />
      )}
    </BottomSheet>
  );
}

// Se monta cada vez que se abre el panel, así los campos arrancan con los datos del ítem.
function DetailForm({
  item,
  addedBy,
  assignees,
  myId,
  onSave,
  onDelete,
}: {
  item: ListItem;
  addedBy: Member;
  assignees: Member[];
  myId: string;
  onSave: (patch: ItemPatch) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? 1);
  const [note, setNote] = useState(item.note ?? '');

  // El encargado entra en el borrador recién cuando la persona elige: así guardar otra cosa nunca
  // reescribe la asignación (tampoco la de alguien que ya se fue y se muestra como "Nadie").
  const [picked, setPicked] = useState<{ id: string | undefined }>();
  const [choosing, setChoosing] = useState(false);
  const current = assigneeOf(item, assignees)?.id;
  const assigneeId = picked ? picked.id : current;
  const assignee = assignees.find((member) => member.id === assigneeId);

  // Solo los campos que cambiaron, para no pisar lo que otra persona tocó en el resto. Si no cambió
  // nada el patch queda vacío y la pantalla solo cierra el panel.
  const save = () =>
    onSave(
      changedFields(item, {
        name,
        quantity,
        note,
        ...(picked && picked.id !== current ? { assignedTo: picked.id } : {}),
      }),
    );

  return (
    <View>
      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        maxLength={MAX_ITEM_NAME}
        returnKeyType="done"
      />
      <View style={styles.quantityRow}>
        <Text style={styles.quantityLabel}>Cantidad</Text>
        <QuantityStepper
          value={quantity}
          onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
          onIncrement={() => setQuantity((q) => q + 1)}
        />
      </View>
      {!item.done && assignees.length > 0 && (
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: choosing }}
            onPress={() => setChoosing((open) => !open)}
            style={styles.assigneeRow}
          >
            <Text style={styles.quantityLabel}>Se encarga</Text>
            <View style={styles.assigneeValue}>
              <Text style={styles.assigneeName}>
                {assignee ? memberLabel(assignee, myId) : 'Nadie'}
              </Text>
              <Icon name="chevronDown" size={24} color={colors.textSecondary} />
            </View>
          </Pressable>
          {choosing && (
            <AssigneeOptions
              members={assignees}
              myId={myId}
              selected={assigneeId}
              onPick={(id) => {
                setPicked({ id });
                setChoosing(false);
              }}
            />
          )}
        </View>
      )}
      <TextField
        label="Nota"
        value={note}
        onChangeText={setNote}
        maxLength={MAX_ITEM_NOTE}
        multiline
      />
      <View style={styles.author}>
        <Avatar name={addedBy.name} tone={addedBy.tone} size={sizes.avatarLarge} />
        <View>
          <Text style={styles.authorLabel}>Agregado por</Text>
          <Text style={styles.authorName}>{addedBy.name}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <ButtonRow>
          <Button label="Eliminar" variant="danger" grow={1} onPress={onDelete} />
          <Button label="Guardar" grow={2} disabled={!name.trim()} onPress={save} />
        </ButtonRow>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  quantityRow: {
    minHeight: 64,
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quantityLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: fontSizes.label,
    color: colors.textPrimary,
  },
  assigneeRow: {
    minHeight: heights.touchTarget,
    marginBottom: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  assigneeValue: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  assigneeName: {
    flexShrink: 1,
    fontFamily: fonts.body,
    fontSize: fontSizes.body,
    color: colors.textPrimary,
  },
  author: { minHeight: 64, marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 12 },
  authorLabel: {
    fontFamily: fonts.body,
    fontSize: fontSizes.caption,
    color: colors.textSecondary,
  },
  authorName: { fontFamily: fonts.bodyBold, fontSize: fontSizes.body, color: colors.textPrimary },
  actions: { marginTop: 8 },
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { Member } from '../data/types';
import { resetMockStore } from '../mock/store';
import { HogarScreen } from '../screens/HogarScreen';
import { AvatarColorSheet, takenLabel } from './AvatarColorSheet';

const members: Member[] = [
  { id: 'u1', name: 'Mariana López', role: 'creator', tone: 'green' },
  { id: 'u2', name: 'Martín Medina', role: 'member', tone: 'violet' },
];

const open = (onSave = jest.fn(() => Promise.resolve()), onClose = jest.fn()) => ({
  onSave,
  onClose,
  rendered: render(
    <AvatarColorSheet
      visible
      householdName="Nuestra casa"
      members={members}
      myId="u1"
      onClose={onClose}
      onSave={onSave}
    />,
  ),
});

describe('AvatarColorSheet', () => {
  it('ofrece los nueve colores y señala el que usa otra persona, sin bloquearlo', async () => {
    const { rendered, onSave } = open();
    await rendered;
    expect(screen.getByText('Tu color en Nuestra casa')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(9);
    await fireEvent.press(screen.getByRole('radio', { name: 'Violeta, Lo usa Martín' }));
    await fireEvent.press(screen.getByText('Guardar'));
    expect(onSave).toHaveBeenCalledWith('violet');
  });

  it('guarda el color elegido y cierra', async () => {
    const { rendered, onSave, onClose } = open();
    await rendered;
    await fireEvent.press(screen.getByRole('radio', { name: 'Rosa' }));
    await fireEvent.press(screen.getByText('Guardar'));
    expect(onSave).toHaveBeenCalledWith('pink');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('sin cambios, Guardar solo cierra', async () => {
    const { rendered, onSave, onClose } = open();
    await rendered;
    await fireEvent.press(screen.getByText('Guardar'));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('si no se puede guardar avisa y se queda abierto', async () => {
    const { rendered, onClose } = open(jest.fn(() => Promise.reject(new Error('unavailable'))));
    await rendered;
    await fireEvent.press(screen.getByRole('radio', { name: 'Rosa' }));
    await fireEvent.press(screen.getByText('Guardar'));
    expect(await screen.findByText(/No pudimos guardar el color/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('con varias personas del mismo color dice cuántas', () => {
    expect(takenLabel([])).toBeUndefined();
    expect(takenLabel(members)).toBe('Lo usan 2 personas');
  });
});

describe('pestaña Grupo: tu color', () => {
  beforeEach(() => resetMockStore());

  it('solo el avatar propio abre el panel', async () => {
    await render(<HogarScreen />);
    expect(screen.getAllByLabelText('Cambiar tu color')).toHaveLength(1);
    await fireEvent.press(screen.getByLabelText('Cambiar tu color'));
    expect(screen.getByText('Tu color en Nuestra casa')).toBeTruthy();
  });
});

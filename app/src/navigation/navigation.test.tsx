import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import RootLayout from '../app/_layout';
import TabsLayout from '../app/(tabs)/_layout';
import Hogar from '../app/(tabs)/hogar';
import Inicio from '../app/(tabs)/listas';
import Codigo from '../app/codigo';
import CrearHogar from '../app/crear-hogar';
import CrearOtroGrupo from '../app/crear-otro-grupo';
import MisGrupos from '../app/mis-grupos';
import GrupoArchivado from '../app/grupo-archivado';
import ErrorEnlace from '../app/error-enlace';
import ErrorLogin from '../app/error-login';
import ErrorSinConexion from '../app/error-sin-conexion';
import HogarCreado from '../app/hogar-creado';
import Bienvenida from '../app/index';
import SinHogar from '../app/sin-hogar';
import Invitar from '../app/invitar';
import Lista from '../app/lista/[id]';
import Perfil from '../app/perfil';
import Unirse from '../app/unirse/index';
import UnirseConEnlace from '../app/unirse/[codigo]';
import { Alert } from 'react-native';
import { createInvite } from '../data/inviteSource';
import { signOutEverywhere, watchSession } from '../auth/sessionSource';
import { signedInState, type AuthState } from '../auth/sessionState';
import { resetSession } from '../auth/sessionStore';
import {
  createHousehold,
  forgetHousehold,
  isActiveMember,
  leaveCurrentHousehold,
  removeMemberFromHousehold,
  renameHousehold,
  setHouseholdArchived,
  watchHousehold,
} from '../data/householdSource';
import { InviteInvalidError } from '../data/joinLogic';
import { joinHousehold, readInvitePreview } from '../data/joinSource';
import { clearPendingInvite } from '../data/pendingInvite';
import { resetRemovedNotice } from '../data/removedNoticeStore';
import { fetchMyGroups, switchToGroup } from '../data/groupSource';
import { resetGroupsStore } from '../data/groupsStore';
import type { GroupSummary } from '../data/groupLogic';
import { resetHouseholdStore } from '../data/householdStore';
import {
  addItem,
  createList,
  renameList,
  setItemDeleted,
  setItemDone,
  setListDeleted,
  updateItemFields,
  watchHouseholdData,
} from '../data/listSource';
import { resetListData } from '../data/listStore';
import { canCleanUpList, startPresence } from '../data/presenceSource';
import type { HouseholdData } from '../data/listSource';
import type { Member } from '../data/types';
import { resetMockStore } from '../mock/store';

jest.mock('../dev/FirestorePing', () => ({ FirestorePing: () => null }));

jest.mock('expo-font', () => ({ useFonts: () => [true] }));

const mockSignIn = jest.fn();
jest.mock('../auth/googleSignIn', () => ({
  signInWithGoogle: () => mockSignIn(),
}));

const routes = {
  _layout: RootLayout,
  '(tabs)/_layout': TabsLayout,
  index: Bienvenida,
  'unirse/index': Unirse,
  'unirse/[codigo]': UnirseConEnlace,
  perfil: Perfil,
  invitar: Invitar,
  '(tabs)/listas': Inicio,
  '(tabs)/hogar': Hogar,
  'lista/[id]': Lista,
  'sin-hogar': SinHogar,
  codigo: Codigo,
  'crear-hogar': CrearHogar,
  'crear-otro-grupo': CrearOtroGrupo,
  'mis-grupos': MisGrupos,
  'grupo-archivado': GrupoArchivado,
  'hogar-creado': HogarCreado,
  'error-enlace': ErrorEnlace,
  'error-login': ErrorLogin,
  'error-sin-conexion': ErrorSinConexion,
};

const account = { displayName: 'Maira Julián', email: 'maira@example.com', photoURL: null };

/** Qué avisa Firebase al abrir la app, y cómo avisar que la sesión cambió (entrar, salir). */
let emitAuth: (state: AuthState) => unknown = () => {};
function firebaseSession(initial: AuthState) {
  (watchSession as jest.Mock).mockImplementation((onChange: (state: AuthState) => void) => {
    emitAuth = (state) => act(async () => onChange(state));
    onChange(initial);
    return () => {};
  });
  resetSession();
}

/** Qué lee Firestore de listas, ítems y miembros del hogar real. */
/** Lecturas confirmadas por el servidor y sin cambios pendientes. */
const onlineSync = { fromCache: false, pendingItemIds: [], pendingListIds: [] };

function readsListData(data: HouseholdData) {
  (watchHouseholdData as jest.Mock).mockReset().mockImplementation((_id, onData) => {
    onData(data);
    return () => {};
  });
}

describe('navegación', () => {
  beforeEach(() => {
    resetMockStore();
    resetHouseholdStore();
    resetListData();
    resetGroupsStore();
    (fetchMyGroups as jest.Mock).mockReset().mockResolvedValue([]);
    resetRemovedNotice();
    (switchToGroup as jest.Mock).mockReset().mockResolvedValue(undefined);
    [
      createList,
      addItem,
      setItemDone,
      updateItemFields,
      setItemDeleted,
      renameList,
      setListDeleted,
    ].forEach((write) => (write as jest.Mock).mockClear());
    (createHousehold as jest.Mock).mockReset();
    (canCleanUpList as jest.Mock).mockReset().mockResolvedValue(true);
    (startPresence as jest.Mock).mockClear();
    // Por defecto el hogar real no tiene listas ni ítems.
    readsListData({ lists: [], items: [], members: [], sync: onlineSync });
    (watchHousehold as jest.Mock).mockReset().mockImplementation(() => () => {});
    // Por defecto: sesión de ejemplo (con hogar), como en desarrollo.
    resetSession({ status: 'demo' });
    mockSignIn.mockReset();
    mockSignIn.mockResolvedValue({ status: 'success' });
  });

  it('abre en Listas y cambia a Grupo con la barra inferior', async () => {
    await renderRouter(routes, { initialUrl: '/listas' });
    expect(screen.getByText('Supermercado')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
    expect(screen.getByText('Salir del grupo')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Grupo', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Listas' }));
    expect(screen.getByText('Supermercado')).toBeTruthy();
  });

  // Crash real (Crashlytics): al cambiar la letra del sistema con la app abierta se vuelve a montar el
  // árbol de navegación y el router imperativo (`import { router }`) queda sin enganchar: lanzaba
  // "The imperative router is unavailable before the first render has finished" al tocar una lista.
  // Las pantallas usan `useRouter()`, que no depende de ese enganche.
  it('tocar una lista anda aunque el router imperativo esté desenganchado', async () => {
    await renderRouter(routes, { initialUrl: '/listas' });
    const { unboundRouter } = jest.requireActual('expo-router/build/global-state/router');
    const bound = { ...router };
    Object.assign(router, unboundRouter);
    try {
      expect(() => router.push('/perfil')).toThrow('imperative router is unavailable');
      await fireEvent.press(screen.getByText('Ferretería'));
      expect(screen.getByText('Esta lista está vacía')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Volver a las listas'));
      expect(screen.getByText('Nueva lista')).toBeTruthy();
    } finally {
      Object.assign(router, bound);
    }
  });

  it('abre una lista desde Inicio y la flecha vuelve a Inicio', async () => {
    await renderRouter(routes, { initialUrl: '/listas' });
    await fireEvent.press(screen.getByText('Ferretería'));
    expect(screen.getByText('Esta lista está vacía')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Volver a las listas'));
    expect(screen.getByText('Nueva lista')).toBeTruthy();
  });

  it('atrás en Grupo vuelve a Listas', async () => {
    await renderRouter(routes, { initialUrl: '/hogar' });
    expect(screen.getByRole('tab', { name: 'Grupo', selected: true })).toBeTruthy();
    await act(async () => router.back());
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
  });

  it('la app abre en Bienvenida y "Entrar con Google" lleva a Sin grupo', async () => {
    firebaseSession({ status: 'signedOut' });
    mockSignIn.mockImplementation(async () => {
      await emitAuth(signedInState(account, { hogarActualId: null }));
      return { status: 'success' };
    });
    await renderRouter(routes);
    expect(screen.getByText('Las compras de casa, entre todos.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Entrar con Google'));
    expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    expect(screen.queryByText('Entrar con Google')).toBeNull();
    expect(router.canGoBack()).toBe(false);
  });

  it('si la persona cancela el login se queda en Bienvenida, sin error', async () => {
    firebaseSession({ status: 'signedOut' });
    mockSignIn.mockResolvedValue({ status: 'cancelled' });
    await renderRouter(routes);
    await fireEvent.press(screen.getByText('Entrar con Google'));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Entrar con Google')).toBeTruthy();
    expect(screen.queryByText('Algo salió mal.')).toBeNull();
  });

  it('si falla el login abre el error y "Reintentar" entra cuando sale bien', async () => {
    firebaseSession({ status: 'signedOut' });
    mockSignIn.mockImplementation(async () => {
      await emitAuth(signedInState(account, { hogarActualId: null }));
      return { status: 'success' };
    });
    mockSignIn.mockResolvedValueOnce({ status: 'error' });
    await renderRouter(routes);
    await fireEvent.press(screen.getByText('Entrar con Google'));
    expect(await screen.findByText('Algo salió mal.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
  });

  it('si el reintento falla de nuevo se queda en el error, y si cancela vuelve a Bienvenida', async () => {
    firebaseSession({ status: 'signedOut' });
    mockSignIn.mockResolvedValue({ status: 'error' });
    await renderRouter(routes, { initialUrl: '/error-login' });
    await fireEvent.press(screen.getByText('Reintentar'));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Algo salió mal.')).toBeTruthy();
    mockSignIn.mockResolvedValue({ status: 'cancelled' });
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(await screen.findByText('Entrar con Google')).toBeTruthy();
  });

  it('Unirse: "Entrar y unirme" lleva a Listas, y "Ahora no" a donde arranca la sesión', async () => {
    await renderRouter(routes, { initialUrl: '/unirse' });
    expect(screen.getByText('Te invitaron a unirte al grupo.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Entrar y unirme'));
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
    await act(async () => router.push('/unirse'));
    await fireEvent.press(screen.getByText('Ahora no'));
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
  });

  it('Grupo abre Perfil y la flecha vuelve; Cerrar sesión lleva a Bienvenida', async () => {
    await renderRouter(routes, { initialUrl: '/hogar' });
    await fireEvent.press(screen.getByLabelText('Tu perfil'));
    expect(screen.getByText('[cuenta de Google]')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Volver a Grupo'));
    expect(screen.getByText('Salir del grupo')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Tu perfil'));
    await fireEvent.press(screen.getByText('Cerrar sesión'));
    expect(screen.getByText('Entrar con Google')).toBeTruthy();
    // Atrás ya no vuelve a una pantalla de la sesión anterior.
    expect(router.canGoBack()).toBe(false);
  });

  it('Grupo abre Invitar y la flecha vuelve', async () => {
    await renderRouter(routes, { initialUrl: '/hogar' });
    await fireEvent.press(screen.getByText('Invitar'));
    expect(screen.getByText('Sumá a alguien a Nuestra casa')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Volver a Grupo'));
    expect(screen.getByText('Salir del grupo')).toBeTruthy();
  });

  it('Salir del grupo confirma y lleva a Sin grupo, sin volver atrás', async () => {
    await renderRouter(routes, { initialUrl: '/hogar' });
    await fireEvent.press(screen.getByText('Salir del grupo'));
    expect(screen.getByText('¿Salir de Nuestra casa?')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
    expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    expect(router.canGoBack()).toBe(false);
  });

  it('crear un grupo: Sin grupo → Crear grupo → Grupo creado → Invitar', async () => {
    await renderRouter(routes, { initialUrl: '/sin-hogar' });
    await fireEvent.press(screen.getByText('Crear un grupo'));
    await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
    await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
    expect(screen.getByText('¡Listo, grupo creado!')).toBeTruthy();
    expect(screen.getByText('Casa nueva')).toBeTruthy();
    expect(screen.getByText('1 miembro')).toBeTruthy();
    await fireEvent.press(screen.getByText('Invitar'));
    expect(screen.getByText('Sumá a alguien a Casa nueva')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Volver a Grupo'));
    expect(screen.getByRole('tab', { name: 'Grupo', selected: true })).toBeTruthy();
  });

  it('Grupo creado: "Más tarde" lleva a Listas', async () => {
    await renderRouter(routes, { initialUrl: '/sin-hogar' });
    await fireEvent.press(screen.getByText('Crear un grupo'));
    await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
    await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
    await fireEvent.press(screen.getByText('Más tarde'));
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
  });

  it('Sin grupo → código → Unirme lleva a Listas', async () => {
    await renderRouter(routes, { initialUrl: '/sin-hogar' });
    await fireEvent.press(screen.getByText('Tengo un código de invitación'));
    await fireEvent.press(screen.getByLabelText('Volver'));
    expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    await fireEvent.press(screen.getByText('Tengo un código de invitación'));
    await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'K7P2-9XQ-4MN');
    await fireEvent.press(screen.getByText('Unirme'));
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
    expect(router.canGoBack()).toBe(false);
  });

  it('salir del grupo y volver a entrar con Google lleva a Sin grupo', async () => {
    await renderRouter(routes, { initialUrl: '/hogar' });
    await fireEvent.press(screen.getByText('Salir del grupo'));
    await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
    // Termina la sesión de ejemplo y se vuelve a entrar con una cuenta sin hogar.
    await act(async () => resetSession({ status: 'signedOut' }));
    mockSignIn.mockImplementation(async () => {
      await emitAuth(signedInState(account, { hogarActualId: null }));
      return { status: 'success' };
    });
    await fireEvent.press(screen.getByText('Entrar con Google'));
    expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
  });

  it('Unirse con el enlace desactivado muestra el error y "Entendido" vuelve al inicio', async () => {
    await renderRouter(routes, { initialUrl: '/invitar' });
    await fireEvent.press(screen.getByText('Desactivar código'));
    await fireEvent.press(screen.getByText('Desactivar'));
    await act(async () => router.push('/unirse'));
    await fireEvent.press(screen.getByText('Entrar y unirme'));
    expect(screen.getByText('Este enlace ya no sirve.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Entendido'));
    expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
  });

  it('Unirse sin conexión muestra el error y "Reintentar" vuelve a Unirse', async () => {
    await renderRouter(routes, { initialUrl: '/lista/ferreteria' });
    await fireEvent.press(screen.getByText('Sincronizado'));
    await act(async () => router.push('/unirse'));
    await fireEvent.press(screen.getByText('Entrar y unirme'));
    expect(screen.getByText('Necesitás internet para unirte.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(screen.getByText('Te invitaron a unirte al grupo.')).toBeTruthy();
  });

  it('error de enlace: "Tengo un código" abre el campo del código', async () => {
    await renderRouter(routes, { initialUrl: '/error-enlace' });
    await fireEvent.press(screen.getByText('Tengo un código'));
    expect(screen.getByText('Escribí o pegá tu código')).toBeTruthy();
  });

  it('error de inicio de sesión: "Reintentar" entra si el login sale bien', async () => {
    firebaseSession({ status: 'signedOut' });
    mockSignIn.mockImplementation(async () => {
      await emitAuth(signedInState(account, { hogarActualId: null }));
      return { status: 'success' };
    });
    await renderRouter(routes, { initialUrl: '/error-login' });
    expect(screen.getByText('Algo salió mal.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
  });

  it('"te sacaron" muestra el aviso encima de Sin grupo', async () => {
    await renderRouter(routes, { initialUrl: '/sin-hogar?sacaron=1' });
    expect(screen.getByText('Ya no sos parte de Nuestra casa')).toBeTruthy();
    await fireEvent.press(screen.getByText('Continuar'));
    await waitFor(() => expect(screen.queryByText('Ya no sos parte de Nuestra casa')).toBeNull());
  });

  describe('sesión y rutas protegidas', () => {
    it('mientras se averigua la sesión muestra la carga con la marca, sin Bienvenida', async () => {
      (watchSession as jest.Mock).mockImplementation(() => () => {});
      resetSession();
      await renderRouter(routes);
      expect(screen.getByLabelText('Cargando')).toBeTruthy();
      expect(screen.queryByText('Entrar con Google')).toBeNull();
    });

    it('sin sesión abre Bienvenida aunque se pida una pantalla de la app', async () => {
      firebaseSession({ status: 'signedOut' });
      await renderRouter(routes, { initialUrl: '/listas' });
      expect(screen.getByText('Entrar con Google')).toBeTruthy();
      expect(screen.queryByText('Nueva lista')).toBeNull();
    });

    it('con sesión y sin grupo abre Sin grupo', async () => {
      firebaseSession(signedInState(account, { hogarActualId: null }));
      await renderRouter(routes);
      expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    });

    it('con sesión y sin grupo, pedir Listas lleva a Sin grupo', async () => {
      firebaseSession(signedInState(account, { hogarActualId: null }));
      await renderRouter(routes, { initialUrl: '/listas' });
      expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    });

    it('con sesión y grupo abre Listas, sin pasar por Bienvenida', async () => {
      firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
      await renderRouter(routes);
      expect(screen.getByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
      expect(screen.queryByText('Entrar con Google')).toBeNull();
    });

    it('con sesión, la pantalla de error de inicio de sesión no se puede abrir', async () => {
      firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
      await renderRouter(routes);
      await act(async () => router.push('/error-login'));
      expect(screen.queryByText('Algo salió mal.')).toBeNull();
    });

    it('Perfil muestra el nombre y el mail reales, y sin grupo no muestra la tarjeta de grupo', async () => {
      firebaseSession(signedInState(account, { nombre: 'Maira J.', hogarActualId: null }));
      await renderRouter(routes, { initialUrl: '/perfil' });
      expect(screen.getByText('Maira J.')).toBeTruthy();
      expect(screen.getByText('maira@example.com')).toBeTruthy();
      expect(screen.queryByText('Nuestra casa')).toBeNull();
    });

    it('Cerrar sesión cierra Google y Firebase, vuelve a Bienvenida y se puede volver a entrar', async () => {
      firebaseSession(signedInState(account, { hogarActualId: null }));
      (signOutEverywhere as jest.Mock).mockImplementationOnce(async () => {
        await emitAuth({ status: 'signedOut' });
      });
      mockSignIn.mockImplementation(async () => {
        await emitAuth(signedInState(account, { hogarActualId: null }));
        return { status: 'success' };
      });
      await renderRouter(routes, { initialUrl: '/perfil' });
      await fireEvent.press(screen.getByText('Cerrar sesión'));
      expect(await screen.findByText('Entrar con Google')).toBeTruthy();
      expect(signOutEverywhere).toHaveBeenCalledTimes(1);
      expect(router.canGoBack()).toBe(false);
      await fireEvent.press(screen.getByText('Entrar con Google'));
      expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
    });

    it('si no se puede cerrar la sesión avisa y se queda en Perfil', async () => {
      firebaseSession(signedInState(account, { hogarActualId: null }));
      (signOutEverywhere as jest.Mock).mockRejectedValueOnce(new Error('sin conexión'));
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      await renderRouter(routes, { initialUrl: '/perfil' });
      await fireEvent.press(screen.getByText('Cerrar sesión'));
      await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
      expect(screen.getByText('maira@example.com')).toBeTruthy();
      alert.mockRestore();
    });

    describe('grupo real', () => {
      const me = { id: 'u1', name: 'Maira', role: 'creator' as const, tone: 'green' as const };
      const readsHousehold = (name: string) =>
        (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
          onData({ id, name, me, members: [me] });
          return () => {};
        });

      it('con grupo y sin listas abre Inicio sin listas, y "Nueva lista" crea la lista de verdad', async () => {
        readsHousehold('Casa real');
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        expect(screen.getByText('Casa real')).toBeTruthy();
        expect(screen.getByText('Todavía no hay listas')).toBeTruthy();
        expect(screen.queryByText('Supermercado')).toBeNull();
        await fireEvent.press(screen.getByText('Nueva lista'));
        await fireEvent.changeText(screen.getByLabelText('Nombre'), '  Panadería ');
        await fireEvent.press(screen.getByText('Crear lista'));
        // No espera al servidor: el panel se cierra y la escritura sale con el nombre limpio.
        expect(createList).toHaveBeenCalledWith('h1', 'u1', 'Panadería', 'green');
        await waitFor(() => expect(screen.queryByText('Crear lista')).toBeNull());
      });

      it('si el servidor rechaza crear la lista, Inicio avisa y "Reintentar" la crea con el mismo id', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        readsHousehold('Casa real');
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        (createList as jest.Mock).mockReturnValueOnce({
          id: 'lista-rechazada',
          saved: Promise.reject(new Error('permission-denied')),
        });
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Nueva lista'));
        await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Panadería');
        await fireEvent.press(screen.getByText('Crear lista'));
        // El panel ya se cerró: el rechazo llega después y no se pierde.
        expect(await screen.findByText('No pudimos guardar 1 cambio')).toBeTruthy();
        expect(screen.getByText(/No se creó «Panadería»/)).toBeTruthy();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(createList).toHaveBeenLastCalledWith(
          'h1',
          'u1',
          'Panadería',
          'green',
          'lista-rechazada',
        );
        await waitFor(() => expect(screen.queryByText('No pudimos guardar 1 cambio')).toBeNull());
      });

      describe('varios grupos', () => {
        const group = (id: string, rest: Partial<GroupSummary> = {}): GroupSummary => ({
          id,
          name: id,
          type: 'familia',
          archived: false,
          role: 'member',
          since: 1,
          memberCount: 2,
          pendingCount: 0,
          ...rest,
        });
        const threeGroups = [
          group('h1', { name: 'Casa real', role: 'creator', since: 1 }),
          group('h2', {
            name: 'Juntada del sábado',
            type: 'amigos',
            memberCount: 5,
            pendingCount: 12,
            since: 2,
          }),
          group('h3', {
            name: 'Cumple de los chicos',
            type: 'evento',
            role: 'creator',
            memberCount: 2,
            pendingCount: 9,
            since: 3,
          }),
          group('h4', {
            name: 'Cena de fin de año',
            archived: true,
            archivedAt: new Date(2026, 7, 12).getTime(),
            since: 4,
          }),
        ];

        beforeEach(() => {
          readsHousehold('Casa real');
          (fetchMyGroups as jest.Mock).mockResolvedValue(threeGroups);
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        });

        it('el nombre del grupo con ⌄ abre "Tus grupos": activos con sus conteos, el actual con tilde y sin archivados', async () => {
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          expect(await screen.findByText('Tus grupos')).toBeTruthy();
          expect(await screen.findByText('5 miembros · 12 pendientes')).toBeTruthy();
          expect(screen.getByText('2 miembros · 9 pendientes')).toBeTruthy();
          // El grupo actual usa los datos en vivo (1 miembro, sin listas ni pendientes).
          expect(screen.getByText('1 miembro · sin pendientes')).toBeTruthy();
          expect(screen.getByRole('button', { name: /^Casa real,/ })).toHaveProp(
            'accessibilityState',
            expect.objectContaining({ selected: true }),
          );
          expect(screen.queryByText('Cena de fin de año')).toBeNull();
          expect(fetchMyGroups).toHaveBeenCalledTimes(1);
        });

        it('elegir otro grupo solo cambia el grupo actual; elegir el actual no hace nada', async () => {
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByRole('button', { name: /^Casa real,/ }));
          expect(switchToGroup).not.toHaveBeenCalled();
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(
            await screen.findByRole('button', { name: /^Juntada del sábado,/ }),
          );
          expect(switchToGroup).toHaveBeenCalledWith('h2', false);
        });

        it('al cambiar el grupo actual deja de leer el anterior y lee solo el nuevo', async () => {
          const stops: Record<string, jest.Mock> = {};
          (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
            onData({
              id,
              name: id === 'h2' ? 'Juntada del sábado' : 'Casa real',
              me,
              members: [me],
            });
            stops[id] = jest.fn();
            return stops[id];
          });
          await renderRouter(routes);
          expect(watchHousehold).toHaveBeenCalledTimes(1);
          await emitAuth(signedInState(account, { hogarActualId: 'h2' }));
          expect(await screen.findByText('Juntada del sábado')).toBeTruthy();
          expect(stops.h1).toHaveBeenCalledTimes(1);
          expect(watchHousehold).toHaveBeenCalledTimes(2);
          expect(watchHouseholdData).toHaveBeenLastCalledWith(
            'h2',
            expect.anything(),
            expect.anything(),
          );
        });

        it('si falla leer los grupos el panel avisa y "Reintentar" vuelve a leer', async () => {
          (fetchMyGroups as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          expect(await screen.findByText(/No pudimos cargar tus grupos/)).toBeTruthy();
          await fireEvent.press(screen.getByText('Reintentar'));
          expect(await screen.findByText('5 miembros · 12 pendientes')).toBeTruthy();
          expect(fetchMyGroups).toHaveBeenCalledTimes(2);
        });

        it('"Crear grupo" abre Crear otro grupo; con Evento avisa del archivo y crea con ese tipo', async () => {
          (createHousehold as jest.Mock).mockImplementation(
            async (name: string, _a: unknown, type: string) => {
              await emitAuth(signedInState(account, { hogarActualId: 'h-nuevo' }));
              return { id: 'h-nuevo', name, type, archived: false, me, members: [me] };
            },
          );
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByRole('button', { name: /Crear grupo/ }));
          expect(await screen.findByText('¿Cómo se llama el grupo?')).toBeTruthy();
          expect(screen.getByText('Seguís en tus otros grupos.', { exact: false })).toBeTruthy();
          expect(
            screen.getByText('El tipo solo cambia el color y el ícono del grupo.'),
          ).toBeTruthy();
          await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Cumple');
          await fireEvent.press(screen.getByRole('radio', { name: /Evento/ }));
          expect(
            screen.getByText(
              'Cuando termine el evento, podés archivar el grupo y queda en solo lectura.',
            ),
          ).toBeTruthy();
          await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
          expect(await screen.findByText('¡Listo, grupo creado!')).toBeTruthy();
          expect(createHousehold).toHaveBeenCalledWith(
            'Cumple',
            { name: 'Maira Julián', photo: null },
            'evento',
          );
        });

        it('si falla crear el otro grupo conserva lo escrito y avisa en rojo', async () => {
          (createHousehold as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByRole('button', { name: /Crear grupo/ }));
          await fireEvent.changeText(await screen.findByLabelText('Nombre del grupo'), 'Cumple');
          await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
          expect(await screen.findByText(/No pudimos crear el grupo/)).toBeTruthy();
          expect(screen.getByDisplayValue('Cumple')).toBeTruthy();
        });

        it('"Unirme con un código" abre Unirme a otro grupo y se une sin dejar los otros', async () => {
          (joinHousehold as jest.Mock).mockReset().mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: 'h2' }));
          });
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(
            await screen.findByRole('button', { name: /Unirme con un código/ }),
          );
          expect(await screen.findByText('Unirme a otro grupo')).toBeTruthy();
          expect(
            screen.getByText('Te lo pasó quien creó el grupo. Seguís en tus otros grupos.'),
          ).toBeTruthy();
          await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'K7P2-9XQ-4MN');
          await fireEvent.press(screen.getByRole('button', { name: 'Unirme' }));
          expect(joinHousehold).toHaveBeenCalledWith('K7P2-9XQ-4MN', {
            name: 'Maira Julián',
            photo: null,
          });
          expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
          expect(router.canGoBack()).toBe(false);
        });

        it('con 10 grupos activos, crear y unirse avisan el límite sin abrir nada; los archivados no cuentan', async () => {
          const ten = Array.from({ length: 10 }, (_, i) => group(`g${i}`, { since: i }));
          (fetchMyGroups as jest.Mock).mockResolvedValue([
            ...ten,
            ...threeGroups.filter((g) => g.archived),
          ]);
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByRole('button', { name: /Crear grupo/ }));
          expect(await screen.findByText(/Ya estás en 10 grupos activos/)).toBeTruthy();
          expect(screen.queryByText('¿Cómo se llama el grupo?')).toBeNull();
          await fireEvent.press(screen.getByRole('button', { name: /Unirme con un código/ }));
          expect(screen.queryByText('Unirme a otro grupo')).toBeNull();
        });

        it('con 9 activos y 1 archivado todavía deja crear', async () => {
          const nine = Array.from({ length: 9 }, (_, i) => group(`g${i}`, { since: i }));
          (fetchMyGroups as jest.Mock).mockResolvedValue([...nine, threeGroups[3]]);
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByRole('button', { name: /Crear grupo/ }));
          expect(await screen.findByText('¿Cómo se llama el grupo?')).toBeTruthy();
        });

        it('"Ver todos mis grupos y archivados" abre Mis grupos con activos, archivados y "Viendo"', async () => {
          await renderRouter(routes);
          await fireEvent.press(
            screen.getByRole('button', { name: 'Casa real. Cambiar de grupo' }),
          );
          await fireEvent.press(await screen.findByText('Ver todos mis grupos y archivados'));
          expect(await screen.findByText('Mis grupos')).toBeTruthy();
          expect(screen.getByText('Viendo')).toBeTruthy();
          expect(screen.getByText('Creaste el grupo · 1 miembro')).toBeTruthy();
          expect(screen.getByText('Miembro · 5 miembros')).toBeTruthy();
          expect(screen.getByText('Cena de fin de año')).toBeTruthy();
          expect(screen.getByText('Archivado el 12 de agosto · solo lectura')).toBeTruthy();
          // Tocar uno activo lo abre en Inicio.
          await fireEvent.press(screen.getByRole('button', { name: /^Juntada del sábado,/ }));
          expect(switchToGroup).toHaveBeenCalledWith('h2', false);
        });

        it('la pestaña Grupo tiene la fila Mis grupos, que abre la pantalla', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
          await fireEvent.press(screen.getByRole('button', { name: 'Mis grupos' }));
          expect(
            await screen.findByText('Tocá uno para verlo. Podés estar en todos los que quieras.'),
          ).toBeTruthy();
        });
      });

      describe('con listas e ítems reales', () => {
        const lucia = { id: 'u2', name: 'Lucía', role: 'member' as const, tone: 'amber' as const };
        // Quien salió del hogar sigue estando en `miembros`, con su nombre.
        const diego = { id: 'u3', name: 'Diego', role: 'member' as const, tone: 'blue' as const };
        const row = (
          id: string,
          name: string,
          addedBy: string,
          addedAt: number,
          rest: Record<string, unknown> = {},
        ) => ({ id, listId: 'l1', name, done: false, addedBy, addedAt, ...rest });
        const data: HouseholdData = {
          lists: [
            { id: 'l1', name: 'Supermercado', tone: 'green', icon: 'list', createdAt: 1 },
            { id: 'l2', name: 'Verdulería', tone: 'amber', icon: 'list', createdAt: 2 },
            { id: 'l3', name: 'Vieja', tone: 'blue', icon: 'list', createdAt: 3, deleted: true },
          ],
          items: [
            row('i1', 'Leche', 'u2', 10, { quantity: 2, note: 'Sin lactosa' }),
            row('i2', 'Pan', 'u1', 30),
            row('i3', 'Arroz', 'u3', 5, { done: true, doneBy: 'u2', doneAt: 50 }),
            row('i4', 'Café', 'u1', 6, { done: true, doneBy: 'u3', doneAt: 70 }),
            { ...row('i5', 'Fantasma', 'u1', 7), listId: 'l3' },
          ],
          members: [me, lucia, diego],
          sync: onlineSync,
        };

        beforeEach(() => {
          readsHousehold('Casa real');
          readsListData(data);
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        });

        it('Inicio muestra las listas con sus pendientes, sin las eliminadas', async () => {
          await renderRouter(routes);
          expect(screen.getByLabelText('Supermercado, 2 pendientes')).toBeTruthy();
          expect(screen.getByLabelText('Verdulería, al día')).toBeTruthy();
          expect(screen.queryByText('Vieja')).toBeNull();
        });

        it('la lista ordena pendientes y comprados, con el avatar de quien tildó', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          const names = screen
            .getAllByText(/^(Pan|Leche|Café|Arroz)$/)
            .map((n) => n.props.children);
          // Pendientes: el más nuevo arriba. Comprados: el último tildado arriba.
          expect(names).toEqual(['Pan', 'Leche', 'Café', 'Arroz']);
          expect(screen.getByText('×2')).toBeTruthy();
          // Comprado: avatar de quien lo tildó (Diego ya salió).
          expect(screen.getByLabelText('Lo compró Lucía')).toBeTruthy();
          expect(screen.getByLabelText('Lo compró Diego')).toBeTruthy();
          // Con una sola persona en el grupo no hay círculo para asignar.
          expect(screen.queryByLabelText(/^Asignar quién compra/)).toBeNull();
          expect(screen.queryByText('Fantasma')).toBeNull();
          // Las lecturas vienen confirmadas por el servidor y no hay cambios pendientes.
          expect(screen.getByText('Sincronizado')).toBeTruthy();
        });

        describe('quién compra cada cosa', () => {
          // En el grupo están Maira y Lucía; Diego ya salió, y Pan quedó asignado a él.
          beforeEach(() => {
            (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
              onData({ id, name: 'Casa real', me, members: [me, lucia] });
              return () => {};
            });
            readsListData({
              ...data,
              items: data.items.map((item) =>
                item.id === 'i2' ? { ...item, assignedTo: 'u3' } : item,
              ),
            });
          });

          const openList = async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
          };

          it('asignado a quien salió se ve sin encargado, igual que sin asignar', async () => {
            await openList();
            expect(screen.getByLabelText('Asignar quién compra Pan')).toBeTruthy();
            expect(screen.getByLabelText('Asignar quién compra Leche')).toBeTruthy();
          });

          it('el panel ofrece Nadie y los miembros activos; elegir guarda solo el encargado', async () => {
            await openList();
            await fireEvent.press(screen.getByLabelText('Asignar quién compra Leche'));
            expect(screen.getByText('¿Quién lo compra?')).toBeTruthy();
            expect(screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel)).toEqual([
              'Nadie',
              'Maira (vos)',
              'Lucía',
            ]);
            await fireEvent.press(screen.getByRole('radio', { name: 'Lucía' }));
            expect(updateItemFields).toHaveBeenCalledWith('h1', 'i1', { assignedTo: 'u2' });
            await waitFor(() => expect(screen.queryByText('¿Quién lo compra?')).toBeNull());
          });

          it('elegir Nadie cuando ya se ve sin encargado no escribe nada', async () => {
            await openList();
            await fireEvent.press(screen.getByLabelText('Asignar quién compra Pan'));
            await fireEvent.press(screen.getByRole('radio', { name: 'Nadie' }));
            expect(updateItemFields).not.toHaveBeenCalled();
          });

          it('en el detalle, guardar otra cosa no toca la asignación de quien salió', async () => {
            await openList();
            await fireEvent.press(screen.getByText('Pan'));
            await fireEvent.press(screen.getByLabelText('Una más'));
            await fireEvent.press(screen.getByText('Guardar'));
            expect(updateItemFields).toHaveBeenCalledWith('h1', 'i2', { quantity: 2 });
          });

          it('en el detalle se asigna con "Se encarga" y se guarda con Guardar', async () => {
            await openList();
            await fireEvent.press(screen.getByText('Leche'));
            await fireEvent.press(screen.getByText('Se encarga'));
            await fireEvent.press(screen.getByRole('radio', { name: 'Maira (vos)' }));
            expect(updateItemFields).not.toHaveBeenCalled();
            await fireEvent.press(screen.getByText('Guardar'));
            expect(updateItemFields).toHaveBeenCalledWith('h1', 'i1', { assignedTo: 'u1' });
          });
        });

        describe('sin conexión', () => {
          const offline = (pendingItemIds: string[]) =>
            readsListData({
              ...data,
              items: data.items.map((item) => ({
                ...item,
                pendingSync: pendingItemIds.includes(item.id),
              })),
              sync: { fromCache: true, pendingItemIds, pendingListIds: [] },
            });

          it('muestra Sin conexión, el aviso con la cuenta y el reloj solo en los pendientes', async () => {
            offline(['i1', 'i2']);
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(screen.getByText('Sin conexión')).toBeTruthy();
            expect(screen.queryByText('Sincronizado')).toBeNull();
            expect(screen.getByText(/^2 cambios sin sincronizar. Se enviarán solos/)).toBeTruthy();
            expect(screen.getAllByLabelText('Sin sincronizar')).toHaveLength(2);
          });

          it('con un solo cambio usa el singular', async () => {
            offline(['i2']);
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(screen.getByText(/^1 cambio sin sincronizar. Se enviará solo/)).toBeTruthy();
          });

          it('la pill no se puede tocar: la conexión no se simula en la sesión real', async () => {
            offline(['i2']);
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            await fireEvent.press(screen.getByText('Sin conexión'));
            expect(screen.getByText('Sin conexión')).toBeTruthy();
            expect(screen.queryByText('Sincronizado')).toBeNull();
          });

          it('al arrancar, antes de saber si hay conexión, no muestra ningún indicador', async () => {
            readsListData({
              ...data,
              sync: { fromCache: true, pendingItemIds: [], pendingListIds: [] },
            });
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(screen.queryByText('Sincronizado')).toBeNull();
            expect(screen.queryByText('Sin conexión')).toBeNull();
          });
        });

        it('agrega un ítem con el nombre limpio y deja el campo listo; uno vacío no agrega', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.press(screen.getByLabelText('Agregar a la lista'));
          expect(addItem).not.toHaveBeenCalled();
          await fireEvent.changeText(screen.getByLabelText('Agregar ítem'), '  Yerba ');
          await fireEvent.press(screen.getByLabelText('Agregar a la lista'));
          expect(addItem).toHaveBeenCalledWith('h1', 'u1', 'l1', 'Yerba');
          expect(screen.getByLabelText('Agregar ítem').props.value).toBe('');
        });

        it('tilda y destilda tocando solo la marca de comprado', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.press(screen.getAllByLabelText('Marcar como comprado')[0]);
          expect(setItemDone).toHaveBeenCalledWith('h1', 'u1', 'i2', true);
          await fireEvent.press(screen.getAllByLabelText('Volver a pendientes')[0]);
          expect(setItemDone).toHaveBeenCalledWith('h1', 'u1', 'i4', false);
        });

        it('el detalle guarda solo lo que cambió, y si no cambió nada solo cierra', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.press(screen.getByText('Leche'));
          expect(screen.getByText('Agregado por')).toBeTruthy();
          await fireEvent.press(screen.getByText('Guardar'));
          expect(updateItemFields).not.toHaveBeenCalled();
          await fireEvent.press(screen.getByText('Leche'));
          await fireEvent.press(screen.getByLabelText('Una más'));
          await fireEvent.press(screen.getByText('Guardar'));
          expect(updateItemFields).toHaveBeenCalledTimes(1);
          expect(updateItemFields).toHaveBeenCalledWith('h1', 'i1', { quantity: 3 });
        });

        it('eliminar muestra "Ítem eliminado" y Deshacer lo restaura', async () => {
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.press(screen.getByText('Leche'));
          await fireEvent.press(screen.getByText('Eliminar'));
          expect(setItemDeleted).toHaveBeenCalledWith('h1', 'u1', 'i1', true);
          expect(screen.getByText('Ítem eliminado')).toBeTruthy();
          await fireEvent.press(screen.getByLabelText('Deshacer'));
          expect(setItemDeleted).toHaveBeenLastCalledWith('h1', 'u1', 'i1', false);
          expect(screen.queryByText('Ítem eliminado')).toBeNull();
        });

        describe('salir de la lista con comprados (Etapa 6)', () => {
          const leave = async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            await fireEvent.press(screen.getByLabelText('Volver a las listas'));
          };

          it('avisa de la presencia mientras la lista está abierta', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(startPresence).toHaveBeenCalledWith('h1', 'u1', 'l1');
          });

          it('si nadie más la tiene abierta pide confirmar; Salir y borrar borra los comprados y ofrece Deshacer en Inicio', async () => {
            await leave();
            expect(canCleanUpList).toHaveBeenCalledWith('h1', 'l1', 'u1');
            expect(await screen.findByText('¿Salir de la lista?')).toBeTruthy();
            expect(
              screen.getByText(
                'Se van a borrar los 2 ítems comprados de Supermercado. Los pendientes se quedan.',
              ),
            ).toBeTruthy();
            expect(setItemDeleted).not.toHaveBeenCalled();
            await fireEvent.press(screen.getByText('Salir y borrar'));
            expect(setItemDeleted).toHaveBeenCalledTimes(2);
            expect(setItemDeleted).toHaveBeenCalledWith('h1', 'u1', 'i3', true);
            expect(setItemDeleted).toHaveBeenCalledWith('h1', 'u1', 'i4', true);
            expect(screen.getByText('Nueva lista')).toBeTruthy();
            expect(screen.getByText('Ítems borrados')).toBeTruthy();

            (setItemDeleted as jest.Mock).mockClear();
            await fireEvent.press(screen.getByLabelText('Deshacer'));
            expect(setItemDeleted).toHaveBeenCalledTimes(2);
            expect(setItemDeleted).toHaveBeenCalledWith('h1', 'u1', 'i3', false);
            expect(setItemDeleted).toHaveBeenCalledWith('h1', 'u1', 'i4', false);
            expect(screen.queryByText('Ítems borrados')).toBeNull();
          });

          it('Quedarme cierra el aviso y no borra nada', async () => {
            await leave();
            await fireEvent.press(await screen.findByText('Quedarme'));
            expect(setItemDeleted).not.toHaveBeenCalled();
            expect(screen.queryByText('Nueva lista')).toBeNull();
          });

          it('si otra persona la tiene abierta vuelve directo a Inicio, sin texto ni borrar nada', async () => {
            (canCleanUpList as jest.Mock).mockResolvedValue(false);
            await leave();
            expect(await screen.findByText('Nueva lista')).toBeTruthy();
            expect(screen.queryByText('¿Salir de la lista?')).toBeNull();
            expect(screen.queryByText('Ítems borrados')).toBeNull();
            expect(setItemDeleted).not.toHaveBeenCalled();
          });

          it('sin conexión vuelve directo y ni siquiera consulta la presencia', async () => {
            // Lecturas de la copia local con un cambio sin confirmar: "Sin conexión".
            readsListData({
              ...data,
              sync: { fromCache: true, pendingItemIds: ['i2'], pendingListIds: [] },
            });
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(screen.getByText('Sin conexión')).toBeTruthy();
            await fireEvent.press(screen.getByLabelText('Volver a las listas'));
            expect(canCleanUpList).not.toHaveBeenCalled();
            expect(screen.getByText('Nueva lista')).toBeTruthy();
            expect(setItemDeleted).not.toHaveBeenCalled();
          });
        });

        it('sin comprados la flecha vuelve directo sin consultar nada', async () => {
          readsListData({ ...data, items: data.items.filter((item) => !item.done) });
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.press(screen.getByLabelText('Volver a las listas'));
          expect(canCleanUpList).not.toHaveBeenCalled();
          expect(screen.getByText('Nueva lista')).toBeTruthy();
          expect(setItemDeleted).not.toHaveBeenCalled();
        });

        describe('menú de la lista', () => {
          const openMenu = async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            await fireEvent.press(screen.getByLabelText('Menú de la lista'));
          };

          it('el ⋯ abre el menú con el nombre, la cantidad de ítems y el grupo', async () => {
            await openMenu();
            expect(screen.getByText('4 ítems · Casa real')).toBeTruthy();
            expect(screen.getByText('Renombrar')).toBeTruthy();
            expect(screen.getByText('Eliminar lista')).toBeTruthy();
            await fireEvent.press(screen.getByText('Cancelar'));
            await waitFor(() => expect(screen.queryByText('Renombrar')).toBeNull());
          });

          it('renombrar guarda solo el nombre, sin esperar al servidor, y no deja guardar vacío', async () => {
            await openMenu();
            await fireEvent.press(screen.getByText('Renombrar'));
            expect(screen.getByText('Nombre de la lista')).toBeTruthy();
            await fireEvent.changeText(screen.getByLabelText('Nuevo nombre'), '   ');
            await fireEvent.press(screen.getByText('Guardar'));
            expect(renameList).not.toHaveBeenCalled();
            await fireEvent.changeText(screen.getByLabelText('Nuevo nombre'), ' Mercado ');
            await fireEvent.press(screen.getByText('Guardar'));
            expect(renameList).toHaveBeenCalledWith('h1', 'l1', 'Mercado');
            await waitFor(() => expect(screen.queryByText('Nombre de la lista')).toBeNull());
          });

          it('guardar con el mismo nombre no escribe nada', async () => {
            await openMenu();
            await fireEvent.press(screen.getByText('Renombrar'));
            await fireEvent.press(screen.getByText('Guardar'));
            expect(renameList).not.toHaveBeenCalled();
          });

          it('eliminar dice cuántos ítems se pierden, y al confirmar vuelve a Inicio', async () => {
            await openMenu();
            await fireEvent.press(screen.getByText('Eliminar lista'));
            expect(screen.getByText('¿Eliminar Supermercado?')).toBeTruthy();
            expect(
              screen.getByText(/Se van a borrar los 4 ítems \(2 pendientes y 2 comprados\)/),
            ).toBeTruthy();
            expect(setListDeleted).not.toHaveBeenCalled();
            await fireEvent.press(screen.getAllByText('Eliminar lista')[1]);
            expect(setListDeleted).toHaveBeenCalledWith('h1', 'u1', 'l1');
            expect(setItemDeleted).not.toHaveBeenCalled();
            expect(screen.getByText('Nueva lista')).toBeTruthy();
            // Quien la eliminó no ve el aviso de lista eliminada.
            expect(screen.queryByText('Esta lista ya no existe')).toBeNull();
          });

          it('"Cancelar" en la confirmación no elimina nada', async () => {
            await openMenu();
            await fireEvent.press(screen.getByText('Eliminar lista'));
            await fireEvent.press(screen.getAllByText('Cancelar').at(-1)!);
            expect(setListDeleted).not.toHaveBeenCalled();
          });
        });

        it('si otra persona elimina la lista abierta: aviso sin salida y "Volver a las listas"', async () => {
          let emit: (next: HouseholdData) => void = () => {};
          (watchHouseholdData as jest.Mock).mockReset().mockImplementation((_id, onData) => {
            emit = onData;
            onData(data);
            return () => {};
          });
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          expect(screen.queryByText('Esta lista ya no existe')).toBeNull();
          await act(async () =>
            emit({
              ...data,
              lists: data.lists.map((list) =>
                list.id === 'l1' ? { ...list, deleted: true, deletedBy: 'u2' } : list,
              ),
            }),
          );
          expect(screen.getByText('Esta lista ya no existe')).toBeTruthy();
          expect(
            screen.getByText(
              'Lucía eliminó Supermercado. Sus ítems y los cambios que no se alcanzaron a sincronizar se perdieron.',
            ),
          ).toBeTruthy();
          // Tocar el velo no lo cierra.
          await fireEvent.press(screen.getByLabelText('Cerrar aviso'));
          expect(screen.getByText('Esta lista ya no existe')).toBeTruthy();
          await fireEvent.press(screen.getByText('Volver a las listas'));
          expect(screen.getByText('Nueva lista')).toBeTruthy();
          expect(screen.queryByLabelText('Supermercado, 2 pendientes')).toBeNull();
          expect(screen.getByLabelText('Verdulería, al día')).toBeTruthy();
        });

        describe('cambios que el servidor rechaza', () => {
          const denied = () => Promise.reject(new Error('permission-denied'));

          beforeEach(() => {
            jest.spyOn(console, 'warn').mockImplementation(() => {});
          });

          it('un ítem nuevo rechazado queda marcado, con "Sin guardar" y el aviso; "Reintentar" lo envía con el mismo id', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            expect(screen.queryByText('Sin guardar')).toBeNull();
            (addItem as jest.Mock).mockReturnValueOnce({ id: 'mermelada', saved: denied() });
            await fireEvent.changeText(screen.getByLabelText('Agregar ítem'), 'Mermelada');
            await fireEvent.press(screen.getByLabelText('Agregar a la lista'));
            expect(await screen.findByText('No pudimos guardar 1 cambio')).toBeTruthy();
            expect(screen.getByText('Sin guardar')).toBeTruthy();
            expect(screen.getByText('Mermelada')).toBeTruthy();
            expect(screen.getByText('No se guardó: ítem nuevo')).toBeTruthy();
            await fireEvent.press(screen.getByText('Reintentar'));
            expect(addItem).toHaveBeenLastCalledWith('h1', 'u1', 'l1', 'Mermelada', 'mermelada');
            await waitFor(() => expect(screen.queryByText('Sin guardar')).toBeNull());
            expect(screen.queryByText('No pudimos guardar 1 cambio')).toBeNull();
          });

          it('una edición rechazada muestra el valor que se quiso guardar y el anterior', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (updateItemFields as jest.Mock).mockReturnValueOnce(denied());
            await fireEvent.press(screen.getByText('Leche'));
            await fireEvent.press(screen.getByLabelText('Una más'));
            await fireEvent.press(screen.getByText('Guardar'));
            expect(await screen.findByText('No se guardó: cantidad (antes 2)')).toBeTruthy();
            // El cambio no se oculta: la fila sigue mostrando ×3.
            expect(screen.getByText('×3')).toBeTruthy();
            expect(screen.getByText('No pudimos guardar 1 cambio')).toBeTruthy();
          });

          it('un tildado rechazado marca la fila; "Descartar" saca el aviso sin enviar nada', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (setItemDone as jest.Mock).mockReturnValueOnce(denied());
            await fireEvent.press(screen.getAllByLabelText('Marcar como comprado')[0]);
            expect(await screen.findByText('No se guardó: marcar como comprado')).toBeTruthy();
            (setItemDone as jest.Mock).mockClear();
            await fireEvent.press(screen.getByText('Descartar'));
            expect(screen.queryByText('No pudimos guardar 1 cambio')).toBeNull();
            expect(screen.queryByText('Sin guardar')).toBeNull();
            expect(setItemDone).not.toHaveBeenCalled();
          });

          it('cuenta varios cambios y los reintenta todos', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (setItemDone as jest.Mock).mockReturnValueOnce(denied());
            (addItem as jest.Mock).mockReturnValueOnce({ id: 'mermelada', saved: denied() });
            await fireEvent.press(screen.getAllByLabelText('Marcar como comprado')[0]);
            await fireEvent.changeText(screen.getByLabelText('Agregar ítem'), 'Mermelada');
            await fireEvent.press(screen.getByLabelText('Agregar a la lista'));
            expect(await screen.findByText('No pudimos guardar 2 cambios')).toBeTruthy();
            (setItemDone as jest.Mock).mockClear();
            await fireEvent.press(screen.getByText('Reintentar'));
            expect(setItemDone).toHaveBeenCalledWith('h1', 'u1', 'i2', true);
            expect(addItem).toHaveBeenLastCalledWith('h1', 'u1', 'l1', 'Mermelada', 'mermelada');
          });

          it('un ítem que el servidor no tiene todavía no se puede tildar ni abrir', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (addItem as jest.Mock).mockReturnValueOnce({ id: 'mermelada', saved: denied() });
            await fireEvent.changeText(screen.getByLabelText('Agregar ítem'), 'Mermelada');
            await fireEvent.press(screen.getByLabelText('Agregar a la lista'));
            await screen.findByText('No se guardó: ítem nuevo');
            (setItemDone as jest.Mock).mockClear();
            await fireEvent.press(screen.getAllByLabelText('Marcar como comprado')[0]);
            await fireEvent.press(screen.getByText('Mermelada'));
            expect(setItemDone).not.toHaveBeenCalled();
            expect(screen.queryByText('Detalle del ítem')).toBeNull();
          });

          it('un renombrado rechazado avisa en la lista y se puede reintentar', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (renameList as jest.Mock).mockReturnValueOnce(denied());
            await fireEvent.press(screen.getByLabelText('Menú de la lista'));
            await fireEvent.press(screen.getByText('Renombrar'));
            await fireEvent.changeText(screen.getByLabelText('Nuevo nombre'), 'Mercado');
            await fireEvent.press(screen.getByText('Guardar'));
            expect(await screen.findByText(/No se guardó el nombre «Mercado»/)).toBeTruthy();
            expect(screen.getByText('Sin guardar')).toBeTruthy();
            await fireEvent.press(screen.getByText('Reintentar'));
            expect(renameList).toHaveBeenLastCalledWith('h1', 'l1', 'Mercado');
          });

          it('una eliminación rechazada avisa en Inicio y se puede reintentar', async () => {
            await renderRouter(routes);
            await fireEvent.press(screen.getByText('Supermercado'));
            (setListDeleted as jest.Mock).mockReturnValueOnce(denied());
            await fireEvent.press(screen.getByLabelText('Menú de la lista'));
            await fireEvent.press(screen.getByText('Eliminar lista'));
            await fireEvent.press(screen.getAllByText('Eliminar lista')[1]);
            expect(await screen.findByText(/No se eliminó «Supermercado»/)).toBeTruthy();
            await fireEvent.press(screen.getByText('Reintentar'));
            expect(setListDeleted).toHaveBeenLastCalledWith('h1', 'u1', 'l1');
          });
        });
      });

      it('si falla la lectura de listas e ítems muestra el error y "Reintentar" vuelve a leer', async () => {
        readsHousehold('Casa real');
        (watchHouseholdData as jest.Mock)
          .mockReset()
          .mockImplementationOnce((_id, _onData, onError) => {
            onError();
            return () => {};
          });
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        expect(screen.getByText('No pudimos cargar tus datos')).toBeTruthy();
        readsListData({ lists: [], items: [], members: [], sync: onlineSync });
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
      });

      it('si falla la lectura del grupo muestra el error y "Reintentar" vuelve a leer', async () => {
        (watchHousehold as jest.Mock).mockImplementationOnce((_id, _onData, onError) => {
          onError();
          return () => {};
        });
        readsHousehold('Casa real');
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        expect(screen.getByText('No pudimos cargar tus datos')).toBeTruthy();
        expect(screen.queryByText('Nueva lista')).toBeNull();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
        expect(screen.getByText('Casa real')).toBeTruthy();
      });

      it('Grupo muestra a los miembros reales, y uno nuevo aparece en tiempo real', async () => {
        const lucia = { id: 'u2', name: 'Lucía', role: 'member' as const, tone: 'amber' as const };
        let push: (members: Member[]) => void = () => {};
        (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
          push = (members) => onData({ id, name: 'Casa real', me, members });
          push([me]);
          return () => {};
        });
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
        expect(screen.getByText('1 miembro')).toBeTruthy();
        expect(screen.getByText('Creaste el grupo')).toBeTruthy();
        expect(screen.queryByText('Lucía')).toBeNull();
        await act(async () => push([me, lucia]));
        expect(screen.getByText('2 miembros')).toBeTruthy();
        expect(screen.getByText('Lucía')).toBeTruthy();
        expect(screen.getByLabelText('Opciones de Lucía')).toBeTruthy();
      });

      it('Grupo: editar el nombre lo guarda en el grupo real y lo cambia al llegar la lectura', async () => {
        let push: (name: string) => void = () => {};
        (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
          push = (name) => onData({ id, name, me, members: [me] });
          push('Casa real');
          return () => {};
        });
        (renameHousehold as jest.Mock).mockImplementation(async () => push('Casa nueva'));
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
        await fireEvent.press(screen.getByLabelText('Editar el nombre del grupo'));
        await fireEvent.changeText(screen.getByLabelText('Nuevo nombre'), '  Casa nueva ');
        await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
        await waitFor(() => expect(renameHousehold).toHaveBeenCalledWith('h1', 'Casa nueva'));
        await waitFor(() => expect(screen.queryByText('Nombre del grupo')).toBeNull());
        expect(screen.getByText('Casa nueva')).toBeTruthy();
      });

      it('Grupo: si falla la lectura muestra el error 32 y "Reintentar" vuelve a leer', async () => {
        (watchHousehold as jest.Mock).mockImplementationOnce((_id, _onData, onError) => {
          onError();
          return () => {};
        });
        readsHousehold('Casa real');
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
        expect(screen.getByText('No pudimos cargar tus datos')).toBeTruthy();
        expect(screen.queryByText('Salir del grupo')).toBeNull();
        expect(screen.getByLabelText('Tu perfil')).toBeTruthy();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('Salir del grupo')).toBeTruthy();
        expect(screen.getByText('Casa real')).toBeTruthy();
      });

      describe('quitar, salir y "te sacaron"', () => {
        const lucia = { id: 'u2', name: 'Lucía', role: 'member' as const, tone: 'amber' as const };
        const luciaMe = { ...lucia, id: 'u1' };
        const creatorMe = { ...me, id: 'u1' };
        let removed: (reason: 'quitado' | 'salio', name: string) => void = () => {};

        /** El hogar de `Casa real` con estos miembros, vistos por `self`. */
        const readsMembers = (self: Member, members: Member[]) =>
          (watchHousehold as jest.Mock).mockImplementation((id, onData, _onError, onRemoved) => {
            removed = onRemoved;
            onData({ id, name: 'Casa real', me: self, members });
            return () => {};
          });

        beforeEach(() => {
          (removeMemberFromHousehold as jest.Mock).mockReset();
          (leaveCurrentHousehold as jest.Mock).mockReset();
          (forgetHousehold as jest.Mock).mockReset().mockResolvedValue(undefined);
        });

        async function openHogar() {
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          await fireEvent.press(screen.getByRole('tab', { name: 'Grupo' }));
        }

        it('quien creó el grupo quita a un miembro: se confirma y se pide al servidor', async () => {
          readsMembers(creatorMe, [creatorMe, lucia]);
          await openHogar();
          await fireEvent.press(screen.getByLabelText('Opciones de Lucía'));
          await fireEvent.press(screen.getByText('Quitar del grupo'));
          await fireEvent.press(screen.getByText('Quitar'));
          await waitFor(() => expect(removeMemberFromHousehold).toHaveBeenCalledWith('h1', 'u2'));
          await waitFor(() => expect(screen.queryByText('¿Quitar a Lucía del grupo?')).toBeNull());
        });

        it('quien no creó el grupo no ve las opciones de los demás', async () => {
          readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
          await openHogar();
          expect(screen.queryByLabelText(/Opciones de/)).toBeNull();
        });

        it('si no se pudo quitar (sin conexión) el aviso sigue con el error y se puede reintentar', async () => {
          readsMembers(creatorMe, [creatorMe, lucia]);
          (removeMemberFromHousehold as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
          await openHogar();
          await fireEvent.press(screen.getByLabelText('Opciones de Lucía'));
          await fireEvent.press(screen.getByText('Quitar del grupo'));
          await fireEvent.press(screen.getByText('Quitar'));
          expect(
            await screen.findByText(/No pudimos quitar a Lucía\. Revisá tu conexión/),
          ).toBeTruthy();
          expect(screen.getByText('¿Quitar a Lucía del grupo?')).toBeTruthy();
          await fireEvent.press(screen.getByText('Quitar'));
          await waitFor(() => expect(removeMemberFromHousehold).toHaveBeenCalledTimes(2));
          await waitFor(() => expect(screen.queryByText('¿Quitar a Lucía del grupo?')).toBeNull());
        });

        it('un miembro común sale sin traspaso y va a Sin grupo', async () => {
          readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
          (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          await openHogar();
          await fireEvent.press(screen.getByText('Salir del grupo'));
          await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
          expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(leaveCurrentHousehold).toHaveBeenCalledWith('h1', undefined, undefined);
          expect(screen.queryByText(/Ya no sos parte/)).toBeNull();
        });

        describe('con otros grupos', () => {
          const other = (id: string, name: string, lastUsed: number): GroupSummary => ({
            id,
            name,
            type: 'amigos',
            archived: false,
            role: 'member',
            since: 1,
            lastUsed,
          });
          const archived: GroupSummary = {
            id: 'h9',
            name: 'Cena vieja',
            type: 'evento',
            archived: true,
            role: 'member',
          };

          it('salir avisa a qué grupo pasa (el último que usó) y lo pasa ahí', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([
              other('h2', 'Juntada del sábado', 10),
              other('h3', 'Cumple', 20),
              archived,
            ]);
            readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
            (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
              await emitAuth(signedInState(account, { hogarActualId: 'h3' }));
            });
            await openHogar();
            await fireEvent.press(screen.getByText('Salir del grupo'));
            expect(await screen.findByText(/vas a pasar a Cumple./)).toBeTruthy();
            await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
            await waitFor(() =>
              expect(leaveCurrentHousehold).toHaveBeenCalledWith('h1', undefined, 'h3'),
            );
            expect(await screen.findByRole('tab', { name: 'Listas', selected: true })).toBeTruthy();
            expect(screen.queryByText(/Armá (tu|un) grupo/)).toBeNull();
          });

          it('si todos sus otros grupos están archivados, sale a Sin grupo con el enlace a archivados', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([archived]);
            readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
            (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
              await emitAuth(signedInState(account, { hogarActualId: null }));
            });
            await openHogar();
            await fireEvent.press(screen.getByText('Salir del grupo'));
            await waitFor(() => expect(screen.getAllByText('Salir del grupo')[1]).toBeEnabled());
            await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
            expect(await screen.findByText('Ya no estás en ningún grupo')).toBeTruthy();
            expect(screen.getByText('Tus listas ya no se ven acá')).toBeTruthy();
            expect(await screen.findByText('Ver mis grupos archivados (1)')).toBeTruthy();
            expect(leaveCurrentHousehold).toHaveBeenCalledWith('h1', undefined, undefined);
          });

          it('si no se pueden leer los otros grupos no se puede salir todavía: error y "Reintentar"', async () => {
            (fetchMyGroups as jest.Mock)
              .mockRejectedValueOnce(new Error('unavailable'))
              .mockResolvedValue([]);
            readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
            await openHogar();
            await fireEvent.press(screen.getByText('Salir del grupo'));
            expect(await screen.findByText(/No pudimos revisar tus otros grupos/)).toBeTruthy();
            expect(leaveCurrentHousehold).not.toHaveBeenCalled();
            await fireEvent.press(screen.getByText('Reintentar'));
            await waitFor(() => expect(screen.queryByText(/No pudimos revisar/)).toBeNull());
          });

          it('si te quitan y te quedan otros grupos: pasás a Inicio de otro con el aviso "Ya no sos parte"', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([other('h2', 'Juntada del sábado', 10)]);
            (watchHousehold as jest.Mock).mockImplementation(
              (_id, _onData, _onError, onRemoved) => {
                onRemoved('quitado', 'Casa real');
                return () => {};
              },
            );
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes);
            expect(await screen.findByText('Ya no sos parte de Casa real')).toBeTruthy();
            expect(screen.queryByText(/Armá (tu|un) grupo/)).toBeNull();
            expect(forgetHousehold).toHaveBeenCalledWith('h1', 'h2');
            await fireEvent.press(screen.getByText('Continuar'));
            await waitFor(() =>
              expect(screen.queryByText('Ya no sos parte de Casa real')).toBeNull(),
            );
          });

          it('si saliste desde otro celular y te quedan otros grupos: pasás a otro sin aviso', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([other('h2', 'Juntada del sábado', 10)]);
            (watchHousehold as jest.Mock).mockImplementation(
              (_id, _onData, _onError, onRemoved) => {
                onRemoved('salio', 'Casa real');
                return () => {};
              },
            );
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes);
            await waitFor(() => expect(forgetHousehold).toHaveBeenCalledWith('h1', 'h2'));
            expect(screen.queryByText(/Ya no sos parte/)).toBeNull();
            expect(screen.queryByText(/Armá (tu|un) grupo/)).toBeNull();
          });
        });

        describe('archivar y desarchivar', () => {
          const archivedGroup: GroupSummary = {
            id: 'h9',
            name: 'Cena vieja',
            type: 'evento',
            archived: true,
            role: 'creator',
            archivedAt: new Date(2026, 7, 12).getTime(),
          };
          const reads = (self: Member, archived: boolean, name = 'Casa real') =>
            (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
              onData({ id, name, type: 'familia', archived, me: self, members: [self, lucia] });
              return () => {};
            });
          const otherGroup: GroupSummary = {
            id: 'h2',
            name: 'Juntada del sábado',
            type: 'amigos',
            archived: false,
            role: 'member',
            since: 1,
          };

          beforeEach(() => {
            (setHouseholdArchived as jest.Mock).mockReset().mockResolvedValue(undefined);
          });

          it('quien creó el grupo lo archiva: aviso, escritura y pasa a Mis grupos en otro grupo', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([otherGroup]);
            reads(creatorMe, false);
            await openHogar();
            await fireEvent.press(screen.getByText('Archivar grupo'));
            expect(await screen.findByText('¿Archivar Casa real?')).toBeTruthy();
            expect(
              screen.getByText(/Queda en solo lectura para las 2 personas del grupo/),
            ).toBeTruthy();
            await waitFor(() => expect(screen.getAllByText('Archivar grupo')[1]).toBeEnabled());
            await fireEvent.press(screen.getAllByText('Archivar grupo')[1]);
            await waitFor(() => expect(setHouseholdArchived).toHaveBeenCalledWith('h1', true));
            await waitFor(() => expect(forgetHousehold).toHaveBeenCalledWith('h1', 'h2'));
            expect(await screen.findByText('Mis grupos')).toBeTruthy();
          });

          it('quien no creó el grupo no ve "Archivar grupo"', async () => {
            reads(luciaMe, false);
            await openHogar();
            expect(screen.queryByText('Archivar grupo')).toBeNull();
          });

          it('si no se pudo archivar (sin conexión) el aviso sigue con el error y se puede reintentar', async () => {
            reads(creatorMe, false);
            (setHouseholdArchived as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
            await openHogar();
            await fireEvent.press(screen.getByText('Archivar grupo'));
            await waitFor(() => expect(screen.getAllByText('Archivar grupo')[1]).toBeEnabled());
            await fireEvent.press(screen.getAllByText('Archivar grupo')[1]);
            expect(await screen.findByText(/No pudimos archivar el grupo/)).toBeTruthy();
            await fireEvent.press(screen.getAllByText('Archivar grupo')[1]);
            await waitFor(() => expect(setHouseholdArchived).toHaveBeenCalledTimes(2));
          });

          it('abrir un archivado desde Mis grupos muestra el grupo en solo lectura', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([archivedGroup]);
            reads(creatorMe, true, 'Cena vieja');
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes, { initialUrl: '/mis-grupos' });
            await fireEvent.press(await screen.findByText('Cena vieja'));
            expect(switchToGroup).toHaveBeenCalledWith('h9', true);
            expect(await screen.findByText('Archivado · solo lectura')).toBeTruthy();
            expect(screen.getByText('Este grupo está archivado')).toBeTruthy();
            expect(screen.queryByText('Nueva lista')).toBeNull();
          });

          it('si la app abre en un grupo archivado, Inicio lleva a la pantalla de solo lectura', async () => {
            reads(luciaMe, true, 'Cena vieja');
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes);
            expect(await screen.findByText('Este grupo está archivado')).toBeTruthy();
            expect(screen.queryByRole('button', { name: 'Desarchivar grupo' })).toBeNull();
            expect(screen.getByText('Solo lo puede hacer quien creó el grupo.')).toBeTruthy();
          });

          it('si archivan el grupo mientras se mira la pestaña Grupo, pasa a la pantalla de solo lectura', async () => {
            let push: (archived: boolean) => void = () => {};
            (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
              push = (archived) =>
                onData({
                  id,
                  name: 'Casa real',
                  type: 'familia',
                  archived,
                  me: luciaMe,
                  members: [creatorMe, luciaMe],
                });
              push(false);
              return () => {};
            });
            await openHogar();
            expect(screen.getByText('Salir del grupo')).toBeTruthy();
            await act(async () => push(true));
            expect(await screen.findByText('Este grupo está archivado')).toBeTruthy();
            expect(screen.queryByText('Salir del grupo')).toBeNull();
          });

          it('la pantalla de archivado de un grupo que ya no lo está lleva a Listas', async () => {
            (fetchMyGroups as jest.Mock).mockResolvedValue([archivedGroup]);
            reads(creatorMe, false, 'Cena vieja');
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes, { initialUrl: '/grupo-archivado' });
            expect(await screen.findByText('Cena vieja')).toBeTruthy();
            expect(screen.queryByText('Este grupo está archivado')).toBeNull();
          });

          it('un grupo de tipo Evento muestra su tarjeta con ícono de regalo en Grupo', async () => {
            (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
              onData({
                id,
                name: 'Cumple',
                type: 'evento',
                archived: false,
                me: creatorMe,
                members: [creatorMe],
              });
              return () => {};
            });
            await openHogar();
            expect(screen.getByText('gift-outline')).toBeTruthy();
          });

          it('quien creó el grupo lo desarchiva y vuelve a Mis grupos', async () => {
            reads(creatorMe, true, 'Cena vieja');
            firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
            await renderRouter(routes);
            await fireEvent.press(await screen.findByRole('button', { name: 'Desarchivar grupo' }));
            await waitFor(() => expect(setHouseholdArchived).toHaveBeenCalledWith('h1', false));
            expect(await screen.findByText('Mis grupos')).toBeTruthy();
          });
        });

        it('quien creó el grupo pasa el rol a quien lleva más tiempo y se muestra a quién', async () => {
          const diego = { id: 'u3', name: 'Diego', role: 'member' as const, tone: 'blue' as const };
          readsMembers(creatorMe, [creatorMe, lucia, diego]);
          (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          await openHogar();
          await fireEvent.press(screen.getByText('Salir del grupo'));
          expect(screen.getByText('Será la nueva persona a cargo')).toBeTruthy();
          await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
          expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(leaveCurrentHousehold).toHaveBeenCalledWith('h1', 'u2', undefined);
        });

        it('la última persona sale sin traspaso', async () => {
          readsMembers(creatorMe, [creatorMe]);
          (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          await openHogar();
          await fireEvent.press(screen.getByText('Salir del grupo'));
          expect(screen.getByText('Sos la última persona del grupo')).toBeTruthy();
          await fireEvent.press(screen.getAllByText('Salir del grupo').at(-1)!);
          expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(leaveCurrentHousehold).toHaveBeenCalledWith('h1', undefined, undefined);
        });

        it('si no se pudo salir (sin conexión) sigue en Grupo con el error y se puede reintentar', async () => {
          readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
          (leaveCurrentHousehold as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
          await openHogar();
          await fireEvent.press(screen.getByText('Salir del grupo'));
          await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
          expect(
            await screen.findByText(/No pudimos sacarte del grupo\. Revisá tu conexión/),
          ).toBeTruthy();
          expect(screen.queryByText(/Armá (tu|un) grupo o sumate a uno./)).toBeNull();
          (leaveCurrentHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          await fireEvent.press(screen.getAllByText('Salir del grupo')[1]);
          expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(leaveCurrentHousehold).toHaveBeenCalledTimes(2);
        });

        it('si te quitan mientras la app está abierta: aviso, Sin grupo y hogarActualId vaciado', async () => {
          readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
          (forgetHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          await openHogar();
          await act(async () => removed('quitado', 'Casa real'));
          expect(await screen.findByText('Ya no sos parte de Casa real')).toBeTruthy();
          expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(forgetHousehold).toHaveBeenCalledWith('h1', undefined);
          await fireEvent.press(screen.getByText('Continuar'));
          await waitFor(() =>
            expect(screen.queryByText('Ya no sos parte de Casa real')).toBeNull(),
          );
          expect(router.canGoBack()).toBe(false);
        });

        it('te quitaron sin conexión: el cambio rechazado no es un error de guardado, es el aviso', async () => {
          readsMembers(luciaMe, [{ ...creatorMe, id: 'u3' }, luciaMe]);
          readsListData({
            lists: [{ id: 'l1', name: 'Supermercado', tone: 'green', icon: 'list', createdAt: 1 }],
            items: [],
            members: [luciaMe],
            sync: { fromCache: true, pendingItemIds: [], pendingListIds: [] },
          });
          (forgetHousehold as jest.Mock).mockImplementation(async () => {
            await emitAuth(signedInState(account, { hogarActualId: null }));
          });
          // Al volver la conexión el servidor rechaza lo que se hizo sin señal y ya no sos miembro.
          let reject: (error: Error) => void = () => {};
          (addItem as jest.Mock).mockReturnValueOnce({
            id: 'item-nuevo',
            saved: new Promise((_, no) => (reject = no)),
          });
          (isActiveMember as jest.Mock).mockResolvedValueOnce(false);
          jest.spyOn(console, 'warn').mockImplementation(() => {});
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          await fireEvent.press(screen.getByText('Supermercado'));
          await fireEvent.changeText(screen.getByLabelText('Agregar ítem'), 'Yerba');
          await fireEvent.press(screen.getByLabelText('Agregar a la lista'));

          await act(async () =>
            reject(Object.assign(new Error('denied'), { code: 'firestore/permission-denied' })),
          );
          expect(screen.queryByText(/No pudimos guardar/)).toBeNull();
          await act(async () => removed('quitado', 'Casa real'));

          expect(await screen.findByText('Ya no sos parte de Casa real')).toBeTruthy();
          expect(screen.queryByText(/No pudimos guardar/)).toBeNull();
          expect(screen.queryByText('Sin guardar')).toBeNull();
        });

        it('si te quitaron con la app cerrada, al abrirla se muestra el aviso en vez de Inicio', async () => {
          (watchHousehold as jest.Mock).mockImplementation((_id, _onData, _onError, onRemoved) => {
            onRemoved('quitado', 'Casa real');
            return () => {};
          });
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          expect(await screen.findByText('Ya no sos parte de Casa real')).toBeTruthy();
          expect(forgetHousehold).toHaveBeenCalledWith('h1', undefined);
        });

        it('sin el nombre del grupo el aviso dice "tu grupo"', async () => {
          (watchHousehold as jest.Mock).mockImplementation((_id, _onData, _onError, onRemoved) => {
            onRemoved('quitado', '');
            return () => {};
          });
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          expect(await screen.findByText('Ya no sos parte de tu grupo')).toBeTruthy();
        });

        it('si saliste desde otro celular va a Sin grupo sin el aviso de "te sacaron"', async () => {
          (watchHousehold as jest.Mock).mockImplementation((_id, _onData, _onError, onRemoved) => {
            onRemoved('salio', 'Casa real');
            return () => {};
          });
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
          expect(screen.queryByText(/Ya no sos parte/)).toBeNull();
          expect(forgetHousehold).toHaveBeenCalledWith('h1', undefined);
        });

        it('si no se puede vaciar hogarActualId (sin conexión) igual se muestra el aviso', async () => {
          (forgetHousehold as jest.Mock).mockRejectedValue(new Error('unavailable'));
          (watchHousehold as jest.Mock).mockImplementation((_id, _onData, _onError, onRemoved) => {
            onRemoved('quitado', 'Casa real');
            return () => {};
          });
          firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
          await renderRouter(routes);
          expect(await screen.findByText('Ya no sos parte de Casa real')).toBeTruthy();
        });
      });

      it('Sin grupo: el avatar abre Perfil y la flecha vuelve', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByLabelText('Tu perfil'));
        expect(screen.getByText('maira@example.com')).toBeTruthy();
        expect(screen.getByText('Cerrar sesión')).toBeTruthy();
        await fireEvent.press(screen.getByLabelText('Volver'));
        expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
      });

      it('crear el grupo: Grupo creado y "Más tarde" lleva a Inicio sin listas', async () => {
        readsHousehold('Casa nueva');
        (createHousehold as jest.Mock).mockImplementation(async (name: string) => {
          await emitAuth(signedInState(account, { hogarActualId: 'h-nuevo' }));
          return { id: 'h-nuevo', name, me, members: [me] };
        });
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Crear un grupo'));
        await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
        await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
        expect(await screen.findByText('¡Listo, grupo creado!')).toBeTruthy();
        expect(createHousehold).toHaveBeenCalledWith(
          'Casa nueva',
          { name: 'Maira Julián', photo: null },
          'familia',
        );
        // El grupo nace con su primer código de invitación.
        expect(createInvite).toHaveBeenCalledWith('h-nuevo');
        await fireEvent.press(screen.getByText('Más tarde'));
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
        expect(screen.getByText('Casa nueva')).toBeTruthy();
      });

      it('si no se puede generar el primer código, el grupo igual se crea', async () => {
        readsHousehold('Casa nueva');
        (createInvite as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
        (createHousehold as jest.Mock).mockImplementation(async (name: string) => {
          await emitAuth(signedInState(account, { hogarActualId: 'h-nuevo' }));
          return { id: 'h-nuevo', name, me, members: [me] };
        });
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Crear un grupo'));
        await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
        await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
        expect(await screen.findByText('¡Listo, grupo creado!')).toBeTruthy();
      });

      it('si falla crear el grupo muestra el error con el nombre escrito; "Reintentar" lo crea', async () => {
        readsHousehold('Casa nueva');
        (createHousehold as jest.Mock)
          .mockRejectedValueOnce(new Error('unavailable'))
          .mockImplementation(async (name: string) => {
            await emitAuth(signedInState(account, { hogarActualId: 'h-nuevo' }));
            return { id: 'h-nuevo', name, me, members: [me] };
          });
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Crear un grupo'));
        await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
        await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
        expect(await screen.findByText('No pudimos crear el grupo')).toBeTruthy();
        expect(screen.getByDisplayValue('Casa nueva')).toBeTruthy();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('¡Listo, grupo creado!')).toBeTruthy();
      });

      it('"Ahora no" del error de crear grupo vuelve a Sin grupo', async () => {
        (createHousehold as jest.Mock).mockRejectedValue(new Error('unavailable'));
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Crear un grupo'));
        await fireEvent.changeText(screen.getByLabelText('Nombre del grupo'), 'Casa nueva');
        await fireEvent.press(screen.getByRole('button', { name: 'Crear grupo' }));
        await fireEvent.press(await screen.findByText('Ahora no'));
        expect(screen.getByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
      });
    });

    describe('unirse con una invitación real', () => {
      const CODE = 'K7P2-9XQ-4MN';
      const me = { id: 'u1', name: 'Maira', role: 'member' as const, tone: 'green' as const };
      const preview = { code: CODE, householdName: 'Nuestra casa', invitedByName: 'Lucía' };

      beforeEach(() => {
        (readInvitePreview as jest.Mock).mockReset().mockResolvedValue(preview);
        (joinHousehold as jest.Mock).mockReset();
        clearPendingInvite();
        (watchHousehold as jest.Mock).mockImplementation((id, onData) => {
          onData({ id, name: 'Nuestra casa', me, members: [me] });
          return () => {};
        });
      });

      it('con el enlace muestra el grupo y quién invitó, y "Unirme" lleva a Inicio', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockImplementation(async () => {
          await emitAuth(signedInState(account, { hogarActualId: 'h1' }));
        });
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        expect(await screen.findByText('Nuestra casa')).toBeTruthy();
        expect(screen.getByText('Te invitó Lucía')).toBeTruthy();
        expect(readInvitePreview).toHaveBeenCalledWith(CODE);
        await fireEvent.press(screen.getByRole('button', { name: 'Unirme' }));
        expect(joinHousehold).toHaveBeenCalledWith(CODE, { name: 'Maira Julián', photo: null });
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
        expect(router.canGoBack()).toBe(false);
      });

      it('mientras la sesión no sabe del grupo nuevo no navega: queda en "Uniéndome…"', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockResolvedValue(undefined);
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        await fireEvent.press(await screen.findByRole('button', { name: 'Unirme' }));
        expect(await screen.findByRole('button', { name: 'Uniéndome…' })).toBeDisabled();
        expect(screen.queryByText(/Armá (tu|un) grupo o sumate a uno./)).toBeNull();
      });

      it('un enlace cuya invitación no existe, venció o está revocada muestra el error de enlace', async () => {
        (readInvitePreview as jest.Mock).mockRejectedValue(new InviteInvalidError());
        firebaseSession(signedInState(account, { hogarActualId: null }));
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        expect(await screen.findByText('Este enlace ya no sirve.')).toBeTruthy();
        await fireEvent.press(screen.getByText('Entendido'));
        expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
      });

      it('si la invitación se revoca antes de confirmar, "Unirme" muestra el error de enlace', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockRejectedValue(new InviteInvalidError());
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        await fireEvent.press(await screen.findByRole('button', { name: 'Unirme' }));
        expect(await screen.findByText('Este enlace ya no sirve.')).toBeTruthy();
      });

      it('sin conexión muestra el error 26 y "Reintentar" vuelve a leer con el mismo código', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (readInvitePreview as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        expect(await screen.findByText('Necesitás internet para unirte.')).toBeTruthy();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('Te invitó Lucía')).toBeTruthy();
        expect(readInvitePreview).toHaveBeenCalledTimes(2);
        expect(readInvitePreview).toHaveBeenLastCalledWith(CODE);
      });

      it('sin conexión al confirmar muestra el error 26 y no se une', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockRejectedValue(new Error('unavailable'));
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        await fireEvent.press(await screen.findByRole('button', { name: 'Unirme' }));
        expect(await screen.findByText('Necesitás internet para unirte.')).toBeTruthy();
        await fireEvent.press(screen.getByText('Ahora no'));
        expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
      });

      it('sin sesión conserva el código: entra con Google y sigue en la invitación', async () => {
        firebaseSession({ status: 'signedOut' });
        mockSignIn.mockImplementation(async () => {
          await emitAuth(signedInState(account, { hogarActualId: null }));
          return { status: 'success' };
        });
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        expect(await screen.findByText('Las compras de casa, entre todos.')).toBeTruthy();
        expect(readInvitePreview).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByText('Entrar con Google'));
        expect(await screen.findByText('Te invitó Lucía')).toBeTruthy();
        expect(readInvitePreview).toHaveBeenCalledWith(CODE);
        await fireEvent.press(screen.getByText('Ahora no'));
        expect(await screen.findByText(/Armá (tu|un) grupo o sumate a uno./)).toBeTruthy();
      });

      it('si ya tiene un grupo, el enlace igual deja unirse a otro y pasa a ese grupo', async () => {
        firebaseSession(signedInState(account, { hogarActualId: 'h1' }));
        (joinHousehold as jest.Mock).mockImplementation(async () => {
          await emitAuth(signedInState(account, { hogarActualId: 'h2' }));
        });
        await renderRouter(routes, { initialUrl: `/unirse/${CODE}` });
        await fireEvent.press(await screen.findByRole('button', { name: 'Unirme' }));
        expect(joinHousehold).toHaveBeenCalledWith(CODE, { name: 'Maira Julián', photo: null });
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
        expect(watchHousehold).toHaveBeenLastCalledWith(
          'h2',
          expect.anything(),
          expect.anything(),
          expect.anything(),
        );
      });

      it('con el código: se une y va a Inicio', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockImplementation(async () => {
          await emitAuth(signedInState(account, { hogarActualId: 'h1' }));
        });
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Tengo un código de invitación'));
        await fireEvent.changeText(screen.getByLabelText('Código de invitación'), ' k7p2-9xq-4mn ');
        await fireEvent.press(screen.getByText('Unirme'));
        expect(await screen.findByText('Todavía no hay listas')).toBeTruthy();
        expect(joinHousehold).toHaveBeenCalledWith(CODE, { name: 'Maira Julián', photo: null });
      });

      it('con un código que no sirve muestra el error 30 en el campo y se corrige escribiendo', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockRejectedValue(new InviteInvalidError());
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Tengo un código de invitación'));
        await fireEvent.changeText(screen.getByLabelText('Código de invitación'), CODE);
        await fireEvent.press(screen.getByText('Unirme'));
        expect(
          await screen.findByText('Este código no existe o ya venció. Revisalo o pedí uno nuevo.'),
        ).toBeTruthy();
        expect(screen.getByDisplayValue(CODE)).toBeTruthy();
        await fireEvent.changeText(screen.getByLabelText('Código de invitación'), 'K7P2-9XQ-4M');
        expect(screen.queryByText(/Este código no existe/)).toBeNull();
      });

      it('con el código y sin conexión muestra el error 26; "Reintentar" abre la invitación', async () => {
        firebaseSession(signedInState(account, { hogarActualId: null }));
        (joinHousehold as jest.Mock).mockRejectedValue(new Error('unavailable'));
        await renderRouter(routes);
        await fireEvent.press(screen.getByText('Tengo un código de invitación'));
        await fireEvent.changeText(screen.getByLabelText('Código de invitación'), CODE);
        await fireEvent.press(screen.getByText('Unirme'));
        expect(await screen.findByText('Necesitás internet para unirte.')).toBeTruthy();
        await fireEvent.press(screen.getByText('Reintentar'));
        expect(await screen.findByText('Te invitó Lucía')).toBeTruthy();
        expect(readInvitePreview).toHaveBeenCalledWith(CODE);
      });
    });

    it('el menú DEV entra con datos de ejemplo y se ve toda la app', async () => {
      firebaseSession({ status: 'signedOut' });
      await renderRouter(routes);
      await fireEvent.press(screen.getByLabelText('Menú de desarrollo'));
      await fireEvent.press(screen.getByText('Entrar con datos de ejemplo'));
      expect(await screen.findByText('Supermercado')).toBeTruthy();
    });
  });
});

import { useCallback, useEffect, useRef, useState } from 'react';

import type { AvatarTone, ListTone } from '../theme';
import { useSession } from '../auth/sessionStore';
import { demoAccount } from '../auth/sessionState';
import { getMockCurrentMember, mockHousehold, mockInvites } from '../mock/data';
import { joinMockHousehold, newItemId, newListId, setState, useMockStore } from '../mock/store';
import {
  cleanHouseholdName,
  type GroupType,
  deactivateInvite,
  leaveCase,
  leaveHousehold,
  nextCreator,
  regenerateInvite,
  removeMember,
} from './householdLogic';
import {
  createHousehold,
  forgetHousehold,
  leaveCurrentHousehold,
  removeMemberFromHousehold,
  renameHousehold,
  setOwnAvatarColor,
  setHouseholdArchived,
} from './householdSource';
import {
  retryHousehold,
  seedHousehold,
  useHouseholdState,
  type HouseholdState,
} from './householdStore';
import {
  GROUP_LIMIT_MESSAGE,
  archivedCount,
  pickNextGroup,
  reachedGroupLimit,
  withLiveCounts,
  type GroupSummary,
} from './groupLogic';
import { switchToGroup } from './groupSource';
import { invalidateGroups, loadGroups, peekGroups } from './groupsStore';
import { inviteFromDocument } from './inviteLogic';
import { joinFailure, normalizeInviteCode, type JoinResult } from './joinLogic';
import { joinHousehold, readInvitePreview } from './joinSource';
import { createInvite, revokeInvite, watchInvite } from './inviteSource';
import { HOME_SCOPE, markFailures, type FailedWrite, type ListRow } from './failureLogic';
import { discardFailures, retryFailures, trackWrite, useFailures } from './failureStore';
import { memberOrFallback } from './listDocuments';
import {
  addItem,
  addList,
  cleanItemName,
  cleanListName,
  countUnsynced,
  deleteList,
  ItemPatch,
  markSynced,
  removeDone,
  removeItem,
  renameList,
  restoreItem,
  splitItems,
  summarizeLists,
  toggleItem,
  updateItem,
} from './listLogic';
import {
  addItem as addItemDocument,
  createList as createListDocument,
  renameList as renameListDocument,
  setItemDeleted,
  setItemDone,
  setListDeleted,
  updateItemFields,
} from './listSource';
import { showLeaveUndo } from './leaveUndoStore';
import { retryListData, useListData, type ListDataState } from './listStore';
import { canCleanUpList, startPresence } from './presenceSource';
import { useSyncStatus } from './syncStatus';
import type { Household, Invite, ListInfo, ListItem, ListSummary, Member } from './types';

// Único punto de acceso a los datos para las pantallas. Hoy devuelve los datos de ejemplo;
// con Firebase se reemplaza la implementación sin tocar las pantallas.

/**
 * El estado del grupo leído, pero solo si es el del grupo actual de la sesión. Entre que cambia
 * `hogarActualId` y que la raíz empieza a leer el grupo nuevo, el estado guardado todavía es el del
 * anterior: no se muestra (así no se ven datos de un grupo en otro ni un instante).
 */
function useCurrentHouseholdState(): HouseholdState {
  const session = useSession();
  const state = useHouseholdState();
  const real = session.status === 'signedIn' && !session.demo;
  if (real && state.status === 'ready' && state.household.id !== session.householdId) {
    return { status: 'loading' };
  }
  return state;
}

/** Lo mismo para las listas, los ítems y los miembros. */
function useCurrentListData(): ListDataState {
  const session = useSession();
  const data = useListData();
  const real = session.status === 'signedIn' && !session.demo;
  if (real && data.status !== 'idle' && data.householdId !== session.householdId) {
    return session.householdId
      ? { status: 'loading', householdId: session.householdId }
      : { status: 'idle' };
  }
  return data;
}

/** Si la sesión es la real (de Google): los datos salen de Firestore. */
export function useIsRealSession(): boolean {
  const session = useSession();
  return session.status === 'signedIn' && !session.demo;
}

export function useHousehold(): Household {
  const { members, householdName } = useMockStore();
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  if (!real) {
    return { ...mockHousehold, name: householdName, members };
  }
  // Mientras se lee, o si no se pudo, no hay datos que mostrar.
  return loaded.status === 'ready'
    ? { id: loaded.household.id, name: loaded.household.name, members: loaded.household.members }
    : { id: '', name: '', members: [] };
}

export type HouseholdLoad = { status: 'loading' | 'ready' | 'error'; retry: () => void };

/** Si ya se leyó el hogar de la sesión real (`error` es la pantalla `32-error-carga`). Con datos de ejemplo está siempre listo. */
export function useHouseholdLoad(): HouseholdLoad {
  const session = useSession();
  const loaded = useCurrentHouseholdState();
  const reading = session.status === 'signedIn' && !session.demo && session.householdId !== null;
  if (!reading || loaded.status === 'ready') {
    return { status: 'ready', retry: retryHousehold };
  }
  return { status: loaded.status === 'error' ? 'error' : 'loading', retry: retryHousehold };
}

/** Con sesión, lo que dice `hogarActualId`; sin sesión (pantallas sueltas, tests) los datos de ejemplo. */
export function useHasHousehold(): boolean {
  const session = useSession();
  const { hasHousehold } = useMockStore();
  return session.status === 'signedIn' ? session.hasHousehold : hasHousehold;
}

/**
 * Sale del hogar (si era quien lo creó, el rol pasa al miembro que lleva más tiempo) y queda sin
 * hogar. En la sesión real es una transacción: sin conexión rechaza en vez de quedar en cola.
 */
export function useLeaveHousehold(): (nextGroupId?: string) => Promise<void> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const household = loaded.status === 'ready' ? loaded.household : undefined;
  return useCallback(
    async (nextGroupId) => {
      if (real) {
        if (!household) {
          throw new Error('El grupo todavía no se leyó.');
        }
        const successor =
          leaveCase(household.members, household.me.id) === 'creator'
            ? nextCreator(household.members, household.me.id)
            : undefined;
        await leaveCurrentHousehold(household.id, successor?.id, nextGroupId);
        invalidateGroups();
        return;
      }
      setState((s) => ({
        ...s,
        members: leaveHousehold(s.members, getMockCurrentMember().id),
        hasHousehold: false,
      }));
    },
    [real, household],
  );
}

/** Tipo del grupo actual (`familia` si todavía no se leyó o con datos de ejemplo). */
export function useCurrentGroupType(): GroupType {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  return real && loaded.status === 'ready' ? loaded.household.type : 'familia';
}

/** Si el grupo actual está archivado (solo lectura para todos, `52`). */
export function useCurrentGroupArchived(): boolean {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  return real && loaded.status === 'ready' && loaded.household.archived;
}

// Mientras se archiva el grupo actual y todavía no se pasó a otro, Inicio no debe mandar a la
// pantalla de grupo archivado (la persona va a Mis grupos, `51`).
let archiving = false;

export function isArchivingGroup(): boolean {
  return archiving;
}

/**
 * Archiva el grupo actual (solo quien lo creó) y pasa a `nextGroupId` (otro grupo activo) o, si no
 * queda ninguno, deja la persona sin grupo actual. Rechaza si no se pudo archivar (sin conexión,
 * sin permiso). Con los datos de ejemplo no hace nada.
 */
export function useArchiveGroup(): (nextGroupId?: string) => Promise<void> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const householdId = loaded.status === 'ready' ? loaded.household.id : undefined;
  return useCallback(
    async (nextGroupId) => {
      if (!real) return;
      if (!householdId) throw new Error('El grupo todavía no se leyó.');
      archiving = true;
      try {
        await setHouseholdArchived(householdId, true);
        invalidateGroups();
        // Ya archivado: si esto falla no pasa nada grave, se vuelve a decidir al abrir la app.
        await forgetHousehold(householdId, nextGroupId).catch(() => {});
      } finally {
        archiving = false;
      }
    },
    [real, householdId],
  );
}

/** Desarchiva el grupo actual (solo quien lo creó). Rechaza si no se pudo. */
export function useUnarchiveGroup(): () => Promise<void> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const householdId = loaded.status === 'ready' ? loaded.household.id : undefined;
  return useCallback(async () => {
    if (!real) return;
    if (!householdId) throw new Error('El grupo todavía no se leyó.');
    await setHouseholdArchived(householdId, false);
    invalidateGroups();
  }, [real, householdId]);
}

export type NextGroup = {
  /** `idle`: el aviso de salir no está abierto (no se lee nada). */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** A qué grupo pasaría al salir; `undefined` si no le queda ninguno (va a Sin grupo). */
  next?: GroupSummary;
  retry: () => void;
};

/**
 * A qué grupo pasa la persona si sale del actual (ver `pickNextGroup`). Solo lee mientras el aviso de
 * salir está abierto (`openKey` es un número distinto cada vez que se abre; `undefined` = cerrado) y
 * reutiliza la lectura reciente de "mis grupos". Con los datos de ejemplo no hay otros grupos.
 */
export function useNextGroupAfterLeaving(openKey: number | undefined): NextGroup {
  const real = useIsRealSession();
  const session = useSession();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; next?: GroupSummary; failed?: boolean }>();
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const currentId = session.status === 'signedIn' ? session.householdId : null;
  const key = `${openKey}#${attempt}`;

  useEffect(() => {
    if (!real || openKey === undefined) return;
    let cancelled = false;
    loadGroups(attempt > 0).then(
      (groups) => !cancelled && setResult({ key, next: pickNextGroup(groups, currentId) }),
      () => !cancelled && setResult({ key, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [real, openKey, attempt, key, currentId]);

  if (openKey === undefined) return { status: 'idle', retry };
  if (!real) return { status: 'ready', retry };
  if (result?.key !== key) return { status: 'loading', retry };
  return result.failed ? { status: 'error', retry } : { status: 'ready', next: result.next, retry };
}

/**
 * Crea un hogar nuevo con una sola persona. Devuelve `false` si el nombre no sirve (vacío o muy
 * largo); si no se pudo crear (sin conexión, reglas) rechaza. En la sesión real lo crea en
 * Firestore con una transacción; con los datos de ejemplo, en memoria.
 */
export function useCreateHousehold(): (name: string, type?: GroupType) => Promise<boolean> {
  const session = useSession();
  const account = session.status === 'signedIn' && !session.demo ? session.account : undefined;
  return useCallback(
    async (name, type = 'familia') => {
      const clean = cleanHouseholdName(name);
      if (!clean) {
        return false;
      }
      if (account) {
        // El correo no viaja: en `miembros` solo se guardan nombre y foto.
        const created = await createHousehold(
          clean,
          { name: account.name, photo: account.photo },
          type,
        );
        seedHousehold(created);
        invalidateGroups();
        // El grupo nace con su primer código de invitación, así Invitar no dice "ya no está
        // activo". Si falla (se cortó la conexión justo ahora) no importa: se genera desde Invitar.
        try {
          await createInvite(created.id);
        } catch {
          // Sin código todavía: Invitar ofrece "Generar código nuevo".
        }
        return true;
      }
      setState((s) => ({
        ...s,
        householdName: clean,
        members: [{ ...getMockCurrentMember(), role: 'creator' }],
        hasHousehold: true,
      }));
      return true;
    },
    [account],
  );
}

/**
 * Cambia el nombre del hogar. Devuelve `false` si el nombre no sirve (vacío o muy largo); si no se
 * pudo guardar (sin conexión, reglas) rechaza. En la sesión real el nombre nuevo llega solo por la
 * lectura en tiempo real del hogar.
 */
export function useRenameHousehold(): (name: string) => Promise<boolean> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const householdId = loaded.status === 'ready' ? loaded.household.id : undefined;
  return useCallback(
    async (name) => {
      const clean = cleanHouseholdName(name);
      if (!clean) {
        return false;
      }
      if (real) {
        if (!householdId) {
          throw new Error('El grupo todavía no se leyó.');
        }
        await renameHousehold(householdId, clean);
      } else {
        setState((s) => ({ ...s, householdName: clean }));
      }
      return true;
    },
    [real, householdId],
  );
}

/**
 * Cambia el color propio en el grupo abierto; rechaza si no se pudo guardar. En la sesión real el
 * color nuevo llega solo por la lectura en tiempo real de los miembros.
 */
export function useSetAvatarColor(): (tone: AvatarTone) => Promise<void> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const householdId = loaded.status === 'ready' ? loaded.household.id : undefined;
  return useCallback(
    async (tone) => {
      if (real) {
        if (!householdId) {
          throw new Error('El grupo todavía no se leyó.');
        }
        await setOwnAvatarColor(householdId, tone);
        return;
      }
      const myId = getMockCurrentMember().id;
      setState((s) => ({
        ...s,
        members: s.members.map((member) => (member.id === myId ? { ...member, tone } : member)),
      }));
    },
    [real, householdId],
  );
}

/**
 * Se une al hogar de una invitación (con un enlace o un código). Dice cómo terminó: `invalid` si el
 * código no existe, venció o está revocado; `offline` si no se pudo llegar al servidor. En la sesión
 * real es una transacción de Firestore; con los datos de ejemplo, el enlace de ejemplo.
 */
export function useJoinHousehold(): (code?: string) => Promise<JoinResult> {
  const session = useSession();
  const { invite, online } = useMockStore();
  const account = session.status === 'signedIn' && !session.demo ? session.account : undefined;
  return useCallback(
    async (code) => {
      if (account) {
        try {
          // El correo no viaja: en `miembros` solo se guardan nombre y foto.
          await joinHousehold(normalizeInviteCode(code ?? ''), {
            name: account.name,
            photo: account.photo,
          });
          invalidateGroups();
          return 'joined';
        } catch (error) {
          return joinFailure(error);
        }
      }
      // Con los datos de ejemplo, sin conexión es el indicador de la lista, y un enlace inválido es el
      // que se desactivó desde Invitar.
      if (!online) return 'offline';
      if (!invite.active) return 'invalid';
      joinMockHousehold();
      return 'joined';
    },
    [account, invite.active, online],
  );
}

export type InvitePreviewState =
  | { status: 'loading' }
  | { status: 'ready'; householdName: string; detail: string }
  | { status: 'invalid' }
  | { status: 'offline' };

/**
 * Lo que se ve de la invitación antes de unirse: el nombre del hogar y quién invitó (o, con los datos
 * de ejemplo, cuántos son y cuántas listas tiene). Se lee una vez; `retry` vuelve a leer.
 */
export function useInvitePreview(code: string): InvitePreviewState & { retry: () => void } {
  const real = useIsRealSession();
  const household = useHousehold();
  const lists = useLists();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: InvitePreviewState }>();
  const key = `${code}#${attempt}`;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!real) return;
    let cancelled = false;
    readInvitePreview(code).then(
      (preview) => {
        if (cancelled) return;
        const by = preview.invitedByName;
        setLoaded({
          key,
          state: {
            status: 'ready',
            householdName: preview.householdName,
            detail: by ? `Te invitó ${by}` : '',
          },
        });
      },
      (error) => {
        if (!cancelled) setLoaded({ key, state: { status: joinFailure(error) } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [real, code, key]);

  if (!real) {
    const members = household.members.length;
    const count = `${members === 1 ? '1 miembro' : `${members} miembros`} · ${
      lists.length === 1 ? '1 lista' : `${lists.length} listas`
    }`;
    return { status: 'ready', householdName: household.name, detail: count, retry };
  }
  return { ...(loaded?.key === key ? loaded.state : { status: 'loading' as const }), retry };
}

/** Si hay conexión (las invitaciones necesitan internet; el indicador de la lista lo alterna). */
export function useOnline(): boolean {
  return useMockStore().online;
}

/**
 * Quita a un miembro del hogar (solo si quien lo pide creó el hogar). En la sesión real es una
 * transacción: sin conexión rechaza, y la lista de miembros se actualiza sola por la lectura en
 * tiempo real.
 */
export function useRemoveMember(): (memberId: string) => Promise<void> {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const householdId = loaded.status === 'ready' ? loaded.household.id : undefined;
  return useCallback(
    async (memberId) => {
      if (real) {
        if (!householdId) {
          throw new Error('El grupo todavía no se leyó.');
        }
        await removeMemberFromHousehold(householdId, memberId);
        return;
      }
      setState((s) => ({
        ...s,
        members: removeMember(s.members, memberId, getMockCurrentMember().id),
      }));
    },
    [real, householdId],
  );
}

export type InviteControls = {
  /** `loading` mientras se lee, `error` si no se pudo leer (con `retry`). */
  status: 'loading' | 'ready' | 'error';
  invite: Invite;
  /** Genera una invitación nueva y revoca la anterior; rechaza si no se pudo (sin conexión, reglas). */
  regenerate: () => Promise<void>;
  /** Desactiva la invitación vigente; rechaza si no se pudo. */
  deactivate: () => Promise<void>;
  retry: () => void;
};

const noInvite: Invite = { code: '', hoursLeft: 0, active: false };

type WatchedInvite = { code: string; invite: Invite | 'error' };

/** Cuánto se espera para recalcular las horas que le quedan a la invitación. */
const INVITE_TICK_MS = 60 * 1000;

/**
 * Lee en tiempo real la invitación vigente del hogar real (la de `invitacionActivaId`). Sin
 * `inviteId` no hay invitación activa.
 */
function useWatchedInvite(inviteId: string | null | undefined, enabled: boolean) {
  const [watched, setWatched] = useState<WatchedInvite>();
  const [data, setData] = useState<{ estado?: unknown; venceEn?: unknown }>();
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!enabled || !inviteId) return;
    const stop = watchInvite(
      inviteId,
      (next) => {
        setData(next);
        // La hora de referencia es la de esta lectura, no la de cuando se abrió la pantalla.
        setNow(Date.now());
        setWatched({ code: inviteId, invite: inviteFromDocument(inviteId, next, Date.now()) });
      },
      () => setWatched({ code: inviteId, invite: 'error' }),
    );
    return stop;
  }, [enabled, inviteId, attempt]);

  // El vencimiento corre solo: se recalcula cada minuto sin volver a leer.
  useEffect(() => {
    if (!enabled || !inviteId) return;
    const timer = setInterval(() => setNow(Date.now()), INVITE_TICK_MS);
    return () => clearInterval(timer);
  }, [enabled, inviteId]);

  const retry = useCallback(() => {
    setWatched(undefined);
    setAttempt((n) => n + 1);
  }, []);

  if (!inviteId) {
    return { status: 'ready' as const, invite: noInvite, retry };
  }
  // Hasta que llega la lectura de la invitación nueva no se muestra la anterior.
  if (watched?.code !== inviteId) {
    return { status: 'loading' as const, invite: noInvite, retry };
  }
  if (watched.invite === 'error') {
    return { status: 'error' as const, invite: noInvite, retry };
  }
  return { status: 'ready' as const, invite: inviteFromDocument(inviteId, data, now), retry };
}

/** Enlace y código de invitación del hogar, con generar uno nuevo y desactivar. */
export function useInvite(): InviteControls {
  const { invite: mockInvite } = useMockStore();
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  const household = loaded.status === 'ready' ? loaded.household : undefined;
  const watched = useWatchedInvite(household?.activeInviteId, real);

  const regenerate = useCallback(async () => {
    if (!real) {
      setState((s) => ({ ...s, invite: regenerateInvite(mockInvites, s.invite) }));
      return;
    }
    if (!household) {
      throw new Error('El grupo todavía no se leyó.');
    }
    await createInvite(household.id);
  }, [real, household]);

  const deactivate = useCallback(async () => {
    if (!real) {
      setState((s) => ({ ...s, invite: deactivateInvite(s.invite) }));
      return;
    }
    if (!household) {
      throw new Error('El grupo todavía no se leyó.');
    }
    await revokeInvite(household.id);
  }, [real, household]);

  if (!real) {
    return { status: 'ready', invite: mockInvite, regenerate, deactivate, retry: () => {} };
  }
  // Sin el hogar leído todavía no se sabe cuál es la invitación vigente.
  if (!household) {
    return { status: 'loading', invite: noInvite, regenerate, deactivate, retry: retryHousehold };
  }
  return { ...watched, regenerate, deactivate };
}

/** Las listas del hogar con sus pendientes; las eliminadas no se muestran. */
export function useLists(): ListSummary[] {
  const { lists, items } = useMockStore();
  const data = useCurrentListData();
  if (useIsRealSession()) {
    return data.status === 'ready' ? summarizeLists(data.lists, data.items) : [];
  }
  return summarizeLists(lists, items);
}

export type ListsLoad = { status: 'loading' | 'ready' | 'error'; retry: () => void };

/**
 * Si ya se leyeron el hogar y sus listas e ítems (`error` es la pantalla `32-error-carga`). Con datos
 * de ejemplo está siempre listo.
 */
export function useListsLoad(): ListsLoad {
  const real = useIsRealSession();
  const household = useHouseholdLoad();
  const data = useCurrentListData();
  const retry = useCallback(() => {
    retryHousehold();
    retryListData();
  }, []);
  if (!real) {
    return { status: 'ready', retry };
  }
  if (household.status === 'error' || data.status === 'error') {
    return { status: 'error', retry };
  }
  if (household.status === 'loading' || data.status !== 'ready') {
    return { status: 'loading', retry };
  }
  return { status: 'ready', retry };
}

export function useCurrentMember(): Member {
  const real = useIsRealSession();
  const loaded = useCurrentHouseholdState();
  return real && loaded.status === 'ready' ? loaded.household.me : getMockCurrentMember();
}

/** Cuenta con la que se entró (nombre y mail de Google, que aparecen en Perfil). */
export function useAccount(): { member: Member; email: string } {
  const session = useSession();
  const current = useCurrentMember();
  const account = session.status === 'signedIn' ? session.account : demoAccount;
  return { member: { ...current, name: account.name }, email: account.email };
}

export function useList(listId: string): ListInfo | undefined {
  const { lists } = useMockStore();
  const data = useCurrentListData();
  if (useIsRealSession()) {
    return data.status === 'ready'
      ? data.lists.find((list) => list.id === listId && !list.deleted)
      : undefined;
  }
  return lists.find((list) => list.id === listId);
}

/**
 * Crea una lista nueva en el hogar y devuelve su id (nada si el nombre estaba vacío). En la sesión
 * real es una escritura simple: la lista aparece al instante y no se espera al servidor.
 */
export function useCreateList(): (name: string, tone: ListTone) => string | undefined {
  const real = useIsRealSession();
  const data = useCurrentListData();
  const me = useCurrentMember();
  const householdId = data.status === 'ready' ? data.householdId : undefined;
  return useCallback(
    (name, tone) => {
      if (real) {
        const clean = cleanListName(name);
        if (!clean || !householdId) return undefined;
        const { id, saved } = createListDocument(householdId, me.id, clean, tone);
        trackWrite(saved, {
          kind: 'createList',
          householdId,
          uid: me.id,
          list: { id, name: clean, tone, icon: 'list' },
          tone,
        });
        return id;
      }
      const id = newListId();
      let created = false;
      setState((s) => {
        const lists = addList(s.lists, name, tone, id);
        created = lists !== s.lists;
        return { ...s, lists };
      });
      return created ? id : undefined;
    },
    [real, householdId, me.id],
  );
}

const noItems: ListItem[] = [];

/** Cambios fallidos de una pantalla, con "Reintentar" y "Descartar" (`37`). */
export type FailureControls = {
  failures: FailedWrite[];
  retry: () => void;
  discard: () => void;
};

/** Los cambios que el servidor rechazó en Inicio (`HOME_SCOPE`) o en una lista (su id). */
export function useFailureControls(scope: string): FailureControls {
  const failures = useFailures(scope);
  return {
    failures,
    retry: useCallback(() => retryFailures(scope), [scope]),
    discard: useCallback(() => discardFailures(scope), [scope]),
  };
}

/** Los de crear o eliminar una lista, que se ven en Inicio. */
export function useHomeFailures(): FailureControls {
  return useFailureControls(HOME_SCOPE);
}

export type ListContents = {
  /** Con las filas que el servidor rechazó marcadas, ver `markFailures`. */
  pending: ListRow[];
  done: ListRow[];
  failures: FailureControls;
  /** Con conexión (o, en la sesión real, sin saber todavía que falta). */
  online: boolean;
  /** Falso mientras recién arranca y no se sabe si hay conexión: el indicador no se muestra. */
  showConnection: boolean;
  /** Documentos de la lista con cambios sin sincronizar (ítems y la propia lista). */
  unsyncedCount: number;
  /** Si los ítems con cambios pendientes muestran el reloj (solo sin conexión). */
  showClocks: boolean;
  toggle: (itemId: string) => void;
  add: (name: string) => void;
  update: (itemId: string, patch: ItemPatch) => void;
  remove: (itemId: string) => void;
  /** Deshace `remove`. */
  restore: (itemId: string) => void;
  /** Cantidad de comprados que se borrarían al salir (los que ya están en el servidor). */
  doneCount: number;
  /**
   * Al tocar la flecha: si hay que pedir confirmación para borrar los comprados. En la sesión real
   * lee la presencia del servidor: `false` si hay otra persona con la lista abierta, si no hay
   * conexión o si la lectura falla (en esos casos no se borra nada).
   */
  checkLeave: () => boolean | Promise<boolean>;
  /** Borra los comprados de la lista (al salir de ella) y deja el aviso para deshacer. */
  removeDone: () => void;
  /** Alterna la conexión simulada: solo con los datos de ejemplo (en la sesión real no hay). */
  toggleOnline?: () => void;
};

/**
 * Ítems de una lista con las acciones de la pantalla Lista. En la sesión real cada acción es una
 * escritura simple que toca solo sus campos: la pantalla se actualiza al instante y no espera al
 * servidor (sin conexión la escritura queda pendiente).
 */
export function useListContents(listId: string): ListContents {
  const { items: mockItems, online: mockOnline } = useMockStore();
  const real = useIsRealSession();
  const data = useCurrentListData();
  const sync = useSyncStatus(listId);
  const me = useCurrentMember();
  const householdId = data.status === 'ready' ? data.householdId : undefined;
  const realItems = data.status === 'ready' ? data.items : noItems;
  const items = real ? realItems : mockItems;
  const listItems = items.filter((item) => item.listId === listId);
  const failures = useFailureControls(listId);

  // Mientras la lista está abierta se avisa con un latido (se detiene con la app en segundo plano).
  const myId = me.id;
  useEffect(
    () => (real && householdId ? startPresence(householdId, myId, listId) : undefined),
    [real, householdId, myId, listId],
  );

  const { pending, done } = markFailures(splitItems(listItems), failures.failures);
  // Lo que se borró en esta pantalla, para poder deshacerlo (ya no está en `items`).
  const removed = useRef(new Map<string, ListItem>());

  const toggle = useCallback(
    (itemId: string) => {
      if (real) {
        const item = items.find((candidate) => candidate.id === itemId);
        if (!householdId || !item) return;
        trackWrite(setItemDone(householdId, me.id, itemId, !item.done), {
          kind: 'toggleItem',
          householdId,
          uid: me.id,
          item,
          done: !item.done,
        });
        return;
      }
      setState((s) => ({
        ...s,
        items: toggleItem(s.items, itemId, getMockCurrentMember().id, s.online),
      }));
    },
    [real, householdId, me.id, items],
  );

  const add = useCallback(
    (name: string) => {
      if (real) {
        const clean = cleanItemName(name);
        if (!householdId || !clean) return;
        const { id, saved } = addItemDocument(householdId, me.id, listId, clean);
        const item: ListItem = {
          id,
          listId,
          name: clean,
          done: false,
          addedBy: me.id,
          addedAt: Date.now(),
        };
        trackWrite(saved, { kind: 'addItem', householdId, uid: me.id, item });
        return;
      }
      setState((s) => ({
        ...s,
        items: addItem(s.items, listId, name, getMockCurrentMember().id, s.online, newItemId()),
      }));
    },
    [real, householdId, me.id, listId],
  );

  const update = useCallback(
    (itemId: string, patch: ItemPatch) => {
      if (real) {
        // Sin campos cambiados no hay nada que enviar.
        const item = items.find((candidate) => candidate.id === itemId);
        if (!householdId || !item || Object.keys(patch).length === 0) return;
        trackWrite(updateItemFields(householdId, itemId, patch), {
          kind: 'editItem',
          householdId,
          uid: me.id,
          item,
          patch,
        });
        return;
      }
      setState((s) => ({ ...s, items: updateItem(s.items, itemId, patch, s.online) }));
    },
    [real, householdId, me.id, items],
  );

  const remove = useCallback(
    (itemId: string) => {
      if (real) {
        const item = items.find((candidate) => candidate.id === itemId);
        if (!householdId || !item) return;
        removed.current.set(itemId, item);
        trackWrite(setItemDeleted(householdId, me.id, itemId, true), {
          kind: 'deleteItem',
          householdId,
          uid: me.id,
          item,
          deleted: true,
        });
        return;
      }
      setState((s) => ({ ...s, items: removeItem(s.items, itemId) }));
    },
    [real, householdId, me.id, items],
  );

  const restore = useCallback(
    (itemId: string) => {
      if (real) {
        const item = removed.current.get(itemId);
        if (!householdId || !item) return;
        trackWrite(setItemDeleted(householdId, me.id, itemId, false), {
          kind: 'deleteItem',
          householdId,
          uid: me.id,
          item,
          deleted: false,
        });
        return;
      }
      setState((s) => ({ ...s, items: restoreItem(s.items, itemId) }));
    },
    [real, householdId, me.id],
  );

  // Los comprados que ya están en el servidor (los que fallaron al crearse no se tocan).
  const doneItems = done.filter((row) => !row.local).map((row) => row.item);
  const doneCount = doneItems.length;

  const checkLeave = (): boolean | Promise<boolean> => {
    if (doneCount === 0) return false;
    if (!real) return true;
    // Sin conexión no se puede saber quién más tiene la lista abierta: no se borra nada.
    if (!householdId || sync.kind === 'offline') return false;
    return canCleanUpList(householdId, listId, me.id);
  };

  const clearDone = () => {
    if (!real) {
      setState((s) => ({ ...s, items: removeDone(s.items, listId) }));
      return;
    }
    if (!householdId || doneItems.length === 0) return;
    // Una escritura simple por ítem, con los mismos campos que borrar desde el detalle.
    for (const item of doneItems) {
      trackWrite(setItemDeleted(householdId, me.id, item.id, true), {
        kind: 'deleteItem',
        householdId,
        uid: me.id,
        item,
        deleted: true,
      });
    }
    showLeaveUndo(householdId, me.id, doneItems);
  };

  const toggleOnline = useCallback(
    () =>
      setState((s) => ({
        ...s,
        online: !s.online,
        // Al volver la conexión se sincroniza todo.
        items: s.online ? s.items : markSynced(s.items),
      })),
    [],
  );

  return {
    pending,
    done,
    failures,
    online: real ? sync.kind !== 'offline' : mockOnline,
    showConnection: real ? sync.kind !== 'connecting' : true,
    unsyncedCount: real ? sync.pendingCount : countUnsynced(listItems),
    showClocks: real ? sync.kind === 'offline' : true,
    toggle,
    add,
    update,
    remove,
    restore,
    doneCount,
    checkLeave,
    removeDone: clearDone,
    toggleOnline: real ? undefined : toggleOnline,
  };
}

export type ListActions = {
  /** Cambia el nombre de la lista (nada si queda vacío o igual). */
  rename: (name: string) => void;
  /** Elimina la lista para todo el hogar. */
  remove: () => void;
};

/**
 * Renombrar y eliminar una lista. En la sesión real son escrituras simples: la pantalla no espera al
 * servidor y, si lo rechaza, el fallo queda en Inicio (eliminar) o en la lista (renombrar).
 */
export function useListActions(listId: string): ListActions {
  const real = useIsRealSession();
  const data = useCurrentListData();
  const me = useCurrentMember();
  const list = useList(listId);
  const householdId = data.status === 'ready' ? data.householdId : undefined;

  const rename = useCallback(
    (name: string) => {
      if (real) {
        const clean = cleanListName(name);
        if (!householdId || !list || !clean || clean === list.name) return;
        trackWrite(renameListDocument(householdId, listId, clean), {
          kind: 'renameList',
          householdId,
          uid: me.id,
          list,
          name: clean,
        });
        return;
      }
      setState((s) => ({ ...s, lists: renameList(s.lists, listId, name) }));
    },
    [real, householdId, list, listId, me.id],
  );

  const remove = useCallback(() => {
    if (real) {
      if (!householdId || !list) return;
      trackWrite(setListDeleted(householdId, me.id, listId), {
        kind: 'deleteList',
        householdId,
        uid: me.id,
        list,
      });
      return;
    }
    setState((s) => ({ ...s, lists: deleteList(s.lists, listId) }));
  }, [real, householdId, list, listId, me.id]);

  return { rename, remove };
}

/**
 * La lista, si está eliminada (`38-lista-eliminada`): su nombre y quién la eliminó. Solo en la
 * sesión real; con los datos de ejemplo no hay otra persona que la elimine.
 */
export function useRemovedList(listId: string): { name: string; deletedBy?: string } | undefined {
  const real = useIsRealSession();
  const data = useCurrentListData();
  if (!real || data.status !== 'ready') return undefined;
  const list = data.lists.find((candidate) => candidate.id === listId);
  return list?.deleted ? { name: list.name, deletedBy: list.deletedBy } : undefined;
}

/**
 * Datos de quien agregó o tildó un ítem, para su avatar. En la sesión real salen de `miembros` de
 * todos los estados, así que quien ya salió del hogar sigue con su nombre y su color.
 */
export function useMemberLookup(): (memberId: string) => Member {
  const real = useIsRealSession();
  const data = useCurrentListData();
  return (memberId) =>
    real
      ? memberOrFallback(data.status === 'ready' ? data.members : [], memberId)
      : (mockHousehold.members.find((member) => member.id === memberId) ??
        mockHousehold.members[0]);
}

export type MyGroups = {
  status: 'loading' | 'ready' | 'error';
  groups: GroupSummary[];
  /** El grupo que se está viendo (`hogarActualId`). */
  currentId: string | null;
  /** Ya tiene el máximo de grupos activos: crear y unirse muestran `GROUP_LIMIT_MESSAGE`. */
  limitReached: boolean;
  limitMessage: string;
  retry: () => void;
};

type LoadedGroups = { attempt: number; groups?: GroupSummary[] };

/**
 * Los grupos de la persona para el panel `47` y la pantalla `48`. Se leen una vez al montar (no hay
 * listeners; la lectura se reutiliza un minuto) y el grupo actual usa sus datos en vivo. Con los
 * datos de ejemplo hay un solo grupo, el de ejemplo.
 */
/** Cuántos grupos archivados tiene (una lectura al abrir Sin grupo; 0 si no se pudo leer). */
export function useArchivedCount(enabled: boolean): number {
  const real = useIsRealSession();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!real || !enabled) return;
    let cancelled = false;
    loadGroups().then(
      (groups) => !cancelled && setCount(archivedCount(groups)),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [real, enabled]);
  return count;
}

export function useMyGroups(): MyGroups {
  const real = useIsRealSession();
  const session = useSession();
  const household = useHousehold();
  const lists = useLists();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<LoadedGroups>();
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!real) return;
    let cancelled = false;
    loadGroups(attempt > 0).then(
      (groups) => !cancelled && setLoaded({ attempt, groups }),
      () => !cancelled && setLoaded({ attempt }),
    );
    return () => {
      cancelled = true;
    };
  }, [real, attempt]);

  const currentId = session.status === 'signedIn' ? session.householdId : null;
  const live =
    household.id !== ''
      ? {
          memberCount: household.members.length,
          pendingCount: lists.reduce((sum, list) => sum + list.pendingCount, 0),
        }
      : undefined;

  if (!real) {
    const demo: GroupSummary = {
      id: 'demo',
      name: household.name,
      type: 'familia',
      archived: false,
      role: 'creator',
      ...live,
    };
    return {
      status: 'ready',
      groups: [demo],
      currentId: 'demo',
      limitReached: false,
      limitMessage: GROUP_LIMIT_MESSAGE,
      retry,
    };
  }
  const answered = loaded?.attempt === attempt ? loaded : undefined;
  // Mientras se actualiza se muestra lo último leído, si hay.
  const known = answered?.groups ?? peekGroups();
  const groups = known ? withLiveCounts(known, currentId, live) : [];
  const status = answered && !answered.groups && !known ? 'error' : known ? 'ready' : 'loading';
  return {
    status,
    groups,
    currentId,
    limitReached: reachedGroupLimit(groups),
    limitMessage: GROUP_LIMIT_MESSAGE,
    retry,
  };
}

/**
 * Pasa a otro grupo. Solo cambia `hogarActualId` (y marca `ultimoUso`): la raíz deja de leer el
 * grupo anterior y empieza a leer el nuevo. Es una escritura simple, así que funciona sin conexión;
 * si el servidor la rechaza no pasa nada (se queda donde estaba).
 */
export function useSwitchGroup(): (group: GroupSummary) => void {
  const real = useIsRealSession();
  const session = useSession();
  const currentId = session.status === 'signedIn' ? session.householdId : null;
  return useCallback(
    (group) => {
      if (!real || group.id === currentId) return;
      // `ultimoUso` cambia: lo leído de "mis grupos" ya no sirve para elegir el próximo grupo.
      invalidateGroups();
      switchToGroup(group.id, group.archived).catch(() => {});
    },
    [real, currentId],
  );
}

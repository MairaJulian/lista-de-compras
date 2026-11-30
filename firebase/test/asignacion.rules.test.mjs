// Etapa 11: quién se encarga de comprar cada ítem y color de avatar propio.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'changuito-rules-test',
    firestore: { rules, host: '127.0.0.1', port: 8080 },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

const H = 'hogar1';
const OTHER_H = 'hogar2';
const ago = (hours) => Timestamp.fromMillis(Date.now() - hours * 60 * 60 * 1000);

const dbOf = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());
const itemRef = (db, id = 'item1') => doc(db, 'hogares', H, 'items', id);
const memberRef = (db, uid) => doc(db, 'hogares', H, 'miembros', uid);

const member = (overrides = {}) => ({
  nombre: 'Persona',
  foto: null,
  colorAvatar: 'green',
  rol: 'miembro',
  estado: 'activo',
  desde: ago(24),
  hasta: null,
  invitacionId: null,
  invitadoPor: null,
  ...overrides,
});

const newItem = (overrides = {}) => ({
  listaId: 'lista1',
  nombre: 'Leche',
  comprado: false,
  agregadoPor: 'beto',
  agregadoEn: serverTimestamp(),
  borrado: false,
  ...overrides,
});

const storedItem = (overrides = {}) => newItem({ agregadoPor: 'ana', agregadoEn: ago(5), ...overrides });

/**
 * Ana (creadora), beto y cami activos; salio y quitada ya no; "otra" es de otro
 * grupo. `item1` sin encargado y `huerfano` asignado a quien salió.
 */
async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const hogar of [H, OTHER_H]) {
      await setDoc(doc(db, 'hogares', hogar), {
        nombre: 'Casa',
        creadoPor: 'ana',
        creadoEn: ago(500),
        invitacionActivaId: '',
        creadorActualId: 'ana',
      });
    }
    const members = {
      ana: { rol: 'creador' },
      beto: {},
      cami: {},
      salio: { estado: 'salio', hasta: ago(1) },
      quitada: { estado: 'quitado', hasta: ago(1) },
    };
    for (const [uid, overrides] of Object.entries(members)) {
      await setDoc(memberRef(db, uid), member({ nombre: uid, ...overrides }));
    }
    await setDoc(doc(db, 'hogares', OTHER_H, 'miembros', 'otra'), member({ nombre: 'otra' }));
    await setDoc(itemRef(db), storedItem());
    await setDoc(itemRef(db, 'huerfano'), storedItem({ asignadoA: 'salio' }));
  });
}

async function archive() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'hogares', H), {
      archivado: true,
      archivadoPor: 'ana',
      archivadoEn: ago(1),
    });
  });
}

const NOT_ACTIVE = ['salio', 'quitada', 'otra', 'nadie-con-ese-uid'];

describe('encargado: crear un ítem', () => {
  it('se puede crear sin el campo, vacío o con null', async () => {
    const db = dbOf('beto');
    await assertSucceeds(setDoc(itemRef(db, 'a'), newItem()));
    await assertSucceeds(setDoc(itemRef(db, 'b'), newItem({ asignadoA: '' })));
    await assertSucceeds(setDoc(itemRef(db, 'c'), newItem({ asignadoA: null })));
  });

  it('se puede crear asignado a uno mismo o a otro miembro activo', async () => {
    const db = dbOf('beto');
    for (const uid of ['beto', 'cami', 'ana']) {
      await assertSucceeds(setDoc(itemRef(db, uid), newItem({ asignadoA: uid })));
    }
  });

  it('no se puede crear asignado a quien no es miembro activo', async () => {
    const db = dbOf('beto');
    for (const uid of NOT_ACTIVE) {
      await assertFails(setDoc(itemRef(db, uid), newItem({ asignadoA: uid })));
    }
  });

  it('el encargado tiene que ser texto', async () => {
    for (const asignadoA of [1, true, ['cami']]) {
      await assertFails(setDoc(itemRef(dbOf('beto'), 'x'), newItem({ asignadoA })));
    }
  });
});

describe('encargado: asignar, cambiar y quitar', () => {
  it('cualquier miembro activo asigna a cualquiera, cambia y quita', async () => {
    await assertSucceeds(updateDoc(itemRef(dbOf('beto')), { asignadoA: 'cami' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('cami')), { asignadoA: 'ana' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('beto')), { asignadoA: '' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('beto')), { asignadoA: 'beto' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('ana')), { asignadoA: null }));
    await assertSucceeds(updateDoc(itemRef(dbOf('ana')), { asignadoA: 'beto' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('ana')), { asignadoA: deleteField() }));
  });

  it('no se asigna a quien no es miembro activo', async () => {
    for (const asignadoA of NOT_ACTIVE) {
      await assertFails(updateDoc(itemRef(dbOf('beto')), { asignadoA }));
    }
  });

  it('quien no es miembro activo no asigna', async () => {
    for (const uid of ['salio', 'quitada', 'otra', null]) {
      await assertFails(updateDoc(itemRef(dbOf(uid)), { asignadoA: 'cami' }));
    }
  });

  it('un ítem asignado a quien se fue se puede editar, tildar y borrar', async () => {
    const ref = itemRef(dbOf('beto'), 'huerfano');
    await assertSucceeds(updateDoc(ref, { nombre: 'Leche descremada' }));
    await assertSucceeds(updateDoc(ref, { comprado: true, tildadoPor: 'beto', tildadoEn: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { borrado: true, borradoPor: 'beto', borradoEn: serverTimestamp() }));
  });

  it('ese ítem se puede reasignar o dejar sin encargado', async () => {
    await assertSucceeds(updateDoc(itemRef(dbOf('beto'), 'huerfano'), { asignadoA: 'cami' }));
    await assertSucceeds(updateDoc(itemRef(dbOf('beto'), 'huerfano'), { asignadoA: '' }));
  });

  it('quien no se encarga igual puede tildar el ítem', async () => {
    await assertSucceeds(updateDoc(itemRef(dbOf('beto')), { asignadoA: 'cami' }));
    await assertSucceeds(
      updateDoc(itemRef(dbOf('ana')), { comprado: true, tildadoPor: 'ana', tildadoEn: serverTimestamp() }),
    );
  });

  it('en un grupo archivado no se asigna', async () => {
    await archive();
    await assertFails(updateDoc(itemRef(dbOf('ana')), { asignadoA: 'cami' }));
  });
});

describe('color de avatar propio', () => {
  const PALETTE = ['green', 'amber', 'blue', 'violet', 'pink', 'teal', 'peach', 'lime', 'sand'];

  it('cada persona elige cualquiera de los nueve colores', async () => {
    for (const colorAvatar of [...PALETTE.slice(1), PALETTE[0]]) {
      await assertSucceeds(updateDoc(memberRef(dbOf('beto'), 'beto'), { colorAvatar }));
    }
  });

  it('puede repetir el color de otra persona', async () => {
    await assertSucceeds(updateDoc(memberRef(dbOf('beto'), 'beto'), { colorAvatar: 'violet' }));
    await assertSucceeds(updateDoc(memberRef(dbOf('cami'), 'cami'), { colorAvatar: 'violet' }));
  });

  it('un color fuera de la paleta se rechaza', async () => {
    for (const colorAvatar of ['neutral', '#FF0000', '', null, 3]) {
      await assertFails(updateDoc(memberRef(dbOf('beto'), 'beto'), { colorAvatar }));
    }
  });

  it('nadie cambia el color de otra persona, tampoco quien creó el grupo', async () => {
    await assertFails(updateDoc(memberRef(dbOf('beto'), 'cami'), { colorAvatar: 'pink' }));
    await assertFails(updateDoc(memberRef(dbOf('ana'), 'cami'), { colorAvatar: 'pink' }));
  });

  it('quien salió o fue quitado no cambia su color', async () => {
    for (const uid of ['salio', 'quitada']) {
      await assertFails(updateDoc(memberRef(dbOf(uid), uid), { colorAvatar: 'pink' }));
    }
  });

  it('no sirve para cambiar el rol a la vez', async () => {
    await assertFails(updateDoc(memberRef(dbOf('beto'), 'beto'), { colorAvatar: 'pink', rol: 'creador' }));
  });

  it('en un grupo archivado no se cambia', async () => {
    await archive();
    await assertFails(updateDoc(memberRef(dbOf('beto'), 'beto'), { colorAvatar: 'pink' }));
  });
});

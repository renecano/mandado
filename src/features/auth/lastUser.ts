import * as SecureStore from 'expo-secure-store';

// Permite abrir la app sin conexión aunque Supabase no pueda refrescar el token:
// la lista vive en SQLite local y no necesita red para leerse ni editarse.
const LAST_USER = 'mandado.lastUser';
const DB_OWNER = 'mandado.dbOwner';

export const loadLastUser = () => SecureStore.getItemAsync(LAST_USER);
export const saveLastUser = (id: string) => SecureStore.setItemAsync(LAST_USER, id);
export const clearLastUser = () => SecureStore.deleteItemAsync(LAST_USER);

/** Dueño de los datos que hay en la base local (para no mezclar usuarios en un mismo dispositivo). */
export const loadDbOwner = () => SecureStore.getItemAsync(DB_OWNER);
export const saveDbOwner = (id: string) => SecureStore.setItemAsync(DB_OWNER, id);
export const clearDbOwner = () => SecureStore.deleteItemAsync(DB_OWNER);

// expo-secure-store no existe en web. En la demo nada sobrevive a recargar la página, a propósito.
const values = new Map<string, string>();

export const getItemAsync = async (key: string) => values.get(key) ?? null;
export const setItemAsync = async (key: string, value: string) => void values.set(key, value);
export const deleteItemAsync = async (key: string) => void values.delete(key);

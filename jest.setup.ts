import { configure } from '@testing-library/react-native';

// El límite por defecto (1 s) de findBy* y waitFor se agota cuando el equipo va justo de memoria
// o la caché de transformación está fría. Un tiempo mayor no hace más lentas las pruebas que
// pasan: la espera termina en cuanto se cumple la condición. Ver docs/TESTING.md.
configure({ asyncUtilTimeout: 5000 });

// Revisión estática de accesibilidad: lo que se puede verificar leyendo el código de todas las pantallas y componentes.
// (El contraste y el área táctil mínima tienen su prueba en src/lib/__tests__/theme.test.ts.)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';

const root = join(__dirname, '..', '..');

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== '__tests__' && name !== '__fixtures__') files(p, out);
    } else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}
const src = files(join(root, 'src'));
const rel = (p: string) => relative(root, p).replaceAll('\\', '/');
const line = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** Etiquetas JSX de apertura de un componente: `<Pressable ...>`. */
function openings(text: string, tag: string): { attrs: string; at: number }[] {
  const out: { attrs: string; at: number }[] = [];
  const re = new RegExp(`<${tag}\\b([\\s\\S]*?)>(?=\\s*[<{\\n])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ attrs: m[1] ?? '', at: m.index });
  return out;
}

describe('accesibilidad (revisión estática)', () => {
  it('todo Pressable declara su rol', () => {
    const bad: string[] = [];
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      for (const o of openings(text, 'Pressable')) {
        if (!/accessibilityRole|role=/.test(o.attrs)) bad.push(`${rel(f)}:${line(text, o.at)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('todo Pressable sin texto propio tiene accessibilityLabel', () => {
    const bad: string[] = [];
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      const re = /<Pressable\b([\s\S]*?)>([\s\S]*?)<\/Pressable>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const hasLabel = /accessibilityLabel/.test(m[1] ?? '');
        const hasText = /<Text\b/.test(m[2] ?? '');
        if (!hasLabel && !hasText) bad.push(`${rel(f)}:${line(text, m.index)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('todo TextInput tiene accessibilityLabel (el placeholder no es etiqueta)', () => {
    const bad: string[] = [];
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      for (const o of openings(text, 'TextInput')) {
        if (!/accessibilityLabel/.test(o.attrs)) bad.push(`${rel(f)}:${line(text, o.at)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('cada pantalla con texto marca su título con rol de encabezado', () => {
    const screens = src.filter(
      (f) => rel(f).startsWith('src/app/') && !/_layout|\+not-found/.test(f),
    );
    const bad = screens
      .filter((f) => {
        const text = readFileSync(f, 'utf8');
        // `Header` y `SectionTitle` (src/components/Header.tsx) ya ponen el rol.
        return (
          /<Text\b/.test(text) && !/accessibilityRole="header"|role="heading"|<Header\b/.test(text)
        );
      })
      .map(rel);
    assert.deepEqual(bad, []);
  });

  it('ningún Text desactiva el escalado de la fuente del sistema', () => {
    const bad = src
      .filter((f) => /allowFontScaling=\{false\}/.test(readFileSync(f, 'utf8')))
      .map(rel);
    assert.deepEqual(bad, []);
  });

  it('los interruptores (Switch) tienen etiqueta', () => {
    const bad: string[] = [];
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      for (const o of openings(text, 'Switch')) {
        if (!/accessibilityLabel/.test(o.attrs)) bad.push(`${rel(f)}:${line(text, o.at)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('el teclado no tapa los campos: KeyboardAvoidingView usa padding también en Android (pantalla de borde a borde)', () => {
    const bad: string[] = [];
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      for (const o of openings(text, 'KeyboardAvoidingView')) {
        if (!/behavior="padding"/.test(o.attrs)) bad.push(`${rel(f)}:${line(text, o.at)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});

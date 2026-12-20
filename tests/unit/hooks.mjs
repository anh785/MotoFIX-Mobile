import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'expo-location') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,export const Accuracy={High:4,Balanced:3};export default {Accuracy};',
    };
  }
  if (specifier === 'react-native') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,export const Platform={OS:"android",select:(o)=>o.android??o.default};export default {Platform};',
    };
  }
  if (specifier.startsWith('@/')) {
    const target = path.join(SRC_ROOT, specifier.slice(2));
    const withExt = target.endsWith('.ts') || target.endsWith('.tsx') ? target : `${target}.ts`;
    return {
      shortCircuit: true,
      url: pathToFileURL(withExt).href,
    };
  }
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !specifier.endsWith('.ts') &&
    !specifier.endsWith('.tsx') &&
    !specifier.endsWith('.mjs') &&
    !specifier.endsWith('.js') &&
    context.parentURL?.startsWith('file://')
  ) {
    const resolved = new URL(`${specifier}.ts`, context.parentURL);
    return {
      shortCircuit: true,
      url: resolved.href,
    };
  }
  return nextResolve(specifier, context);
}

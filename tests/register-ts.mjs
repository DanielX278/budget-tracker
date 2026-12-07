import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const projectSrcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const subPath = specifier.slice(2);
      const baseTarget = path.join(projectSrcDir, subPath);
      const tsTarget = baseTarget.endsWith('.ts') ? baseTarget : `${baseTarget}.ts`;
      if (existsSync(tsTarget)) {
        return nextResolve(pathToFileURL(tsTarget).href, context);
      }
      const tsxTarget = baseTarget.endsWith('.tsx') ? baseTarget : `${baseTarget}.tsx`;
      if (existsSync(tsxTarget)) {
        return nextResolve(pathToFileURL(tsxTarget).href, context);
      }
    }

    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
      const candidateUrl = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidateUrl))) {
        return nextResolve(`${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

import { ManifestError, UsageError } from './errors.js';
import { sanitizeText } from './text.js';

/**
 * Devolve os scopes pedidos e suas dependências, cada um uma vez, dependências primeiro.
 * `graph` é um Map nome -> { requires: string[] }.
 */
export function resolveScopes(graph, requested) {
  const unknown = requested.filter((name) => !graph.has(name));
  if (unknown.length > 0) {
    throw new UsageError(
      `scope inexistente: ${unknown.map(sanitizeText).join(', ')}. Disponíveis: ${[...graph.keys()].join(', ')}`,
    );
  }

  const ordered = [];
  const done = new Set();
  const visiting = [];

  const visit = (name) => {
    if (done.has(name)) return;
    if (visiting.includes(name)) {
      throw new ManifestError(`dependência circular: ${[...visiting, name].join(' -> ')}`);
    }
    visiting.push(name);
    for (const dependency of graph.get(name)?.requires ?? []) {
      if (graph.has(dependency)) visit(dependency);
    }
    visiting.pop();
    done.add(name);
    ordered.push(name);
  };

  requested.forEach(visit);
  return ordered;
}

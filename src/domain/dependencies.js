import { DependencyError, ManifestError, UsageError } from './errors.js';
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

/** Scopes que exigem `name`, direta ou transitivamente. `graph` como em `resolveScopes`. */
export function findDependents(graph, name) {
  const found = new Set([name]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [other, { requires }] of graph) {
      if (!found.has(other) && requires.some((dependency) => found.has(dependency))) {
        found.add(other);
        grew = true;
      }
    }
  }
  found.delete(name);
  return [...found];
}

/** Scopes a remover, dependentes primeiro. Sem `cascade`, um scope exigido não sai. */
export function planRemoval(graph, name, cascade) {
  const dependents = findDependents(graph, name);
  if (dependents.length > 0 && !cascade) {
    throw new DependencyError(
      `${name} é exigido por: ${dependents.join(', ')}. Remova-os antes ou use --cascade`,
    );
  }
  const removed = new Set([name, ...dependents]);
  return resolveScopes(graph, [...removed])
    .filter((scope) => removed.has(scope))
    .reverse();
}

/** Scopes a atualizar: os pedidos, ou todos os instalados. Todos precisam estar no lock. */
export function installedTargets(lock, requested) {
  const missing = requested.filter((name) => !Object.hasOwn(lock.scopes, name));
  if (missing.length > 0) {
    const names = missing.map(sanitizeText).join(' ');
    throw new UsageError(`scope não instalado: ${names}. Use \`zhinan install ${names}\``);
  }
  return requested.length > 0 ? requested : Object.keys(lock.scopes);
}

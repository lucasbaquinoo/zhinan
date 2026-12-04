// Erros tipados (ARQ-004): a borda traduz `ZhinanError` em mensagem sem stack trace.
export class ZhinanError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

export class UsageError extends ZhinanError {}
export class ManifestError extends ZhinanError {}
export class SourceError extends ZhinanError {}
export class PathError extends ZhinanError {}
export class LockError extends ZhinanError {}
export class ClaudeBlockError extends ZhinanError {}
export class DestinationError extends ZhinanError {}
export class ConflictError extends ZhinanError {}
export class CancelledError extends ZhinanError {}
export class DependencyError extends ZhinanError {}

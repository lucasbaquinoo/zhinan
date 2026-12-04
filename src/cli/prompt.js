import { createInterface } from 'node:readline';

/** `ask` devolve a linha digitada, ou null em Ctrl+C ou fim da entrada. */
export function createPrompter(input, output) {
  let lines = null;
  let reader = null;
  return {
    async ask(question) {
      if (reader === null) {
        reader = createInterface({ input, output, terminal: Boolean(input.isTTY) });
        reader.on('SIGINT', () => reader.close());
        lines = reader[Symbol.asyncIterator]();
      }
      // Em um terminal, o readline precisa conhecer a pergunta para redesenhar a linha.
      if (input.isTTY) {
        reader.setPrompt(question);
        reader.prompt();
      } else output.write(question);
      const { value, done } = await lines.next();
      return done ? null : value;
    },
    close() {
      reader?.close();
    },
  };
}

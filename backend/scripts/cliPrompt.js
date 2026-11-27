import readline from "readline";
import { Writable } from "stream";

/**
 * Creates a readline prompt helper supporting masked input on interactive TTYs
 * and buffered line-by-line reading when stdin is piped.
 */
export function createPromptSession() {
  let muted = false;
  const mutableStdout = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk, encoding);
      }
      callback();
    },
  });

  const isInteractive = Boolean(process.stdin.isTTY);
  const rl = readline.createInterface({
    input: process.stdin,
    output: mutableStdout,
    terminal: isInteractive,
  });

  const bufferedLines = [];
  const lineWaiters = [];
  let stdinClosed = false;

  if (!isInteractive) {
    rl.on("line", (line) => {
      if (lineWaiters.length > 0) {
        const waiter = lineWaiters.shift();
        waiter.resolve(line);
      } else {
        bufferedLines.push(line);
      }
    });
    rl.on("close", () => {
      stdinClosed = true;
      while (lineWaiters.length > 0) {
        const waiter = lineWaiters.shift();
        waiter.reject(new Error("Input stream closed before completing prompt"));
      }
    });
  }

  function promptInput(questionText, mask = false) {
    if (!isInteractive) {
      process.stdout.write(questionText);
      if (bufferedLines.length > 0) {
        return Promise.resolve(bufferedLines.shift());
      }
      if (stdinClosed) {
        return Promise.reject(new Error("Input stream closed before completing prompt"));
      }
      return new Promise((resolve, reject) => {
        lineWaiters.push({ resolve, reject });
      });
    }

    return new Promise((resolve, reject) => {
      const onClose = () => reject(new Error("Input stream closed before completing prompt"));
      rl.once("close", onClose);

      if (mask) {
        muted = false;
        process.stdout.write(questionText);
        muted = true;
        rl.question("", (answer) => {
          rl.removeListener("close", onClose);
          muted = false;
          process.stdout.write("\n");
          resolve(answer);
        });
      } else {
        muted = false;
        rl.question(questionText, (answer) => {
          rl.removeListener("close", onClose);
          resolve(answer);
        });
      }
    });
  }

  return {
    promptInput,
    close: () => rl.close(),
  };
}

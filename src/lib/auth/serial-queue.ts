// A one-at-a-time queue (docs/plans/login-plan.md A): scrypt needs 32 MiB per call, so concurrent guesses must wait in line
// instead of each taking memory, and a long line is refused at once (AuthBusyError -> 503) instead of growing.
import { AuthBusyError } from "./errors";

export type SerialQueue = {
  run<T>(task: () => Promise<T>): Promise<T>;
  /** tasks waiting behind the running one */
  waiting(): number;
};

export function createSerialQueue({ maxWaiting }: { maxWaiting: number }): SerialQueue {
  let busy = false;
  const line: Array<() => void> = [];

  const next = () => {
    const start = line.shift();
    if (start) start();
    else busy = false;
  };

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      if (busy && line.length >= maxWaiting) return Promise.reject(new AuthBusyError());
      return new Promise<T>((resolve, reject) => {
        const start = () => {
          Promise.resolve().then(task).then(resolve, reject).finally(next);
        };
        if (busy) line.push(start);
        else {
          busy = true;
          start();
        }
      });
    },
    waiting: () => line.length,
  };
}

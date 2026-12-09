import { useOnError } from '@refinedev/core';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { App } from 'antd';
import { useMemo, useState } from 'react';
import { requestText } from './request-copy';
import { signedOutText } from '../components/re-login-modal';
import { useStepUp } from '../components/step-up-modal';
import { describeProblem, type ApiProblem } from './api-problem';
import { isReloginCode, requestRelogin } from './relogin-request';
import { showWarnings, warningsOf } from './write-warnings';

export interface ApiMutationOptions<V, D> {
  call: (values: V) => Promise<D>;
  successText?: string | ((data: D, values: V) => string);
  invalidate?: QueryKey[] | ((data: D, values: V) => QueryKey[]);
  stepUp?: boolean | ((values: V) => boolean);
  /** Default true: failures show as a toast. Screens with an inline error pass false and render `problem.text`. */
  toastErrors?: boolean;
  messages?: Record<string, string>;
  /** After an unknown outcome (offline, timeout, conflict): return the saved record if the write landed, else undefined. */
  reconcile?: (values: V, problem: ApiProblem) => Promise<D | undefined>;
  onSuccess?: (data: D, values: V) => unknown;
  /** After a failure, once any toast is shown: for screens that react to a specific code or put `problem.error.errors` on a field. */
  onError?: (problem: ApiProblem, values: V) => unknown;
}

export interface ApiMutation<V, D> {
  /** Never throws: resolves the data, or null after a failure (see `problem`). */
  run: (values: V) => Promise<D | null>;
  busy: boolean;
  problem: ApiProblem | null;
  clearProblem: () => void;
}

const isSessionLost = (error: unknown): boolean => describeProblem(error).kind === 'signed-out';

/** Like describeProblem, but a lost session reads as the Vietnamese reason, never the server's English sentence. */
function problemOf(error: unknown, messages?: Record<string, string>): ApiProblem {
  const problem = describeProblem(error, messages);
  return problem.kind === 'signed-out' && !messages?.[problem.code] ? { ...problem, text: signedOutText(problem.code) } : problem;
}

/** One write path for custom screens: step-up, re-login with retry, unknown-outcome reconcile, toasts, invalidation. */
export function useApiMutation<V, D>(options: ApiMutationOptions<V, D>): ApiMutation<V, D> {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const runWithStepUp = useStepUp();
  const { mutate: reportError } = useOnError();
  // Own flag: stays true through invalidation and onSuccess (no double-submit window) and survives clearProblem().
  const [running, setRunning] = useState(false);

  const mutation = useMutation<{ data: D; landed: boolean }, unknown, V>({
    networkMode: 'always',
    retry: 0,
    mutationFn: async (values) => {
      const useStepUpFor = typeof options.stepUp === 'function' ? options.stepUp(values) : options.stepUp === true;
      const attempt = () => (useStepUpFor ? runWithStepUp(() => options.call(values)) : options.call(values));
      try {
        try {
          return { data: await attempt(), landed: false };
        } catch (error) {
          if (!isSessionLost(error)) throw error;
          const code = describeProblem(error).code;
          if (!isReloginCode(code)) {
            reportError(error); // ACCOUNT_DISABLED and friends: Refine signs out and goes to /login.
            throw error;
          }
          if (!(await requestRelogin(code))) throw error;
          return { data: await attempt(), landed: false };
        }
      } catch (error) {
        const problem = problemOf(error, options.messages);
        if (!options.reconcile || !['offline', 'timeout', 'conflict'].includes(problem.kind)) throw error;
        const landed = await options.reconcile(values, problem).catch(() => undefined);
        if (landed === undefined) throw error;
        return { data: landed, landed: true };
      }
    },
  });

  const problem = useMemo(() => (mutation.isError ? problemOf(mutation.error, options.messages) : null), [mutation.isError, mutation.error, options.messages]);

  const run = async (values: V): Promise<D | null> => {
    setRunning(true);
    try {
      let result: { data: D; landed: boolean };
      try {
        result = await mutation.mutateAsync(values);
      } catch (error) {
        const failure = problemOf(error, options.messages);
        if (options.toastErrors !== false) void message.error(failure.text);
        try {
          await options.onError?.(failure, values);
        } catch (callbackError) {
          console.error('useApiMutation: onError callback failed', callbackError);
        }
        return null;
      }
      const { data, landed } = result;
      try {
        const text = landed ? requestText().landed : typeof options.successText === 'function' ? options.successText(data, values) : options.successText;
        if (text) void message.success(text);
        showWarnings(message, warningsOf(data));
        const keys = typeof options.invalidate === 'function' ? options.invalidate(data, values) : (options.invalidate ?? []);
        await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
        await options.onSuccess?.(data, values);
      } catch (error) {
        // The write already landed; a failing refresh or callback must not turn it into a failure.
        console.error('useApiMutation: after-success step failed', error);
      }
      return data;
    } finally {
      setRunning(false);
    }
  };

  return { run, busy: running, problem, clearProblem: mutation.reset };
}

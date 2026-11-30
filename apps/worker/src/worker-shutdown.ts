export interface NamedStop {
  name: string;
  stop: () => Promise<void>;
}

export interface StopReport {
  stopped: string[];
  /** Stops that rejected; the rest still ran. */
  failed: { name: string; error: unknown }[];
  /** Stops still running when the deadline passed. */
  pending: string[];
}

/** Runs every stop in parallel; one failing or hanging stop never blocks the others, and the call ends by the deadline. */
export async function stopAll(stops: NamedStop[], deadlineMs: number): Promise<StopReport> {
  const report: StopReport = { stopped: [], failed: [], pending: [] };
  const running = new Set(stops.map((entry) => entry.name));
  const settled = Promise.allSettled(
    stops.map(async ({ name, stop }) => {
      try {
        await stop();
        report.stopped.push(name);
      } catch (error) {
        report.failed.push({ name, error });
      } finally {
        running.delete(name);
      }
    }),
  );
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, deadlineMs);
  });
  await Promise.race([settled, deadline]);
  clearTimeout(timer);
  report.pending = [...running];
  return report;
}

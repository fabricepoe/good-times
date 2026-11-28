import { useFetcher } from "react-router";

import { StopIcon } from "~/components/icons";
import { colorDot } from "~/lib/colors";
import { formatElapsed } from "~/lib/format";
import { useNow } from "~/lib/use-now";

export type RunningEntry = {
  id: string;
  durationMinutes: number;
  timerStartedAt: number;
  projectName: string;
  clientName: string;
  color: string;
};

/** Schwebende Anzeige des laufenden Timers, auf allen Seiten sichtbar. */
export function RunningTimer({ entry }: { entry: RunningEntry }) {
  const fetcher = useFetcher();
  const now = useNow(true);
  const stopping = fetcher.state !== "idle";
  const totalMs = entry.durationMinutes * 60_000 + (now - entry.timerStartedAt);

  return (
    <div className="material-menu fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 py-2 pr-2 pl-4">
      <span className="relative flex size-2.5">
        <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 ${colorDot(entry.color)}`} />
        <span className={`relative inline-flex size-2.5 rounded-full ${colorDot(entry.color)}`} />
      </span>
      <div className="min-w-0">
        <div className="text-label-14 max-w-56 truncate font-medium">{entry.projectName}</div>
        <div className="text-label-12 max-w-56 truncate text-gray-900">{entry.clientName}</div>
      </div>
      <span className="text-label-14-mono tabular-nums" suppressHydrationWarning>
        {formatElapsed(totalMs)}
      </span>
      <fetcher.Form method="post" action="/?index">
        <input type="hidden" name="intent" value="stop-timer" />
        <input type="hidden" name="id" value={entry.id} />
        <button
          type="submit"
          disabled={stopping}
          className="text-button-14 flex h-8 items-center gap-1.5 rounded-base bg-red-700 px-3 text-white hover:bg-red-800 disabled:opacity-60"
        >
          <StopIcon size={12} />
          Stopp
        </button>
      </fetcher.Form>
    </div>
  );
}

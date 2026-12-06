import { Logo } from "./Logo";
import { Spinner } from "./ui";

export function Splash({ label }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas">
      <div className="flex flex-col items-center gap-4">
        <Logo markClassName="h-10 w-10" />
        <div className="flex items-center gap-2 text-xs text-muted">
          <Spinner />
          {label ?? "Loading"}
        </div>
      </div>
    </div>
  );
}

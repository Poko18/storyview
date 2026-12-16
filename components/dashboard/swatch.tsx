import { HourglassIcon, LoaderCircleIcon, MessageCircleQuestionIcon } from "lucide-react";
import { agentStates } from "./data";

function Swatch({ className, square }: { className: string; square?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 ${square ? "size-2.5 rounded-xs" : "size-2 rounded-full"} ${className}`}
    />
  );
}

function AgentMark({ state }: { state: string }) {
  if (state === "working") return <LoaderCircleIcon aria-hidden="true" className="size-3 shrink-0 animate-spin text-lilac" />;
  if (state === "background") return <HourglassIcon aria-hidden="true" className="size-3 shrink-0 text-lilac" />;
  if (state === "asking") return <MessageCircleQuestionIcon aria-hidden="true" className="size-3.5 shrink-0 text-sun" />;
  return <Swatch className={agentStates[state].swatch} />;
}

export { AgentMark, Swatch };

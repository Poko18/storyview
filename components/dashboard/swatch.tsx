import { BotIcon, HourglassIcon, LoaderCircleIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useId } from "react";
import { agentStates } from "./data";
import { providerOf, providers, type Provider } from "./providers";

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

function ProviderMark({ provider, className = "size-4" }: { provider: Provider; className?: string }) {
  const id = useId();
  const { viewBox, mark, color, gradient } = providers[provider];
  return (
    <svg aria-hidden="true" viewBox={viewBox} className={`shrink-0 ${className} ${color}`}>
      {gradient && (
        <defs>
          <linearGradient id={id} x1="0.08" y1="1" x2="0.88" y2="0" gradientUnits="objectBoundingBox">
            <stop offset="0%" data-slot="antigravity-stop-1" />
            <stop offset="55%" data-slot="antigravity-stop-1" />
            <stop offset="72%" data-slot="antigravity-stop-2" />
            <stop offset="86%" data-slot="antigravity-stop-3" />
            <stop offset="100%" data-slot="antigravity-stop-4" />
          </linearGradient>
        </defs>
      )}
      <path d={mark} fill={gradient ? `url(#${id})` : "currentColor"} />
    </svg>
  );
}

function AgentIcon({ agent, className = "size-4" }: { agent?: string; className?: string }) {
  const provider = providerOf(agent);
  if (!provider) return <BotIcon aria-hidden="true" className={`shrink-0 ${className}`} />;
  return <ProviderMark provider={provider} className={className} />;
}

export { AgentIcon, AgentMark, ProviderMark, Swatch };

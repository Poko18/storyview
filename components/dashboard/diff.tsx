import { parse } from "@/lib/diff";

const tints = { hunk: "bg-ink-800 text-subtle-foreground", added: "bg-mint/10", removed: "bg-coral/10", same: "" };

function Diff({ patch }: { patch: string }) {
  return (
    <div className="overflow-x-auto font-mono text-sm leading-6">
      <table className="w-full border-collapse">
        <tbody>
          {parse(patch).map((line, index) => (
            <tr key={index} className={tints[line.kind]}>
              <td className="w-12 px-2 text-right text-subtle-foreground select-none">{line.before}</td>
              <td className="w-12 px-2 text-right text-subtle-foreground select-none">{line.after}</td>
              <td className="px-4 whitespace-pre">{line.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { Diff, tints };

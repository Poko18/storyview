"use client";

import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef } from "react";
import { resizeTerminal, typeInto } from "@/app/actions";
import type { Target } from "@/lib/agents";

// The agent's own terminal: Claude Code as it draws itself on the server, and what you type goes to it.
// `live` changes when a session opens, so its terminal learns the size of this one.
function Terminal({ pull, live }: { pull: Target; live: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const size = useRef<() => void>(undefined);

  useEffect(() => {
    let closed = false;
    let close = () => {};
    // The terminal needs the browser, so it is loaded here, not with the page on the server.
    void Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]).then(
      ([{ Terminal: Screen }, { FitAddon }]) => {
        if (closed || !box.current) return;
        const element = box.current;
        const readTheme = () => {
          const css = getComputedStyle(element);
          const color = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
          return {
            background: color("ink-950"),
            foreground: color("foreground"),
            cursor: color("lilac"),
            selectionBackground: color("ink-600"),
          };
        };
        const screen = new Screen({
          fontFamily: getComputedStyle(element).getPropertyValue("--font-mono").trim() || "monospace",
          fontSize: 13,
          cursorBlink: true,
          scrollback: 10_000,
          theme: readTheme(),
        });
        const fit = new FitAddon();
        screen.loadAddon(fit);
        screen.open(element);
        fit.fit();
        size.current = () => void resizeTerminal(pull, screen.cols, screen.rows).catch(() => {});
        size.current();

        const source = new EventSource(`/api/terminal/${pull.owner}/${pull.repository}/${pull.number}`);
        source.onmessage = (event) => screen.write(JSON.parse(event.data));
        const typed = screen.onData((text) => void typeInto(pull, text).catch(() => {}));
        const sized = screen.onResize(() => size.current?.());
        const watch = new ResizeObserver(() => fit.fit());
        watch.observe(element);
        const palette = new MutationObserver(() => {
          screen.options.theme = readTheme();
        });
        palette.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
        close = () => {
          source.close();
          typed.dispose();
          sized.dispose();
          watch.disconnect();
          palette.disconnect();
          screen.dispose();
        };
      },
    );
    return () => {
      closed = true;
      close();
    };
    // The pull request of a page never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (live) size.current?.();
  }, [live]);

  // The inner box has no padding: the terminal measures it to know how many rows fit.
  return (
    <div data-slot="terminal" role="group" aria-label="Agent terminal">
      <div ref={box} className="size-full" />
    </div>
  );
}

export { Terminal };

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkHtmlImages, shown } from "@/lib/images";

// GitHub-flavored markdown, as text only: HTML inside it is not run. An image GitHub keeps is shown through
// this app; any other is a link, because loading it tells its host whatever the writer put in its address.
// `original` is the line a comment sits on, which a ```suggestion block proposes to replace.
// Memoized: a page that redraws as the agent works parses each text once, not on every redraw.
const Markdown = memo(function Markdown({ text, original }: { text: string; original?: string }) {
  return (
    <div data-slot="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkHtmlImages]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          img: ({ src, alt }) => {
            const href = typeof src === "string" ? src : undefined;
            const local = href && shown(href);
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the app's own route, as fetched */}
                {local ? <img src={local} alt={alt ?? ""} loading="lazy" /> : alt || "image"}
              </a>
            );
          },
          pre: ({ children }) => children,
          code: ({ className, children }) => {
            const code = String(children);
            if (!className && !code.endsWith("\n")) return <code>{children}</code>;
            if (className !== "language-suggestion") return <pre>{code}</pre>;
            return (
              <figure data-slot="suggestion">
                <figcaption>Suggested change</figcaption>
                {original !== undefined && (
                  <pre className="bg-coral/10">
                    {original
                      .split("\n")
                      .map((line) => `- ${line}`)
                      .join("\n")}
                  </pre>
                )}
                <pre className="bg-mint/10">
                  {code
                    .replace(/\n$/, "")
                    .split("\n")
                    .map((line) => `+ ${line}`)
                    .join("\n")}
                </pre>
              </figure>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

export { Markdown };

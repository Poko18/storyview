import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// GitHub-flavored markdown, as text only: HTML inside it is not run, and an image is a link, because
// loading one tells its host whatever the writer put in its address.
// `original` is the line a comment sits on, which a ```suggestion block proposes to replace.
function Markdown({ text, original }: { text: string; original?: string }) {
  return (
    <div data-slot="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          img: ({ src, alt }) => (
            <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer">
              {alt || "image"}
            </a>
          ),
          pre: ({ children }) => children,
          code: ({ className, children }) => {
            const code = String(children);
            if (!className && !code.endsWith("\n")) return <code>{children}</code>;
            if (className !== "language-suggestion") return <pre>{code}</pre>;
            return (
              <figure data-slot="suggestion">
                <figcaption>Suggested change</figcaption>
                {original !== undefined && <pre className="bg-coral/10">- {original}</pre>}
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
}

export { Markdown };

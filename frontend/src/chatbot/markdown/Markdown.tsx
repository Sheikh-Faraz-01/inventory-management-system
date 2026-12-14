import { isValidElement, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { copyText } from "../utils";
import { Icon } from "../ui/Icons";

type MarkdownProps = {
  content: string;
  copyLabel: string;
  copiedLabel: string;
};

function toPlainText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(toPlainText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return toPlainText(node.props.children);
  }
  return "";
}

function languageOf(children: ReactNode): string | undefined {
  const child = Array.isArray(children)
    ? children.find((item) => isValidElement(item))
    : isValidElement(children)
      ? children
      : null;
  if (!child) return undefined;
  const className = (child.props as { className?: string }).className ?? "";
  const match = /language-([\w-]+)/.exec(className);
  return match?.[1];
}

function safeHref(href?: string): string | undefined {
  if (!href) return undefined;
  try {
    const base =
      typeof window === "undefined" ? "https://localhost/" : window.location.href;
    const url = new URL(href, base);
    if (["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) return href;
  } catch {
    return undefined;
  }
  return undefined;
}

function CodeBlock({
  children,
  copyLabel,
  copiedLabel,
}: {
  children?: ReactNode;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const code = toPlainText(children);
  const language = languageOf(children);

  const handleCopy = async () => {
    const ok = await copyText(code);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="cb-code">
      <div className="cb-code-header">
        <span>{language || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="cb-code-copy"
          aria-label={copied ? copiedLabel : copyLabel}
        >
          <Icon name={copied ? "check" : "copy"} className="size-3.5" />
          <span>{copied ? copiedLabel : copyLabel}</span>
        </button>
      </div>
      <pre className="cb-pre cb-scroll">{children}</pre>
    </div>
  );
}

/**
 * Safe markdown renderer. Raw HTML is intentionally not enabled; links are
 * restricted to http(s), mail, and telephone protocols.
 */
export function Markdown({ content, copyLabel, copiedLabel }: MarkdownProps) {
  const components: Components = {
    a({ href, children }) {
      const safe = safeHref(href);
      if (!safe) return <span>{children}</span>;
      return (
        <a href={safe} target="_blank" rel="noreferrer noopener">
          {children}
        </a>
      );
    },
    pre({ children }) {
      return (
        <CodeBlock copyLabel={copyLabel} copiedLabel={copiedLabel}>
          {children}
        </CodeBlock>
      );
    },
    table({ children }) {
      return (
        <div className="cb-table-wrap cb-scroll">
          <table>{children}</table>
        </div>
      );
    },
    img({ src, alt }) {
      if (typeof src !== "string") return null;
      return <img src={src} alt={alt ?? ""} loading="lazy" />;
    },
  };

  return (
    <div className="cb-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "../../lib/utils";

const IMAGE_REF = /^image:([0-9a-f-]{36})$/i;

/**
 * Staff-written markdown (task descriptions, guidelines). react-markdown never
 * renders raw HTML, so no sanitizer is needed; links open in a new tab.
 *
 * `images` maps file ids to URLs for `![alt](image:<id>)` pictures; a picture
 * without a URL renders its alt text instead.
 */
export function Markdown({ children, images = {}, className }: { children: string; images?: Record<string, string>; className?: string }) {
  return (
    <div className={cn("md-content", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // image: is our own scheme; everything else goes through the default (safe protocols only).
        urlTransform={(url) => (IMAGE_REF.test(url) ? url : defaultUrlTransform(url))}
        components={{
          a: ({ href, children: label }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ),
          img: ({ src, alt }) => {
            const id = typeof src === "string" ? IMAGE_REF.exec(src)?.[1]?.toLowerCase() : undefined;
            const url = id ? images[id] : undefined;
            if (!url) return <span className="italic opacity-70">[{alt || "picture"}]</span>;
            // Signed storage URLs: next/image would need the storage host allow-listed and would proxy private files.
            // eslint-disable-next-line @next/next/no-img-element
            return <img src={url} alt={alt ?? ""} className="max-h-[480px] max-w-full rounded-lg" loading="lazy" />;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

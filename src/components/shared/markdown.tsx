import ReactMarkdown from "react-markdown";

/** Raw HTML is never rendered, and only http(s) links are kept. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-2 [&_a]:underline [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">
      <ReactMarkdown skipHtml urlTransform={(u) => (/^https?:\/\//i.test(u) ? u : "")} disallowedElements={["img"]}>{children}</ReactMarkdown>
    </div>
  );
}

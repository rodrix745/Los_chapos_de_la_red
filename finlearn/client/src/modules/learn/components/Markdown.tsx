import ReactMarkdown from "react-markdown"

// The page already has an h1 (the lesson title), so markdown headings are pushed one level down.
export function Markdown({ children }: { children: string }) {
  return (
    <div className="learn-prose">
      <ReactMarkdown
        components={{
          h1: ({ children: c }) => <h2>{c}</h2>,
          h2: ({ children: c }) => <h3>{c}</h3>,
          h3: ({ children: c }) => <h4>{c}</h4>,
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">{c}</a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}

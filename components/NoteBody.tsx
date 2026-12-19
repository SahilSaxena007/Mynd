"use client";

import { createContext, useContext } from "react";
import Markdown from "react-markdown";
import { noteRemarkPlugins, remarkTaskOnly } from "@/lib/note-tasks";
import { remarkNoteMarks } from "@/lib/note-marks";
import { youTubeId } from "@/lib/links/youtube";
import { VideoThumb } from "./VideoCard";
export { toggleTaskLine } from "@/lib/note-tasks";

const SourceLine = createContext<number | undefined>(undefined);

function TaskCheckbox({ checked, disabled, onToggle }: {
  checked: boolean; disabled: boolean; onToggle?: (line: number) => void;
}) {
  const line = useContext(SourceLine);
  return <input type="checkbox" checked={checked} disabled={disabled || !line || !onToggle}
    aria-label={`Task on line ${line ?? "unknown"}`} data-source-line={line}
    onChange={() => { if (line) onToggle?.(line); }}
    />;
}

export default function NoteBody({ body, disabled = false, onToggle, taskLine }: {
  body: string; disabled?: boolean; onToggle?: (line: number) => void; taskLine?: number;
}) {
  return <div className="note-body" style={{ overflowWrap: "anywhere", overflowX: "auto" }}>
    <Markdown remarkPlugins={taskLine === undefined ? [...noteRemarkPlugins, remarkNoteMarks]
      : [...noteRemarkPlugins, [remarkTaskOnly, { line: taskLine }], remarkNoteMarks]} skipHtml components={{
      li: ({ node, children, ...props }) => <SourceLine.Provider value={node?.position?.start.line}>
        <li {...props}>{children}</li>
      </SourceLine.Provider>,
      input: ({ checked }) => <TaskCheckbox checked={!!checked} disabled={disabled} onToggle={onToggle} />,
      // B8: a bare YouTube link (the link is its own text) shows its thumbnail above the link.
      a: ({ node, href, children, ...props }) => {
        const id = href ? youTubeId(href) : null;
        const bare = node?.children.length === 1 && node.children[0].type === "text" && node.children[0].value === href;
        return id && bare ? <span style={{ display: "block", margin: "6px 0" }}><VideoThumb id={id} />
          <a href={href} {...props} style={{ display: "block", fontSize: 14 }}>{children}</a></span>
          : <a href={href} {...props}>{children}</a>;
      },
    }}>{body}</Markdown>
  </div>;
}

import React from "react";

function renderInline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className="rounded bg-[#faedf2] px-1 py-0.5 font-mono text-[0.92em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function AssistantResponse({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim().split("\n");
  const blocks: React.ReactNode[] = [];

  for (let index = 0; index < lines.length;) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      blocks.push(
        <h4 key={index} className="pt-1 font-bold text-[#36212b]">
          {renderInline(heading[1])}
        </h4>,
      );
      index += 1;
      continue;
    }

    const listItem = line.match(/^(?:[-*]\s+|\d+[.)]\s+)(.+)$/);
    if (listItem) {
      const items: React.ReactNode[] = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^(?:[-*]\s+|\d+[.)]\s+)(.+)$/);
        if (!match) break;
        items.push(<li key={index}>{renderInline(match[1])}</li>);
        index += 1;
      }
      blocks.push(
        <ul key={`list-${index}`} className="list-disc space-y-1 pl-5 marker:text-[#be3568]">
          {items}
        </ul>,
      );
      continue;
    }

    blocks.push(<p key={index}>{renderInline(line)}</p>);
    index += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

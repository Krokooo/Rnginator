// Deliberately limited formatting: model output never becomes raw HTML.
const suits: Record<string, string> = {
  spadesuit: '♠', heartsuit: '♥', diamondsuit: '♦', clubsuit: '♣',
}

function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <span key={index}>{part.slice(1, -1)}</span>
    return part
  })
}

export default function AdvisorAnswer({ text }: { text: string }) {
  const normalized = text.replace(/\$\s*(10|[2-9AJQK])\s*\\(spadesuit|heartsuit|diamondsuit|clubsuit)\s*\$/g,
    (_, rank: string, suit: string) => `${rank}${suits[suit]}`)
  const blocks = normalized.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
  return <div className="advisor-answer">{blocks.map((block, index) => {
    const lines = block.split('\n')
    if (lines.every(line => /^\s*[-*]\s+/.test(line))) {
      return <ul key={index}>{lines.map((line, item) => <li key={item}>{inline(line.replace(/^\s*[-*]\s+/, ''))}</li>)}</ul>
    }
    return <p key={index}>{inline(block)}</p>
  })}</div>
}

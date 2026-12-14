import { Fragment } from 'react'
import { phraseChunks } from './phrases.js'

/** 标题按词断行：短语之间放 <wbr>，短语内部不换行（D-170）。复制出来的文字与原文一致。 */
export function Phrases({ text }) {
  const chunks = phraseChunks(text)
  if (!chunks) return text
  return (
    <span className="phrases">
      {chunks.map((chunk, index) => (
        <Fragment key={index}>{index > 0 && <wbr />}{chunk}</Fragment>
      ))}
    </span>
  )
}

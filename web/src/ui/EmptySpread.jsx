import '../styles/empty-spread.css'

/**
 * 全站共用编辑空境与异常校准组件（三级视觉语法）：
 * - tone="editorial" / "error" + illustration：一等粗墨物件双关插画 3:5 非对称海报跨页（对齐 404 页面）
 * - tone="editorial"（无图）：二等纯排版专刊空境（如归档空年、标签空筛选、越页）
 * - tone="error"（无图）：三等紧凑左侧红墨线校准条（嵌入页内的附属区块报错）
 */
export function EmptySpread({
  tone = 'editorial',
  eyebrow = '',
  eyebrowLang,
  title,
  headingLevel = 'h2',
  description = '',
  hint = '',
  actions = null,
  footer = null,
  illustration = null,
  compact = false,
  className = '',
}) {
  const isError = tone === 'error'
  const hasArt = Boolean(illustration?.src)
  const Heading = headingLevel === 'h1' ? 'h1' : 'h2'
  const classes = [
    'empty-spread',
    isError ? 'empty-spread--error' : '',
    hasArt ? 'empty-spread--with-art' : '',
    compact ? 'empty-spread--compact' : '',
    className,
  ].filter(Boolean).join(' ')

  return (
    <section
      className={classes}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div className="empty-spread-copy">
        <div className={isError && !hasArt ? 'empty-spread-callout' : undefined}>
          {eyebrow && (
            <p className="empty-spread-eyebrow" lang={eyebrowLang}>{eyebrow}</p>
          )}
          {title && <Heading className="empty-spread-title">{title}</Heading>}
          {description && <p className="empty-spread-desc">{description}</p>}
          {hint && <p className="empty-spread-hint">{hint}</p>}
        </div>

        {actions && <div className="empty-spread-actions">{actions}</div>}
        {footer && <div className="empty-spread-footer">{footer}</div>}
      </div>

      {hasArt && (
        <figure className="empty-spread-art">
          <img
            src={illustration.src}
            alt={illustration.alt || ''}
            width={illustration.width}
            height={illustration.height}
            decoding="async"
          />
        </figure>
      )}
    </section>
  )
}

import type { ReactElement } from 'react'

const SHORT_ID_LENGTH = 8

export interface EntityLabelProps {
  readonly id: string | null
  /** Название из справочника; `undefined` — не нашлось, показываем короткий id. */
  readonly name: string | undefined
}

/** Название сущности; без названия — первые 8 символов id моноширинно, полный id в `title`. */
export const EntityLabel = ({ id, name }: EntityLabelProps): ReactElement => {
  if (id === null) return <span>—</span>
  if (name !== undefined) return <span title={id}>{name}</span>
  return (
    <span className="font-mono text-xs" title={id}>
      {id.slice(0, SHORT_ID_LENGTH)}
    </span>
  )
}

import { useId, useState } from 'react'
import { Braces, ChevronDown, ListChecks, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'

type Schema = {
  type?: string
  title?: string
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
  items?: Schema
  'x-hidden'?: boolean
  'x-operations'?: Array<{ field: string }>
}

const typeLabels: Record<string, string> = {
  string: 'Text',
  integer: 'Whole number',
  number: 'Decimal number',
  boolean: 'Yes or no',
  object: 'Group of fields',
  array: 'List',
  null: 'Null value',
}
const types = Object.keys(typeLabels)

function readable(schema: unknown, root = false): schema is Schema {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema))
    return false
  const node = schema as Schema
  if (root ? node.type !== 'object' : !types.includes(node.type ?? ''))
    return false
  if (
    node.required !== undefined &&
    (!Array.isArray(node.required) ||
      node.required.some((key) => typeof key !== 'string'))
  )
    return false
  if (
    node['x-operations'] !== undefined &&
    (!Array.isArray(node['x-operations']) ||
      node['x-operations'].some(
        (action) => !action || typeof action.field !== 'string',
      ))
  )
    return false
  return (
    (!node.properties ||
      (typeof node.properties === 'object' &&
        !Array.isArray(node.properties) &&
        Object.values(node.properties).every((child) => readable(child)))) &&
    (node.items === undefined || readable(node.items))
  )
}

function initial(type: string, closed: boolean): Schema {
  if (type === 'array') return { type, items: { type: 'string' } }
  return type === 'object' && closed
    ? { type, additionalProperties: false }
    : { type }
}

function Builder({
  schema,
  change,
  closed,
  output,
  root = false,
}: {
  schema: Schema
  change: (schema: Schema) => void
  closed: boolean
  output: boolean
  root?: boolean
}) {
  const t = useT()
  const fields = Object.entries(schema.properties ?? {})
  const groupId = useId()
  const [expanded, setExpanded] = useState<string | null>(null)
  const [nameError, setNameError] = useState('')
  function addField() {
    let index = fields.length + 1
    while (Object.hasOwn(schema.properties ?? {}, `field${index}`)) index++
    const name = `field${index}`
    setExpanded(name)
    setNameError('')
    updateFields([...fields, [name, { type: 'string' }]])
  }
  function updateFields(
    rows: Array<[string, Schema]>,
    required = schema.required ?? [],
    actions = schema['x-operations'],
  ) {
    const next = { ...schema, properties: Object.fromEntries(rows) }
    if (required.length || schema.required) next.required = required
    if (actions) next['x-operations'] = actions
    change(next)
  }
  return (
    <div className="min-w-0 space-y-2">
      {!root && (
        <label className="grid gap-1">
          {t('Type')}
          <select
            className="h-9 rounded-md border border-input bg-background px-2"
            value={schema.type}
            onChange={(event) =>
              change({
                ...initial(event.target.value, closed),
                ...(schema.title === undefined ? {} : { title: schema.title }),
              })
            }
          >
            {types.map((type) => (
              <option key={type} value={type}>
                {t(typeLabels[type])}
              </option>
            ))}
          </select>
        </label>
      )}
      {schema.type === 'array' && (
        <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
          <div className="text-sm font-medium">{t('Array items')}</div>
          <Builder
            schema={schema.items ?? { type: 'string' }}
            change={(items) => change({ ...schema, items })}
            closed={closed}
            output={output}
          />
        </div>
      )}
      {schema.type === 'object' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3">
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                checked={schema.additionalProperties === false}
                onChange={(event) =>
                  change({
                    ...schema,
                    additionalProperties: !event.target.checked,
                  })
                }
              />
              {t('Reject extra fields')}
            </label>
            <Button
              type="button"
              variant={root ? 'default' : 'outline'}
              size="sm"
              onClick={addField}
            >
              <Plus aria-hidden="true" />
              {t('Add field')}
            </Button>
          </div>
          {!fields.length && (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
              {t('Add a field to define the data for this schema.')}
            </p>
          )}
          {fields.map(([name, field], index) => (
            <div
              key={name}
              className="min-w-0 overflow-hidden rounded-lg border border-border"
            >
              <button
                type="button"
                aria-expanded={expanded === name}
                aria-controls={`${groupId}-${index}`}
                className="flex min-h-12 w-full items-center gap-2 p-3 text-start hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
                onClick={() => {
                  setExpanded(expanded === name ? null : name)
                  setNameError('')
                }}
              >
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 shrink-0 ${expanded === name ? '' : '-rotate-90 rtl:rotate-90'}`}
                />
                <span className="min-w-0 flex-1 break-all font-medium">
                  <bdi>{name}</bdi>
                </span>
                {schema.required?.includes(name) && (
                  <span className="text-xs text-muted-foreground">
                    {t('Required')}
                  </span>
                )}
                <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
                  {t(typeLabels[field.type ?? 'string'])}
                </span>
              </button>
              {expanded === name && (
                <div
                  id={`${groupId}-${index}`}
                  className="grid min-w-0 gap-3 border-t border-border bg-muted/20 p-3"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1">
                      {t('Field name')}
                      <Input
                        dir="ltr"
                        defaultValue={name}
                        onBlur={(event) => {
                          const next = event.target.value.trim()
                          if (
                            !next ||
                            (next !== name &&
                              Object.hasOwn(schema.properties ?? {}, next))
                          ) {
                            event.target.value = name
                            setNameError(t('Use a unique field name.'))
                            return
                          }
                          setNameError('')
                          if (next === name) return
                          setExpanded(next)
                          updateFields(
                            fields.map(([key, value]) => [
                              key === name ? next : key,
                              value,
                            ]),
                            schema.required?.map((key) =>
                              key === name ? next : key,
                            ),
                            schema['x-operations']?.map((action) =>
                              action.field === name
                                ? { ...action, field: next }
                                : action,
                            ),
                          )
                        }}
                      />
                    </label>
                    <label className="grid gap-1">
                      {t('Field label')}
                      <Input
                        value={field.title ?? ''}
                        onChange={(event) =>
                          updateFields(
                            fields.map(([key, value]) => [
                              key,
                              key === name
                                ? { ...value, title: event.target.value }
                                : value,
                            ]),
                          )
                        }
                      />
                    </label>
                  </div>
                  {nameError && (
                    <p role="alert" className="text-sm text-destructive">
                      {nameError}
                    </p>
                  )}
                  <Builder
                    schema={field}
                    change={(next) =>
                      updateFields(
                        fields.map(([key, value]) => [
                          key,
                          key === name ? next : value,
                        ]),
                      )
                    }
                    closed={closed}
                    output={output}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={schema.required?.includes(name) ?? false}
                        onChange={(event) =>
                          updateFields(
                            fields,
                            event.target.checked
                              ? [...(schema.required ?? []), name]
                              : schema.required?.filter((key) => key !== name),
                          )
                        }
                      />
                      {t('Required')}
                    </label>
                    {output && (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={field['x-hidden'] ?? false}
                          onChange={(event) =>
                            updateFields(
                              fields.map(([key, value]) => [
                                key,
                                key === name
                                  ? {
                                      ...value,
                                      'x-hidden': event.target.checked,
                                    }
                                  : value,
                              ]),
                            )
                          }
                        />
                        {t('Hide column')}
                      </label>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        updateFields(
                          fields.filter(([key]) => key !== name),
                          schema.required?.filter((key) => key !== name),
                          schema['x-operations']?.filter(
                            (action) => action.field !== name,
                          ),
                        )
                      }
                    >
                      <Trash2 aria-hidden="true" />
                      {t('Remove field')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export function SchemaEditor({
  id,
  value,
  change,
  closed,
  output = false,
}: {
  id: string
  value: string
  change: (text: string) => void
  closed: boolean
  output?: boolean
}) {
  const t = useT()
  const [visual, setVisual] = useState(true)
  let schema: Schema | null = null
  try {
    const parsed: unknown = value.trim()
      ? JSON.parse(value)
      : initial('object', closed)
    if (readable(parsed, true)) schema = parsed
  } catch {
    // Keep the JSON draft intact while it is being edited.
  }
  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3">
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-muted/50 p-1">
        <Button
          type="button"
          size="sm"
          variant={visual ? 'outline' : 'secondary'}
          aria-pressed={!visual}
          onClick={() => setVisual(false)}
        >
          <Braces aria-hidden="true" />
          JSON
        </Button>
        <Button
          type="button"
          size="sm"
          variant={visual ? 'secondary' : 'outline'}
          aria-pressed={visual}
          onClick={() => setVisual(true)}
        >
          <ListChecks aria-hidden="true" />
          {t('Visual editor')}
        </Button>
      </div>
      {visual ? (
        schema ? (
          <div id={id} className="text-sm">
            {!value.trim() && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mb-2"
                onClick={() =>
                  change(JSON.stringify({ ...schema, properties: {} }, null, 2))
                }
              >
                {t('Use empty object')}
              </Button>
            )}
            <Builder
              root
              schema={schema}
              change={(next) => change(JSON.stringify(next, null, 2))}
              closed={closed}
              output={output}
            />
          </div>
        ) : (
          <div
            className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
            role="status"
          >
            <span>{t('This schema needs the JSON editor.')}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setVisual(false)}
            >
              {t('Open JSON editor')}
            </Button>
          </div>
        )
      ) : (
        <Textarea
          id={id}
          dir="ltr"
          rows={6}
          spellCheck={false}
          className="font-mono text-xs"
          aria-describedby={`${id}-help`}
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      )}
    </div>
  )
}

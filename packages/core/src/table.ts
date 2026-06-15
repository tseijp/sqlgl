import { buildColumn } from './column'
import { DEFAULT_MAX_ROWS, ALIVE_FIELD } from './utils/const'
import type { TableSpec, ColumnSpec } from './types'
const aliasTable = (spec: TableSpec, alias: string): any => {
        const aliased: TableSpec = { ...spec, alias }
        const out: any = { ...spec, alias, columns: {} }
        out.__table = aliased
        for (const name of spec.order) {
                const src = (spec.columns as any)[name].__column as ColumnSpec
                const cloned: ColumnSpec = { ...src, alias }
                out.columns[name] = buildColumn(cloned)
                out[name] = out.columns[name]
        }
        out[ALIVE_FIELD] = buildColumn({ ...((spec.columns as any)[ALIVE_FIELD].__column as ColumnSpec), alias })
        out.id = out.columns[spec.order.find((k) => (spec.columns as any)[k].__column.kind === 'pk') || spec.order[0]]
        out.as = (next: string) => aliasTable(spec, next)
        return out
}
export const table = (name: string, schema: Record<string, any>, options?: { maxRows?: number }): any => {
        const order: string[] = []
        const columnsMap: Record<string, any> = {}
        const baseSpec: TableSpec = { name, columns: columnsMap, order, maxRows: options?.maxRows ?? DEFAULT_MAX_ROWS }
        let pkName: string | null = null
        for (const key of Object.keys(schema)) {
                const def = schema[key].__spec
                const colSpec: ColumnSpec = { kind: def.kind, type: def.type, name: key, tableName: name }
                columnsMap[key] = buildColumn(colSpec)
                order.push(key)
                if (def.kind === 'pk' && !pkName) pkName = key
        }
        const aliveSpec: ColumnSpec = { kind: 'column', type: 'int', name: ALIVE_FIELD, tableName: name }
        columnsMap[ALIVE_FIELD] = buildColumn(aliveSpec)
        const out: any = { ...baseSpec, columns: columnsMap, __table: baseSpec }
        for (const k of order) out[k] = columnsMap[k]
        out[ALIVE_FIELD] = columnsMap[ALIVE_FIELD]
        out.id = pkName ? columnsMap[pkName] : columnsMap[order[0]]
        out.as = (alias: string) => aliasTable(baseSpec, alias)
        return out
}

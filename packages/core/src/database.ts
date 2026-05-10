import { build } from './utils/index'
import { parse } from './utils/parse'
import { ALIVE_FIELD } from './utils/const'
import { lift, buildColumn } from './column'
import { valuesToArray } from './utils/utils'
import type { TableSpec, SelectAst, InsertAst, UpdateAst, DeleteAst } from './types'
const tableSpec = (t: any): TableSpec => t.__table || t
const ensure = (db: Db, t: any) => db.runtime.register(tableSpec(t))
type Tx = { queue: any[] }
export interface Db {
        runtime: ReturnType<typeof build>
        env: any
        isReady(): boolean
        connect(args: { three: any; tsl: any; renderer: any }): Promise<void>
        select(projection: Record<string, any>): SelectBuilder
        insert(table: any): InsertBuilder
        update(table: any): UpdateBuilder
        delete(table: any): DeleteBuilder
        transaction(fn: (tx: TxApi) => Promise<void>): Promise<void>
        register(table: any): void
        attr(table: any): any
        node(table: any): any
        positionNode(table: any, column?: any): any
        scalarNode(table: any, column: any): any
        aliveMask(table: any): any
        cellNode(table: any, column: any): any
}
interface TxApi {
        update(table: any): UpdateBuilder
        insert(table: any): InsertBuilder
        delete(table: any): DeleteBuilder
        select(projection: Record<string, any>): SelectBuilder
}
interface SelectBuilder {
        from(table: any): SelectBuilder
        where(cond: any): SelectBuilder
        innerJoin(table: any, on: any): SelectBuilder
        groupBy(...cols: any[]): SelectBuilder
        as(name: string): any
        execute(): Promise<any[]>
        ast: SelectAst
}
interface InsertBuilder {
        values(rows: any[]): InsertBuilder
        execute(): Promise<void>
        ast: InsertAst
}
interface UpdateBuilder {
        set(values: Record<string, any>): UpdateBuilder
        from(sub: any): UpdateBuilder
        where(cond: any): UpdateBuilder
        execute(): Promise<void>
        ast: UpdateAst
}
interface DeleteBuilder {
        from(sub: any): DeleteBuilder
        where(cond: any): DeleteBuilder
        execute(): Promise<void>
        ast: DeleteAst
}
const liftSet = (set: Record<string, any>) => {
        const out: Record<string, any> = {}
        for (const k of Object.keys(set)) out[k] = lift(set[k])
        return out
}
const colNameOf = (column: any): string => column?.__column?.name || column?.column?.name || column
export const db: Db = (() => {
        let runtime: ReturnType<typeof build> = null as any
        let three: any = null
        let tsl: any = null
        let renderer: any = null
        let activeTx: Tx | null = null
        const insertOffsets: Record<string, number> = {}
        const allocChunk = (name: string, n: number, max: number) => {
                const cur = insertOffsets[name] || 0
                const next = (cur + n) % max
                insertOffsets[name] = next
                return cur
        }
        const env = () => ({ tsl, runtime: runtime as any, rowIndex: {}, scope: {}, subqueryValues: {} })
        const dispatch = async (node: any) => {
                if (!node) return
                if (activeTx) return void activeTx.queue.push(node)
                if (!renderer?.computeAsync) throw new Error('sqlgl: renderer must be a WebGPURenderer')
                await renderer.computeAsync(node)
        }
        const cellElement = (tableName: string, colName: string, idx: any) => {
                const t = runtime.tables[tableName]
                const slot = t.columns[colName].slot
                return t.node.element(idx.mul(tsl.int(t.stride)).add(tsl.int(slot)))
        }
        const buildInsertSourceNode = (ast: InsertAst) => {
                const t = runtime.tables[ast.into.name]
                const cols = ast.into.order
                const total = ast.rows.length * cols.length * 4
                const buf = new Float32Array(total)
                ast.rows.forEach((row, i) => {
                        for (let c = 0; c < cols.length; c++) {
                                const k = cols[c]
                                const colSpec = t.columns[k].spec
                                const v = valuesToArray(row[k] ?? 0, colSpec.type)
                                const base = (i * cols.length + c) * 4
                                for (let j = 0; j < Math.min(v.length, 4); j++) buf[base + j] = v[j]
                        }
                })
                const attr = new three.StorageInstancedBufferAttribute(buf, 4)
                return tsl.storage(attr, 'vec4', ast.rows.length * cols.length)
        }
        const buildSelect = (projection: Record<string, any>): SelectBuilder => {
                const ast: SelectAst = { kind: 'select', from: null as any, projection: liftSet(projection), joins: [], groupBy: [] }
                const b: SelectBuilder = {
                        ast,
                        from(t: any) {
                                if (runtime) ensure(self, t)
                                ast.from = tableSpec(t)
                                return b
                        },
                        where(cond: any) {
                                ast.where = cond
                                return b
                        },
                        innerJoin(t: any, on: any) {
                                if (runtime) ensure(self, t)
                                ast.joins.push({ table: tableSpec(t), on })
                                return b
                        },
                        groupBy(...cols: any[]) {
                                ast.groupBy.push(...cols)
                                return b
                        },
                        as(name: string) {
                                ast.as = name
                                const proxy: any = { __subquery: ast, __table: { name, alias: name, columns: {}, order: Object.keys(projection), maxRows: 0 } }
                                for (const k of Object.keys(projection)) {
                                        const src = projection[k]
                                        const inferType = src?.__column?.type || (src?.kind === 'agg' ? 'float' : 'float')
                                        proxy[k] = buildColumn({ kind: 'column', type: inferType, name: k, tableName: name, alias: name })
                                }
                                return proxy
                        },
                        async execute() {
                                if (!runtime || !ast.from) return []
                                return readbackTable(ast.from)
                        },
                }
                return b
        }
        const readbackTable = async (spec: TableSpec): Promise<any[]> => {
                const t = runtime.tables[spec.name]
                const buf = await renderer.getArrayBufferAsync(t.attr)
                const view = new Float32Array(buf)
                const out: any[] = []
                for (let i = 0; i < spec.maxRows; i++) {
                        const aliveSlot = t.columns[ALIVE_FIELD].slot
                        const aliveBase = (i * t.stride + aliveSlot) * 4
                        if (view[aliveBase] !== 1) continue
                        const row: any = { id: i }
                        for (const k of spec.order) {
                                const c = t.columns[k]
                                const base = (i * t.stride + c.slot) * 4
                                const size = c.size
                                if (size === 1) row[k] = c.spec.type === 'bool' ? view[base] === 1 : view[base]
                                else row[k] = Array.from(view.slice(base, base + size))
                        }
                        out.push(row)
                }
                return out
        }
        const buildInsert = (table: any): InsertBuilder => {
                const spec = tableSpec(table)
                const ast: InsertAst = { kind: 'insert', into: spec, rows: [] }
                const b: InsertBuilder = {
                        ast,
                        values(rows: any[]) {
                                ast.rows = rows
                                return b
                        },
                        async execute() {
                                if (!runtime) throw new Error('sqlgl: db not connected')
                                ensure(self, table)
                                const free = allocChunk(spec.name, ast.rows.length, spec.maxRows)
                                const srcNode = buildInsertSourceNode(ast)
                                const node = parse(env(), ast, { freeStart: free, srcNode })
                                await dispatch(node)
                        },
                }
                return b
        }
        const buildUpdate = (table: any): UpdateBuilder => {
                const spec = tableSpec(table)
                const ast: UpdateAst = { kind: 'update', target: spec, set: {} }
                const b: UpdateBuilder = {
                        ast,
                        set(values: Record<string, any>) {
                                ast.set = liftSet(values)
                                return b
                        },
                        from(sub: any) {
                                if (sub?.__subquery) ast.from = { __subquery: sub.__subquery, alias: sub.__table?.alias }
                                else ast.from = { __joined: tableSpec(sub.__table || sub) }
                                return b
                        },
                        where(cond: any) {
                                ast.where = cond
                                return b
                        },
                        async execute() {
                                if (!runtime) throw new Error('sqlgl: db not connected')
                                ensure(self, table)
                                if (ast.from?.__joined) ensure(self, ast.from.__joined)
                                if (ast.from?.__subquery) {
                                        ensure(self, ast.from.__subquery.from)
                                        for (const j of ast.from.__subquery.joins) ensure(self, j.table)
                                }
                                await dispatch(parse(env(), ast))
                        },
                }
                return b
        }
        const buildDelete = (table: any): DeleteBuilder => {
                const spec = tableSpec(table)
                const ast: DeleteAst = { kind: 'delete', target: spec }
                const b: DeleteBuilder = {
                        ast,
                        from(sub: any) {
                                if (sub?.__subquery) ast.from = { __subquery: sub.__subquery, alias: sub.__table?.alias }
                                else ast.from = { __joined: tableSpec(sub.__table || sub) }
                                return b
                        },
                        where(cond: any) {
                                ast.where = cond
                                return b
                        },
                        async execute() {
                                if (!runtime) throw new Error('sqlgl: db not connected')
                                ensure(self, table)
                                if (ast.from?.__joined) ensure(self, ast.from.__joined)
                                if (ast.from?.__subquery) {
                                        ensure(self, ast.from.__subquery.from)
                                        for (const j of ast.from.__subquery.joins) ensure(self, j.table)
                                }
                                await dispatch(parse(env(), ast))
                        },
                }
                return b
        }
        const self: Db = {
                runtime: null as any,
                env: null,
                isReady() {
                        return !!runtime && !!renderer
                },
                async connect({ three: th, tsl: ts, renderer: r }) {
                        if (runtime && renderer === r) return
                        three = th
                        tsl = ts
                        renderer = r
                        runtime = build({ three, tsl })
                        ;(self as any).runtime = runtime
                        ;(self as any).env = env
                },
                register(table: any) {
                        if (runtime) ensure(self, table)
                },
                attr(table: any) {
                        ensure(self, table)
                        return runtime.attrOf(tableSpec(table).name)
                },
                node(table: any) {
                        ensure(self, table)
                        return runtime.nodeOf(tableSpec(table).name)
                },
                cellNode(table: any, column: any) {
                        ensure(self, table)
                        return cellElement(tableSpec(table).name, colNameOf(column), tsl.instanceIndex)
                },
                aliveMask(table: any) {
                        ensure(self, table)
                        return cellElement(tableSpec(table).name, ALIVE_FIELD, tsl.instanceIndex).x.equal(tsl.float(1))
                },
                positionNode(table: any, column?: any) {
                        ensure(self, table)
                        const t = runtime.tables[tableSpec(table).name]
                        const colName = column ? colNameOf(column) : 'position'
                        const cell = cellElement(tableSpec(table).name, colName, tsl.instanceIndex)
                        const size = t.columns[colName].size
                        const alive = cellElement(tableSpec(table).name, ALIVE_FIELD, tsl.instanceIndex).x.equal(tsl.float(1))
                        const hidden = tsl.vec3(0, -1e6, 0)
                        if (size === 2) return tsl.select(alive, tsl.vec3(cell.x, cell.y, tsl.float(0)), hidden)
                        if (size === 3) return tsl.select(alive, tsl.vec3(cell.x, cell.y, cell.z), hidden)
                        if (size === 1) return tsl.select(alive, tsl.vec3(cell.x, tsl.float(0), tsl.float(0)), hidden)
                        return tsl.select(alive, tsl.vec3(cell.x, cell.y, cell.z), hidden)
                },
                scalarNode(table: any, column: any) {
                        ensure(self, table)
                        return cellElement(tableSpec(table).name, colNameOf(column), tsl.instanceIndex).x
                },
                select(projection: Record<string, any>) {
                        return buildSelect(projection)
                },
                insert(table: any) {
                        return buildInsert(table)
                },
                update(table: any) {
                        return buildUpdate(table)
                },
                delete(table: any) {
                        return buildDelete(table)
                },
                async transaction(fn: (tx: TxApi) => Promise<void>) {
                        const tx: Tx = { queue: [] }
                        activeTx = tx
                        const api: TxApi = { select: self.select, insert: self.insert, update: self.update, delete: self.delete }
                        await fn(api)
                        activeTx = null
                        for (const node of tx.queue) await renderer.computeAsync(node)
                },
        }
        return self
})()

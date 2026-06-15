import { ALIVE_FIELD, KIND_REF, KIND_LIT, KIND_BINARY, KIND_LOGICAL, KIND_NOT, KIND_AGG, KIND_FUNC } from './const'
import type { TableSpec, ColumnSpec, AnyAst, SelectAst, InsertAst, UpdateAst, DeleteAst } from '../types'
import type { TableRuntime } from './index'
const TSL_BIN: Record<string, string> = { add: 'add', sub: 'sub', mul: 'mul', div: 'div', mod: 'mod', eq: 'equal', ne: 'notEqual', lt: 'lessThan', gt: 'greaterThan', lte: 'lessThanEqual', gte: 'greaterThanEqual' }
const swizzleChannels = new Set(['x', 'y', 'z', 'w', 'r', 'g', 'b', 'a'])
export interface ParseEnv {
        tsl: any
        runtime: { tables: Record<string, TableRuntime>; register?: (s: TableSpec) => any }
}
interface Bindings {
        rows: Record<string, any>
        subs: Record<string, Record<string, any>>
        aggs: any[]
}
const emptyBindings = (): Bindings => ({ rows: {}, subs: {}, aggs: [] })
const withRow = (b: Bindings, key: string, value: any): Bindings => ({ ...b, rows: { ...b.rows, [key]: value } })
const withSub = (b: Bindings, key: string, value: Record<string, any>): Bindings => ({ ...b, subs: { ...b.subs, [key]: value } })
const withAggs = (b: Bindings, aggs: any[]): Bindings => ({ ...b, aggs })
const cellOf = (env: ParseEnv, b: Bindings, col: ColumnSpec) => {
        const t = env.runtime.tables[col.tableName]
        if (!t) throw new Error(`sqlgl: table "${col.tableName}" not registered`)
        const c = t.columns[col.name]
        if (!c) throw new Error(`sqlgl: column "${col.name}" not found in "${col.tableName}"`)
        const key = col.alias || col.tableName
        const idx = b.rows[key]
        if (!idx) throw new Error(`sqlgl: row index for "${key}" not bound`)
        const flatIdx = idx.mul(env.tsl.int(t.stride)).add(env.tsl.int(c.slot))
        return t.node.element(flatIdx)
}
const aliveCell = (env: ParseEnv, table: TableSpec, idx: any) => {
        const t = env.runtime.tables[table.name]
        const slot = t.columns[ALIVE_FIELD].slot
        return t.node.element(idx.mul(env.tsl.int(t.stride)).add(env.tsl.int(slot)))
}
const elemValue = (env: ParseEnv, b: Bindings, col: ColumnSpec) => {
        const t = env.runtime.tables[col.tableName]
        const c = t.columns[col.name]
        const cell = cellOf(env, b, col)
        if (c.size === 1) return cell.x
        if (c.size === 2) return env.tsl.vec2(cell.x, cell.y)
        if (c.size === 3) return env.tsl.vec3(cell.x, cell.y, cell.z)
        return cell
}
const literalNode = (env: ParseEnv, value: any) => {
        const tsl = env.tsl
        if (typeof value === 'boolean') return tsl.float(value ? 1 : 0)
        if (Array.isArray(value)) {
                if (value.length === 2) return tsl.vec2(value[0], value[1])
                if (value.length === 3) return tsl.vec3(value[0], value[1], value[2])
                if (value.length === 4) return tsl.vec4(value[0], value[1], value[2], value[3])
        }
        if (Number.isInteger(value)) return tsl.int(value)
        return tsl.float(value)
}
export const evalExpr = (env: ParseEnv, b: Bindings, node: any): any => {
        if (node === null || node === undefined) return null
        if (node.kind === KIND_REF) {
                const col: ColumnSpec = node.column
                if (col.alias && b.subs[col.alias]) return b.subs[col.alias][col.name]
                return elemValue(env, b, col)
        }
        if (node.kind === KIND_LIT) return literalNode(env, node.value)
        if (node.kind === KIND_BINARY) {
                const l = evalExpr(env, b, node.left)
                const r = evalExpr(env, b, node.right)
                const m = TSL_BIN[node.op] || node.op
                return l[m](r)
        }
        if (node.kind === KIND_LOGICAL) {
                const items = node.list.map((x: any) => evalExpr(env, b, x))
                return items.reduce((a: any, c: any) => a[node.op](c))
        }
        if (node.kind === KIND_NOT) return evalExpr(env, b, node.node).not()
        if (node.kind === KIND_AGG) {
                const slot = b.aggs.find((a: any) => a.node === node)
                if (!slot) return env.tsl.float(0)
                return slot.var
        }
        if (node.kind === KIND_FUNC) {
                const tsl = env.tsl
                if (node.name === 'member') {
                        const base = evalExpr(env, b, node.args[0])
                        return base[node.args[1]]
                }
                const args = node.args.map((a: any) => evalExpr(env, b, a))
                if (node.name === 'cast' || node.name === 'ivec3' || node.name === 'ivec2' || node.name === 'ivec4') return args[0]
                if (node.name === 'assign' || node.name.endsWith('Assign')) {
                        const target = args[0]
                        if (target && typeof target[node.name] === 'function') target[node.name](args[1])
                        return target
                }
                const fn = tsl[node.name]
                if (fn) return fn(...args)
                const head = args[0]
                if (head && typeof head[node.name] === 'function') return head[node.name](...args.slice(1))
                return null
        }
        return null
}
const collectAggregates = (acc: any[], node: any, seen = new WeakSet<any>()): any[] => {
        if (!node || typeof node !== 'object') return acc
        if (seen.has(node)) return acc
        seen.add(node)
        if (node.kind === KIND_AGG && !acc.find((s) => s.node === node)) acc.push({ node })
        if (node.kind === KIND_BINARY) {
                collectAggregates(acc, node.left, seen)
                collectAggregates(acc, node.right, seen)
                return acc
        }
        if (node.kind === KIND_LOGICAL) {
                node.list.forEach((x: any) => collectAggregates(acc, x, seen))
                return acc
        }
        if (node.kind === KIND_NOT) return collectAggregates(acc, node.node, seen)
        if (node.kind === KIND_AGG) return collectAggregates(acc, node.node, seen)
        if (node.kind === KIND_FUNC) return node.args?.forEach((x: any) => collectAggregates(acc, x, seen)), acc
        if (Array.isArray(node)) return node.forEach((x) => collectAggregates(acc, x, seen)), acc
        if (!node.kind) for (const k of Object.keys(node)) collectAggregates(acc, (node as any)[k], seen)
        return acc
}
const inferType = (node: any): string => {
        if (!node) return 'float'
        if (node.kind === KIND_REF) return node.column?.type || 'float'
        if (node.kind === KIND_AGG) return inferType(node.node)
        if (node.kind === KIND_FUNC) {
                if (node.args?.length) return inferType(node.args[0])
        }
        if (node.kind === KIND_BINARY) return inferType(node.left)
        return 'float'
}
const initVar = (env: ParseEnv, type: string, name: string) => {
        const tsl = env.tsl
        const v = name === 'min' ? 1e30 : name === 'max' ? -1e30 : 0
        if (type === 'vec2') return tsl.vec2(v, v).toVar()
        if (type === 'vec3') return tsl.vec3(v, v, v).toVar()
        if (type === 'vec4') return tsl.vec4(v, v, v, v).toVar()
        return tsl.float(v).toVar()
}
const accumulate = (env: ParseEnv, b: Bindings, a: any) => {
        const tsl = env.tsl
        const v = evalExpr(env, b, a.node.node)
        const op = a.node.name
        if (op === 'sum' || op === 'avg') a.var.assign(a.var.add(v))
        else if (op === 'count') a.var.assign(a.var.add(tsl.float(1)))
        else if (op === 'min') a.var.assign(tsl.min(a.var, v))
        else if (op === 'max') a.var.assign(tsl.max(a.var, v))
        a.count.assign(a.count.add(tsl.int(1)))
}
const finalize = (env: ParseEnv, a: any) => {
        if (a.node.name === 'avg') a.var.assign(a.var.div(env.tsl.float(a.count).max(env.tsl.float(1))))
}
interface SubResult {
        values: Record<string, any>
        matched: any
}
const evaluateSubquery = (env: ParseEnv, parent: Bindings, sub: SelectAst, outerKey: string): SubResult => {
        const tsl = env.tsl
        const aggs = collectAggregates([], sub.projection)
        for (const a of aggs) {
                a.type = inferType(a.node.node)
                a.var = initVar(env, a.type, a.node.name)
                a.count = tsl.int(0).toVar()
        }
        const projKeys = Object.keys(sub.projection)
        const projVars: Record<string, any> = {}
        const projIsAgg: Record<string, boolean> = {}
        for (const k of projKeys) {
                const node = sub.projection[k]
                projIsAgg[k] = node?.kind === KIND_AGG
                if (!projIsAgg[k]) projVars[k] = initVar(env, inferType(node), 'sum')
        }
        const matched = tsl.float(0).toVar()
        const fromKey = sub.from.alias || sub.from.name
        const sameAsOuter = outerKey === fromKey
        const ctxBase = withAggs(parent, aggs)
        const accumulateAt = (b: Bindings) => {
                matched.assign(tsl.float(1))
                aggs.forEach((a) => accumulate(env, b, a))
                for (const k of projKeys) if (!projIsAgg[k]) projVars[k].assign(evalExpr(env, b, sub.projection[k]))
        }
        const guarded = (b: Bindings) => {
                if (sub.where) tsl.If(evalExpr(env, b, sub.where), () => accumulateAt(b))
                else accumulateAt(b)
        }
        const innerJoinAt = (b: Bindings) => {
                if (sub.joins.length === 0) return guarded(b)
                const j = sub.joins[0].table
                const jKey = j.alias || j.name
                tsl.Loop(j.maxRows, ({ i }: any) => {
                        const bb = withRow(b, jKey, i)
                        const a = aliveCell(env, j, i)
                        tsl.If(a.x.equal(tsl.float(1)).and(evalExpr(env, bb, sub.joins[0].on)), () => guarded(bb))
                })
        }
        if (sameAsOuter) innerJoinAt(ctxBase)
        else {
                tsl.Loop(sub.from.maxRows, ({ i }: any) => {
                        const bb = withRow(ctxBase, fromKey, i)
                        const a = aliveCell(env, sub.from, i)
                        tsl.If(a.x.equal(tsl.float(1)), () => innerJoinAt(bb))
                })
        }
        aggs.forEach((a) => finalize(env, a))
        const values: Record<string, any> = {}
        for (const k of projKeys) {
                if (projIsAgg[k]) {
                        const ag = aggs.find((a) => a.node === sub.projection[k])
                        values[k] = ag.var
                } else values[k] = projVars[k]
        }
        return { values, matched }
}
const writeColumn = (env: ParseEnv, b: Bindings, col: ColumnSpec, value: any, swizzle?: string) => {
        const tsl = env.tsl
        const cell = cellOf(env, b, col)
        const coerced = value && typeof value.toFloat === 'function' ? value.toFloat() : value
        if (swizzle) return cell[swizzle].assign(coerced)
        const t = env.runtime.tables[col.tableName]
        const size = t.columns[col.name].size
        if (size === 1) return cell.x.assign(coerced)
        if (size === 2) {
                cell.x.assign(value.x ?? value)
                cell.y.assign(value.y ?? value)
                return
        }
        if (size === 3) {
                cell.x.assign(value.x ?? value)
                cell.y.assign(value.y ?? value)
                cell.z.assign(value.z ?? value)
                return
        }
        cell.assign(value)
        void tsl
}
const decodeSetTarget = (ast: UpdateAst, key: string, value: any): { col: ColumnSpec; swizzle?: string; value: any } | null => {
        const colDef = (ast.target.columns as any)[key]
        if (!colDef) return null
        if (value && value.kind === KIND_FUNC && value.name === 'assign' && value.args[0]?.kind === KIND_FUNC && value.args[0].name === 'member') {
                const base = value.args[0].args[0]
                const channel = value.args[0].args[1]
                if (base?.kind === KIND_REF && base.column.name === key) return { col: colDef.__column, swizzle: channel, value: value.args[1] }
        }
        return { col: colDef.__column, value }
}
const writeSet = (env: ParseEnv, b: Bindings, ast: UpdateAst) => {
        for (const k of Object.keys(ast.set)) {
                const decoded = decodeSetTarget(ast, k, ast.set[k])
                if (!decoded) continue
                const value = evalExpr(env, b, decoded.value)
                if (value === null || value === undefined) continue
                writeColumn(env, b, decoded.col, value, decoded.swizzle)
        }
}
const guardAlive = (env: ParseEnv, b: Bindings, table: TableSpec) => {
        const tsl = env.tsl
        const idx = b.rows[table.alias || table.name]
        const a = aliveCell(env, table, idx)
        tsl.If(a.x.equal(tsl.float(0)), () => tsl.Return())
}
const buildSelect = (env: ParseEnv, ast: SelectAst) => {
        const tsl = env.tsl
        const fromKey = ast.from.alias || ast.from.name
        return tsl.Fn(() => {
                const outerIdx = tsl.int(tsl.instanceIndex).toVar()
                const b = withRow(emptyBindings(), fromKey, outerIdx)
                guardAlive(env, b, ast.from)
                if (ast.where) tsl.If(evalExpr(env, b, ast.where).not(), () => tsl.Return())
                for (const k of Object.keys(ast.projection)) evalExpr(env, b, ast.projection[k])
        })().compute(ast.from.maxRows)
}
const buildInsertCompute = (env: ParseEnv, ast: InsertAst, freeStart: number, srcNode: any) => {
        const tsl = env.tsl
        const t = env.runtime.tables[ast.into.name]
        const cols = ast.into.order
        return tsl.Fn(() => {
                tsl.If(tsl.instanceIndex.greaterThanEqual(tsl.int(ast.rows.length)), () => tsl.Return())
                const target = tsl.instanceIndex.add(tsl.int(freeStart)).toVar()
                const aliveSlot = t.columns[ALIVE_FIELD].slot
                t.node.element(target.mul(tsl.int(t.stride)).add(tsl.int(aliveSlot))).x.assign(tsl.float(1))
                for (let i = 0; i < cols.length; i++) {
                        const k = cols[i]
                        const c = t.columns[k]
                        const dst = t.node.element(target.mul(tsl.int(t.stride)).add(tsl.int(c.slot)))
                        const src = srcNode.element(tsl.instanceIndex.mul(tsl.int(cols.length)).add(tsl.int(i)))
                        dst.assign(src)
                }
        })().compute(ast.rows.length)
}
const buildUpdate = (env: ParseEnv, ast: UpdateAst) => {
        const tsl = env.tsl
        const fromKey = ast.target.alias || ast.target.name
        const subAst: SelectAst | null = ast.from?.__subquery || null
        const joinTable: TableSpec | null = ast.from?.__joined || null
        return tsl.Fn(() => {
                const outerIdx = tsl.int(tsl.instanceIndex).toVar()
                const b0 = withRow(emptyBindings(), fromKey, outerIdx)
                guardAlive(env, b0, ast.target)
                const inner = (b: Bindings) => {
                        if (ast.where) tsl.If(evalExpr(env, b, ast.where).not(), () => tsl.Return())
                        writeSet(env, b, ast)
                }
                if (subAst) {
                        const result = evaluateSubquery(env, b0, subAst, fromKey)
                        const b1 = withSub(b0, ast.from?.alias || subAst.as || 'sub', result.values)
                        tsl.If(result.matched.equal(tsl.float(1)), () => inner(b1))
                } else if (joinTable) {
                        const jKey = joinTable.alias || joinTable.name
                        tsl.Loop(joinTable.maxRows, ({ i }: any) => {
                                const bb = withRow(b0, jKey, i)
                                const a = aliveCell(env, joinTable, i)
                                tsl.If(a.x.equal(tsl.float(1)), () => inner(bb))
                        })
                } else inner(b0)
        })().compute(ast.target.maxRows)
}
const buildDelete = (env: ParseEnv, ast: DeleteAst) => {
        const tsl = env.tsl
        const fromKey = ast.target.alias || ast.target.name
        const subAst: SelectAst | null = (ast.from as any)?.__subquery || null
        const joinTable: TableSpec | null = (ast.from as any)?.__joined || null
        return tsl.Fn(() => {
                const outerIdx = tsl.int(tsl.instanceIndex).toVar()
                const b0 = withRow(emptyBindings(), fromKey, outerIdx)
                guardAlive(env, b0, ast.target)
                const inner = (b: Bindings) => {
                        if (ast.where) tsl.If(evalExpr(env, b, ast.where).not(), () => tsl.Return())
                        aliveCell(env, ast.target, outerIdx).x.assign(tsl.float(0))
                }
                if (subAst) {
                        const result = evaluateSubquery(env, b0, subAst, fromKey)
                        const b1 = withSub(b0, (ast.from as any)?.alias || subAst.as || 'sub', result.values)
                        tsl.If(result.matched.equal(tsl.float(1)), () => inner(b1))
                } else if (joinTable) {
                        const jKey = joinTable.alias || joinTable.name
                        tsl.Loop(joinTable.maxRows, ({ i }: any) => {
                                const bb = withRow(b0, jKey, i)
                                const a = aliveCell(env, joinTable, i)
                                tsl.If(a.x.equal(tsl.float(1)), () => inner(bb))
                        })
                } else inner(b0)
        })().compute(ast.target.maxRows)
}
const ensureRegistered = (env: ParseEnv, ast: AnyAst) => {
        const reg = (s: TableSpec | undefined) => {
                if (!s || env.runtime.tables[s.name]) return
                env.runtime.register?.(s)
        }
        if ((ast as any).target) reg((ast as any).target)
        if ((ast as any).into) reg((ast as any).into)
        const fromAny = (ast as any).from
        if (fromAny?.__joined) reg(fromAny.__joined)
        if (fromAny?.__subquery) {
                reg(fromAny.__subquery.from)
                fromAny.__subquery.joins?.forEach((j: any) => reg(j.table))
        }
        if ((ast as any).joins) (ast as any).joins.forEach((j: any) => reg(j.table))
        if (ast.kind === 'select' && (ast as SelectAst).from) reg((ast as SelectAst).from)
}
export const parse = (env: ParseEnv, ast: AnyAst, ctx?: any) => {
        ensureRegistered(env, ast)
        if (ast.kind === 'select') return buildSelect(env, ast)
        if (ast.kind === 'insert') return buildInsertCompute(env, ast, ctx?.freeStart ?? 0, ctx?.srcNode)
        if (ast.kind === 'update') return buildUpdate(env, ast)
        if (ast.kind === 'delete') return buildDelete(env, ast)
        return null
}

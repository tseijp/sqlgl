import { ALIVE_FIELD, KIND_REF, KIND_LIT, KIND_BINARY, KIND_LOGICAL, KIND_NOT, KIND_AGG, KIND_FUNC } from './const'
import type { TableSpec, ColumnSpec, AnyAst, SelectAst, InsertAst, UpdateAst, DeleteAst } from '../types'
import type { TableRuntime } from './index'
const TSL_BIN: Record<string, string> = { add: 'add', sub: 'sub', mul: 'mul', div: 'div', mod: 'mod', eq: 'equal', ne: 'notEqual', lt: 'lessThan', gt: 'greaterThan', lte: 'lessThanEqual', gte: 'greaterThanEqual' }
const swizzleChannels = new Set(['x', 'y', 'z', 'w', 'r', 'g', 'b', 'a'])
export interface ParseEnv {
        tsl: any
        runtime: { tables: Record<string, TableRuntime> }
        rowIndex: Record<string, any>
        scope: any
        subqueryValues: Record<string, Record<string, any>>
}
const cellOf = (env: ParseEnv, col: ColumnSpec) => {
        const t = env.runtime.tables[col.tableName]
        if (!t) throw new Error(`sqlgl: table "${col.tableName}" not registered. Reference: ${col.alias || col.tableName}.${col.name}`)
        const c = t.columns[col.name]
        if (!c) throw new Error(`sqlgl: column "${col.name}" not found in table "${col.tableName}"`)
        const key = col.alias || col.tableName
        const idx = env.rowIndex[key]
        if (!idx) throw new Error(`sqlgl: row index for "${key}" not bound. Column: ${col.tableName}.${col.name}`)
        const flatIdx = idx.mul(env.tsl.int(t.stride)).add(env.tsl.int(c.slot))
        return t.node.element(flatIdx)
}
const aliveCell = (env: ParseEnv, table: TableSpec, idx: any) => {
        const t = env.runtime.tables[table.name]
        const slot = t.columns[ALIVE_FIELD].slot
        const flat = idx.mul(env.tsl.int(t.stride)).add(env.tsl.int(slot))
        return t.node.element(flat)
}
const elemValue = (env: ParseEnv, col: ColumnSpec) => {
        const t = env.runtime.tables[col.tableName]
        const c = t.columns[col.name]
        const cell = cellOf(env, col)
        const size = c.size
        if (size === 1) return cell.x
        if (size === 2) return env.tsl.vec2(cell.x, cell.y)
        if (size === 3) return env.tsl.vec3(cell.x, cell.y, cell.z)
        return cell
}
const elemOfRef = (env: ParseEnv, ref: any) => {
        const col: ColumnSpec = ref.column
        if (col.alias && env.subqueryValues[col.alias]) return env.subqueryValues[col.alias][col.name]
        return elemValue(env, col)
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
export const evalExpr = (env: ParseEnv, node: any): any => {
        if (node === null || node === undefined) return null
        if (node.kind === KIND_REF) return elemOfRef(env, node)
        if (node.kind === KIND_LIT) return literalNode(env, node.value)
        if (node.kind === KIND_BINARY) {
                const l = evalExpr(env, node.left)
                const r = evalExpr(env, node.right)
                const m = TSL_BIN[node.op] || node.op
                return l[m](r)
        }
        if (node.kind === KIND_LOGICAL) {
                const items = node.list.map((x: any) => evalExpr(env, x))
                return items.reduce((a: any, b: any) => a[node.op](b))
        }
        if (node.kind === KIND_NOT) return evalExpr(env, node.node).not()
        if (node.kind === KIND_AGG) {
                const slot = (env.scope.aggregates || []).find((a: any) => a.node === node)
                if (!slot) return env.tsl.float(0)
                return slot.var
        }
        if (node.kind === KIND_FUNC) {
                const tsl = env.tsl
                if (node.name === 'member') {
                        const base = evalExpr(env, node.args[0])
                        const name = node.args[1]
                        if (swizzleChannels.has(name)) return base[name]
                        return base[name]
                }
                const args = node.args.map((a: any) => evalExpr(env, a))
                if (node.name === 'cast') {
                        const raw = node.args[1]
                        const litVal = raw?.kind === 'lit' ? raw.value : raw
                        const t = litVal?.__spec?.type || litVal?.value?.__spec?.type || litVal
                        if (t === 'int') return args[0].toInt ? args[0].toInt() : tsl.int(args[0])
                        if (t === 'float') return args[0].toFloat ? args[0].toFloat() : tsl.float(args[0])
                        if (t === 'bool') return args[0].toBool ? args[0].toBool() : tsl.bool(args[0])
                        return args[0]
                }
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
        if (node.kind === KIND_FUNC) {
                node.args?.forEach((x: any) => collectAggregates(acc, x, seen))
                return acc
        }
        if (Array.isArray(node)) {
                node.forEach((x) => collectAggregates(acc, x, seen))
                return acc
        }
        if (!node.kind) {
                for (const k of Object.keys(node)) collectAggregates(acc, (node as any)[k], seen)
        }
        return acc
}
const inferAggType = (node: any): string => {
        if (!node) return 'float'
        if (node.kind === KIND_REF) return node.column?.type || 'float'
        if (node.kind === KIND_FUNC) {
                if (node.name === 'cast') {
                        const raw = node.args[1]
                        const litVal = raw?.kind === 'lit' ? raw.value : raw
                        return litVal?.__spec?.type || 'float'
                }
                if (node.args?.length) return inferAggType(node.args[0])
        }
        if (node.kind === KIND_BINARY) return inferAggType(node.left)
        return 'float'
}
const aggInitNode = (env: ParseEnv, type: string, name: string) => {
        const tsl = env.tsl
        const v = name === 'min' ? 1e30 : name === 'max' ? -1e30 : 0
        if (type === 'vec2') return tsl.vec2(v, v)
        if (type === 'vec3') return tsl.vec3(v, v, v)
        if (type === 'vec4') return tsl.vec4(v, v, v, v)
        return tsl.float(v)
}
const initAggregates = (env: ParseEnv, aggs: any[]) => {
        const tsl = env.tsl
        for (const a of aggs) {
                a.type = inferAggType(a.node.node)
                a.var = aggInitNode(env, a.type, a.node.name).toVar()
                a.count = tsl.int(0).toVar()
        }
}
const accumulateAggregate = (env: ParseEnv, a: any) => {
        const v = evalExpr(env, a.node.node)
        const op = a.node.name
        if (op === 'sum' || op === 'avg') a.var.assign(a.var.add(v))
        else if (op === 'count') a.var.assign(a.var.add(env.tsl.float(1)))
        else if (op === 'min') a.var.assign(env.tsl.min(a.var, v))
        else if (op === 'max') a.var.assign(env.tsl.max(a.var, v))
        a.count.assign(a.count.add(env.tsl.int(1)))
}
const finalizeAggregate = (env: ParseEnv, a: any) => {
        if (a.node.name === 'avg') a.var.assign(a.var.div(env.tsl.float(a.count).max(env.tsl.float(1))))
}
const coerceFloat = (env: ParseEnv, value: any) => {
        if (!value) return value
        if (typeof value.toFloat === 'function') return value.toFloat()
        return env.tsl.float(value)
}
const writeColumn = (env: ParseEnv, col: ColumnSpec, value: any, swizzle?: string) => {
        const cell = cellOf(env, col)
        const coerced = coerceFloat(env, value)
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
const guardAlive = (env: ParseEnv, table: TableSpec) => {
        const tsl = env.tsl
        const idx = env.rowIndex[table.alias || table.name]
        const a = aliveCell(env, table, idx)
        tsl.If(a.x.equal(tsl.float(0)), () => tsl.Return())
}
const inferProjType = (node: any): string => {
        if (!node) return 'float'
        if (node.kind === KIND_REF) return node.column?.type || 'float'
        if (node.kind === KIND_AGG) return inferAggType(node.node)
        if (node.kind === KIND_FUNC) {
                if (node.name === 'cast') return node.args[1]?.value || 'float'
                if (node.args?.length) return inferProjType(node.args[0])
        }
        if (node.kind === KIND_BINARY) return inferProjType(node.left)
        return 'float'
}
const aggValueOf = (a: any) => a.var
const evaluateSubqueryValues = (env: ParseEnv, sub: SelectAst, outerKey?: string): Record<string, any> => {
        const tsl = env.tsl
        const aggs = collectAggregates([], sub.projection)
        env.scope.aggregates = aggs
        initAggregates(env, aggs)
        const projKeys = Object.keys(sub.projection)
        const projTypes: Record<string, string> = {}
        const projVars: Record<string, any> = {}
        const projIsAgg: Record<string, boolean> = {}
        const aggKey = new Map<any, string>()
        for (const k of projKeys) {
                const node = sub.projection[k]
                const type = inferProjType(node)
                projTypes[k] = type
                projIsAgg[k] = node?.kind === KIND_AGG
                if (projIsAgg[k]) aggKey.set(node, k)
                else projVars[k] = aggInitNode(env, type, 'sum').toVar()
        }
        const captureProjections = () => {
                for (const k of projKeys) if (!projIsAgg[k]) projVars[k].assign(evalExpr(env, sub.projection[k]))
        }
        const fromKey = sub.from.alias || sub.from.name
        const sameAsOuter = outerKey === fromKey
        const restoreFrom = env.rowIndex[fromKey]
        if (sub.joins.length === 0 && !sameAsOuter) {
                tsl.Loop(sub.from.maxRows, ({ i }: any) => {
                        env.rowIndex[fromKey] = i
                        const a = aliveCell(env, sub.from, i)
                        tsl.If(a.x.equal(tsl.float(1)), () => {
                                const body = () => {
                                        aggs.forEach((ag) => accumulateAggregate(env, ag))
                                        captureProjections()
                                }
                                if (sub.where) tsl.If(evalExpr(env, sub.where), body)
                                else body()
                        })
                })
        } else if (sub.joins.length > 0) {
                const j = sub.joins[0].table
                const jKey = j.alias || j.name
                tsl.Loop(j.maxRows, ({ i }: any) => {
                        env.rowIndex[jKey] = i
                        const a = aliveCell(env, j, i)
                        tsl.If(a.x.equal(tsl.float(1)).and(evalExpr(env, sub.joins[0].on)), () => {
                                const body = () => {
                                        aggs.forEach((ag) => accumulateAggregate(env, ag))
                                        captureProjections()
                                }
                                if (sub.where) tsl.If(evalExpr(env, sub.where), body)
                                else body()
                        })
                })
                delete env.rowIndex[jKey]
        } else {
                const body = () => {
                        aggs.forEach((ag) => accumulateAggregate(env, ag))
                        captureProjections()
                }
                if (sub.where) tsl.If(evalExpr(env, sub.where), body)
                else body()
        }
        env.rowIndex[fromKey] = restoreFrom
        aggs.forEach((a) => finalizeAggregate(env, a))
        const values: Record<string, any> = {}
        for (const k of projKeys) {
                if (projIsAgg[k]) {
                        const ag = aggs.find((a) => a.node === sub.projection[k])
                        values[k] = aggValueOf(ag)
                } else values[k] = projVars[k]
        }
        env.scope.aggregates = []
        return values
}
const buildSelect = (env: ParseEnv, ast: SelectAst) => {
        const tsl = env.tsl
        const fromKey = ast.from.alias || ast.from.name
        return tsl.Fn(() => {
                env.rowIndex = {}
                env.subqueryValues = {}
                env.scope = {}
                env.rowIndex[fromKey] = tsl.instanceIndex
                guardAlive(env, ast.from)
                if (ast.where) tsl.If(evalExpr(env, ast.where).not(), () => tsl.Return())
                for (const k of Object.keys(ast.projection)) evalExpr(env, ast.projection[k])
        })().compute(ast.from.maxRows)
}
const buildInsertCompute = (env: ParseEnv, ast: InsertAst, freeStart: number, srcNode: any) => {
        const tsl = env.tsl
        const fromKey = ast.into.name
        const t = env.runtime.tables[ast.into.name]
        const cols = ast.into.order
        return tsl.Fn(() => {
                env.rowIndex = {}
                env.subqueryValues = {}
                env.scope = {}
                tsl.If(tsl.instanceIndex.greaterThanEqual(tsl.int(ast.rows.length)), () => tsl.Return())
                const target = tsl.instanceIndex.add(tsl.int(freeStart))
                env.rowIndex[fromKey] = target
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
const writeSet = (env: ParseEnv, ast: UpdateAst) => {
        for (const k of Object.keys(ast.set)) {
                const decoded = decodeSetTarget(ast, k, ast.set[k])
                if (!decoded) continue
                const value = evalExpr(env, decoded.value)
                if (value === null || value === undefined) continue
                writeColumn(env, decoded.col, value, decoded.swizzle)
        }
}
const buildUpdate = (env: ParseEnv, ast: UpdateAst) => {
        const tsl = env.tsl
        const fromKey = ast.target.alias || ast.target.name
        const subAst: SelectAst | null = ast.from?.__subquery || null
        const joinTable: TableSpec | null = ast.from?.__joined || null
        return tsl.Fn(() => {
                env.rowIndex = {}
                env.subqueryValues = {}
                env.scope = {}
                env.rowIndex[fromKey] = tsl.instanceIndex
                guardAlive(env, ast.target)
                const inner = () => {
                        if (ast.where) tsl.If(evalExpr(env, ast.where).not(), () => tsl.Return())
                        writeSet(env, ast)
                }
                if (subAst) {
                        const values = evaluateSubqueryValues(env, subAst, fromKey)
                        env.subqueryValues[ast.from?.alias || subAst.as || 'sub'] = values
                        inner()
                } else if (joinTable) {
                        const jKey = joinTable.alias || joinTable.name
                        tsl.Loop(joinTable.maxRows, ({ i }: any) => {
                                env.rowIndex[jKey] = i
                                const a = aliveCell(env, joinTable, i)
                                tsl.If(a.x.equal(tsl.float(1)), inner)
                        })
                } else inner()
        })().compute(ast.target.maxRows)
}
const buildDelete = (env: ParseEnv, ast: DeleteAst) => {
        const tsl = env.tsl
        const fromKey = ast.target.alias || ast.target.name
        const subAst: SelectAst | null = (ast.from as any)?.__subquery || null
        const joinTable: TableSpec | null = (ast.from as any)?.__joined || null
        return tsl.Fn(() => {
                env.rowIndex = {}
                env.subqueryValues = {}
                env.scope = {}
                env.rowIndex[fromKey] = tsl.instanceIndex
                guardAlive(env, ast.target)
                const inner = () => {
                        if (ast.where) tsl.If(evalExpr(env, ast.where).not(), () => tsl.Return())
                        aliveCell(env, ast.target, tsl.instanceIndex).x.assign(tsl.float(0))
                }
                if (subAst) {
                        const values = evaluateSubqueryValues(env, subAst, fromKey)
                        env.subqueryValues[(ast.from as any)?.alias || subAst.as || 'sub'] = values
                        inner()
                } else if (joinTable) {
                        const jKey = joinTable.alias || joinTable.name
                        tsl.Loop(joinTable.maxRows, ({ i }: any) => {
                                env.rowIndex[jKey] = i
                                const a = aliveCell(env, joinTable, i)
                                tsl.If(a.x.equal(tsl.float(1)), inner)
                        })
                } else inner()
        })().compute(ast.target.maxRows)
}
const ensureRegistered = (env: ParseEnv, ast: AnyAst) => {
        const reg = (s: TableSpec | undefined) => {
                if (!s || env.runtime.tables[s.name]) return
                ;(env.runtime as any).register?.(s)
        }
        if ((ast as any).from && typeof (ast as any).from === 'object' && 'name' in (ast as any).from) reg((ast as any).from)
        if ((ast as any).target) reg((ast as any).target)
        if ((ast as any).into) reg((ast as any).into)
        const fromAny = (ast as any).from
        if (fromAny?.__joined) reg(fromAny.__joined)
        if (fromAny?.__subquery) {
                reg(fromAny.__subquery.from)
                fromAny.__subquery.joins?.forEach((j: any) => reg(j.table))
        }
        if ((ast as any).joins) (ast as any).joins.forEach((j: any) => reg(j.table))
}
export const parse = (env: ParseEnv, ast: AnyAst, ctx?: any) => {
        env.subqueryValues = env.subqueryValues || {}
        env.scope = env.scope || {}
        ensureRegistered(env, ast)
        if (ast.kind === 'select') return buildSelect(env, ast)
        if (ast.kind === 'insert') return buildInsertCompute(env, ast, ctx?.freeStart ?? 0, ctx?.srcNode)
        if (ast.kind === 'update') return buildUpdate(env, ast)
        if (ast.kind === 'delete') return buildDelete(env, ast)
        return null
}

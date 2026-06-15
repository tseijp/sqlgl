import { KIND_PK, KIND_REF, KIND_BINARY, KIND_LIT, KIND_FUNC, KIND_AGG, KIND_LOGICAL, KIND_NOT } from './utils/const'
import type { ColumnSpec, ColumnType } from './types'
const SWIZZLES = new Set(['x', 'y', 'z', 'w', 'r', 'g', 'b', 'a'])
const BINARY_OPS = new Set(['add', 'sub', 'mul', 'div', 'mod', 'equal', 'notEqual', 'lessThan', 'greaterThan', 'lessThanEqual', 'greaterThanEqual', 'and', 'or'])
const ASSIGN_OPS = new Set(['assign', 'addAssign', 'subAssign', 'mulAssign', 'divAssign'])
const UNARY_FUNCS = new Set(['cast', 'toFloat', 'toInt', 'toBool', 'toVec2', 'toVec3', 'toVec4', 'normalize', 'negate', 'abs', 'fract', 'floor', 'sign', 'length', 'not'])
const AST_KINDS = new Set([KIND_REF, KIND_BINARY, KIND_FUNC, KIND_LIT, KIND_AGG, KIND_LOGICAL, KIND_NOT])
const isAst = (v: any) => !!v && typeof v === 'object' && AST_KINDS.has(v.kind)
const wrapLit = (value: any) => makeExpr({ kind: KIND_LIT, value })
const wrapBin = (op: string, left: any, right: any) => makeExpr({ kind: KIND_BINARY, op, left, right })
const wrapMember = (left: any, name: string) => makeExpr({ kind: KIND_FUNC, name: 'member', args: [left, name] })
const wrapAssign = (op: string, target: any, value: any) => makeExpr({ kind: KIND_FUNC, name: op, args: [target, value] })
const wrapCall = (name: string, args: any[]) => makeExpr({ kind: KIND_FUNC, name, args })
export const makeExpr = (node: any): any => {
        return new Proxy(node, {
                get(target, prop: string) {
                        if (prop in target) return (target as any)[prop]
                        if (prop === 'then') return undefined
                        if (typeof prop === 'symbol') return undefined
                        if (SWIZZLES.has(prop)) return wrapMember(target, prop)
                        if (BINARY_OPS.has(prop)) return (other: any) => wrapBin(prop, target, lift(other))
                        if (ASSIGN_OPS.has(prop)) return (other: any) => wrapAssign(prop, target, lift(other))
                        if (UNARY_FUNCS.has(prop)) return (...args: any[]) => wrapCall(prop, [target, ...args.map(lift)])
                        return wrapMember(target, prop)
                },
        })
}
export const lift = (value: any): any => {
        if (isAst(value)) return value
        if (value && value.__column) return value.__ref
        return wrapLit(value)
}
export interface Column {
        __column: ColumnSpec
        __ref: any
}
export const buildColumn = (spec: ColumnSpec): any => {
        const ref = makeExpr({ kind: KIND_REF, column: spec })
        ;(ref as any).__column = spec
        ;(ref as any).__ref = ref
        return ref
}
const colSpec = (type: ColumnType, kind: 'pk' | 'column' = 'column') => ({ __spec: { kind, type } })
const dual = (type: ColumnType, n: number) =>
        function (...args: any[]): any {
                if (args.length === 0) return colSpec(type)
                return wrapCall(type, args.slice(0, n).map(lift))
        }
export const pk = (col?: any): any => {
        if (col?.__spec) return { __spec: { kind: KIND_PK, type: col.__spec.type } }
        return colSpec('int', 'pk')
}
export const float = dual('float', 1)
export const int = dual('int', 1)
export const bool = dual('bool', 1)
export const vec2 = dual('vec2', 2)
export const vec3 = dual('vec3', 3)
export const vec4 = dual('vec4', 4)
export const ivec3 = (...args: any[]) => wrapCall('ivec3', args.map(lift))

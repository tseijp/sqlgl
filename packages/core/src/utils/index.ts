import { ALIVE_FIELD } from './const'
import { sizeOf } from './utils'
import type { TableSpec, ColumnSpec } from '../types'
export interface ColumnRuntime {
        spec: ColumnSpec
        size: number
        slot: number
}
export interface TableRuntime {
        spec: TableSpec
        attr: any
        node: any
        stride: number
        columns: Record<string, ColumnRuntime>
}
export interface BuildArgs {
        three: any
        tsl: any
}
export interface DbRuntime {
        tables: Record<string, TableRuntime>
        register(spec: TableSpec): TableRuntime
        attrOf(name: string): any
        nodeOf(name: string): any
}
export const build = ({ three, tsl }: BuildArgs): DbRuntime => {
        const tables: Record<string, TableRuntime> = {}
        const register = (spec: TableSpec): TableRuntime => {
                if (tables[spec.name]) return tables[spec.name]
                let slot = 0
                const columns: Record<string, ColumnRuntime> = {}
                for (const k of spec.order) {
                        const cspec = (spec.columns as any)[k].__column as ColumnSpec
                        columns[k] = { spec: cspec, size: sizeOf(cspec.type), slot: slot++ }
                }
                const aliveSpec = (spec.columns as any)[ALIVE_FIELD].__column as ColumnSpec
                columns[ALIVE_FIELD] = { spec: aliveSpec, size: 1, slot: slot++ }
                const stride = slot
                const cpu = new Float32Array(spec.maxRows * stride * 4)
                const attr = new three.StorageInstancedBufferAttribute(cpu, 4)
                const node = tsl.storage(attr, 'vec4', spec.maxRows * stride)
                const t: TableRuntime = { spec, attr, node, stride, columns }
                tables[spec.name] = t
                return t
        }
        const attrOf = (name: string) => tables[name]?.attr
        const nodeOf = (name: string) => tables[name]?.node
        return { tables, register, attrOf, nodeOf }
}

import { TYPE_SIZE, TYPE_IS_INT } from './const'
import type { ColumnType } from '../types'
export const is = {
        arr: Array.isArray,
        bol: (a: unknown): a is boolean => typeof a === 'boolean',
        str: (a: unknown): a is string => typeof a === 'string',
        num: (a: unknown): a is number => typeof a === 'number',
        fun: (a: unknown): a is Function => typeof a === 'function',
        obj: (a: unknown): a is object => !!a && a.constructor.name === 'Object',
        nul: (a: unknown): a is null => a === null,
        und: (a: unknown): a is undefined => typeof a === 'undefined',
}
export const sizeOf = (type: ColumnType) => TYPE_SIZE[type]
export const isInt = (type: ColumnType) => !!TYPE_IS_INT[type]
export const valuesToArray = (value: any, type: ColumnType): number[] => {
        const n = sizeOf(type)
        if (is.arr(value)) return Array.from({ length: n }, (_, i) => Number(value[i] ?? 0))
        if (type === 'bool') return [value ? 1 : 0]
        return [Number(value ?? 0)]
}
export const writeSlot = (arr: any, base: number, values: number[]) => {
        for (let i = 0; i < values.length; i++) arr[base + i] = values[i]
}
export const readSlot = (arr: any, base: number, size: number) => {
        const out = new Array<number>(size)
        for (let i = 0; i < size; i++) out[i] = arr[base + i]
        return out
}
export const decodeRow = (size: number, slot: number[], type: ColumnType): any => {
        if (size === 1 && type === 'bool') return slot[0] === 1
        if (size === 1) return slot[0]
        return slot.slice(0, size)
}
export const findFreeRow = (alive: any, max: number) => {
        for (let i = 0; i < max; i++) if (!alive[i]) return i
        return -1
}
export const seedRandom = (i: number) => Math.sin(i * 12.9898 + 78.233) * 43758.5453 % 1

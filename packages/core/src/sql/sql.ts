import { Column } from '../column'
import { Table } from '../table'

export interface SQL<T = unknown> {}

export type SQLChunk =
        | string //
        | SQLChunk[]
        | Placeholder
        | SQL
        | Column
        | Table

export type Encoder = {}

export interface Placeholder {}

export const sql = () => {}

export const empty = () => {}

export const fromList = (list: SQLChunk[]) => {}

export const raw = (str: string) => {}

export const join = (chunks: SQLChunk[], separator?: SQLChunk) => {}

export const identifier = (value: string) => {}

export const placeholder = (name: string) => {}

export const param = <T>(value: T, encoder?: Encoder) => {}

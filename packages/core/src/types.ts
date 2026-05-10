export type ColumnType = 'float' | 'int' | 'bool' | 'vec2' | 'vec3' | 'vec4'
export interface ColumnSpec {
        kind: 'pk' | 'column'
        type: ColumnType
        name: string
        tableName: string
        alias?: string
}
export interface TableSpec {
        name: string
        alias?: string
        columns: Record<string, any>
        order: string[]
        maxRows: number
}
export interface Lit {
        kind: 'lit'
        value: any
        type?: ColumnType
}
export interface ColRef {
        kind: 'ref'
        column: ColumnSpec
        path?: string[]
}
export interface Binary {
        kind: 'binary'
        op: string
        left: any
        right: any
}
export interface Logical {
        kind: 'logical'
        op: 'and' | 'or'
        list: any[]
}
export interface Not {
        kind: 'not'
        node: any
}
export interface Agg {
        kind: 'agg'
        name: 'sum' | 'avg' | 'count' | 'min' | 'max'
        node: any
}
export interface Func {
        kind: 'func'
        name: string
        args: any[]
}
export interface SelectAst {
        kind: 'select'
        from: TableSpec
        projection: Record<string, any>
        where?: any
        joins: { table: TableSpec; on: any }[]
        groupBy: any[]
        as?: string
}
export interface InsertAst {
        kind: 'insert'
        into: TableSpec
        rows: any[]
}
export interface JoinFrom {
        __joined?: TableSpec
        __subquery?: SelectAst
        alias?: string
}
export interface UpdateAst {
        kind: 'update'
        target: TableSpec
        set: Record<string, any>
        where?: any
        from?: JoinFrom
}
export interface DeleteAst {
        kind: 'delete'
        target: TableSpec
        where?: any
        from?: JoinFrom
}
export type AnyAst = SelectAst | InsertAst | UpdateAst | DeleteAst
export interface Config {
        maxRows?: number
}

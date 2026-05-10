import { SQL } from './sql/sql'
import { Table } from './table'

export const db = () => {
        return {
                $count(table: Table, filter?: SQL) {},
                with(...queries: SQL[]) {},
                run(query: SQL | string) {},
                all(query: SQL | string) {},
                get(query: SQL | string) {},
                values(query: SQL | string) {},
                transaction(transaction: () => Promise<void>, config: {}) {},
        }
}

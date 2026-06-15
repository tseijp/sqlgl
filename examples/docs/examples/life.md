# Game of Life

```jsx live noInline
const SIZE = 32

const cells = table('cells', {
        x: pk(int()),
        y: pk(int()),
        alive: bool(),
})

const gl = createWebGPURenderer(THREE, TSL)

const tick = async () => {
        const c2 = cells.as('c2')
        const next = db
                .select({
                        x: cells.x,
                        y: cells.y,
                        aliveNeighbors: sum(c2.alive.cast(int())),
                })
                .from(cells)
                .innerJoin(c2, and(eq(c2.x, cells.x.add(1)), eq(c2.y, cells.y)))
                .groupBy(cells.x, cells.y)
                .as('next')
        await db
                .update(cells)
                .set({ alive: next.aliveNeighbors.equal(int(3)) })
                .from(next)
                .where(and(eq(cells.x, next.x), eq(cells.y, next.y)))
                .execute()
}

const Board = () => {
        const [ready, setReady] = useState(false)
        useEffect(() => {
                let cancelled = false
                const init = async () => {
                        while (!db.isReady()) {
                                if (cancelled) return
                                await new Promise((r) => setTimeout(r, 50))
                        }
                        const rows = []
                        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) rows.push({ x, y, alive: Math.random() > 0.7 })
                        await db.insert(cells).values(rows).execute()
                        setReady(true)
                }
                init()
                return () => {
                        cancelled = true
                }
        }, [])
        useFrame(() => {
                if (!ready) return
                tick()
        })
        if (!ready) return null
        const xs = db.scalarNode(cells, cells.x)
        const ys = db.scalarNode(cells, cells.y)
        const alive = db.scalarNode(cells, cells.alive).equal(TSL.float(1))
        const cellPos = TSL.vec3(xs.sub(SIZE / 2), ys.sub(SIZE / 2), TSL.float(0))
        const hidden = TSL.vec3(0, -1e6, 0)
        return (
                <instancedMesh args={[undefined, undefined, SIZE * SIZE]}>
                        <boxGeometry args={[0.9, 0.9, 0.9]} />
                        <meshBasicNodeMaterial colorNode={TSL.vec3(0.5, 1, 0.5)} positionNode={TSL.positionLocal.add(TSL.select(alive, cellPos, hidden))} />
                </instancedMesh>
        )
}

render(
        <Canvas gl={gl} style={{ height: '420px', background: '#000' }} camera={{ position: [0, 0, SIZE] }}>
                <Board />
        </Canvas>,
)
```

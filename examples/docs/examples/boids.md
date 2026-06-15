# Boids

```jsx live noInline
const boids = table('boids', {
        id: pk(),
        position: vec3(),
        velocity: vec3(),
})

const gl = createWebGPURenderer(THREE, TSL)

const tick = async (dt = 0) => {
        const p2 = boids.as('p2')
        const neighbors = db
                .select({ self: boids.id, avgVel: avg(p2.velocity) })
                .from(boids)
                .innerJoin(p2, lt(distance(boids.position, p2.position), 5))
                .where(ne(boids.id, p2.id))
                .groupBy(boids.id)
                .as('neighbors')
        await db
                .update(boids)
                .set({
                        velocity: boids.velocity.add(neighbors.avgVel.sub(boids.velocity).mul(0.1)),
                        position: boids.position.add(boids.velocity.mul(dt)),
                })
                .from(neighbors)
                .where(eq(boids.id, neighbors.self))
                .execute()
}

const Flock = () => {
        const [ready, setReady] = useState(false)
        useEffect(() => {
                let cancelled = false
                const init = async () => {
                        while (!db.isReady()) {
                                if (cancelled) return
                                await new Promise((r) => setTimeout(r, 50))
                        }
                        await db
                                .insert(boids)
                                .values(
                                        Array.from({ length: 256 }, () => ({
                                                position: [Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2],
                                                velocity: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5],
                                        })),
                                )
                                .execute()
                        setReady(true)
                }
                init()
                return () => {
                        cancelled = true
                }
        }, [])
        useFrame((_, dt) => {
                if (!ready) return
                tick(dt)
        })
        if (!ready) return null
        return (
                <instancedMesh args={[undefined, undefined, 256]}>
                        <coneGeometry args={[0.05, 0.2, 6]} />
                        <meshBasicNodeMaterial colorNode={TSL.vec3(0.5, 0.75, 1)} positionNode={TSL.positionLocal.add(db.positionNode(boids))} />
                </instancedMesh>
        )
}

render(
        <Canvas gl={gl} style={{ height: '320px', background: '#0a0f18' }} camera={{ position: [0, 0, 8] }}>
                <Flock />
        </Canvas>,
)
```

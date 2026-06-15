# Falling Snow

```jsx live noInline
const snow = table('snow', {
        id: pk(),
        position: vec2(),
        velocity: vec2(),
})

const gl = createWebGPURenderer(THREE, TSL)

const tick = (dt = 0) =>
        db.transaction(async (tx) => {
                await tx
                        .update(snow)
                        .set({ position: snow.position.add(snow.velocity.mul(dt)) })
                        .execute()
                await tx
                        .update(snow)
                        .set({ position: snow.position.y.assign(1) })
                        .where(lt(snow.position.y, 0))
                        .execute()
        })

const Snow = () => {
        const [ready, setReady] = useState(false)
        useEffect(() => {
                let cancelled = false
                const init = async () => {
                        while (!db.isReady()) {
                                if (cancelled) return
                                await new Promise((r) => setTimeout(r, 50))
                        }
                        await db
                                .insert(snow)
                                .values(
                                        Array.from({ length: 2000 }, () => ({
                                                position: [Math.random() * 2 - 1, Math.random()],
                                                velocity: [0, -Math.random() * 0.5 - 0.2],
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
                <instancedMesh args={[undefined, undefined, 2000]}>
                        <sphereGeometry args={[0.01, 6, 6]} />
                        <meshBasicNodeMaterial colorNode={TSL.vec3(1, 1, 1)} positionNode={TSL.positionLocal.add(db.positionNode(snow))} />
                </instancedMesh>
        )
}

render(
        <Canvas gl={gl} style={{ height: '320px', background: '#111' }} camera={{ position: [0, 0.5, 2] }}>
                <Snow />
        </Canvas>,
)
```

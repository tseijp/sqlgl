# Hello Particles

```jsx live noInline
const particles = table('particles', {
        id: pk(),
        position: vec3(),
        color: vec4(),
        lifetime: float(),
})

const gl = createWebGPURenderer(THREE, TSL)

const Particles = () => {
        const [ready, setReady] = useState(false)
        useEffect(() => {
                let cancelled = false
                const init = async () => {
                        while (!db.isReady()) {
                                if (cancelled) return
                                await new Promise((r) => setTimeout(r, 50))
                        }
                        await db
                                .insert(particles)
                                .values(
                                        Array.from({ length: 1000 }, () => ({
                                                position: [Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2],
                                                color: [Math.random(), Math.random(), Math.random(), 1],
                                                lifetime: Math.random(),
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
        if (!ready) return null
        const colorCell = db.cellNode(particles, particles.color)
        return (
                <instancedMesh args={[undefined, undefined, 1000]}>
                        <sphereGeometry args={[0.04, 6, 6]} />
                        <meshBasicNodeMaterial colorNode={TSL.vec3(colorCell.x, colorCell.y, colorCell.z)} positionNode={TSL.positionLocal.add(db.positionNode(particles))} />
                </instancedMesh>
        )
}

render(
        <Canvas gl={gl} style={{ height: '320px', background: '#000' }} camera={{ position: [0, 0, 6] }}>
                <Particles />
        </Canvas>,
)
```

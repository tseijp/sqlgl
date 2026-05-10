# Hiyoko Farm

```jsx live noInline
const hiyoko = table('hiyoko', {
        id: pk(),
        position: vec3(),
        smoothed: vec3(),
        size: int(),
        alive: bool(),
})

const feed = table('feed', {
        id: pk(),
        position: vec3(),
        alive: bool(),
})

const gl = createWebGPURenderer(THREE, TSL)

const nearestFeed = db
        .select({ hiyokoId: hiyoko.id, feedPos: feed.position })
        .from(hiyoko)
        .innerJoin(feed, lt(distance(hiyoko.position, feed.position), 5))
        .where(eq(hiyoko.alive, true))
        .groupBy(hiyoko.id)
        .as('nearestFeed')

const seekFeed = () =>
        db
                .update(hiyoko)
                .set({
                        smoothed: normalize(nearestFeed.feedPos.sub(hiyoko.position)).mul(0.1).add(hiyoko.smoothed.mul(0.9)),
                        position: ivec3(hiyoko.smoothed),
                })
                .from(nearestFeed)
                .where(eq(hiyoko.id, nearestFeed.hiyokoId))
                .execute()

const eatFeed = async () => {
        const eaten = db
                .select({ hiyokoId: hiyoko.id, feedId: feed.id })
                .from(hiyoko)
                .innerJoin(feed, lt(distance(hiyoko.position, feed.position), 0.5))
                .where(and(eq(hiyoko.alive, true), eq(feed.alive, true)))
                .as('eaten')
        await db.transaction(async (tx) => {
                await tx
                        .update(hiyoko)
                        .set({ size: hiyoko.size.add(1) })
                        .from(eaten)
                        .where(eq(hiyoko.id, eaten.hiyokoId))
                        .execute()
                await tx.delete(feed).from(eaten).where(eq(feed.id, eaten.feedId)).execute()
        })
}

const dropFeed = (cx = 0, cz = 0) =>
        db
                .insert(feed)
                .values([
                        {
                                position: [cx + Math.random() * 10 - 5, 0, cz + Math.random() * 10 - 5],
                                alive: true,
                        },
                ])
                .execute()

const Farm = () => {
        const [ready, setReady] = useState(false)
        useEffect(() => {
                let cancelled = false
                const init = async () => {
                        while (!db.isReady()) {
                                if (cancelled) return
                                await new Promise((r) => setTimeout(r, 50))
                        }
                        await db
                                .insert(hiyoko)
                                .values(
                                        Array.from({ length: 16 }, () => ({
                                                position: [Math.random() * 10 - 5, 0, Math.random() * 10 - 5],
                                                smoothed: [0, 0, 0],
                                                size: 1,
                                                alive: true,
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
        useFrame(() => {
                if (!ready) return
                seekFeed()
                eatFeed()
        })
        if (!ready) return null
        const sizeAttr = db.scalarNode(hiyoko, hiyoko.size)
        const hiyokoScale = TSL.float(0.5).add(sizeAttr.mul(0.15))
        return (
                <>
                        <ambientLight intensity={0.6} />
                        <directionalLight position={[10, 10, 5]} />
                        <mesh rotation={[-Math.PI / 2, 0, 0]} onClick={(e) => dropFeed(e.point.x, e.point.z)}>
                                <planeGeometry args={[20, 20]} />
                                <meshStandardMaterial color="#1a2a10" />
                        </mesh>
                        <instancedMesh args={[undefined, undefined, 64]}>
                                <boxGeometry args={[1, 1, 1]} />
                                <meshBasicNodeMaterial colorNode={TSL.vec3(1, 0.85, 0.4)} positionNode={TSL.positionLocal.mul(hiyokoScale).add(db.positionNode(hiyoko, hiyoko.smoothed))} />
                        </instancedMesh>
                        <instancedMesh args={[undefined, undefined, 256]}>
                                <boxGeometry args={[0.4, 0.2, 0.4]} />
                                <meshBasicNodeMaterial colorNode={TSL.vec3(0.5, 0.9, 0.4)} positionNode={TSL.positionLocal.add(db.positionNode(feed))} />
                        </instancedMesh>
                </>
        )
}

render(
        <Canvas gl={gl} style={{ height: '420px', background: '#0a0f08' }} camera={{ position: [0, 12, 12] }}>
                <Farm />
        </Canvas>,
)
```

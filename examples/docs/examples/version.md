```jsx live noInline
render(<>{VERSION}</>)
```

```jsx live
function Scene(props) {
        return (
                <Canvas style={{ height: '256px' }}>
                        <mesh>
                                <boxGeometry />
                        </mesh>
                        <OrbitControls />
                </Canvas>
        )
}
```

import React from 'react'
import * as SQLGL from 'sqlgl/src'
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import * as R3f from '@react-three/fiber'
import * as DREI from '@react-three/drei'

R3f.extend(THREE)

if (typeof window !== 'undefined') {
        window.THREE = THREE
        window.TSL = TSL
}

const ReactLiveScope = {
        THREE,
        TSL,
        ...TSL,
        ...React,
        ...R3f,
        ...DREI,
        ...SQLGL,
}

export default ReactLiveScope

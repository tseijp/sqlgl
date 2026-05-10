import React from 'react'
import * as SQLGL from 'sqlgl/src'
import * as THREE from 'three'
import * as R3f from '@react-three/fiber'
import * as DREI from '@react-three/drei'

const ReactLiveScope = {
        React,
        THREE,
        ...R3f,
        ...DREI,
        ...SQLGL,
}

export default ReactLiveScope

import { db } from './database'
export const createWebGPURenderer = (THREE: any, TSL: any) => async (props: any) => {
        const renderer = new THREE.WebGPURenderer({ ...props, requiredLimits: { maxStorageBuffersPerShaderStage: 10 } })
        await renderer.init()
        await db.connect({ three: THREE, tsl: TSL, renderer })
        return renderer
}

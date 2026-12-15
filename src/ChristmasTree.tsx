import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'

export type TreeGesture = 'NO_HAND' | 'OPEN_PALM' | 'CLOSED_FIST' | 'Pinch' | 'Analyzing…'
export type HandControl = { gesture: TreeGesture; pinchX: number }

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.18, 'rgba(255,255,255,.72)')
  gradient.addColorStop(0.42, 'rgba(255,255,255,.18)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

function createFirBoughGeometry() {
  const positions: number[] = []
  const indices: number[] = []
  const addNeedle = (start: THREE.Vector3, end: THREE.Vector3, radius: number) => {
    const direction = end.clone().sub(start).normalize()
    const reference = Math.abs(direction.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
    const side = new THREE.Vector3().crossVectors(direction, reference).normalize().multiplyScalar(radius)
    const lift = new THREE.Vector3().crossVectors(direction, side).normalize().multiplyScalar(radius * 0.58)
    const ring = [
      start.clone().add(side).add(lift),
      start.clone().sub(side).add(lift),
      start.clone().sub(side).sub(lift),
      start.clone().add(side).sub(lift),
    ]
    const first = positions.length / 3
    for (const point of [...ring, end]) positions.push(point.x, point.y, point.z)
    for (let corner = 0; corner < 4; corner++) indices.push(first + corner, first + (corner + 1) % 4, first + 4)
    indices.push(first, first + 2, first + 1, first, first + 3, first + 2)
  }

  addNeedle(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.1, 1), 0.012)
  for (const side of [-1, 1]) {
    for (let station = 0; station < 7; station++) {
      const z = 0.12 + station * 0.112
      const root = new THREE.Vector3(0, -0.02 - z * 0.1, z)
      const twigTip = new THREE.Vector3(side * (0.18 + station * 0.018), root.y - 0.045, z + 0.14)
      addNeedle(root, twigTip, 0.008)
      for (let needle = 0; needle < 5; needle++) {
        const base = root.clone().lerp(twigTip, 0.2 + needle * 0.15)
        const tip = base.clone().add(new THREE.Vector3(side * 0.055, (needle - 2) * 0.018, 0.065 + station * 0.003))
        addNeedle(base, tip, 0.0065)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function createGroundShadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 8, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(0,0,0,0.42)')
  gradient.addColorStop(0.48, 'rgba(0,0,0,0.2)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function makeGift(color: number, ribbon: number, x: number, z: number, scale: number) {
  const group = new THREE.Group()
  const box = new THREE.Mesh(new THREE.BoxGeometry(scale, scale * 0.76, scale), new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.12 }))
  box.position.y = scale * 0.38; group.add(box)
  const bandMat = new THREE.MeshStandardMaterial({ color: ribbon, metalness: 0.48, roughness: 0.28 })
  const bandA = new THREE.Mesh(new THREE.BoxGeometry(scale * 0.18, scale * 0.79, scale * 1.01), bandMat)
  bandA.position.y = scale * 0.39; group.add(bandA)
  const bandB = new THREE.Mesh(new THREE.BoxGeometry(scale * 1.01, scale * 0.79, scale * 0.18), bandMat)
  bandB.position.y = scale * 0.39; group.add(bandB)
  const bow = new THREE.Mesh(new THREE.TorusGeometry(scale * 0.13, scale * 0.035, 7, 12), bandMat)
  bow.position.y = scale * 0.82; bow.rotation.x = Math.PI / 2; group.add(bow)
  group.position.set(x, 0, z)
  return group
}

export function ChristmasTree({ gesture, controlRef, started, onStart }: { gesture: TreeGesture; controlRef: RefObject<HandControl>; started: boolean; onStart: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#071110')
    scene.fog = new THREE.FogExp2('#071110', 0.045)
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 3.7, 11.8)
    camera.lookAt(0, 2.15, 0)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.22
    host.appendChild(renderer.domElement)

    scene.add(new THREE.AmbientLight('#bad5c3', 1.5))
    const moon = new THREE.DirectionalLight('#dcebdd', 3.2); moon.position.set(-4, 8, 6); scene.add(moon)
    const goldFill = new THREE.PointLight('#ffcb68', 55, 16); goldFill.position.set(2.5, 4.5, 2); scene.add(goldFill)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 80), new THREE.MeshStandardMaterial({ color: '#10201b', roughness: 0.78, metalness: 0.12 }))
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.04; scene.add(floor)
    const treeFormation = new THREE.Group(); scene.add(treeFormation)

    const particleCount = 6500
    const base = new Float32Array(particleCount * 3)
    const positions = new Float32Array(particleCount * 3)
    const scatter = new Float32Array(particleCount * 3)
    const colors = new Float32Array(particleCount * 3)
    const twinklePhase = new Float32Array(particleCount)
    const particlePalette = ['#43d77d', '#b9ffc7', '#08734a', '#f3c85e', '#fff0c4'].map((color) => new THREE.Color(color))
    let seed = 12943
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
    const foliageGroup = new THREE.Group()
    foliageGroup.scale.setScalar(0)
    treeFormation.add(foliageGroup)
    const foliageGeometry = createFirBoughGeometry()
    const foliageMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.015, side: THREE.DoubleSide })
    const foliageTints = ['#073d2c', '#0b5036', '#0e6540', '#14744a', '#0a4933'].map((color) => new THREE.Color(color))
    const foliageTierCount = 16
    const foliageBranchesPerTier = 10
    const foliageInstances = new THREE.InstancedMesh(foliageGeometry, foliageMaterial, foliageTierCount * foliageBranchesPerTier)
    foliageInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage)
    foliageInstances.castShadow = false
    foliageInstances.receiveShadow = false
    let foliageSeed = 41873
    const foliageRandom = () => { foliageSeed = (foliageSeed * 16807) % 2147483647; return (foliageSeed - 1) / 2147483646 }
    const branchPosition = new THREE.Vector3()
    const branchRotation = new THREE.Quaternion()
    const branchScale = new THREE.Vector3()
    const branchMatrix = new THREE.Matrix4()
    for (let tier = 0; tier < foliageTierCount; tier++) {
      const progress = tier / (foliageTierCount - 1)
      const y = 0.2 + progress * 4.88
      const layerRadius = 2.16 * Math.pow(1 - progress, 0.82) + 0.035
      for (let branch = 0; branch < foliageBranchesPerTier; branch++) {
        const angle = (branch / foliageBranchesPerTier) * Math.PI * 2 + tier * 0.19 + (foliageRandom() - 0.5) * 0.12
        const length = layerRadius * (0.94 + foliageRandom() * 0.14)
        branchPosition.set(Math.sin(angle) * 0.045, y + (foliageRandom() - 0.5) * 0.055, Math.cos(angle) * 0.045)
        branchRotation.setFromEuler(new THREE.Euler((foliageRandom() - 0.5) * 0.1, angle, (foliageRandom() - 0.5) * 0.1))
        branchScale.set(length * (0.94 + foliageRandom() * 0.12), length * (0.92 + foliageRandom() * 0.16), length)
        branchMatrix.compose(branchPosition, branchRotation, branchScale)
        const instanceIndex = tier * foliageBranchesPerTier + branch
        foliageInstances.setMatrixAt(instanceIndex, branchMatrix)
        const shade = foliageTints[Math.floor(foliageRandom() * foliageTints.length)]
        foliageInstances.setColorAt(instanceIndex, shade)
      }
    }
    foliageInstances.instanceMatrix.needsUpdate = true
    if (foliageInstances.instanceColor) foliageInstances.instanceColor.needsUpdate = true
    foliageGroup.add(foliageInstances)
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.2, 5.12, 8),
      new THREE.MeshStandardMaterial({ color: '#49301f', roughness: 0.94, metalness: 0.01 }),
    )
    trunk.position.y = 2.56
    foliageGroup.add(trunk)
    const groundShadowTexture = createGroundShadowTexture()
    const groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 3.35),
      new THREE.MeshBasicMaterial({ color: '#08110c', map: groundShadowTexture, transparent: true, opacity: 0.72, depthWrite: false }),
    )
    groundShadow.rotation.x = -Math.PI / 2
    groundShadow.position.y = 0.008
    foliageGroup.add(groundShadow)
    for (let i = 0; i < particleCount; i++) {
      const t = random()
      const y = 0.12 + t * 5.15
      const maxRadius = (1 - t) * 2.05 + 0.09
      const radius = Math.sqrt(random()) * maxRadius
      const angle = random() * Math.PI * 2 + t * 19
      const index = i * 3
      base[index] = Math.cos(angle) * radius
      base[index + 1] = y
      base[index + 2] = Math.sin(angle) * radius * 0.76
      scatter[index] = (random() - 0.5) * 12
      scatter[index + 1] = (random() - 0.1) * 9
      scatter[index + 2] = (random() - 0.5) * 11
      positions[index] = scatter[index]; positions[index + 1] = scatter[index + 1]; positions[index + 2] = scatter[index + 2]
      const tint = particlePalette[Math.floor(random() * particlePalette.length)]
      colors[index] = tint.r; colors[index + 1] = tint.g; colors[index + 2] = tint.b
      twinklePhase[i] = random() * Math.PI * 2
    }
    const greetingCanvas = document.createElement('canvas')
    greetingCanvas.width = 1280; greetingCanvas.height = 600
    const greetingContext = greetingCanvas.getContext('2d')
    const greetingSamples: Array<[number, number]> = []
    if (greetingContext) {
      greetingContext.fillStyle = '#fff'
      greetingContext.textAlign = 'center'
      greetingContext.textBaseline = 'middle'
      greetingContext.font = 'bold 116px Georgia, "Times New Roman", serif'
      greetingContext.fillText('Merry Christmas', greetingCanvas.width / 2, 190)
      greetingContext.font = 'italic 132px Georgia, "Times New Roman", serif'
      greetingContext.fillText('Grace ❤️', greetingCanvas.width / 2, 430)
      const pixels = greetingContext.getImageData(0, 0, greetingCanvas.width, greetingCanvas.height).data
      for (let y = 0; y < greetingCanvas.height; y += 4) {
        for (let x = 0; x < greetingCanvas.width; x += 4) {
          if (pixels[(y * greetingCanvas.width + x) * 4 + 3] > 100) greetingSamples.push([x, y])
        }
      }
      if (greetingSamples.length === 0) {
        console.warn('[Greeting] Georgia text produced no canvas samples; retrying with the browser serif fallback.')
        greetingContext.clearRect(0, 0, greetingCanvas.width, greetingCanvas.height)
        greetingContext.font = 'bold 110px serif'
        greetingContext.fillText('Merry Christmas', greetingCanvas.width / 2, 190)
        greetingContext.font = 'italic 126px serif'
        greetingContext.fillText('Grace ❤️', greetingCanvas.width / 2, 430)
        const fallbackPixels = greetingContext.getImageData(0, 0, greetingCanvas.width, greetingCanvas.height).data
        for (let y = 0; y < greetingCanvas.height; y += 4) {
          for (let x = 0; x < greetingCanvas.width; x += 4) {
            if (fallbackPixels[(y * greetingCanvas.width + x) * 4 + 3] > 100) greetingSamples.push([x, y])
          }
        }
      }
    }
    let greetingMinX = greetingCanvas.width
    let greetingMaxX = 0
    for (const [x] of greetingSamples) {
      greetingMinX = Math.min(greetingMinX, x)
      greetingMaxX = Math.max(greetingMaxX, x)
    }
    const greetingSampleWidth = Math.max(greetingMaxX - greetingMinX, 1)
    const greetingSampleCenterX = (greetingMinX + greetingMaxX) / 2
    const greetingTargets = new Float32Array(particleCount * 3)
    for (let i = 0; i < particleCount; i++) {
      const sample = greetingSamples.length ? greetingSamples[Math.floor(i * greetingSamples.length / particleCount) % greetingSamples.length] : [greetingCanvas.width / 2, greetingCanvas.height / 2]
      const k = i * 3
      greetingTargets[k] = (sample[0] - greetingSampleCenterX) / greetingSampleWidth
      greetingTargets[k + 1] = 2.5 + (0.5 - sample[1] / greetingCanvas.height) * 5.1
      greetingTargets[k + 2] = Math.sin(twinklePhase[i]) * 0.055
    }
    if (greetingSamples.length === 0) console.error('[Greeting] No text pixels were sampled; Merry Christmas / Grace greeting particles cannot be formed.')
    else console.info(`[Greeting] Generated ${greetingSamples.length} canvas text samples for the Merry Christmas / Grace greeting and ${particleCount} Three.js particles.`)
    const treeGeometry = new THREE.BufferGeometry()
    treeGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    treeGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const particleColors = new Float32Array(colors)
    const treeMaterial = new THREE.PointsMaterial({ size: 0.052, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.94, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    const treeParticles = new THREE.Points(treeGeometry, treeMaterial); treeFormation.add(treeParticles)
    const trailPositions = new Float32Array(positions)
    const trailColors = new Float32Array(particleCount * 3)
    const trailGold = new THREE.Color('#f7d987'), trailWhite = new THREE.Color('#fff2d2')
    for (let i = 0; i < particleCount; i++) {
      const k = i * 3, color = i % 4 === 0 ? trailWhite : trailGold
      trailColors[k] = color.r; trailColors[k + 1] = color.g; trailColors[k + 2] = color.b
    }
    const trailGeometry = new THREE.BufferGeometry()
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3))
    trailGeometry.setAttribute('color', new THREE.BufferAttribute(trailColors, 3))
    const trailMaterial = new THREE.PointsMaterial({ size: 0.075, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    const particleTrails = new THREE.Points(trailGeometry, trailMaterial); treeFormation.add(particleTrails)

    const burstCount = 1700
    const burstPositions = new Float32Array(burstCount * 3)
    const burstVelocities = new Float32Array(burstCount * 3)
    const burstColors = new Float32Array(burstCount * 3)
    const burstAges = new Float32Array(burstCount)
    const goldPalette = ['#ffdc75', '#fff5d5', '#f6a83d'].map((color) => new THREE.Color(color))
    const greetingGoldPalette = ['#ffd45f', '#fff0b3', '#ffe08a'].map((color) => new THREE.Color(color))
    const greetingChampagnePalette = ['#ffe7b8', '#fffaf0', '#fff1d7'].map((color) => new THREE.Color(color))
    for (let i = 0; i < burstCount; i++) {
      const k = i * 3
      const color = goldPalette[i % goldPalette.length]
      burstColors[k] = color.r; burstColors[k + 1] = color.g; burstColors[k + 2] = color.b
      burstAges[i] = 4
    }
    const burstGeometry = new THREE.BufferGeometry()
    burstGeometry.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3))
    burstGeometry.setAttribute('color', new THREE.BufferAttribute(burstColors, 3))
    const burstMaterial = new THREE.PointsMaterial({ size: 0.09, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
    const goldenBurst = new THREE.Points(burstGeometry, burstMaterial); scene.add(goldenBurst)

    const ornamentColors = ['#d84145', '#f0c65c', '#dfe8e8']
    const ornaments = new THREE.Group(); treeFormation.add(ornaments)
    for (let i = 0; i < 23; i++) {
      const y = 0.55 + (i / 23) * 4.25
      const fraction = (y - 0.12) / 5.2
      const r = (1 - fraction) * 2.03 + 0.07
      const angle = i * 2.399
      const color = new THREE.Color(ornamentColors[i % ornamentColors.length])
      const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.65, metalness: 0.65, roughness: 0.22 })
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.095 + (i % 3) * 0.018, 18, 14), mat)
      ball.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r * 0.76); ornaments.add(ball)
    }

    const lightPositions: number[] = [], lightColors: number[] = []
    const lightPalette = ['#ffd977', '#fff3c7', '#fca64e']
    for (let i = 0; i < 108; i++) {
      const t = i / 108, y = 0.3 + t * 4.65, r = (1 - t) * 2.06 + 0.05, a = t * Math.PI * 15
      lightPositions.push(Math.cos(a) * r, y, Math.sin(a) * r * 0.77)
      const c = new THREE.Color(lightPalette[i % lightPalette.length]); lightColors.push(c.r, c.g, c.b)
    }
    const lightGeometry = new THREE.BufferGeometry()
    lightGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lightPositions, 3))
    lightGeometry.setAttribute('color', new THREE.Float32BufferAttribute(lightColors, 3))
    const fairyLights = new THREE.Points(lightGeometry, new THREE.PointsMaterial({ size: 0.105, map: glowTexture(), vertexColors: true, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }))
    treeFormation.add(fairyLights)

    const starShape = new THREE.Shape()
    for (let i = 0; i < 10; i++) {
      const angle = Math.PI / 2 + i * Math.PI / 5
      const radius = i % 2 === 0 ? 0.4 : 0.18
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius
      if (i === 0) starShape.moveTo(x, y)
      else starShape.lineTo(x, y)
    }
    starShape.closePath()
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.11, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.035, bevelThickness: 0.035 }), new THREE.MeshStandardMaterial({ color: '#ffe18a', emissive: '#eaa72f', emissiveIntensity: 1.3, metalness: 0.72, roughness: 0.2 }))
    star.position.set(0, 5.43, 0); treeFormation.add(star)
    const starGlow = new THREE.PointLight('#ffc94f', 22, 5); starGlow.position.set(0, 5.6, 0.1); treeFormation.add(starGlow)

    const gifts = new THREE.Group(); treeFormation.add(gifts)
    gifts.add(makeGift(0x9d2631, 0xe5c46d, -1.55, 0.35, 0.85))
    gifts.add(makeGift(0x174f3e, 0xe2d7b1, 1.4, 0.55, 0.95))
    gifts.add(makeGift(0x344a85, 0xdcae51, -0.25, 1.08, 0.67))
    gifts.add(makeGift(0xc77737, 0xf1d285, 0.65, -0.15, 0.58))

    const snowCount = 1100, snowPosition = new Float32Array(snowCount * 3), snowSpeed = new Float32Array(snowCount)
    for (let i = 0; i < snowCount; i++) { snowPosition[i * 3] = (random() - 0.5) * 18; snowPosition[i * 3 + 1] = random() * 10; snowPosition[i * 3 + 2] = (random() - 0.5) * 14; snowSpeed[i] = 0.5 + random() * 1.5 }
    const snowGeometry = new THREE.BufferGeometry(); snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPosition, 3))
    const snow = new THREE.Points(snowGeometry, new THREE.PointsMaterial({ color: '#e2f1ed', size: 0.035, transparent: true, opacity: 0.65, depthWrite: false }))
    scene.add(snow)

    let defaultCameraZ = 11.8
    const resize = () => { const w = Math.max(host.clientWidth, 1), h = Math.max(host.clientHeight, 1); renderer.setSize(w, h, false); camera.aspect = w / h; defaultCameraZ = Math.max(11.8, 10.8 / camera.aspect); camera.position.z = defaultCameraZ; camera.lookAt(0, 2.15, 0); camera.updateProjectionMatrix() }
    const observer = new ResizeObserver(resize); observer.observe(host); resize()
    const clock = new THREE.Clock()
    let frame = 0
    let assemblyProgress = 0
    let activeVisualState: 'NO_HAND' | 'OPEN_PALM' | 'CLOSED_FIST' = 'NO_HAND'
    let greetingWasActive = false
    let greetingStartedAt = 0
    let greetingVisibility = 0
    let greetingOrientationMix = 0
    let loggedMode = ''
    let lastLiveLogAt = 0
    let targetRotation = treeFormation.rotation.y
    let previousPinchX = controlRef.current.pinchX
    let previousGesture = controlRef.current.gesture
    let pinchAngularVelocity = 0
    let pinchIdleTime = 0
    const pinchRotationSensitivity = 16
    const maxPinchRotationSpeed = 14
    const greetingPivot = new THREE.Vector3(0, 2.5, 0)
    const greetingEuler = new THREE.Euler(0, 0, 0, 'XYZ')
    const rotatedGreetingPivot = new THREE.Vector3()
    const greetingPositionOffset = new THREE.Vector3()
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const delta = Math.min(clock.getDelta(), 0.04), elapsed = clock.elapsedTime
      const currentGesture = controlRef.current.gesture
      if (currentGesture === 'NO_HAND') activeVisualState = 'NO_HAND'
      else if (currentGesture === 'OPEN_PALM') activeVisualState = 'OPEN_PALM'
      else if (currentGesture === 'CLOSED_FIST') activeVisualState = 'CLOSED_FIST'
      const greetingActive = activeVisualState === 'OPEN_PALM'
      const treeActive = activeVisualState === 'CLOSED_FIST'
      const enteringGreeting = greetingActive && !greetingWasActive
      if (enteringGreeting) greetingStartedAt = elapsed
      greetingWasActive = greetingActive
      const targetProgress = treeActive ? 1 : 0
      assemblyProgress += (targetProgress - assemblyProgress) * (1 - Math.exp(-delta * (targetProgress < assemblyProgress ? 2.4 : 1.15)))
      const forming = assemblyProgress > 0.001 && assemblyProgress < 0.999
      const swirl = forming ? elapsed * (1 - assemblyProgress) * 0.62 : 0
      const greetingAge = greetingActive ? elapsed - greetingStartedAt : 0
      const greetingFormation = greetingActive ? THREE.MathUtils.smoothstep((greetingAge - 0.62) / 1.9, 0, 1) : 0
      const particleDrift = greetingActive
        ? greetingAge < 0.62 ? 1 : 1 - greetingFormation
        : 1 - assemblyProgress
      greetingVisibility += ((greetingActive ? 1 : 0) - greetingVisibility) * (1 - Math.exp(-delta * 3.2))
      const pulse = assemblyProgress * assemblyProgress * (3 - 2 * assemblyProgress)
      const visualMode = activeVisualState === 'OPEN_PALM' ? 'OPEN_PALM' : activeVisualState === 'CLOSED_FIST' ? 'CLOSED_FIST' : 'NO_HAND'
      if (visualMode !== loggedMode) {
        loggedMode = visualMode
        console.info(`[ChristmasTree] state: ${visualMode}`, { gesture: currentGesture, assemblyProgress: Number(assemblyProgress.toFixed(2)), particleCount })
      }
      if (elapsed - lastLiveLogAt >= 1) {
        lastLiveLogAt = elapsed
        console.debug('[ChristmasTree] animation loop active', { state: visualMode, gesture: currentGesture, assemblyProgress: Number(assemblyProgress.toFixed(2)) })
      }
      const visibleCameraWidth = camera.position.z * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect
      const greetingWorldWidth = Math.min(10.5, visibleCameraWidth * 0.82)
      for (let i = 0; i < particleCount; i++) {
        const k = i * 3
        const mix = assemblyProgress
        const scatterPower = 1
        let targetX = greetingActive
          ? greetingAge < 0.62 ? scatter[k] * 1.7 : scatter[k] * (1 - greetingFormation) + greetingTargets[k] * greetingWorldWidth * greetingFormation
          : scatter[k] * scatterPower * (1 - mix) + base[k] * mix
        let targetY = greetingActive
          ? greetingAge < 0.62 ? scatter[k + 1] * 1.7 : scatter[k + 1] * (1 - greetingFormation) + greetingTargets[k + 1] * greetingFormation
          : scatter[k + 1] * scatterPower * (1 - mix) + base[k + 1] * mix
        let targetZ = greetingActive
          ? greetingAge < 0.62 ? scatter[k + 2] * 1.7 : scatter[k + 2] * (1 - greetingFormation) + greetingTargets[k + 2] * greetingFormation
          : scatter[k + 2] * scatterPower * (1 - mix) + base[k + 2] * mix
        const rotation = greetingActive
          ? particleDrift * elapsed * 0.32
          : swirl + (1 - mix) * Math.sin(elapsed * 0.8 + twinklePhase[i]) * 0.035
        const rotatedX = targetX * Math.cos(rotation) - targetZ * Math.sin(rotation)
        const rotatedZ = targetX * Math.sin(rotation) + targetZ * Math.cos(rotation)
        targetX = rotatedX + Math.sin(elapsed * 1.3 + twinklePhase[i]) * particleDrift * 0.22
        targetY += Math.sin(elapsed * 1.1 + twinklePhase[i]) * particleDrift * 0.16
        targetZ = rotatedZ
        const follow = 1 - Math.exp(-delta * (forming ? 1.45 + pulse * 0.8 : 3.2))
        positions[k] += (targetX - positions[k]) * follow
        positions[k + 1] += (targetY - positions[k + 1]) * follow
        positions[k + 2] += (targetZ - positions[k + 2]) * follow
        const twinkle = 0.76 + 0.24 * (0.5 + 0.5 * Math.sin(elapsed * 2.1 + twinklePhase[i]))
        const colorBlend = greetingActive ? 1 : 0
        const greetingPalette = greetingTargets[k + 1] < 2.5 ? greetingChampagnePalette : greetingGoldPalette
        const textColor = greetingPalette[i % greetingPalette.length]
        const textBrightness = greetingActive ? 1.12 : 1
        colors[k] = (particleColors[k] * (1 - colorBlend) + textColor.r * colorBlend) * twinkle * textBrightness
        colors[k + 1] = (particleColors[k + 1] * (1 - colorBlend) + textColor.g * colorBlend) * twinkle * textBrightness
        colors[k + 2] = (particleColors[k + 2] * (1 - colorBlend) + textColor.b * colorBlend) * twinkle * textBrightness
      }
      treeGeometry.attributes.position.needsUpdate = true
      treeGeometry.attributes.color.needsUpdate = true
      for (let i = 0; i < particleCount * 3; i++) trailPositions[i] += (positions[i] - trailPositions[i]) * (1 - Math.exp(-delta * 3.2))
      trailGeometry.attributes.position.needsUpdate = true
      trailMaterial.opacity = greetingVisibility * (0.12 + 0.18 * greetingFormation)
      const pinchX = controlRef.current.pinchX
      const pinchStarted = currentGesture === 'Pinch' && previousGesture !== 'Pinch'
      if (pinchStarted) {
        previousPinchX = pinchX
        pinchAngularVelocity = 0
        pinchIdleTime = 0
      }
      if (currentGesture === 'Pinch') {
        if (pinchIdleTime >= 0.12) {
          previousPinchX = pinchX
          pinchAngularVelocity = 0
          pinchIdleTime = 0
        }
        const rawPinchDelta = pinchX - previousPinchX
        const deadZone = 0.0014
        if (Math.abs(rawPinchDelta) > deadZone) {
          const pinchDelta = Math.sign(rawPinchDelta) * (Math.abs(rawPinchDelta) - deadZone)
          const inputAngularVelocity = THREE.MathUtils.clamp(-pinchDelta * pinchRotationSensitivity / Math.max(delta, 0.001), -maxPinchRotationSpeed, maxPinchRotationSpeed)
          pinchAngularVelocity += (inputAngularVelocity - pinchAngularVelocity) * (1 - Math.exp(-delta * 20))
          pinchIdleTime = 0
        } else {
          pinchAngularVelocity *= Math.exp(-delta * 4)
          pinchIdleTime += delta
          if (pinchAngularVelocity < 0.008 && pinchAngularVelocity > -0.008) pinchAngularVelocity = 0
        }
        targetRotation += pinchAngularVelocity * delta
      } else {
        if (previousGesture === 'Pinch') {
          previousPinchX = pinchX
          pinchAngularVelocity = 0
          pinchIdleTime = 0
        }
        if (!greetingActive) targetRotation += delta * 0.04
      }
      previousPinchX = pinchX
      previousGesture = currentGesture
      const rotationResponse = currentGesture === 'Pinch' ? 11 : 7
      treeFormation.rotation.y += (targetRotation - treeFormation.rotation.y) * (1 - Math.exp(-delta * rotationResponse))
      const targetCameraZ = greetingActive ? Math.max(6.5, 8 / (0.767 * camera.aspect)) : defaultCameraZ
      camera.position.z += (targetCameraZ - camera.position.z) * (1 - Math.exp(-delta * 2.2))
      greetingOrientationMix += ((greetingActive ? 1 : 0) - greetingOrientationMix) * (1 - Math.exp(-delta * 5))
      // Text targets are generated in the local XY plane. Cancel the tree's inherited yaw,
      // then pitch that plane toward the camera without adding any in-plane roll.
      const cameraPitch = Math.atan2(camera.position.y - greetingPivot.y, camera.position.z)
      greetingEuler.set(-cameraPitch * greetingOrientationMix, -treeFormation.rotation.y * greetingOrientationMix, 0, 'XYZ')
      rotatedGreetingPivot.copy(greetingPivot).applyEuler(greetingEuler)
      greetingPositionOffset.copy(greetingPivot).sub(rotatedGreetingPivot)
      treeParticles.rotation.copy(greetingEuler)
      particleTrails.rotation.copy(greetingEuler)
      treeParticles.position.copy(greetingPositionOffset)
      particleTrails.position.copy(greetingPositionOffset)
      const treeDecorationScale = pulse * (1 - greetingVisibility)
      foliageGroup.scale.setScalar(treeDecorationScale)
      ornaments.scale.setScalar(treeDecorationScale)
      fairyLights.scale.setScalar(treeDecorationScale)
      star.scale.setScalar(treeDecorationScale)
      gifts.scale.setScalar(treeDecorationScale)

      if (enteringGreeting) {
        for (let i = 0; i < burstCount; i++) {
          const k = i * 3
          burstPositions[k] = (random() - 0.5) * 0.22
          burstPositions[k + 1] = 2.3 + (random() - 0.5) * 0.22
          burstPositions[k + 2] = (random() - 0.5) * 0.22
          const vx = random() * 2 - 1, vy = random() * 2 - 1, vz = random() * 2 - 1
          const magnitude = Math.hypot(vx, vy, vz) || 1
          const speed = 2 + random() * 5
          burstVelocities[k] = vx / magnitude * speed
          burstVelocities[k + 1] = vy / magnitude * speed
          burstVelocities[k + 2] = vz / magnitude * speed
          burstAges[i] = random() * 0.14
        }
        burstGeometry.attributes.position.needsUpdate = true
      }
      let brightest = 0
      for (let i = 0; i < burstCount; i++) {
        const age = burstAges[i]
        if (age < 3.1) {
          const k = i * 3
          burstPositions[k] += burstVelocities[k] * delta
          burstPositions[k + 1] += (burstVelocities[k + 1] - age * 1.35) * delta
          burstPositions[k + 2] += burstVelocities[k + 2] * delta
          burstAges[i] += delta
          brightest = Math.max(brightest, 1 - burstAges[i] / 3.1)
        }
      }
      burstGeometry.attributes.position.needsUpdate = true
      burstMaterial.opacity = brightest * 0.95
      star.rotation.y = Math.sin(elapsed * 0.7) * 0.16
      star.rotation.z = Math.sin(elapsed * 0.45) * 0.04
      starGlow.intensity = (17 + Math.sin(elapsed * 2.4) * 4) * treeDecorationScale
      treeMaterial.size = 0.052 + greetingVisibility * 0.012
      const assembledParticleOpacity = treeActive ? THREE.MathUtils.lerp(0.82, 0.43, pulse) : 0.86
      treeMaterial.opacity = Math.min(1, assembledParticleOpacity + Math.sin(elapsed * 1.6) * 0.08 + greetingVisibility * 0.12)
      const pos = snowGeometry.attributes.position.array as Float32Array
      for (let i = 0; i < snowCount; i++) { const k = i * 3; pos[k + 1] -= snowSpeed[i] * delta; pos[k] += Math.sin(elapsed * 0.7 + i) * delta * 0.12; if (pos[k + 1] < 0) { pos[k + 1] = 9; pos[k] = (random() - 0.5) * 18 } }
      snowGeometry.attributes.position.needsUpdate = true
      snow.rotation.y = Math.sin(elapsed * 0.08) * 0.08
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(frame); observer.disconnect()
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) { object.geometry.dispose(); const mats = Array.isArray(object.material) ? object.material : [object.material]; mats.forEach((mat) => mat.dispose()) }
      })
      groundShadowTexture.dispose()
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [controlRef])

  return <section className="tree-experience" aria-label="Interactive 3D Christmas tree">
    <div className="tree-heading"><div><span className="mini-label">THE EVERGREEN EXPERIENCE</span><h2>A tree that moves with you.</h2><p>Let your hand lead the magic. The tree responds in real time.</p></div><button className="button button-primary experience-button" onClick={() => { onStart(); document.getElementById('tree-canvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>{started ? 'Experience started ✦' : 'Start experience'} <span>→</span></button></div>
    <div className="tree-canvas-wrap" id="tree-canvas" ref={hostRef}>
      <div className="tree-overlay tree-overlay-top"><span className="tree-live-dot" />{started ? 'EXPERIENCE LIVE' : 'GESTURE RESPONSIVE'}</div>
      <div className="tree-caption"><span>✦ &nbsp; EVERGREEN &nbsp; ✦</span><strong>A little wonder,<br />at your fingertips.</strong></div>
      <div className={`tree-gesture-chip ${gesture === 'OPEN_PALM' ? 'gesture-explosion' : gesture === 'CLOSED_FIST' ? 'gesture-assembly' : ''}`}><span className="mini-label">CURRENT STATE</span><strong>{gesture === 'NO_HAND' ? 'NO HAND' : gesture === 'OPEN_PALM' ? 'OPEN PALM' : gesture === 'CLOSED_FIST' ? 'CLOSED FIST' : gesture}</strong></div>
      <div className="tree-hint">NO HAND · FREE PARTICLES &nbsp;&nbsp; OPEN PALM · MERRY CHRISTMAS<br />CLOSED FIST · CHRISTMAS TREE &nbsp;&nbsp; PINCH · ROTATE</div>
    </div>
  </section>
}

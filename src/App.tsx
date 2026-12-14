import { useCallback, useEffect, useRef, useState } from 'react'
import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision'
import { ChristmasTree, type HandControl, type TreeGesture } from './ChristmasTree'
import './App.css'

type Gesture = TreeGesture
type HandPose = 'Open Palm' | 'Closed Fist' | 'Pinch' | 'Analyzing…'
type Point = { x: number; y: number }

function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y) }

function isClosedFist(landmarks: Point[]) {
  if (landmarks.length < 21) return false
  const wrist = landmarks[0]
  const tips = [8, 12, 16, 20]
  const pip = [6, 10, 14, 18]
  const fingersFolded = tips.every((tip, i) => distance(landmarks[tip], wrist) < distance(landmarks[pip[i]], wrist) * 1.16)
  const thumbFolded = distance(landmarks[4], landmarks[5]) < distance(landmarks[3], landmarks[5]) * 1.35
  return fingersFolded && thumbFolded
}

function classifyGesture(landmarks: Point[]): HandPose {
  const wrist = landmarks[0]
  const tips = [8, 12, 16, 20]
  const bases = [5, 9, 13, 17]
  const fingersExtended = tips.map((tip, i) => distance(landmarks[tip], wrist) > distance(landmarks[bases[i]], wrist) * 1.18)
  const thumbExtended = distance(landmarks[4], landmarks[5]) > distance(landmarks[3], landmarks[5]) * 1.12
  const pinch = distance(landmarks[4], landmarks[8]) < distance(landmarks[0], landmarks[9]) * 0.23
  if (isClosedFist(landmarks)) return 'Closed Fist'
  if (pinch) return 'Pinch'
  if (thumbExtended && fingersExtended.every(Boolean)) return 'Open Palm'
  return 'Analyzing…'
}

function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const audioFadeRef = useRef<number | null>(null)
  const musicPlayPendingRef = useRef(false)
  const musicVolumeRef = useRef(0.38)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const landmarkerRef = useRef<HandLandmarker | null>(null)
  const rafRef = useRef<number | null>(null)
  const busyRef = useRef(false)
  const handControlRef = useRef<HandControl>({ gesture: 'NO_HAND', pinchX: 0.5 })
  const candidateGestureRef = useRef<{ gesture: Gesture; frames: number }>({ gesture: 'NO_HAND', frames: 0 })
  const stableGestureRef = useRef<Gesture>('NO_HAND')
  const lastGestureChangeAtRef = useRef(0)
  const lastDiagnosticRef = useRef('')
  const lastLoopLogAtRef = useRef(0)
  const detectedHandsRef = useRef(0)
  const lastDetectionErrorRef = useRef('')
  const pinchXRef = useRef(0.5)
  const [running, setRunning] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingStep, setLoadingStep] = useState('')
  const [gesture, setGesture] = useState<Gesture>('NO_HAND')
  const [hands, setHands] = useState(0)
  const [error, setError] = useState('')
  const [experienceStarted, setExperienceStarted] = useState(false)
  const [musicPlaying, setMusicPlaying] = useState(false)
  const [musicMuted, setMusicMuted] = useState(false)
  const [musicVolume, setMusicVolume] = useState(0.38)
  const [musicError, setMusicError] = useState('')

  const fadeMusicTo = (target: number, duration: number, onComplete?: () => void) => {
    const audio = audioRef.current
    if (!audio) return
    if (audioFadeRef.current !== null) cancelAnimationFrame(audioFadeRef.current)
    const startVolume = audio.volume
    const startedAt = performance.now()
    const animateFade = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1)
      audio.volume = startVolume + (target - startVolume) * progress
      if (progress < 1) audioFadeRef.current = requestAnimationFrame(animateFade)
      else { audioFadeRef.current = null; onComplete?.() }
    }
    audioFadeRef.current = requestAnimationFrame(animateFade)
  }

  const playMusic = async () => {
    const audio = audioRef.current
    if (!audio) return
    if (!audio.paused || musicPlayPendingRef.current) return
    musicPlayPendingRef.current = true
    setMusicError('')
    audio.loop = true
    audio.muted = musicMuted
    audio.volume = 0
    try {
      await audio.play()
      setMusicPlaying(true)
      if (!musicMuted) fadeMusicTo(musicVolumeRef.current, 1100)
    } catch (cause) {
      console.warn('[Music] Playback was blocked or the local audio file could not be played.', cause)
      const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)
      const mediaError = audio.error
      const mediaErrorName = mediaError ? ({ 1: 'MEDIA_ERR_ABORTED', 2: 'MEDIA_ERR_NETWORK', 3: 'MEDIA_ERR_DECODE', 4: 'MEDIA_ERR_SRC_NOT_SUPPORTED' } as Record<number, string>)[mediaError.code] ?? 'Unknown media error' : ''
      console.error('[Music] audio.play() rejected.', { source: audio.currentSrc || audio.src, mediaError: mediaErrorName || null, mediaErrorMessage: mediaError?.message || '', networkState: audio.networkState, readyState: audio.readyState, cause })
      setMusicError(mediaError
        ? `Could not play /audio/christmas-song.mp3 (${mediaErrorName}). Check that public/audio/christmas-song.mp3 is a valid audio file.`
        : `Could not start Christmas music: ${detail}. Press Play to retry.`)
      setMusicPlaying(false)
    } finally { musicPlayPendingRef.current = false }
  }

  const pauseMusic = () => {
    const audio = audioRef.current
    if (!audio) return
    fadeMusicTo(0, 550, () => {
      audio.pause()
      audio.volume = musicMuted ? 0 : musicVolumeRef.current
      setMusicPlaying(false)
    })
  }

  const toggleMusic = () => {
    if (musicPlaying) pauseMusic()
    else void playMusic()
  }

  const toggleMute = () => {
    const audio = audioRef.current
    if (!audio) return
    if (musicMuted) {
      audio.muted = false
      audio.volume = 0
      setMusicMuted(false)
      if (musicPlaying) fadeMusicTo(musicVolumeRef.current, 450)
    } else if (musicPlaying) {
      fadeMusicTo(0, 450, () => { audio.muted = true; setMusicMuted(true) })
    } else {
      audio.muted = true
      setMusicMuted(true)
    }
  }

  const changeMusicVolume = (value: number) => {
    musicVolumeRef.current = value
    setMusicVolume(value)
    if (audioRef.current && !musicMuted && musicPlaying) audioRef.current.volume = value
  }

  useEffect(() => () => {
    if (audioFadeRef.current !== null) cancelAnimationFrame(audioFadeRef.current)
    audioRef.current?.pause()
  }, [])

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
    setRunning(false); setHands(0); setGesture('NO_HAND')
    stableGestureRef.current = 'NO_HAND'
    candidateGestureRef.current = { gesture: 'NO_HAND', frames: 0 }
    handControlRef.current = { gesture: 'NO_HAND', pinchX: pinchXRef.current }
    detectedHandsRef.current = 0
  }, [])

  const startCamera = async () => {
    setError(''); setLoading(true); setLoadingStep('Checking camera…')
    let step = 'checking browser camera support'
    try {
      if (!navigator.mediaDevices) {
        const detail = window.isSecureContext ? 'This browser does not expose navigator.mediaDevices.' : 'Camera access requires a secure page (HTTPS or localhost).'
        throw new Error(detail)
      }
      if (!navigator.mediaDevices.getUserMedia) throw new Error('navigator.mediaDevices.getUserMedia is unavailable in this browser.')

      step = 'checking camera permission'
      if (navigator.permissions?.query) {
        try {
          const permission = await navigator.permissions.query({ name: 'camera' as PermissionName })
          if (permission.state === 'denied') throw new DOMException('Camera permission is denied for this site. Allow camera access in browser settings.', 'NotAllowedError')
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === 'NotAllowedError') throw cause
          // Some browsers do not support querying camera permission; getUserMedia remains authoritative.
        }
      }

      step = 'requesting access to the webcam'
      setLoadingStep('Requesting camera…')
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      streamRef.current = stream
      if (stream.getVideoTracks().length === 0) throw new Error('The camera permission request returned a stream without a video track.')

      step = 'loading the hand tracking model'
      if (!landmarkerRef.current) {
        setLoadingStep('Loading hand tracker…')
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
        const options = {
          baseOptions: { modelAssetPath: '/models/hand_landmarker.task' },
          runningMode: 'VIDEO' as const, numHands: 2, minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.5,
        }
        try {
          landmarkerRef.current = await HandLandmarker.createFromOptions(vision, { ...options, baseOptions: { ...options.baseOptions, delegate: 'GPU' } })
        } catch {
          // GPU delegates are not available in every browser/device; retry with the CPU delegate.
          landmarkerRef.current = await HandLandmarker.createFromOptions(vision, options)
        }
      }

      step = 'connecting the webcam stream to the video preview'
      setLoadingStep('Connecting preview…')
      const video = videoRef.current
      if (!video) throw new Error('Video preview is unavailable.')
      video.srcObject = stream
      if (video.srcObject !== stream) throw new Error('The webcam stream could not be attached to the video element.')
      if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error('Timed out waiting for webcam video metadata.')), 10000)
          video.onloadedmetadata = () => { window.clearTimeout(timeout); resolve() }
          video.onerror = () => { window.clearTimeout(timeout); reject(new Error(video.error?.message || 'The video element could not read the webcam stream.')) }
        })
      }
      step = 'playing the webcam preview'
      await video.play()
      if (video.paused || video.videoWidth === 0) throw new Error('The video element did not start displaying webcam frames.')
      setRunning(true)
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
      const name = cause instanceof DOMException || cause instanceof Error ? cause.name : typeof cause === 'object' && cause !== null && 'name' in cause ? String(cause.name) : 'UnknownError'
      const message = cause instanceof Error ? cause.message : typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : String(cause)
      console.error(`[Webcam] Failed while ${step}. ${name}: ${message}`, cause)
      setError(`Failed while ${step}. ${name}: ${message}`); setRunning(false)
    } finally { setLoading(false); setLoadingStep('') }
  }

  useEffect(() => {
    if (!running) return
    const video = videoRef.current, canvas = canvasRef.current
    if (!video || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const draw = (now: number) => {
      if (now - lastLoopLogAtRef.current >= 2000) {
        lastLoopLogAtRef.current = now
        console.debug('[MediaPipe] tracking loop active', { videoReadyState: video.readyState, videoWidth: video.videoWidth, videoHeight: video.videoHeight, videoTime: Number(video.currentTime.toFixed(2)), handCount: detectedHandsRef.current, gesture: stableGestureRef.current })
      }
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !busyRef.current && landmarkerRef.current) {
        busyRef.current = true
        try {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight
          const result: HandLandmarkerResult = landmarkerRef.current.detectForVideo(video, now)
          lastDetectionErrorRef.current = ''
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          const indexedHands = (result.landmarks ?? []).map((landmarks, index) => ({ landmarks, index })).filter(({ landmarks }) => landmarks.length >= 21).slice(0, 2)
          const currentHands = indexedHands.map(({ landmarks }) => landmarks)
          const handedness = result.handedness ?? result.handednesses ?? []
          const labels = indexedHands.map(({ index }) => handedness[index]?.[0]?.categoryName)
          const handGestures = currentHands.map((landmarks) => classifyGesture(landmarks))
          const fists = currentHands.map(isClosedFist)
          const rawGesture: Gesture = currentHands.length === 0
            ? 'NO_HAND'
            : handGestures.includes('Open Palm') ? 'OPEN_PALM'
              : handGestures.includes('Closed Fist') || fists.some(Boolean) ? 'CLOSED_FIST'
                : handGestures.includes('Pinch') ? 'Pinch' : 'Analyzing…'
          detectedHandsRef.current = currentHands.length
          const diagnosticSignature = `${currentHands.length}|${labels.join(',')}|${handGestures.join(',')}|${fists.join(',')}|${rawGesture}`
          if (diagnosticSignature !== lastDiagnosticRef.current) {
            lastDiagnosticRef.current = diagnosticSignature
            console.info('[MediaPipe] Hand detection update', { handCount: currentHands.length, handedness: labels, perHandGesture: handGestures, closedFistChecks: fists, stableGesture: stableGestureRef.current })
          }
          setHands((previous) => previous === currentHands.length ? previous : currentHands.length)
          const candidate = candidateGestureRef.current
          if (candidate.gesture === rawGesture) candidate.frames += 1
          else candidateGestureRef.current = { gesture: rawGesture, frames: 1 }
          const isPrimaryState = rawGesture === 'NO_HAND' || rawGesture === 'OPEN_PALM' || rawGesture === 'CLOSED_FIST'
          const requiredFrames = rawGesture === 'NO_HAND' ? 4 : 3
          const stableEnough = candidateGestureRef.current.frames >= requiredFrames
          const debounceComplete = !isPrimaryState || performance.now() - lastGestureChangeAtRef.current >= 160
          const nextStable = stableEnough && debounceComplete ? rawGesture : stableGestureRef.current
          if (nextStable !== stableGestureRef.current) {
            stableGestureRef.current = nextStable
            lastGestureChangeAtRef.current = performance.now()
            console.info('[Gesture] stabilized', { gesture: nextStable, handCount: currentHands.length, handedness: labels })
            setGesture(nextStable)
          }
          if (rawGesture === 'Pinch' && currentHands[0]) {
            const handX = currentHands[0][9].x
            pinchXRef.current += (handX - pinchXRef.current) * 0.38
          }
          handControlRef.current = { gesture: stableGestureRef.current, pinchX: pinchXRef.current }
          currentHands.forEach((landmarks) => {
            ctx.lineWidth = Math.max(2, canvas.width / 320); ctx.strokeStyle = '#b6f0c5'; ctx.fillStyle = '#f6d98b'
            for (const connection of HandLandmarker.HAND_CONNECTIONS) { ctx.beginPath(); ctx.moveTo(landmarks[connection.start].x * canvas.width, landmarks[connection.start].y * canvas.height); ctx.lineTo(landmarks[connection.end].x * canvas.width, landmarks[connection.end].y * canvas.height); ctx.stroke() }
            landmarks.forEach((point) => { ctx.beginPath(); ctx.arc(point.x * canvas.width, point.y * canvas.height, Math.max(3, canvas.width / 180), 0, Math.PI * 2); ctx.fill() })
          })
        } catch (cause) {
          const signature = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)
          if (signature !== lastDetectionErrorRef.current) {
            lastDetectionErrorRef.current = signature
            console.error('[MediaPipe] Frame detection failed; the camera loop will retry on the next frame.', cause)
          }
        }
        finally { busyRef.current = false }
      }
      rafRef.current = requestAnimationFrame(draw)
    }
    rafRef.current = requestAnimationFrame(draw)
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); rafRef.current = null }
  }, [running])

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop()); landmarkerRef.current?.close()
  }, [])

  return <main className="app-shell">
    <div className="ambient ambient-one" /><div className="ambient ambient-two" />
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark">✳</span><span>EVERGREEN <small>GESTURE STUDIO</small></span></a><div className="season-tag"><span /> A little holiday magic</div></header>
    <section className="intro" id="top"><div className="eyebrow"><span>✦</span> HAND TRACKING, REIMAGINED <span>✦</span></div><h1>Move with a little<br /><em>Christmas magic.</em></h1><p>Meet your hands’ new holiday trick. Start your camera and try a few simple gestures.</p></section>
    <section className={`studio${experienceStarted ? ' studio-pip' : ''}${running || loading ? ' studio-camera-active' : ''}`} aria-label="Webcam gesture studio">
      <div className="preview-panel">
        <div className="panel-top"><div className="live-label"><span className={running ? 'status-dot live' : 'status-dot'} />{running ? 'CAMERA LIVE' : 'CAMERA PREVIEW'}</div><span className="privacy-note">⌑ &nbsp;Processed on this device</span></div>
        <div className="video-stage"><video ref={videoRef} autoPlay playsInline muted aria-label="Live webcam preview" /><canvas ref={canvasRef} className="landmark-canvas" aria-hidden="true" />
          {!running && <div className="placeholder"><div className="camera-icon"><span>◉</span><i>✦</i></div><strong>Your camera moment awaits</strong><span>Start the camera to see hand tracking in action</span></div>}
          <div className="corner corner-tl"/><div className="corner corner-tr"/><div className="corner corner-bl"/><div className="corner corner-br"/>{running && <div className="hand-count">{hands} {hands === 1 ? 'HAND' : 'HANDS'} DETECTED</div>}
        </div>
        <div className="camera-controls"><div className="controls-copy"><strong>{loading ? loadingStep : running ? 'You’re all set' : 'Ready when you are'}</strong><span>{loading ? 'Initialising locally on this device' : running ? 'Hold a gesture up to the camera' : 'Your camera feed stays on this device'}</span></div><div className="button-row"><button className="button button-secondary" onClick={stopCamera} disabled={!running}>Stop camera</button><button className="button button-primary" onClick={startCamera} disabled={running || loading}>{loading ? <><span className="spinner" /> {loadingStep || 'Preparing…'}</> : <>Start camera <span>→</span></>}</button></div></div>
        {error && <div className="error-banner" role="alert"><span>!</span><p>{error}</p></div>}
      </div>
      <aside className="readout-panel"><div className="readout-heading"><div><span className="mini-label">LIVE READOUT</span><h2>Your gesture</h2></div><span className="sparkle">✦</span></div><div className="gesture-card"><span className="gesture-icon">{gesture === 'OPEN_PALM' ? '✋' : gesture === 'CLOSED_FIST' ? '✊' : gesture === 'Pinch' ? '🤏' : '✧'}</span><span className="mini-label">CURRENT STATE</span><strong>{gesture === 'NO_HAND' ? 'NO HAND' : gesture === 'OPEN_PALM' ? 'OPEN PALM' : gesture === 'CLOSED_FIST' ? 'CLOSED FIST' : gesture}</strong><span className="gesture-sub">{gesture === 'NO_HAND' ? 'Particles are floating freely' : gesture === 'Analyzing…' ? 'Try holding a clear gesture' : gesture === 'OPEN_PALM' ? 'Forming Merry Christmas' : gesture === 'CLOSED_FIST' ? 'Reassembling your Christmas tree' : 'Move your hand horizontally to rotate'}</span></div><div className="gesture-guide"><span className="mini-label">TRY THESE GESTURES</span><div className="guide-row"><span>✋</span><div><strong>Open palm</strong><small>Spread all five fingers</small></div><i>01</i></div><div className="guide-row"><span>✊</span><div><strong>Closed fist</strong><small>Make a gentle fist</small></div><i>02</i></div><div className="guide-row"><span>🤏</span><div><strong>Pinch</strong><small>Move your hand horizontally</small></div><i>03</i></div></div></aside>
    </section>
    <audio ref={audioRef} src="/audio/christmas-song.mp3" preload="none" loop onError={() => { const audio = audioRef.current; const mediaError = audio?.error; const mediaErrorName = mediaError ? ({ 1: 'MEDIA_ERR_ABORTED', 2: 'MEDIA_ERR_NETWORK', 3: 'MEDIA_ERR_DECODE', 4: 'MEDIA_ERR_SRC_NOT_SUPPORTED' } as Record<number, string>)[mediaError.code] ?? 'Unknown media error' : 'Unknown media error'; console.error('[Music] Audio element error.', { source: audio?.currentSrc || audio?.src, mediaError: mediaErrorName, mediaErrorMessage: mediaError?.message || '', networkState: audio?.networkState, readyState: audio?.readyState }); setMusicPlaying(false); setMusicError(`Christmas music could not be loaded (${mediaErrorName}). Check public/audio/christmas-song.mp3.`) }} />
    <section className="music-player" aria-label="Christmas background music controls">
      <div className="music-info"><span className="music-note">♫</span><div><span className="mini-label">CHRISTMAS BACKGROUND MUSIC</span><strong>Christmas song</strong><small>{musicError || (musicPlaying ? 'Now playing · looping' : 'Press Play to start')}</small></div></div>
      <div className="music-actions"><button className="music-button music-play" type="button" onClick={toggleMusic} aria-label={musicPlaying ? 'Pause background music' : 'Play background music'}>{musicPlaying ? 'Ⅱ' : '▶'}<span>{musicPlaying ? 'Pause' : 'Play'}</span></button><button className="music-button" type="button" onClick={toggleMute} aria-label={musicMuted ? 'Unmute background music' : 'Mute background music'}>{musicMuted ? '◖' : '◗'}<span>{musicMuted ? 'Unmute' : 'Mute'}</span></button><label className="volume-control"><span>Volume</span><input type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={(event) => changeMusicVolume(Number(event.target.value))} aria-label="Background music volume" /></label></div>
    </section>
    <ChristmasTree gesture={gesture} controlRef={handControlRef} started={experienceStarted} onStart={() => { setExperienceStarted(true); void playMusic(); if (!running && !loading) void startCamera() }} />
    <footer><span>MADE FOR A LITTLE SEASONAL WONDER</span><span>✦ &nbsp; 21 LANDMARKS PER HAND &nbsp; ✦</span></footer>
  </main>
}

export default App

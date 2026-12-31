import { useEffect, useRef } from "react"

const VERTEX_SHADER = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = `
  precision highp float;
  uniform vec2 resolution;
  uniform float time;
  uniform float xScale;
  uniform float yScale;
  uniform float distortion;
  uniform float glowIntensity;
  uniform float coreOffset;
  uniform float falloff;

  void main() {
    vec2 p = (gl_FragCoord.xy * 2.0 - resolution) / min(resolution.x, resolution.y);

    float d = length(p) * distortion;

    float rx = p.x * (1.0 + d);
    float gx = p.x;
    float bx = p.x * (1.0 - d);

    float waveR = sin((rx + time * 0.8) * xScale) * yScale;
    float waveG = sin((gx + time * 0.8) * xScale) * yScale;
    float waveB = sin((bx + time * 0.8) * xScale) * yScale;

    float r = glowIntensity / pow(abs(p.y - waveR) + coreOffset, falloff);
    float g = glowIntensity / pow(abs(p.y - waveG) + coreOffset, falloff);
    float b = glowIntensity / pow(abs(p.y - waveB) + coreOffset, falloff);

    vec3 color = vec3(r, g, b);
    float alpha = clamp(max(r, max(g, b)), 0.0, 1.0);

    gl_FragColor = vec4(color, alpha);
  }
`

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("WebGL shader compile error:", gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function getResponsiveUniforms(width: number, height: number) {
  const isPortrait = height > width * 1.1
  if (width < 640) {
    // Portrait phones: sweeping wave peaks above & below the glass card with a wide prismatic aura
    return {
      dprCap: 1.5,
      xScale: isPortrait ? 1.55 : 1.05,
      yScale: isPortrait ? 1.52 : 0.42,
      distortion: isPortrait ? 0.16 : 0.1,
      glowIntensity: isPortrait ? 0.085 : 0.036,
      coreOffset: isPortrait ? 0.016 : 0.005,
      falloff: isPortrait ? 1.08 : 1.2,
    }
  }
  if (width < 1024) {
    return {
      dprCap: 1.75,
      xScale: 1.1,
      yScale: isPortrait ? 0.6 : 0.32,
      distortion: isPortrait ? 0.11 : 0.08,
      glowIntensity: isPortrait ? 0.042 : 0.028,
      coreOffset: isPortrait ? 0.007 : 0.004,
      falloff: isPortrait ? 1.17 : 1.23,
    }
  }
  // Desktop: preserve exact original look
  return {
    dprCap: 2,
    xScale: 1.2,
    yScale: 0.35,
    distortion: 0.08,
    glowIntensity: 0.022,
    coreOffset: 0.0025,
    falloff: 1.25,
  }
}

export function WebGLShader({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const attrs: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    }
    const gl = (canvas.getContext("webgl2", attrs) ||
      canvas.getContext("webgl", attrs) ||
      canvas.getContext("experimental-webgl", attrs)) as WebGLRenderingContext | null
    if (!gl) {
      console.warn("WebGL not supported or context lost")
      return
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs)
      if (fs) gl.deleteShader(fs)
      return
    }

    const program = gl.createProgram()
    if (!program) {
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      return
    }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("WebGL program link error:", gl.getProgramInfoLog(program))
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      return
    }

    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1,
         1, -1,
        -1,  1,
        -1,  1,
         1, -1,
         1,  1,
      ]),
      gl.STATIC_DRAW,
    )

    const posLoc = gl.getAttribLocation(program, "position")
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    const uResolution = gl.getUniformLocation(program, "resolution")
    const uTime = gl.getUniformLocation(program, "time")
    const uXScale = gl.getUniformLocation(program, "xScale")
    const uYScale = gl.getUniformLocation(program, "yScale")
    const uDistortion = gl.getUniformLocation(program, "distortion")
    const uGlowIntensity = gl.getUniformLocation(program, "glowIntensity")
    const uCoreOffset = gl.getUniformLocation(program, "coreOffset")
    const uFalloff = gl.getUniformLocation(program, "falloff")

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.clearColor(0, 0, 0, 0)

    let time = 0
    let animationId: number | null = null
    let contextLost = false

    const renderFrame = () => {
      if (contextLost) return false
      try {
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.uniform1f(uTime, time)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        return true
      } catch (e) {
        console.warn("WebGL render error:", e)
        return false
      }
    }

    const handleResize = () => {
      if (contextLost) return
      const width = window.innerWidth || 1
      const height = window.innerHeight || 1
      const cfg = getResponsiveUniforms(width, height)
      const dpr = Math.min(window.devicePixelRatio || 1, cfg.dprCap)
      const pixelW = Math.max(1, Math.round(width * dpr))
      const pixelH = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW
        canvas.height = pixelH
      }
      gl.viewport(0, 0, pixelW, pixelH)
      gl.uniform2f(uResolution, pixelW, pixelH)
      gl.uniform1f(uXScale, cfg.xScale)
      gl.uniform1f(uYScale, cfg.yScale)
      gl.uniform1f(uDistortion, cfg.distortion)
      gl.uniform1f(uGlowIntensity, cfg.glowIntensity)
      gl.uniform1f(uCoreOffset, cfg.coreOffset)
      gl.uniform1f(uFalloff, cfg.falloff)
      if (reducedMotion) renderFrame()
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      if (animationId !== null) {
        cancelAnimationFrame(animationId)
        animationId = null
      }
    }

    const animate = () => {
      if (contextLost) return
      time += 0.01
      if (!renderFrame()) return
      animationId = requestAnimationFrame(animate)
    }

    handleResize()
    if (reducedMotion) {
      renderFrame()
    } else {
      animate()
    }

    window.addEventListener("resize", handleResize)
    canvas.addEventListener("webglcontextlost", handleContextLost)

    return () => {
      if (animationId !== null) cancelAnimationFrame(animationId)
      window.removeEventListener("resize", handleResize)
      canvas.removeEventListener("webglcontextlost", handleContextLost)
      if (!gl.isContextLost?.()) {
        if (buffer) gl.deleteBuffer(buffer)
        gl.deleteProgram(program)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
      }
    }
  }, [reducedMotion])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full block pointer-events-none"
    />
  )
}

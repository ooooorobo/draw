/**
 * 코너 미리보기. 손가락이 획 끝을 가리므로 닿은 지점 주변을 확대해 카드 구석에 보여준다.
 * 획을 다시 그리지 않고 화면에 이미 그려진 레이어(포즈 이미지, 엔진 캔버스)의 픽셀을 복사한다.
 */
import type { InputDevice, InputSample } from './pointer.ts'

export const MAGNIFIER = {
  enabled: true,
  devices: ['touch'] as readonly InputDevice[],
  zoom: 2.5,
  size: 132,
  /** 작은 화면에서 카드 폭 대비 최대 크기. */
  maxWidthRatio: 0.35,
  margin: 10,
  /** 손가락이 창에서 이 거리 안으로 들어오면 반대 구석으로 옮긴다. */
  avoid: 50,
}

export type Side = 'left' | 'right'

/** 지금 구석이 손가락 근처면 반대 구석으로. 양쪽 다 근처면 그대로 둔다(좌우 깜빡임 방지). */
export function pickSide(current: Side, x: number, y: number, cardWidth: number, size: number): Side {
  const { margin, avoid } = MAGNIFIER
  const near = (side: Side) => {
    const left = side === 'left' ? margin : cardWidth - margin - size
    return x >= left - avoid && x <= left + size + avoid && y >= margin - avoid && y <= margin + size + avoid
  }
  const other: Side = current === 'left' ? 'right' : 'left'
  return near(current) && !near(other) ? other : current
}

/**
 * @param layer 확대 레이어. 안의 img·canvas를 DOM 순서(= 그려지는 순서)대로 복사한다.
 * @param brushWidth 현재 도구 지름(화면 px).
 */
export function bindMagnifier(
  view: HTMLCanvasElement,
  surface: HTMLElement,
  layer: HTMLElement,
  brushWidth: () => number,
) {
  const ctx = view.getContext('2d')
  let point: { x: number; y: number } | null = null
  let side: Side = 'left'
  let frame = 0

  const draw = () => {
    frame = 0
    if (!point || !ctx) return
    const card = surface.getBoundingClientRect()
    const inner = {
      x: card.left + surface.clientLeft,
      y: card.top + surface.clientTop,
      w: surface.clientWidth,
      h: surface.clientHeight,
    }
    const size = Math.min(MAGNIFIER.size, inner.w * MAGNIFIER.maxWidthRatio)
    side = pickSide(side, point.x - inner.x, point.y - inner.y, inner.w, size)

    const dpr = window.devicePixelRatio || 1
    const px = Math.round(size * dpr)
    if (view.width !== px) {
      view.width = px
      view.height = px
      view.style.width = `${size}px`
      view.style.height = `${size}px`
    }
    view.style.top = `${MAGNIFIER.margin}px`
    view.style.left = `${side === 'left' ? MAGNIFIER.margin : inner.w - MAGNIFIER.margin - size}px`
    view.hidden = false

    // 카드 밖(레이어가 확대돼 넘친 부분 포함)은 카드 바탕색으로 보인다.
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = getComputedStyle(surface).backgroundColor
    ctx.fillRect(0, 0, px, px)

    // 화면(client) 좌표를 그대로 쓰고, 닿은 지점이 창 한가운데 오도록 확대한다.
    const z = MAGNIFIER.zoom * dpr
    ctx.save()
    ctx.setTransform(z, 0, 0, z, px / 2 - z * point.x, px / 2 - z * point.y)
    ctx.beginPath()
    ctx.rect(inner.x, inner.y, inner.w, inner.h)
    ctx.clip()
    // shortcut: 예전 에셋의 얼굴 밖 어둡게(svg)는 복사하지 않는다, 그 에셋을 다시 쓰게 되면 추가한다.
    for (const el of layer.querySelectorAll<HTMLImageElement | HTMLCanvasElement>('img, canvas')) {
      if (el instanceof HTMLImageElement && !el.complete) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) ctx.drawImage(el, r.left, r.top, r.width, r.height)
    }
    ctx.restore()

    // 접촉 지점 표시. 획 색과 상관없이 보이게 어두운 테두리 위에 흰 선을 겹친다.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const c = size / 2
    const r = Math.max(2, (brushWidth() * MAGNIFIER.zoom) / 2)
    ctx.beginPath()
    ctx.arc(c, c, r, 0, Math.PI * 2)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(c + dx * (r + 2), c + dy * (r + 2))
      ctx.lineTo(c + dx * (r + 9), c + dy * (r + 9))
    }
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  return {
    track(s: InputSample) {
      if (!MAGNIFIER.enabled || !MAGNIFIER.devices.includes(s.device)) return
      point = { x: s.clientX, y: s.clientY }
      if (!frame) frame = requestAnimationFrame(draw)
    },
    hide() {
      cancelAnimationFrame(frame)
      frame = 0
      point = null
      view.hidden = true
    },
  }
}

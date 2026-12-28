import { useEffect, useRef } from 'react'

// Draw at print resolution once. The seed keeps the same ridgelines across visits.
function landscape(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!
  let seed = 361
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  c.scale(3, 3)
  const stroke = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
    c.fill()
  }
  // Sunset, cloud trails and distant flock
  stroke('#f57c54', 299, 76, 51, 51)
  for (const [x, y, width] of [
    [225, 65, 66],
    [229, 69, 35],
    [372, 81, 83],
    [390, 77, 26],
    [325, 102, 59],
    [279, 90, 29],
    [247, 57, 21],
  ]) {
    stroke('#fff6e5a6', x, y, width, 1.2)
  }
  for (const [x, y, s, a] of [
    [384, 34, 1.05, -0.24],
    [412, 21, 0.8, 0.22],
    [429, 43, 0.72, 0.15],
    [363, 50, 0.55, -0.18],
    [395, 55, 0.45, -0.15],
  ]) {
    c.save()
    c.translate(x, y)
    c.rotate(a)
    c.scale(s, s)
    c.fillStyle = '#203950'
    c.fill(new Path2D('M-10 -4Q-4 -4 0 0Q3 -5 10 -5Q4 -3 0 3Q-4 -2 -10 -4'))
    c.restore()
  }
  // The water opens toward the foreground.
  for (let i = 0; i < 900; i++) {
    const y = 132 + random() * 84,
      x = 300 + (random() - 0.5) * (486 - (y - 132) * 3.1)
    const warm = Math.abs(x - 299) < random() * 40
    c.globalAlpha = ((216 - y) / 85) * (0.3 + random() * 0.53)
    stroke(warm ? '#f78658' : '#86a4bb', x, y, random() * 26 + 0.5, random() * 0.95 + 0.25)
  }
  c.globalAlpha = 1
  function pine(x: number, y: number, h: number) {
    c.beginPath()
    c.moveTo(x, y - h)
    for (let j = 0; j < 2; j++) {
      const sign = j === 0 ? 1 : -1
      for (let k = 0; k < 16; k++) {
        const z = (j === 0 ? k : 16 - k) / 16
        c.lineTo(x + sign * (0.024 + z * (0.05 + random() * 0.15)) * h, y - h * (1 - z))
        c.lineTo(x + sign * z * 0.04 * h, y - h * (1 - z + 0.08))
      }
      c.lineTo(x, j === 0 ? y : y - h)
    }
    c.fill()
  }
  function hills(points: number[][], color: string, base: number, rough: number, trees = 0) {
    const line: number[][] = [points[0]]
    function split(x: number, y: number, u: number, v: number) {
      if (u - x < 1) {
        line.push([u, v])
        return
      }
      const m = (x + u) / 2,
        n = (y + v) / 2 + (random() - 0.5) * Math.pow(u - x, 0.72) * rough
      split(x, y, m, n)
      split(m, n, u, v)
    }
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [u, v] = points[i]
      split(x, y, u, v)
    }
    const [start, end] = [points[0][0], points.at(-1)![0]]
    c.fillStyle = color
    c.beginPath()
    c.moveTo(start, base)
    line.forEach(([x, y]) => c.lineTo(x, y))
    c.lineTo(end, base)
    c.fill()
    if (trees) {
      for (const [x, y] of line) {
        if (random() < 0.58)
          pine(x, y + 1, Math.min(base - y + 2, trees * (0.15 + 0.85 * random() ** 3)))
      }
    }
    for (let i = 0; i < 70; i++) {
      const x = start + random() * (end - start),
        y = base + random() * 7
      c.globalAlpha = random() * 0.8
      stroke(color, x, y, random() * 19, 0.3 + random() * 0.75)
    }
    c.globalAlpha = 1
  }
  hills(
    [
      [33, 128],
      [132, 90],
      [182, 72],
      [214, 84],
      [239, 77],
      [277, 104],
      [303, 110],
      [368, 79],
      [381, 84],
      [414, 66],
      [442, 85],
      [562, 129],
    ],
    '#c6d3dc',
    131,
    0.96,
  )
  hills(
    [
      [81, 130],
      [155, 94],
      [193, 104],
      [230, 97],
      [273, 115],
      [292, 122],
      [346, 105],
      [397, 97],
      [431, 81],
      [485, 105],
      [532, 135],
    ],
    '#96b0c4',
    134,
    0.65,
  )
  hills(
    [
      [13, 142],
      [84, 99],
      [109, 94],
      [137, 83],
      [173, 110],
      [192, 108],
      [257, 127],
      [308, 141],
    ],
    '#6689a6',
    141,
    0.77,
    4,
  )
  hills(
    [
      [289, 141],
      [329, 130],
      [386, 118],
      [455, 79],
      [473, 90],
      [485, 87],
      [576, 134],
    ],
    '#557b9a',
    142,
    0.67,
    5,
  )
  hills(
    [
      [339, 153],
      [388, 137],
      [416, 135],
      [454, 119],
      [506, 102],
      [580, 143],
    ],
    '#365b7c',
    153,
    0.72,
    9,
  )
  hills(
    [
      [24, 145],
      [71, 113],
      [123, 123],
      [177, 137],
      [217, 141],
      [252, 152],
    ],
    '#344f6b',
    153,
    0.63,
    9,
  )
  hills(
    [
      [10, 163],
      [61, 140],
      [102, 137],
      [141, 153],
      [169, 154],
      [200, 165],
    ],
    '#1c354e',
    166,
    0.78,
    23,
  )
  hills(
    [
      [407, 168],
      [447, 155],
      [467, 154],
      [511, 135],
      [543, 137],
      [588, 163],
    ],
    '#1c354e',
    168,
    0.72,
    27,
  )
  c.fillStyle = '#1c354e'
  for (const [x, y, h] of [
    [72, 146, 52],
    [83, 145, 32],
    [115, 151, 32],
    [129, 155, 19],
    [495, 149, 31],
    [534, 150, 55],
    [548, 153, 40],
  ])
    pine(x, y, h)
  for (let i = 0; i < 128; i++) {
    const x = random() * 500 + 50,
      y = 167 + random() * 25
    c.globalAlpha = 0.56 - (y - 167) / 50
    stroke(Math.abs(x - 300) < 20 ? '#ef723d' : '#29465e', x, y, random() * 16, 0.7 * random() + 0.2)
  }
  // Fine ink variation and feathered edge of the print
  const im = c.getImageData(0, 0, canvas.width, canvas.height)
  for (let p = 0; p < im.data.length; p += 4) {
    if (!im.data[p + 3]) continue
    const x = ((p / 4) % canvas.width) / 3,
      y = Math.floor(p / 4 / canvas.width) / 3
    const d = Math.min(x, 600 - x)
    const t = Math.min(1, Math.max(0, (d - 10) / 90))
    const n = (random() + random() - 1) * 42
    for (let j = 0; j < 3; j++) im.data[p + j] += n
    im.data[p + 3] *=
      Math.min(1, t * t * (3 - 2 * t) + (random() - 0.5) * 0.13) * (y > 187 ? (221 - y) / 34 : 1)
  }
  c.putImageData(im, 0, 0)
}
export function Scenery() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    landscape(ref.current!)
  }, [])
  return <canvas ref={ref} width="1800" height="666" className="scenery" aria-hidden="true" />
}

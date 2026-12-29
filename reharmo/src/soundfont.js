import { DRUM, drumProgram } from './drums.js'
// Read the PCM, sample headers and generator zones used by our bundled SF2 presets.
// This reader only receives the built-in asset, never user-supplied MIDI files.
function chunks(data) {
  const tables = {}
  const scan = (offset, limit) => {
    while (offset + 8 <= limit) {
      const id = String.fromCharCode(...new Uint8Array(data, offset, 4))
      const size = new DataView(data).getUint32(offset + 4, true)
      const body = offset + 8
      if (id === 'LIST') scan(body + 4, body + size)
      else tables[id] = new DataView(data, body, size)
      offset = body + size + (size % 2)
    }
  }
  scan(12, data.byteLength)
  return tables
}

function zones(header, stride, field, index, bags, generators) {
  const start = header.getUint16(index * stride + field, true)
  const end = header.getUint16((index + 1) * stride + field, true)
  const result = []
  for (let bag = start; bag < end; bag++) {
    const zone = {}
    const from = bags.getUint16(bag * 4, true)
    const to = bags.getUint16((bag + 1) * 4, true)
    for (let j = from; j < to; j++) {
      zone[generators.getUint16(j * 4, true)] = generators.getInt16(j * 4 + 2, true)
    }
    result.push(zone)
  }
  return result
}

const seconds = (tc) => 2 ** (tc / 1200)
const limit = (v, min, max) => Math.max(min, Math.min(max, v))

export class SoundBank {
  constructor(data) {
    this.tables = chunks(data)
    this.layers = new Map()
    this.samples = new Map()
    const { phdr, pbag, pgen, inst, ibag, igen } = this.tables
    for (let j = 0; j < phdr.byteLength / 38 - 1; j++) {
      const program = phdr.getUint16(j * 38 + 20, true)
      const bank = phdr.getUint16(j * 38 + 22, true)
      if (bank !== 0 && bank !== 128) continue
      const layers = []
      for (const preset of zones(phdr, 38, 24, j, pbag, pgen)) {
        if (preset[41] == null) continue
        const regions = zones(inst, 22, 20, preset[41], ibag, igen)
        let global = {}
        for (const local of regions) {
          if (local[53] == null) {
            global = local
            continue
          }
          const g = { ...global, ...local }
          const keys = g[43] ?? 0x7f00
          layers.push({ low: keys & 255, high: keys >> 8, g })
        }
      }
      this.layers.set(bank === 128 ? drumProgram(program) : program, layers)
    }
  }
  regions(program, pitch) {
    const zones = this.layers.get(program)
    const active = zones.filter((z) => pitch >= z.low && pitch <= z.high)
    if (active.length) return active
    // Use the nearest sample outside the bank's keyboard range.
    const distance = (z) => Math.max(z.low - pitch, pitch - z.high)
    const nearest = Math.min(...zones.map(distance))
    return zones.filter((z) => distance(z) === nearest)
  }
  sample(ctx, id) {
    if (this.samples.has(id)) return this.samples.get(id)
    const { shdr, smpl } = this.tables
    const offset = id * 46
    const read = (i) => shdr.getUint32(offset + i, true)
    const start = read(20),
      end = read(24),
      rate = read(36)
    const buffer = ctx.createBuffer(1, end - start, rate)
    const values = buffer.getChannelData(0)
    let power = 0
    for (let j = 0; j < values.length; j++) {
      values[j] = smpl.getInt16((start + j) * 2, true) / 32768
      power += values[j] ** 2
    }
    const sample = {
      buffer,
      start,
      loopStart: read(28) - start,
      loopEnd: read(32) - start,
      rate,
      root: shdr.getUint8(offset + 40),
      correct: shdr.getInt8(offset + 41),
      rms: Math.sqrt(power / values.length),
    }
    this.samples.set(id, sample)
    return sample
  }
  play(ctx, output, program, note, at, duration) {
    const percussion = note.track === DRUM
    const layers = this.regions(program, note.p)
    // Balance samples by energy, retaining the relative levels of layered presets.
    const attenuation = ({ g }) => 10 ** (-(g[48] || 0) / 350)
    const norm = Math.sqrt(layers.reduce((sum, z) => sum + attenuation(z) ** 2, 0))
    return layers.map((z) => {
      const g = z.g
      const sample = this.sample(ctx, g[53])
      const source = ctx.createBufferSource()
      source.buffer = sample.buffer
      const cents =
        (note.p - (g[58] ?? sample.root)) * (g[56] ?? 100) +
        (g[51] || 0) * 100 +
        (g[52] || 0) +
        sample.correct
      source.playbackRate.value = 2 ** (cents / 1200)
      if (g[54] & 1) {
        source.loopStart = (sample.loopStart + (g[2] || 0)) / sample.rate
        source.loopEnd = (sample.loopEnd + (g[3] || 0)) / sample.rate
        source.loop = source.loopEnd > source.loopStart
      }
      // Give synthesized kicks their pitch transient and avoid stretching
      // one-shot drum samples to the tempo of very slow songs.
      if (percussion && g[7]) {
        source.detune.setValueAtTime(g[7], at)
        source.detune.setTargetAtTime(0, at, 0.022)
      }
      const env = ctx.createGain()
      const attack = percussion
        ? 0.0006
        : Math.min(duration * 0.36, limit(seconds(g[34] ?? -12000), 0.002, 0.24))
      const hold = Math.min(seconds(g[35] ?? -12000), duration - attack)
      const decay = seconds(g[36] ?? -12000)
      const release = percussion
        ? note.p === 46
          ? 0.1
          : 0.17
        : limit(seconds(g[38] ?? -3500), 0.075, 0.75)
      const drumLevel = note.p === 36 ? 0.37 : note.p >= 42 && note.p !== 45 ? 0.15 : 0.235
      const intensity = (percussion ? drumLevel : [0.3, 0.134, 0.31][note.track]) * note.v
      const peak = Math.max(
        0.00001,
        (intensity * limit(0.285 / Math.max(0.01, sample.rms), 0.38, 2) * attenuation(z)) / norm,
      )
      const sustain = limit(g[37] ?? 0, 0, 960)
      const end = at + duration
      const drop = Math.min(sustain, (960 * Math.max(0, duration - attack - hold)) / decay)
      env.gain.setValueAtTime(0, at)
      env.gain.linearRampToValueAtTime(peak, at + attack)
      env.gain.setValueAtTime(peak, at + attack + hold)
      if (drop > 0)
        env.gain.exponentialRampToValueAtTime(
          peak * 10 ** (-drop / 200),
          at + attack + hold + (decay * drop) / 960,
        )
      env.gain.setValueAtTime(peak * 10 ** (-drop / 200), end)
      env.gain.exponentialRampToValueAtTime(0.000001, end + release)
      if (g[8] != null) {
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.Q.value = -2
        const cutoff = (cents) => limit(8.176 * 2 ** (cents / 1200), 450, ctx.sampleRate * 0.45)
        filter.frequency.setValueAtTime(cutoff(g[8] + (g[11] || 0)), at)
        filter.frequency.exponentialRampToValueAtTime(
          cutoff(g[8]),
          at + limit(seconds(g[28] ?? -1500), 0.09, 2),
        )
        source.connect(filter).connect(env)
      } else source.connect(env)
      if (g[17]) {
        const pan = ctx.createStereoPanner()
        pan.pan.value = limit(g[17] / 500, -1, 1) * 0.7
        env.connect(pan).connect(output)
      } else env.connect(output)
      source.start(at)
      source.stop(end + release + 0.01)
      return source
    })
  }
}

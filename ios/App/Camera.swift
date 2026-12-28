import Foundation
import simd

/// The view: a spot on the map, and where the camera stands from it.
struct Sight: Equatable {
    var target = SIMD3<Float>(0, 0, 0), far: Float = 100_000
    var tilt: Float = 0.9   // 0 looks straight down
    var turn: Float = 0     // 0 stands south of the target and looks north
    var offset: SIMD3<Float> { SIMD3(sin(tilt) * sin(turn), cos(tilt), sin(tilt) * cos(turn)) }
    var eye: SIMD3<Float> { target + offset * far }
}

func smooth(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
func mixed(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }

/// Moves the view under the fingers. The spot under a finger stays under it; the middle of the view stays on the county
/// and the camera stays above the ground.
final class Camera {
    static let fov: Float = 35 * .pi / 180, closest: Float = 60
    let county: County
    private(set) var view = Sight()
    var home = Sight(), size = SIMD2<Float>(1, 1), top: Float = 0, bottom: Float = 0 // screen points, and the parts of it under the clock and the home bar
    private var glide = SIMD2<Float>(0, 0), flight: (from: Sight, to: Sight, start: Double, time: Double)?, still = true
    init(_ c: County) { county = c }

    var aspect: Float { size.x / max(size.y, 1) }
    func set(_ v: Sight) { view = v; flight = nil; drift = nil; glide = .zero; still = false }

    // MARK: matrices
    static func look(_ v: Sight) -> simd_float4x4 {
        let f = v.offset, r = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), u = cross(f, r), e = v.eye
        return simd_float4x4(SIMD4(r.x, u.x, f.x, 0), SIMD4(r.y, u.y, f.y, 0), SIMD4(r.z, u.z, f.z, 0), SIMD4(-dot(r, e), -dot(u, e), -dot(f, e), 1))
    }
    /// Depth runs from 1 at the lens to 0 at the horizon, which keeps it exact at every distance.
    static func lens(tanX: Float, tanY: Float, near: Float) -> simd_float4x4 {
        simd_float4x4(SIMD4(1 / tanX, 0, 0, 0), SIMD4(0, 1 / tanY, 0, 0), SIMD4(0, 0, 0, -1), SIMD4(0, 0, near, 0))
    }
    var tanY: Float { tan(Camera.fov / 2) }
    var matrix: simd_float4x4 { Camera.lens(tanX: tanY * aspect, tanY: tanY, near: 1) * Camera.look(view) }

    func ray(_ p: SIMD2<Float>) -> SIMD3<Float> {
        let x = (p.x / size.x * 2 - 1) * tanY * aspect, y = (1 - p.y / size.y * 2) * tanY
        let f = view.offset, r = SIMD3<Float>(cos(view.turn), 0, -sin(view.turn)), u = cross(f, r)
        return normalize(r * x + u * y - f)
    }

    /// Where a spot on the map is on screen, in points; nil when it is behind the camera. Heights are as stored: Earth's curve is taken off here.
    func screenPoint(_ p: SIMD3<Float>) -> SIMD2<Float>? {
        let q = matrix * SIMD4(p.x, p.y - County.drop(p.x, p.z), p.z, 1); guard q.w > 1 else { return nil }
        return SIMD2((q.x / q.w + 1) / 2 * size.x, (1 - q.y / q.w) / 2 * size.y)
    }
    /// The spot on the ground under a point of the screen; nil in the sky or off the county.
    func spot(at p: SIMD2<Float>) -> SIMD3<Float>? {
        let e = view.eye, d = ray(p); guard let t = county.reach(e, d) else { return nil }; let q = e + d * t; return county.outside(q.x, q.z) < 0 ? q : nil
    }

    // MARK: the whole county
    /// The closest view that shows the whole block between the margins, from each of the given sides; it stands at the first.
    func whole(tilt: Float, turns: [Float]) -> Sight {
        var v = Sight(target: SIMD3(0, -2500, 0), far: 200_000, tilt: tilt, turn: turns[0])
        let pts = stride(from: 0, to: county.ring.count, by: 20).flatMap { i -> [SIMD3<Float>] in let p = county.ring[i], d = County.drop(p.x, p.z); return [p - SIMD3(0, d, 0), SIMD3(p.x, Float(county.meta.zmin) - d, p.z)] }
        let side: Float = 0.96, hi = 1 - 2 * (top + 56) / size.y, lo = -1 + 2 * (bottom + 56) / size.y
        for _ in 0..<16 {
            var a = SIMD2<Float>(repeating: 1e9), b = SIMD2<Float>(repeating: -1e9)
            for t in turns { var w = v; w.turn = t; let m = Camera.lens(tanX: tanY * aspect, tanY: tanY, near: 1) * Camera.look(w)
                for p in pts { let q = m * SIMD4(p, 1), s = SIMD2(q.x, q.y) / q.w; a = min(a, s); b = max(b, s) } }
            let mid = (a + b) / 2, r = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), u = cross(v.offset, r)
            v.target += r * (mid.x * tanY * aspect * v.far) + u * ((mid.y - (hi + lo) / 2) * tanY * v.far)
            v.far *= max((b.x - a.x) / (2 * side), (b.y - a.y) / (hi - lo))
        }
        return v
    }
    private var drift: (from: Float, by: Float, start: Double)?
    /// Turns slowly for a minute after the opening, as the website does, until a finger touches the map.
    var turningSlowly: Bool { drift != nil }
    func turnSlowly(by a: Float) { drift = (view.turn, a, -1) }

    /// How far from the middle of the screen the block's farthest corner is, as a share of half the screen's narrow side.
    func spread(_ v: Sight) -> Float {
        let m = Camera.lens(tanX: tanY * aspect, tanY: tanY, near: 1) * Camera.look(v), n = min(size.x, size.y)
        return stride(from: 0, to: county.ring.count, by: 20).map { let p = county.ring[$0], q = m * SIMD4(p, 1), z = m * SIMD4(p.x, Float(county.meta.zmin), p.z, 1)
            return max(length(SIMD2(q.x, q.y) / q.w * size), length(SIMD2(z.x, z.y) / z.w * size)) / n }.max() ?? 1
    }

    // MARK: fingers
    private var anchor: SIMD3<Float>?
    func grab(_ p: SIMD2<Float>) {
        flight = nil; drift = nil; glide = .zero; still = false
        // turn round, and zoom about, the ground in the middle of the screen
        let e = view.eye, f = -view.offset
        if let t = county.reach(e, f), county.outside(e.x + f.x * t, e.z + f.z * t) < 0 { view.target = e + f * t; view.far = t }
        hold(p)
    }
    private func hold(_ p: SIMD2<Float>) { let e = view.eye, d = ray(p); let t = county.reach(e, d); anchor = t.map { e + d * min($0, view.far * 4) } }
    private func keep(_ p: SIMD2<Float>) { // slide the view so the held spot is under the finger again
        guard let a = anchor else { return }
        let e = view.eye, d = ray(p); guard d.y < -0.02 else { return }
        var s = SIMD2(a.x, a.z) - (SIMD2(e.x, e.z) + SIMD2(d.x, d.z) * ((a.y - e.y) / d.y))
        let l = length(s), most = view.far * 0.5; if l > most { s *= most / l }
        view.target.x += s.x; view.target.z += s.y
    }
    func move(to p: SIMD2<Float>) { keep(p); limit() }
    func pinch(at p: SIMD2<Float>, scale: Float, turn: Float) {
        view.far = min(max(view.far / scale, Camera.closest), home.far * 1.6); view.turn += turn; keep(p); limit()
    }
    func tilt(by d: Float) { view.tilt = min(max(view.tilt + d, 0.02), lowest); limit() }
    func letGo(speed: SIMD2<Float>, at p: SIMD2<Float>) { // points a second
        guard anchor != nil, length(speed) > 60 else { return }
        let a = view.target; keep(p + speed / 60); glide = SIMD2(view.target.x - a.x, view.target.z - a.z) * 60; view.target = a
    }
    func zoom(at p: SIMD2<Float>, by k: Float) {
        grab(p); var to = view; let spot = anchor ?? view.target
        to.far = max(view.far / k, Camera.closest); to.target = spot + (view.target - spot) / k; fly(to, 0.35)
    }
    func fly(_ v: Sight, _ time: Double) {
        var to = v; to.turn = view.turn + remainder(v.turn - view.turn, 2 * .pi); glide = .zero; drift = nil; flight = (view, to, -1, time); still = false
    }

    // MARK: limits
    /// The flattest tilt: almost level close to the ground, about 70 degrees with the whole county in view.
    private var lowest: Float { mixed(1.5, 1.22, smooth(log(4000), log(70_000), log(view.far))) }
    private func limit() {
        view.tilt = min(view.tilt, lowest)
        for _ in 0..<8 { // the middle of the view stays on the county
            let t = view.target, d = county.outside(t.x, t.z); if d <= 0.5 { break }
            let e: Float = 180; var g = SIMD2(county.outside(t.x + e, t.z) - county.outside(t.x - e, t.z), county.outside(t.x, t.z + e) - county.outside(t.x, t.z - e)) / (2 * e)
            if length(g) < 0.3 { g = SIMD2(t.x, t.z) }
            g = normalize(g) * d; view.target.x -= g.x; view.target.z -= g.y
        }
        // the farther out, the less far the view's middle may be from the county's own; what is over is eased back
        let r = view.far / home.far, h = home.target, d = SIMD2(view.target.x - h.x, view.target.z - h.z), l = length(d)
        let over = max(0, l - mixed(60_000, 1_000, smooth(0.4, 1, r))) / max(l, 1) * 0.15
        view.target.x -= d.x * over; view.target.z -= d.y * over; view.target.y += (h.y - view.target.y) * 0.15 * smooth(0.4, 1, r)
        // and the camera stays above the ground
        let e = view.eye, n = county.nearestSpot(e.x, e.z), out = max(0, county.outside(e.x, e.z))
        let floor = (county.ground(e.x, e.z) ?? (n.y * (1 - smooth(0, 3000, out)) - County.drop(e.x, e.z))) + Camera.closest * 0.6
        if e.y < floor { view.target.y += floor - e.y }
    }

    /// Moves on by one frame; false when the view is at rest.
    func step(_ now: Double, _ dt: Float) -> Bool {
        if var f = flight {
            if f.start < 0 { f.start = now; flight = f }
            let t = smooth(0, 1, Float((now - f.start) / f.time))
            view.far = exp(mixed(log(f.from.far), log(f.to.far), t)); view.tilt = mixed(f.from.tilt, f.to.tilt, t); view.turn = mixed(f.from.turn, f.to.turn, t)
            // the target moves in step with the zoom, so the flight heads for one spot
            let r = f.from.far / f.to.far, k = abs(r - 1) < 0.01 ? t : (1 - view.far / f.from.far) / (1 - 1 / r); view.target = f.from.target + (f.to.target - f.from.target) * k
            if now - f.start >= f.time { view = f.to; flight = nil }
            return true
        }
        if var d = drift {
            if d.start < 0 { d.start = now; drift = d }
            let t = Float(min(1, (now - d.start) / 60)), e: Float = 0.08 // speeds up and slows down gently at either end
            view.turn = d.from + d.by * (t < e ? t * t / (2 * e) : t > 1 - e ? 1 - e - (1 - t) * (1 - t) / (2 * e) : t - e / 2) / (1 - e)
            if t >= 1 { drift = nil }; return true
        }
        if length(glide) > view.far * 0.002 { view.target.x += glide.x * dt; view.target.z += glide.y * dt; glide *= exp(-4 * dt); limit(); return true }
        glide = .zero; defer { still = true }; return !still
    }
}

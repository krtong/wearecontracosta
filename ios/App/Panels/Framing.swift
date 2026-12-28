import Foundation
import simd

/// Where the camera goes for a story: its own area fills the free part of the screen, with Mount Diablo in view.
enum Framing {
    static let diablo = SIMD3<Float>(6485, 1173, 3266)

    /// The spots a story should keep in view: its site, fire or road with about a kilometre around it, else its town or the county.
    private static func spots(_ s: Story) -> [SIMD2<Float>] {
        func all(_ k: [String]?) -> [SIMD2<Float>] { s.shapes.filter { k == nil || k!.contains($0.kind) }.flatMap { $0.rings.flatMap { $0.map { SIMD2($0[0], $0[1]) } } } }
        let core = all(["site", "fire", "road", "water", "area", "venue", "toll"]); if core.isEmpty || s.shapes.contains(where: { $0.kind == "county" }) { return all(nil) }
        let (a, b) = box(core), c = (a + b) / 2, r = max(450, (b - a).max() * 0.6)
        return core + [c + SIMD2(-r, -r), c + SIMD2(r, -r), c + SIMD2(-r, r), c + SIMD2(r, r)]
    }
    private static func box(_ p: [SIMD2<Float>]) -> (SIMD2<Float>, SIMD2<Float>) { p.reduce((SIMD2(repeating: 1e9), SIMD2(repeating: -1e9))) { (min($0.0, $1), max($0.1, $1)) } }

    @MainActor static func of(_ s: Story, camera cam: Camera, ranchos: Bool) -> Sight? {
        let g = cam.county, whole = s.shapes.contains { $0.kind == "county" }, pts = spots(s)
        func ground(_ x: Float, _ z: Float) -> Float { g.ground(x, z) ?? -County.drop(x, z) }
        func middle(_ p: [SIMD2<Float>]) -> SIMD2<Float> { p.reduce(SIMD2(0, 0), +) / Float(p.count) }
        func of(_ k: [String]) -> [SIMD2<Float>] { s.shapes.filter { k.contains($0.kind) }.flatMap { $0.rings.flatMap { $0.map { SIMD2($0[0], $0[1]) } } } }
        var own = of(["site", "fire", "road"]); if own.isEmpty { own = of(["venue"]) }
        guard let f = !own.isEmpty ? middle(own) : s.xz ?? (pts.isEmpty ? nil : middle(pts)) else { return cam.home }
        let (lo, hi) = pts.isEmpty ? (f, f) : box(pts), c = whole ? (lo + hi) / 2 : f, F = SIMD3(c.x, ground(c.x, c.y), c.y)
        if ranchos { var v = cam.view; v.target = F; v.far = min(max(v.far, cam.home.far * 0.4), cam.home.far * 0.5); return v } // the rancho years slide over without turning, so the ranchos round it stay in view

        var u = SIMD2(diablo.x - c.x, diablo.z - c.y); if length(u) < 4000 || whole { u = SIMD2(0, -1) }; u = normalize(u)
        let tanY = cam.tanY, tanX = tanY * cam.aspect, H = cam.size.y
        let x0: Float = -0.95, x1: Float = 0.95, y0 = -1 + 2 * (118 + cam.bottom) / H, y1 = min(0.93, 1 - 2 * (56 + cam.top) / H) // free of the bars and the card
        let D = diablo - SIMD3(0, County.drop(diablo.x, diablo.z), 0)
        if pts.count > 0 {
            let step = max(1, pts.count / 250), some = stride(from: 0, to: pts.count, by: step).map { SIMD3(pts[$0].x, ground(pts[$0].x, pts[$0].y) + 15, pts[$0].y) }
            var ways = [u]; if whole { ways += [SIMD2(-u.y, u.x), SIMD2(u.y, -u.x)] }
            func see(_ v: Sight, _ p: SIMD3<Float>) -> SIMD2<Float>? {
                let o = v.offset, r = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), up = cross(o, r), d = p - v.eye, w = -dot(d, o); return w < 1 ? nil : SIMD2(dot(d, r) / (w * tanX), dot(d, up) / (w * tanY)) }
            func frame(_ v: Sight) -> (SIMD2<Float>, SIMD2<Float>)? { var a = SIMD2<Float>(repeating: 9), b = SIMD2<Float>(repeating: -9)
                for p in some { guard let q = see(v, p) else { return nil }; a = min(a, q); b = max(b, q) }; return (a, b) }
            var best: (Sight, Float)?
            for w in ways { for deg in [44, 38, 32, 28, 24, 20, 16] as [Float] {
                let t = deg * .pi / 180; var L: Float = 1500
                while L < 6e5 { defer { L *= 1.05 }
                    var v = Sight(target: F, far: L, tilt: .pi / 2 - t, turn: atan2(-w.x, -w.y)); let e = v.eye
                    if e.y < ground(e.x, e.z) + 150 { continue }
                    guard var b = frame(v), b.1.x - b.0.x <= x1 - x0, b.1.y - b.0.y <= y1 - y0 else { continue }
                    var ok = true
                    for _ in 0..<3 { // slide the view until the area sits in the middle of the free part
                        let by = SIMD2((x0 + x1) / 2, (y0 + y1) / 2) - (b.0 + b.1) / 2, r = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), up = cross(v.offset, r)
                        v.target += r * (-by.x * tanX * L) + up * (-by.y * tanY * L); if let n = frame(v) { b = n } else { ok = false; break } }
                    guard ok, b.0.x >= x0 - 0.02, b.1.x <= x1 + 0.02, b.0.y >= y0 - 0.02, b.1.y <= y1 + 0.02 else { continue }
                    if let q = see(v, D), q.x > x0, q.x < x1, q.y > y0, q.y < 0.97 { let score = L * (1 + abs(deg - 36) / 50); if best == nil || score < best!.1 { best = (v, score) }; break }
                } } }
            if let b = best { return b.0 }
        }
        // no area of its own, or none that fits with the mountain in view: look over the spot toward Mount Diablo
        let far: Float = s.place == "site" ? 1500 : s.place == "town" ? 3000 : s.place == "area" ? 6000 : 4000
        let R = max(1200, pts.isEmpty ? far : pts.map { length($0 - c) }.sorted()[min(pts.count - 1, Int(Float(pts.count) * 0.8))]), L0 = max(2500, whole ? max((hi.x - lo.x) / 2 * 1.1 / tanX, (hi.y - lo.y) / 2 * 0.95 / tanY) : R * 0.9 / min(tanX, tanY))
        var best: (Sight, Float)?, L = L0
        while L < L0 * 4 + 1 {
            for deg in stride(from: Float(75), through: 8, by: -2) {
                var v = Sight(target: F, far: L, tilt: .pi / 2 - deg * .pi / 180, turn: atan2(-u.x, -u.y)); let e = v.eye; if e.y < ground(e.x, e.z) + 150 { continue }
                let o = v.offset, r = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), d = D - e, w = -dot(d, o); if w < 1 { continue }
                let y = dot(d, cross(o, r)) / (w * tanY); guard y > 0.3, y < 0.9 else { continue }
                let score = abs(y - 0.65) + (L / L0 - 1) * 2; if best == nil || score < best!.1 { v.target += SIMD3(o.x, 0, o.z) / max(sin(v.tilt), 0.01) * (L * 0.05); best = (v, score) } // a little higher, clear of the card
            }
            if best != nil { break }; L *= 1.15
        }
        return best?.0 ?? Sight(target: F, far: L0, tilt: .pi / 3, turn: atan2(-u.x, -u.y))
    }
}
